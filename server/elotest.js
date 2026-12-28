// Elo tester: three short rounds against the computer, which plays stronger or weaker to match the
// player. The estimate comes from how much each of their moves gave away. It is rough: move quality
// is only loosely tied to rating, so the result is always shown with a range.
// A new player takes it once, when they first open the game, and the result is their starting Elo.
// They can skip it and start at 1200. Free: no stars, and nothing here touches games, streaks, the
// weekly list or invites.
import { Chess } from 'chess.js';
import { MultiPv } from './multipv.js';

export const ROUNDS = 3;
export const MOVES = 10; // the player's moves in a round
export const RANGE = 300;

// Quiet positions a few moves in, White to move in the first and third, Black in the second.
export const STARTS = [
  'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  'rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq - 3 4',
  'rn1qkbnr/pp2pppp/2p5/5b2/3PN3/8/PPP2PPP/R1BQKBNR w KQkq - 1 5',
];

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const eloFromLoss = (loss) => Math.round(clamp(2900 * Math.exp(-0.012 * loss), 400, 2600) / 50) * 50;

// The computer's move: a weaker one more often the lower `elo` is. moves: [{uci, cp}], best first.
export function pickMove(moves, elo, random = Math.random) {
  const spread = 4 + 300 * Math.exp(-(elo - 400) / 550); // centipawns
  const weights = moves.map((m) => Math.exp(-(moves[0].cp - m.cp) / spread));
  let at = random() * weights.reduce((a, b) => a + b, 0);
  return moves[weights.findIndex((w) => (at -= w) <= 0)] ?? moves[0];
}

export class EloTest {
  constructor(store, { analyse = null, send = () => {}, now = Date.now, random = Math.random, busy = () => false, applied = () => {} } = {}) {
    this.store = store;
    this.db = store.db;
    this.engine = analyse ? null : new MultiPv();
    this.analyse = analyse ?? ((fen) => this.engine.analyse(fen));
    this.send = send;
    this.now = now;
    this.random = random;
    this.busy = busy; // whether the player is in a real game
    this.applied = applied;
    this.tests = new Map();
    // One row once a player is done with the test: elo is null if they skipped it.
    this.db.exec('CREATE TABLE IF NOT EXISTS elo_tests (player_id TEXT PRIMARY KEY, elo INTEGER, finished INTEGER NOT NULL, applied INTEGER NOT NULL DEFAULT 0)');
  }

  // Asked once, only of new accounts, and only before their first real game.
  due(playerId) {
    if (!this.db.prepare('SELECT 1 FROM newcomers WHERE player_id=?').get(playerId)) return false;
    if (this.db.prepare('SELECT 1 FROM elo_tests WHERE player_id=?').get(playerId)) return false;
    const p = this.store.player(playerId);
    return p.wins + p.losses + p.draws === 0 && !this.busy(playerId);
  }

  result(playerId) {
    const r = this.db.prepare('SELECT elo, finished AS at, applied FROM elo_tests WHERE player_id=? AND elo IS NOT NULL').get(playerId);
    return r ? { elo: r.elo, low: r.elo - RANGE, high: r.elo + RANGE, at: r.at, applied: !!r.applied } : null;
  }

  view(playerId) {
    const t = this.tests.get(playerId);
    const test = t && {
      round: t.round + 1, rounds: ROUNDS, moves: t.made, movesPerRound: MOVES,
      fen: t.chess.fen(), color: t.color, last: t.last, thinking: t.thinking,
    };
    return { type: 'elo', offer: this.due(playerId), test: test ?? null, result: this.result(playerId) };
  }

  push(playerId) {
    this.send(playerId, this.view(playerId));
  }

  // Begins a test, or returns to the one under way.
  async start(playerId) {
    let t = this.tests.get(playerId);
    if (t) return this.push(playerId);
    if (!this.due(playerId)) return 'elo_done';
    t = { round: -1, elo: 1200, losses: [] };
    this.tests.set(playerId, t);
    return this.round(playerId, t);
  }

  async round(playerId, t) {
    t.round += 1;
    t.chess = new Chess(STARTS[t.round]);
    t.color = t.chess.turn();
    t.made = 0;
    t.last = null;
    return this.think(playerId, t, async () => {
      t.best = (await this.analyse(t.chess.fen()))[0].cp;
    });
  }

  // Runs engine work for a test, telling the player before and after. A test that was quit is left alone.
  async think(playerId, t, work) {
    t.thinking = true;
    this.push(playerId);
    try {
      await work();
    } catch (error) {
      console.error('Elo test:', error.message);
      this.tests.delete(playerId);
      this.push(playerId);
      return 'elo_unavailable';
    }
    if (this.tests.get(playerId) !== t) return;
    t.thinking = false;
    this.push(playerId);
  }

  async move(playerId, { from, to, promotion }) {
    const t = this.tests.get(playerId);
    if (!t || t.thinking || t.chess.turn() !== t.color) return;
    try {
      t.chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return 'illegal_move';
    }
    t.made += 1;
    t.last = { from, to };
    let next = false;
    const error = await this.think(playerId, t, async () => {
      // What the position is now worth to the player, seen from the computer's side.
      let after;
      let replies = [];
      if (t.chess.isCheckmate()) after = 1000;
      else if (t.chess.isDraw()) after = 0;
      else {
        replies = await this.analyse(t.chess.fen());
        after = -replies[0].cp;
      }
      if (this.tests.get(playerId) !== t) return;
      t.losses.push(clamp(clamp(t.best, -1000, 1000) - clamp(after, -1000, 1000), 0, 400));
      if (!replies.length) return void (next = true);
      const uci = pickMove(replies, t.elo, this.random).uci;
      const reply = t.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      t.last = { from: reply.from, to: reply.to };
      if (t.made >= MOVES || t.chess.isGameOver()) return void (next = true);
      t.best = (await this.analyse(t.chess.fen()))[0].cp;
    });
    if (error || !next || this.tests.get(playerId) !== t) return error;
    t.elo = eloFromLoss(t.losses.reduce((a, b) => a + b, 0) / t.losses.length);
    return t.round + 1 < ROUNDS ? this.round(playerId, t) : this.finish(playerId, t);
  }

  finish(playerId, t) {
    const counts = this.due(playerId); // false if they have played a real game since starting
    this.tests.delete(playerId);
    this.store.tx(() => {
      this.db.prepare('INSERT OR IGNORE INTO elo_tests (player_id,elo,finished,applied) VALUES (?,?,?,?)').run(playerId, t.elo, this.now(), counts ? 1 : 0);
      if (counts) this.db.prepare('UPDATE players SET rating=?, start_rating=? WHERE id=?').run(t.elo, t.elo, playerId);
    });
    if (counts) this.applied(playerId);
    this.push(playerId);
  }

  // Start at 1200 instead. There is no second chance.
  skip(playerId) {
    if (this.due(playerId)) this.db.prepare('INSERT INTO elo_tests (player_id,finished) VALUES (?,?)').run(playerId, this.now());
    this.tests.delete(playerId);
    this.push(playerId);
  }

  close() {
    this.tests.clear();
    this.engine?.close();
  }
}
