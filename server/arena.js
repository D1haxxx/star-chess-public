// Matchmaking and server-authoritative games. Transport-agnostic so it can be tested directly.
import { randomUUID } from 'node:crypto';
import { fromResult } from '../shared/odds.js';
import { K, PLACEMENT_K, isPlacing, gamesPlayed } from '../shared/rank.js';
import { replay, TIME_CONTROLS, createGame, applyMove, checkFlag, finish, turnOf, remaining, settlePot, stakeOf, cashOf, needStars, checkStars, checkShort, SHORT_MS, stepOf } from '../shared/game.js';
import { houseMove } from './house-engine.js';
const centsHouse = (n) => Math.round(n * 10) / 10;
import { botRating } from '../shared/bot-rating.js';
import { MIN_STAKE } from '../shared/money.js';

export const MAX_RATING_GAP = 100;
export const TOPUP = 500;
const PACKS = [100, 500, 1000];
export const MAX_CRYSTALS = 100_000; // the most that top ups can take a balance to; winnings are never cut
const FIRST_MOVE_MS = 30_000;
export const INVITE_MS = 60 * 60_000; // how long a friend link works
export const REMATCH_MS = 30_000; // how long a "play again" request waits
const DRAW_WAIT = 6; // half-moves before the same side may offer a draw again
const RATED_EVERY = 86_400_000; // one rated game a day between the same two players

export class Arena {
  constructor(store, send, { now = Date.now, isOnline = () => true, evaluate = null, cutPercent = 0, minCut = 0, step = 1, onCashout = () => {}, onSettled = () => [], onTopup = () => null, eloDue = () => false, onFriendWaiting = () => {}, crown = () => false, prize = () => null, cashFee = 0, daily = () => null, bonus = () => null, onLobby = () => {} } = {}) {
    this.houseThinking = new Set();
    this.onLobby = onLobby;
    this.offers = new Map(); // creator id -> open game waiting for anyone to join
    this.bonus = bonus; // a promo code's extra stars on a top up
    this.onCashout = onCashout;
    this.onSettled = onSettled; // runs in the settling transaction
    this.eloDue = eloDue;
    this.onTopup = onTopup; // runs in the top up's transaction
    this.cutPercent = cutPercent; // share of the pot the game keeps
    this.minCut = minCut; // and at least this many stars from a game with a winner
    this.step = step; // quarter stars
    this.evaluate = evaluate;
    this.isOnline = isOnline;
    this.daily = daily;
    this.invites = new Map(); // creator id -> a game for whoever has the link, once
    this.onFriendWaiting = onFriendWaiting;
    this.rematches = new Map(); // finished game id -> one player's "play again" request
    this.crown = crown;
    this.prize = prize;
    this.cashFee = cashFee;
    this.store = store;
    this.send = send;
    this.now = now;
    this.queue = []; // { id, tc, rating }
    this.games = new Map();
    this.byPlayer = new Map();
    // Crash recovery: reload unfinished games. Server downtime is not charged to anyone.
    for (const g of store.activeGames()) {
      const t = now();
      // Time used up to the last heartbeat stays used; only the downtime itself is free.
      const seen = Math.max(g.seen ?? 0, g.game.turnStartedAt ?? 0);
      if (g.game.turnStartedAt != null) {
        const color = turnOf(g.game);
        g.game.clocks[color] = Math.max(1, remaining(g.game, color, seen));
        g.game.turnStartedAt = t;
      }
      // Saved by the version that stopped the clock during a top up: start it again.
      if (g.game.short?.paused && g.game.turnStartedAt == null && g.game.moves.length >= 2) g.game.turnStartedAt = t;
      if (g.game.short) delete g.game.short.paused;
      if (g.game.short) g.game.short.until = t + (g.seen ? Math.max(0, g.game.short.until - g.seen) : SHORT_MS);
      g.waitingSince = t;
      this.games.set(g.id, g);
      this.byPlayer.set(g.white, g.id);
      this.byPlayer.set(g.black, g.id);
    }
  }

  activeGame(playerId) {
    return this.games.get(this.byPlayer.get(playerId));
  }

  // Running out of stars is private: the opponent only learns that they are being waited for.
  view(game, color) {
    const { drawAsked, ...seen } = game;
    if (seen.short && seen.short.color !== color) seen.short = { waiting: true };
    if (seen.result?.reason === 'out of stars' && seen.result.winner === color) seen.result = { winner: color, reason: 'win' };
    return seen;
  }

