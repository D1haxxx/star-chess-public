// Matchmaking and server-authoritative games. Transport-agnostic so it can be tested directly.
import { randomUUID } from 'node:crypto';
import { fromResult } from '../shared/odds.js';
import { replay, TIME_CONTROLS, createGame, applyMove, checkFlag, finish, turnOf, settlePot, stakeOf, needStars, checkStars, checkShort, SHORT_MS } from '../shared/game.js';

export const MAX_RATING_GAP = 100;
export const TOPUP = 500;
const PACKS = [100, 500, 2500];
const MAX_CRYSTALS = 1_000_000;
const FIRST_MOVE_MS = 30_000;
const K = 32;

export class Arena {
  constructor(store, send, { now = Date.now, isOnline = () => true, evaluate = null, cutPercent = 0, step = 1 } = {}) {
    this.cutPercent = cutPercent; // share of the pot the game keeps
    this.step = step; // quarter stars
    this.evaluate = evaluate;
    this.isOnline = isOnline;
    this.store = store;
    this.send = send;
    this.now = now;
    this.queue = []; // { id, tc, rating }
    this.games = new Map();
    this.byPlayer = new Map();
    // Crash recovery: reload unfinished games. Server downtime is not charged to anyone.
    for (const g of store.activeGames()) {
      const t = now();
      if (g.game.turnStartedAt != null) g.game.turnStartedAt = t;
      if (g.game.short) g.game.short.until = t + SHORT_MS;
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
    const { pauses, ...seen } = game;
    if (seen.short && seen.short.color !== color) seen.short = { waiting: true };
    if (seen.result?.reason === 'out of stars' && seen.result.winner === color) seen.result = { winner: color, reason: 'forfeit' };
    return seen;
  }

  // Running out of stars is private: the opponent only learns that they are being waited for.
  view(game, color) {
    const { pauses, ...seen } = game;
    if (seen.short && seen.short.color !== color) seen.short = { waiting: true };
    if (seen.result?.reason === 'out of stars' && seen.result.winner === color) seen.result = { winner: color, reason: 'forfeit' };
    return seen;
  }

  snapshot(g, playerId) {
    const color = playerId === g.white ? 'w' : 'b';
    return {
      id: g.id,
      color,
      players: g.players,
      opponentOnline: this.isOnline(playerId === g.white ? g.black : g.white),
      game: this.view(g.game, color),
      ratingChange: g.ratingChange ?? null,
      pot: g.pot ?? null,
      now: this.now(),
    };
  }

  profile(id) {
    return { ...this.store.player(id), history: this.store.ratingHistory(id), cashouts: this.store.cashouts(id) };
  }

  pushProfile(id) {
    this.send(id, { type: 'profile', player: this.profile(id) });
  }

  broadcast(g) {
    for (const id of [g.white, g.black]) this.send(id, { type: 'game', ...this.snapshot(g, id) });
  }

  presence(playerId, online) {
    const g = this.activeGame(playerId);
    if (g) this.send(playerId === g.white ? g.black : g.white, { type: 'presence', id: g.id, online });
  }

  // For a player who was disconnected when their game ended.
  finished(playerId, gameId) {
    const g = this.store.game(String(gameId));
    if (g?.game.result && (g.white === playerId || g.black === playerId)) {
      this.send(playerId, { type: 'game', ...this.snapshot(g, playerId) });
    }
  }

  join(playerId, tc) {
    if (!Object.hasOwn(TIME_CONTROLS, tc)) return this.error(playerId, 'bad_time_control');
    if (this.activeGame(playerId)) return this.broadcast(this.activeGame(playerId));
    this.leaveQueue(playerId);
    const me = this.store.player(playerId);
    // It takes a star to sit down.
    if (!me.unlimited && me.crystals < 1) return this.error(playerId, 'need_star');
    // Longest-waiting opponent within the rating window.
    const i = this.queue.findIndex((q) => q.tc === tc && Math.abs(q.rating - me.rating) <= MAX_RATING_GAP);
    if (i < 0) {
      this.queue.push({ id: playerId, tc, rating: me.rating });
      return this.send(playerId, { type: 'queued', tc, rating: me.rating });
    }
    const [other] = this.queue.splice(i, 1);
    this.start(other.id, playerId, tc);
  }

  leaveQueue(playerId) {
    this.queue = this.queue.filter((q) => q.id !== playerId);
  }

  start(a, b, tc) {
    const [white, black] = Math.random() < 0.5 ? [a, b] : [b, a];
    const info = (id) => {
      const p = this.store.player(id);
      return { name: p.name, rating: p.rating, photo: p.photo };
    };
    const g = { id: randomUUID(), white, black, players: { w: info(white), b: info(black) }, game: createGame(tc, this.step), waitingSince: this.now() };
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
      } else if (accept && g.game.moves.length >= 2) {
        g.game.drawOffer = color;
      }
      this.store.saveGame(g, this.now());
      this.broadcast(g);
    });
  }

  // Free play stars. They also end a top-up minute once the next move is covered.
  topup(playerId, amount) {
    if (this.store.player(playerId).crystals < MAX_CRYSTALS) this.store.addCrystals(playerId, PACKS.includes(amount) ? amount : TOPUP);
    this.pushProfile(playerId);
    const g = this.activeGame(playerId);
    if (!g?.game.short) return;
    if (checkShort(g.game, this.now())) return this.settle(g);
    this.checkNext(g);
    if (!g.game.short) g.waitingSince = this.now();
    this.store.saveGame(g, this.now());
    this.broadcast(g);
  }

  // Demo cash out: moves whole play stars into the demo wallet. Nothing is paid anywhere.
  cashout(playerId, amount) {
    if (this.activeGame(playerId)) return this.error(playerId, 'cashout_in_game');
    const { crystals } = this.store.player(playerId);
    if (!Number.isInteger(amount) || amount < 1 || amount > crystals) return this.error(playerId, 'cashout_amount');
    if (this.queue.some((q) => q.id === playerId)) {
      this.leaveQueue(playerId);
      this.send(playerId, { type: 'cancelled' });
    }
    const entry = this.store.cashOut(playerId, amount, this.now());
    this.pushProfile(playerId);
    this.send(playerId, { type: 'cashed', entry });
  }

  // Runs once per game: takes the owner's cut, updates Elo, persists.
  settle(g) {
    if (!this.games.has(g.id)) return;
    const { result, reserved } = g.game;
    if (result.reason !== 'aborted') (g.game.odds ??= [50])[g.game.moves.length] = fromResult(result);
    this.store.tx(() => {
      const sides = { w: this.store.player(g.white), b: this.store.player(g.black) };
      const stakes = {};
      for (const c of ['w', 'b']) stakes[c] = stakeOf(reserved[c], sides[c].crystals, sides[c].unlimited);
      g.pot = settlePot(g.game, stakes, this.cutPercent);
      for (const c of ['w', 'b']) if (!sides[c].unlimited && g.pot.delta[c]) this.store.addCrystals(sides[c].id, g.pot.delta[c]);
      if (g.pot.cut) this.store.takeFee(g.id, g.pot.cut);
      if (result.reason !== 'aborted') {
        const w = this.store.player(g.white);
        const b = this.store.player(g.black);
        const score = result.winner === 'w' ? 1 : result.winner === 'b' ? 0 : 0.5;
        const expected = 1 / (1 + 10 ** ((b.rating - w.rating) / 400));
        const delta = Math.round(K * (score - expected));
        const column = (s) => (s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws');
        this.store.addResult(g.white, w.rating + delta, column(score));
        this.store.addResult(g.black, b.rating - delta, column(1 - score));
        g.ratingChange = { w: delta, b: -delta };
      }
      this.store.saveGame(g, this.now());
    });
    this.games.delete(g.id);
    this.byPlayer.delete(g.white);
    this.byPlayer.delete(g.black);
    for (const id of [g.white, g.black]) this.pushProfile(id);
    this.broadcast(g);
  }

  tick() {
    const now = this.now();
    for (const g of [...this.games.values()]) {
      if (checkFlag(g.game, now) || checkShort(g.game, now)) this.settle(g);
      else if (!g.game.short && g.game.moves.length < 2 && now - g.waitingSince > FIRST_MOVE_MS) {
        finish(g.game, null, 'aborted', now);
        this.settle(g);
      }
    }
  }
}
