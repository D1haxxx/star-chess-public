// Tournaments. Free to join, no stars in the games, and the prizes are play stars the game gives.
// While one runs, whoever has joined and is free gets paired again and again; a win is 2 points and a
// draw 1. One at a time, made by the owner.
import { randomUUID } from 'node:crypto';
import { MAX_CRYSTALS } from './arena.js';
import { TIME_CONTROLS } from '../shared/game.js';
import { usd, parseUsd } from '../shared/money.js';

export const PRIZES = [200, 100, 50];
export const NEEDED = 3; // players who have played a game, or no prizes are given
export const MIN_MOVES = 10; // half-moves before a game scores, unless it ends in mate
export const PAIR_LIMIT = 2; // games between the same two players that score
export const REST_MS = 8_000; // a breather between a player's games
export const GRACE_MS = 30 * 60_000; // the longest the end waits for games still being played
const MIN = 60_000;

export class Tournaments {
  // pair(a, b, tc, id) starts a game; ready(playerId) says whether they are here and not in one.
  constructor(store, { now = Date.now, ready = () => false, busy = () => false, pair = () => {}, changed = () => {}, over = () => {}, note = () => {} } = {}) {
    Object.assign(this, { store, db: store.db, now, ready, busy, pair, changed, over, note });
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tours (id TEXT PRIMARY KEY, starts INTEGER NOT NULL, ends INTEGER NOT NULL, tc TEXT NOT NULL, prizes TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open');
      CREATE TABLE IF NOT EXISTS tour_players (tour_id TEXT NOT NULL, player_id TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, played INTEGER NOT NULL DEFAULT 0,
        paused INTEGER NOT NULL DEFAULT 0, free_at INTEGER NOT NULL, last TEXT, prize INTEGER NOT NULL DEFAULT 0, place INTEGER, PRIMARY KEY (tour_id, player_id));
      CREATE TABLE IF NOT EXISTS tour_pairs (tour_id TEXT NOT NULL, pair TEXT NOT NULL, games INTEGER NOT NULL, PRIMARY KEY (tour_id, pair));
    `);
  }

  // The one coming or running.
  current() {
    const t = this.db.prepare("SELECT * FROM tours WHERE state='open' ORDER BY starts LIMIT 1").get();
    return t ? { ...t, prizes: JSON.parse(t.prizes) } : null;
  }

  create({ inMinutes = 0, minutes = 30, tc = '3+2', prizes = PRIZES }) {
    const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
    if (this.current()) return { error: 'There is already a tournament. Cancel it first: /tournament cancel' };
    if (!whole(inMinutes, 0, 7 * 24 * 60)) return { error: 'The start is in 0 to 10080 minutes.' };
    if (!whole(minutes, 10, 180)) return { error: 'It lasts 10 to 180 minutes.' };
    if (!Object.hasOwn(TIME_CONTROLS, tc)) return { error: `The clock is one of ${Object.keys(TIME_CONTROLS).join(', ')}.` };
    if (!Array.isArray(prizes) || !prizes.length || prizes.length > 10 || !prizes.every((n) => whole(n, 0, 10_000))) return { error: 'Give 1 to 10 prizes, each from $0 to $1,000.' };
    const starts = this.now() + inMinutes * MIN;
    this.db.prepare('INSERT INTO tours (id,starts,ends,tc,prizes) VALUES (?,?,?,?,?)').run(randomUUID(), starts, starts + minutes * MIN, tc, JSON.stringify(prizes));
    return { tour: this.current() };
  }

  cancel() {
    const t = this.current();
    if (!t) return false;
    this.db.prepare("UPDATE tours SET state='cancelled' WHERE id=?").run(t.id);
    this.changed(this.players(t.id));
    return true;
  }

  players(id) {
    return this.db.prepare('SELECT player_id FROM tour_players WHERE tour_id=?').all(id).map((r) => r.player_id);
  }

  row(id, playerId) {
    return this.db.prepare('SELECT * FROM tour_players WHERE tour_id=? AND player_id=?').get(id, playerId);
  }

  // Joining, or coming back after a pause.
  join(playerId) {
    const t = this.current();
    if (!t || this.now() >= t.ends) return 'tour_closed';
    this.db.prepare('INSERT INTO tour_players (tour_id,player_id,free_at) VALUES (?,?,?) ON CONFLICT (tour_id,player_id) DO UPDATE SET paused=0').run(t.id, playerId, this.now());
    this.changed(this.players(t.id));
  }

  // Stops the pairing. Points are kept, and a game being played goes on.
  leave(playerId) {
    const t = this.current();
    if (!t || !this.row(t.id, playerId)) return;
    this.db.prepare('UPDATE tour_players SET paused=1 WHERE tour_id=? AND player_id=?').run(t.id, playerId);
    this.changed(this.players(t.id));
  }

  tick() {
    const t = this.current();
    if (!t) return;
    const now = this.now();
    if (now < t.starts) return;
    if (now >= t.ends) {
      const playing = this.players(t.id).some((id) => this.busy(id, t.id));
      if (!playing || now >= t.ends + GRACE_MS) this.finish(t);
      return;
    }
    const waiting = this.db.prepare('SELECT player_id AS id, last FROM tour_players WHERE tour_id=? AND paused=0 AND free_at<=? ORDER BY free_at, player_id').all(t.id, now)
      .filter((p) => this.ready(p.id));
    // Longest waiting first, with someone other than their last opponent where there is a choice.
    while (waiting.length > 1) {
      const a = waiting.shift();
      const other = waiting.findIndex((b) => b.id !== a.last);
      const [b] = waiting.splice(Math.max(0, other), 1);
      this.db.prepare('UPDATE tour_players SET last=CASE player_id WHEN ? THEN ? ELSE ? END WHERE tour_id=? AND player_id IN (?,?)').run(a.id, b.id, a.id, t.id, a.id, b.id);
      this.pair(a.id, b.id, t.tc, t.id);
    }
  }

  // Inside the settling transaction.
  settled(g) {
    if (!g.tour) return;
    const t = this.current();
    if (!t || t.id !== g.tour) return;
    const { result, moves } = g.game;
    const free = this.now() + REST_MS;
    for (const id of [g.white, g.black]) this.db.prepare('UPDATE tour_players SET free_at=? WHERE tour_id=? AND player_id=?').run(free, t.id, id);
    if (result.reason === 'aborted') {
      // Whoever did not make their first move is not paired again until they say they are back.
      const idle = moves.length === 0 ? g.white : g.black;
      this.db.prepare('UPDATE tour_players SET paused=1 WHERE tour_id=? AND player_id=?').run(t.id, idle);
      this.note(idle, 'paused');
    } else if (moves.length >= MIN_MOVES || result.reason === 'checkmate') {
      const pair = [g.white, g.black].sort().join(' ');
      const before = this.db.prepare('SELECT games FROM tour_pairs WHERE tour_id=? AND pair=?').get(t.id, pair)?.games ?? 0;
      this.db.prepare('INSERT INTO tour_pairs (tour_id,pair,games) VALUES (?,?,1) ON CONFLICT (tour_id,pair) DO UPDATE SET games=games+1').run(t.id, pair);
      const counts = before < PAIR_LIMIT;
      for (const [color, id] of [['w', g.white], ['b', g.black]]) {
        const won = result.winner === color;
        const points = !counts ? 0 : won ? 2 : result.winner ? 0 : 1;
        this.db.prepare('UPDATE tour_players SET points=points+?, wins=wins+?, played=played+1 WHERE tour_id=? AND player_id=?').run(points, counts && won ? 1 : 0, t.id, id);
      }
    }
    this.changed(this.players(t.id));
  }

  // Best first: points, then wins, then fewer games.
  table(id) {
    return this.db.prepare('SELECT player_id AS id, points, wins, played, paused, prize, place FROM tour_players WHERE tour_id=? ORDER BY points DESC, wins DESC, played, rowid').all(id);
  }

  finish(t) {
    const rows = this.table(t.id);
    const enough = rows.filter((r) => r.played > 0).length >= NEEDED;
    const winners = [];
    this.store.tx(() => {
      this.db.prepare("UPDATE tours SET state='done' WHERE id=?").run(t.id);
      rows.filter((r) => r.points > 0).forEach((r, i) => {
        const room = MAX_CRYSTALS - this.store.player(r.id).crystals;
        const prize = enough ? Math.max(0, Math.min(t.prizes[i] ?? 0, Math.floor(room))) : 0;
        if (prize) this.store.addCrystals(r.id, prize);
        this.db.prepare('UPDATE tour_players SET prize=?, place=? WHERE tour_id=? AND player_id=?').run(prize, i + 1, t.id, r.id);
        if (prize) winners.push({ playerId: r.id, place: i + 1, stars: prize });
      });
    });
    this.over(winners, rows.map((r) => r.id), enough);
  }

  // What the tournament screen shows: the one coming or running, else the last one. No account ids.
  view(playerId, crown = () => false) {
    let t = this.current();
    if (!t) {
      // Only one is open at a time, so the newest row is the latest one. A cancelled one has no results to show.
      const last = this.db.prepare('SELECT * FROM tours ORDER BY rowid DESC LIMIT 1').get();
      t = last?.state === 'done' ? { ...last, prizes: JSON.parse(last.prizes) } : null;
    }
    if (!t) return { tour: null, joined: false, paused: false, players: 0, rows: [], you: null };
    const now = this.now();
    const state = t.state === 'done' ? 'done' : now < t.starts ? 'upcoming' : now < t.ends ? 'running' : 'finishing';
    const all = this.table(t.id);
    const row = (r, i) => {
      const p = this.store.player(r.id);
      return { place: r.place ?? i + 1, name: p.name, photo: p.photo, rating: p.rating, crown: crown(r.id), points: r.points, wins: r.wins, played: r.played, prize: r.prize, you: r.id === playerId };
    };
    const mine = all.findIndex((r) => r.id === playerId);
    return {
      tour: { id: t.id, state, starts: t.starts, ends: t.ends, tc: t.tc, prizes: t.prizes, need: NEEDED },
      joined: mine >= 0, paused: mine >= 0 && !!all[mine].paused, players: all.length,
      rows: all.slice(0, 20).map(row),
      you: mine < 0 ? null : row(all[mine], mine),
    };
  }

  // The owner's /tournament command.
  command(text) {
    const args = text.trim().split(/[\s,]+/).filter(Boolean);
    const help = 'To make one: /tournament start-in-minutes length-in-minutes clock [prizes]\nExample: /tournament 60 30 3+2 20 10 5\nTo stop it: /tournament cancel';
    const line = (t) => `Tournament: starts ${new Date(t.starts).toISOString().slice(0, 16).replace('T', ' ')} UTC, lasts ${(t.ends - t.starts) / MIN} minutes, ${TIME_CONTROLS[t.tc].label}. Prizes: ${t.prizes.map(usd).join(', ')} play money. ${this.players(t.id).length} joined.`;
    if (args[0] === 'cancel') return this.cancel() ? 'Cancelled. No prizes are given.' : 'There is no tournament.';
    if (!args.length) return `${this.current() ? line(this.current()) : 'No tournament planned.'}\n\n${help}`;
    const number = (v) => (/^\d+$/.test(v ?? '') ? Number(v) : NaN);
    const [start, length, tc, ...prizes] = args;
    const made = this.create({ inMinutes: number(start), minutes: number(length ?? '30'), tc: tc ?? '3+2', ...(prizes.length && { prizes: prizes.map(parseUsd) }) });
    return made.error ? `${made.error}\n\n${help}` : `${line(made.tour)}\n\nSend /send to tell your players.`;
  }
}