  snapshot(g, playerId) {
    const color = playerId === g.white ? 'w' : 'b';
    return {
      id: g.id,
      color,
      players: g.players,
      opponentOnline: !!g.house || this.isOnline(playerId === g.white ? g.black : g.white),
      game: this.view(g.game, color),
      ratingChange: g.ratingChange ?? null,
      pot: g.pot ?? null,
      house: !!g.house,
      tour: g.tour ?? null, // a tournament game: no stars, no "play again"
      now: this.now(),
    };
  }

  profile(id) {
    return { ...this.store.player(id), eloDue: this.eloDue(id), history: this.store.ratingHistory(id), cashouts: this.store.cashouts(id), streak: this.store.streaks(id, this.now()), daily: this.daily(id, this.now()), crown: this.crown(id), prize: this.prize(id), won: this.store.won(id), cashFee: this.cashFee };
  }

  pushProfile(id) {
    this.send(id, { type: 'profile', player: this.profile(id) });
  }

  broadcast(g) {
    for (const id of [g.white, g.black]) this.send(id, { type: 'game', ...this.snapshot(g, id) });
  }

  presence(playerId, online) {
    if (!online) { // leaving withdraws a request, and answers one with "gone"
      for (const [id, r] of this.rematches) if (r.from === playerId || r.to === playerId) this.endRematch(id, r.from === playerId ? r.to : r.from, 'rematch_gone');
    }
    const g = this.activeGame(playerId);
    if (g) this.send(playerId === g.white ? g.black : g.white, { type: 'presence', id: g.id, online });
    // A friend accepted while the creator was away: start now that both are here.
    const invite = online && this.invite(playerId);
    if (invite?.guest && this.isOnline(invite.guest)) this.accept(invite.guest, invite.code);
  }

  // Play again: the same two players, stars a move and clock, with colours swapped and an empty pot.
  // Nothing is taken from anyone unless the other player accepts.
  rematch(playerId, gameId) {
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    const waiting = this.rematches.get(gameId);
    if (waiting) return waiting.to === playerId ? this.rematchAccept(playerId, gameId) : undefined; // both pressed it
    const g = typeof gameId === 'string' ? this.store.game(gameId) : null;
    if (!g?.game.result || g.tour || (g.white !== playerId && g.black !== playerId)) return this.send(playerId, { type: 'rematch_gone', gameId });
    const to = g.white === playerId ? g.black : g.white;
    if (!this.isOnline(to) || this.activeGame(to)) return this.send(playerId, { type: 'rematch_gone', gameId });
    const me = this.store.player(playerId);
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    const r = { from: playerId, to, white: g.black, tc: g.game.tc, step: g.game.step ?? 1, expires: this.now() + REMATCH_MS };
    this.rematches.set(gameId, r);
    const offer = { gameId, tc: r.tc, stars: r.step / 4, expires: r.expires };
    this.send(playerId, { type: 'rematch_sent', ...offer });
    this.send(to, { type: 'rematch_offer', ...offer, name: me.name });
  }

  rematchAccept(playerId, gameId) {
    const r = this.rematches.get(gameId);
    if (!r || r.to !== playerId || this.now() >= r.expires || !this.isOnline(r.from) || this.activeGame(r.from) || this.activeGame(playerId)) {
      return this.send(playerId, { type: 'rematch_gone', gameId });
    }
    for (const id of [playerId, r.from]) {
      const p = this.store.player(id);
      if (!p.unlimited && p.crystals < MIN_STAKE) {
        this.endRematch(gameId, r.from, 'rematch_declined');
        return this.error(playerId, id === playerId ? 'need_star' : 'offer_gone');
      }
    }
    this.rematches.delete(gameId);
    this.start(r.from, playerId, r.tc, r.step, r.white);
  }

  // "No thanks" from the one asked, or the asker taking it back.
  rematchDecline(playerId, gameId) {
    const r = this.rematches.get(gameId);
    if (r?.to === playerId) this.endRematch(gameId, r.from, 'rematch_declined');
    else if (r?.from === playerId) this.endRematch(gameId, r.to, 'rematch_gone');
  }

  endRematch(gameId, tell, type) {
    this.rematches.delete(gameId);
    this.send(tell, { type, gameId });
  }

  // Play a friend: the same stars, pot and cut as an open game, but only the link leads to it.
  invite(hostId) {
    const invite = this.invites.get(hostId);
    if (invite && this.now() >= invite.expires) this.invites.delete(hostId);
    return this.invites.get(hostId) ?? null;
  }

  findInvite(code) {
    for (const host of this.invites.keys()) {
      const invite = this.invite(host);
      if (invite && invite.code === code) return [host, invite];
    }
    return [];
  }

  createInvite(playerId, tc, stars) {
    if (!Object.hasOwn(TIME_CONTROLS, tc)) return this.error(playerId, 'bad_time_control');
    stars = 0.5; // $0.05 per turn in every new game
    const step = stepOf(stars);
    if (step == null) return this.error(playerId, 'bad_stake');
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    const me = this.store.player(playerId);
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    const invite = { code: randomUUID().replaceAll('-', '').slice(0, 16), tc, stars, step, expires: this.now() + INVITE_MS, guest: null };
    this.invites.set(playerId, invite); // a new link replaces the old one
    return invite;
  }

  cancelInvite(playerId) {
    this.invites.delete(playerId);
  }

  // What the friend sees before accepting.
  inviteView(playerId, code) {
    const [host, invite] = this.findInvite(code);
    if (!invite || (invite.guest && invite.guest !== playerId)) return this.error(playerId, 'invite_gone');
    const p = this.store.player(host);
    this.send(playerId, { type: 'invite', code, tc: invite.tc, stars: invite.stars, expires: invite.expires, mine: host === playerId,
      name: p.name, rating: p.rating, games: gamesPlayed(p), photo: p.photo, crown: this.crown(host), online: this.isOnline(host) });
  }

  accept(playerId, code) {
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    const [host, invite] = this.findInvite(code);
    if (!invite || host === playerId || (invite.guest && invite.guest !== playerId)) return this.error(playerId, 'invite_gone');
    const me = this.store.player(playerId);
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    const them = this.store.player(host);
    if (!them.unlimited && them.crystals < MIN_STAKE) {
      this.invites.delete(host);
      return this.error(playerId, 'invite_gone');
    }
    if (this.activeGame(host)) return this.error(playerId, 'host_busy'); // the link stays for later
    // The creator has to be here: a game started without them would only be aborted.
    if (!this.isOnline(host)) {
      const first = !invite.guest;
      invite.guest = playerId;
      if (first) this.onFriendWaiting(host, me.name);
      return this.send(playerId, { type: 'invite_waiting', code });
    }
    this.invites.delete(host);
    this.start(host, playerId, invite.tc, invite.step);
  }

  // For a player who was disconnected when their game ended.
  finished(playerId, gameId) {
    const g = typeof gameId === 'string' ? this.store.game(gameId) : null;
    if (g?.game.result && (g.white === playerId || g.black === playerId)) {
      this.send(playerId, { type: 'game', ...this.snapshot(g, playerId) });
    }
  }

  join(playerId, tc) {
    if (!Object.hasOwn(TIME_CONTROLS, tc)) return this.error(playerId, 'bad_time_control');
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    this.leaveQueue(playerId);
    const me = this.store.player(playerId);
    // It takes a cent to sit down.
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    // Longest-waiting opponent within the rating window.
    const i = this.queue.findIndex((q) => q.tc === tc && Math.abs(q.rating - me.rating) <= MAX_RATING_GAP);
    if (i < 0) {
      this.queue.push({ id: playerId, tc, rating: me.rating, since: this.now() });
      return this.send(playerId, { type: 'queued', tc, rating: me.rating });
    }
    const [other] = this.queue.splice(i, 1);
    this.start(other.id, playerId, tc);
  }

  // Stops waiting, whether in Quick Play or with an open game.
  leaveQueue(playerId) {
    this.queue = this.queue.filter((q) => q.id !== playerId);
    if (this.offers.delete(playerId)) this.onLobby();
  }

  // Open games: the creator picks the stars and the clock, and anyone may join, whatever the Elo.
  open(playerId, tc, stars) {
    if (!Object.hasOwn(TIME_CONTROLS, tc)) return this.error(playerId, 'bad_time_control');
    stars = 0.5;
    const step = stepOf(stars);
    if (step == null) return this.error(playerId, 'bad_stake');
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    this.leaveQueue(playerId);
    const me = this.store.player(playerId);
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    this.offers.set(playerId, { id: randomUUID(), tc, stars, step, at: this.now() });
    this.send(playerId, { type: 'opened', tc, stars });
    this.onLobby();
  }

  take(playerId, offerId) {
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    const [host, offer] = [...this.offers].find(([, o]) => o.id === offerId) ?? [];
    // Someone else got there first, or the creator left.
    if (!offer) return this.error(playerId, 'offer_gone');
    if (host === playerId) return;
    const me = this.store.player(playerId);
    if (!me.unlimited && me.crystals < MIN_STAKE) return this.error(playerId, 'need_star');
    const them = this.store.player(host);
    if (!them.unlimited && them.crystals < MIN_STAKE) { // the creator can no longer play it
      this.leaveQueue(host);
      this.send(host, { type: 'cancelled' });
      return this.error(playerId, 'offer_gone');
    }
    this.leaveQueue(playerId);
    this.start(host, playerId, offer.tc, offer.step);
  }

  // What one player sees: who is offering what, with their Elo, and no account ids.
  lobby(viewerId) {
    return [...this.offers].map(([id, o]) => {
      const p = this.store.player(id);
      return { crown: this.crown(id), id: o.id, tc: o.tc, stars: o.stars, mine: id === viewerId, name: p.name, rating: p.rating, games: gamesPlayed(p), photo: p.photo };
    });
  }

  start(a, b, tc, step = this.step, first = null, extra = {}) {
    step = extra.tour ? 0 : 2;
    this.leaveQueue(a);
    this.leaveQueue(b);
    // Both are now busy: other "play again" requests with either of them are over.
    for (const [id, r] of this.rematches) {
      if (![r.from, r.to].some((x) => x === a || x === b)) continue;
      this.rematches.delete(id);
      for (const x of [r.from, r.to]) if (x !== a && x !== b) this.send(x, { type: 'rematch_gone', gameId: id });
    }
    const [white, black] = (first ? first === a : Math.random() < 0.5) ? [a, b] : [b, a];
    const info = (id) => {
      const p = this.store.player(id);
      return { name: p.name, rating: p.rating, photo: p.photo, games: gamesPlayed(p), crown: this.crown(id) };
    };
    const g = { id: randomUUID(), white, black, players: { w: info(white), b: info(black) }, game: createGame(tc, step), waitingSince: this.now(), ...extra };
    this.games.set(g.id, g);
    this.byPlayer.set(white, g.id);
    this.byPlayer.set(black, g.id);
    this.store.tx(() => {
      this.store.saveGame(g, this.now());
    });
    this.broadcast(g);
  }

  error(playerId, code, extra = {}) {
    this.send(playerId, { type: 'error', code, ...extra });
  }

  withGame(playerId, gameId, fn) {
    const g = this.activeGame(playerId);
    if (!g || g.id !== gameId) return this.error(playerId, 'no_game');
    if (checkFlag(g.game, this.now()) || checkShort(g.game, this.now())) return this.settle(g);
    return fn(g, playerId === g.white ? 'w' : 'b');
  }

  move(playerId, { gameId, from, to, promotion, ply }) {
    this.withGame(playerId, gameId, (g, color) => {
      // `ply` makes retries after a reconnect harmless.
      if (turnOf(g.game) !== color || ply !== g.game.moves.length) {
        this.error(playerId, 'not_your_turn');
        return this.send(playerId, { type: 'game', ...this.snapshot(g, playerId) });
      }
      if (g.game.short) return this.error(playerId, 'short');
      const mover = this.store.player(playerId);
      if (!mover.unlimited && needStars(g.game, mover.crystals) > 0) return this.topupWindow(g);
      const next = structuredClone(g.game);
      const res = applyMove(next, { from, to, promotion }, this.now());
      if (!res.ok) {
        this.error(playerId, res.error);
        return this.send(playerId, { type: 'game', ...this.snapshot(g, playerId) });
      }
      g.game = next;
      g.waitingSince = this.now();
      this.checkNext(g);
      this.store.tx(() => {
        this.store.saveGame(g, this.now());
      });
      if (g.game.result) return this.settle(g);
      this.pushProfile(playerId);
      this.broadcast(g);
      this.updateOdds(g);
    });
  }

  // Opens or closes the top-up minute for whoever is to move.
  checkNext(g) {
    const id = turnOf(g.game) === 'w' ? g.white : g.black;
    const p = this.store.player(id);
    checkStars(g.game, p.unlimited ? Infinity : p.crystals, this.now());
  }

  topupWindow(g) {
    this.checkNext(g);
    this.store.saveGame(g, this.now());
    this.broadcast(g);
  }

  // Both players get the same percentage, never a suggested move.
  async updateOdds(g) {
    if (!this.evaluate) return;
    const ply = g.game.moves.length;
    const value = await this.evaluate(replay(g.game.moves).fen());
    if (!this.games.has(g.id)) return;
    g.game.odds ??= [50];
    g.game.odds[ply] = value;
    this.store.saveGame(g, this.now());
    for (const id of [g.white, g.black]) this.send(id, { type: 'odds', id: g.id, ply, value });
  }

  resign(playerId, gameId) {
    this.withGame(playerId, gameId, (g, color) => {
      if (g.game.moves.length < 2) finish(g.game, null, 'aborted', this.now());
      else finish(g.game, color === 'w' ? 'b' : 'w', 'resignation', this.now());
      this.settle(g);
    });
  }

  draw(playerId, gameId, accept) {
    this.withGame(playerId, gameId, (g, color) => {
      const offer = g.game.drawOffer;
      if (offer && offer !== color) {
        if (accept) {
          finish(g.game, null, 'agreement', this.now());
          return this.settle(g);
        }
        g.game.drawOffer = null;
      } else if (accept && g.house) {
        this.send(playerId, { type: 'house_draw_declined' });
        return;
      } else if (accept && g.game.moves.length >= 2) {
        const last = g.game.drawAsked?.[color];
        if (!offer && last != null && g.game.moves.length - last < DRAW_WAIT) return this.error(playerId, 'draw_wait');
        (g.game.drawAsked ??= {})[color] = g.game.moves.length;
        g.game.drawOffer = color;
      }
      this.store.saveGame(g, this.now());
      this.broadcast(g);
    });
  }

  // Free play stars. They also end a top-up minute once the next move is covered.
  topup(playerId, amount) {
    const wanted = PACKS.includes(amount) || (Number.isInteger(amount) && amount >= 10 && amount <= 1000) ? amount : TOPUP;
    const added = Math.max(0, Math.min(wanted, MAX_CRYSTALS - this.store.player(playerId).crystals));
    let extra = null;
    let invite = null;
    if (added) {
      this.store.tx(() => {
        this.store.addCrystals(playerId, added);
        extra = this.bonus(playerId, added, MAX_CRYSTALS - this.store.player(playerId).crystals);
        if (extra) this.store.addCrystals(playerId, extra.bonus);
        invite = this.onTopup(playerId, added);
      });
    }
    if (invite) {
      this.pushProfile(invite.playerId);
      this.send(invite.playerId, { type: 'referral_bonus', stars: invite.stars });
    }
    if (extra) this.send(playerId, { type: 'bonus', ...extra });
    if (added < wanted) this.send(playerId, { type: 'capped' });
    this.pushProfile(playerId);
    const g = this.activeGame(playerId);
    if (!g?.game.short) return;
    if (checkShort(g.game, this.now())) return this.settle(g);
    this.checkNext(g);
    if (!g.game.short) g.waitingSince = this.now();
    this.store.saveGame(g, this.now());
    this.broadcast(g);
  }

  // Demo cash out: moves dollars into the demo wallet, in whole cents. Nothing is paid anywhere.
  cashout(playerId, amount, way) {
    if (this.activeGame(playerId)) return this.error(playerId, 'cashout_in_game');
    const { crystals } = this.store.player(playerId);
    if (typeof amount !== 'number' || !(amount >= MIN_STAKE) || Math.round(amount * 10) / 10 !== amount || amount > crystals) return this.error(playerId, 'cashout_amount');
    // Waiting for a game, either way, ends: the stars it would be played with are leaving.
    if (this.offers.has(playerId) || this.queue.some((q) => q.id === playerId)) {
      this.leaveQueue(playerId);
      this.send(playerId, { type: 'cancelled' });
    }
    const entry = this.store.cashOut(playerId, amount, this.now(), cashOf(amount, this.cashFee).fee, ['stars', 'ton', 'usdt', 'card'].includes(way) ? way : '');
    this.pushProfile(playerId);
    this.send(playerId, { type: 'cashed', entry });
    this.onCashout(playerId, entry);
  }

  // Runs once per game: takes the owner's cut, updates Elo, persists.
  settle(g) {
    if (!this.games.has(g.id)) return;
    const { result, reserved } = g.game;
    if (result.reason !== 'aborted') (g.game.odds ??= [50])[g.game.moves.length] = fromResult(result);
    let gifts = [];
    this.store.tx(() => {
      const sides = { w: this.store.player(g.white), b: this.store.player(g.black) };
      const stakes = {};
      for (const c of ['w', 'b']) stakes[c] = stakeOf(reserved[c], sides[c].crystals, sides[c].unlimited);
      g.pot = settlePot(g.game, stakes, this.cutPercent, this.minCut);
      for (const c of ['w', 'b']) if (!sides[c].unlimited && g.pot.delta[c]) this.store.addCrystals(sides[c].id, g.pot.delta[c]);
      if (g.pot.cut) this.store.takeFee(g.id, g.pot.cut);
      if (g.house && result.reason !== 'aborted') {
        const color = g.white === g.house ? 'w' : 'b';
        // House net includes the fee. Report fees separately without double counting.
        this.store.houseResult(g.id, centsHouse(g.pot.delta[color] + g.pot.cut));
      }

      if (result.reason !== 'aborted') {
        const w = this.store.player(g.white);
        const b = this.store.player(g.black);
        const score = result.winner === 'w' ? 1 : result.winner === 'b' ? 0 : 0.5;
        const expected = 1 / (1 + 10 ** ((b.rating - w.rating) / 400));
        const rated = !this.store.ratedSince(g.white, g.black, this.now() - RATED_EVERY);
        // Qualification games move a new player's Elo twice as fast.
        const change = (p, got, wanted) => (rated ? Math.round((isPlacing(gamesPlayed(p)) ? PLACEMENT_K : K) * (got - wanted)) : 0);
        const delta = change(w, score, expected);
        const theirs = change(b, 1 - score, 1 - expected);
        if (rated) this.store.markRated(g.white, g.black, this.now());
        const column = (s) => (s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws');
        this.store.addResult(g.white, w.rating + delta, column(score));
        this.store.addResult(g.black, b.rating + theirs, column(1 - score));
        g.ratingChange = { w: delta, b: theirs };
      }
      g.away = ['w', 'b'].filter((c) => !this.isOnline(c === 'w' ? g.white : g.black)); // who was gone at the end
      this.store.saveGame(g, this.now());
      gifts = this.onSettled(g);
    });
    this.games.delete(g.id);
    this.byPlayer.delete(g.white);
    this.byPlayer.delete(g.black);
    for (const id of new Set([g.white, g.black, ...gifts.map((x) => x.playerId)])) this.pushProfile(id);
    this.broadcast(g);
    for (const { playerId, ...gift } of gifts) this.send(playerId, { type: 'referral_paid', ...gift });
  }

  // Notes how far each running game has got, for restarts.
  heartbeat() {
    this.beaten = this.now();
    for (const g of this.games.values()) {
      g.seen = this.beaten;
      this.store.saveGame(g, this.beaten);
    }
  }

  tick() {
    const now = this.now();
    for (const q of [...this.queue]) {
      if (now - q.since < 10_000 || !this.isOnline(q.id)) continue;
      this.leaveQueue(q.id);
      if (this.activeGame(q.id)) continue;
      const bot = 'house:' + randomUUID();
      const rating = botRating(this.store.player(q.id).rating);
      this.store.housePlayer(bot, rating);
      this.start(q.id, bot, q.tc, 2, q.id, { house: bot });
    }
    for (const [id, r] of this.rematches) {
      if (now < r.expires) continue;
      this.send(r.to, { type: 'rematch_expired', gameId: id });
      this.endRematch(id, r.from, 'rematch_expired');
    }
    if (now - (this.beaten ?? 0) >= 1000) this.heartbeat();
    for (const g of [...this.games.values()]) {
      if (g.house && turnOf(g.game) === (g.white === g.house ? 'w' : 'b') && !this.houseThinking.has(g.id)) {
        const ply = g.game.moves.length;
        this.houseThinking.add(g.id);
        const fen = replay(g.game.moves).fen();
        houseMove(fen, this.store.player(g.house).rating).then((m) => {
          if (!m || !this.games.has(g.id) || g.game.moves.length !== ply) return;
          this.move(g.house, { gameId: g.id, from: m.from, to: m.to, promotion: m.promotion, ply });
        }).catch(console.error).finally(() => this.houseThinking.delete(g.id));
      }
      if (checkFlag(g.game, now) || checkShort(g.game, now)) this.settle(g);
      else if (!g.game.short && g.game.moves.length < 2 && now - g.waitingSince > FIRST_MOVE_MS) {
        finish(g.game, null, 'aborted', now);
        this.settle(g);
      }
    }
  }
}
