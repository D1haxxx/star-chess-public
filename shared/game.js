// Game rules shared by the server (authoritative) and local pass-and-play.
import { Chess } from 'chess.js';
import { MIN_STAKE, MAX_STAKE } from './money.js';

export const TIME_CONTROLS = {
  '1+0': { base: 60_000, inc: 0, label: '1 min' },
  '3+0': { base: 180_000, inc: 0, label: '3 min' },
  '3+2': { base: 180_000, inc: 2_000, label: '3 min +2s' },
  '5+0': { base: 300_000, inc: 0, label: '5 min' },
  '10+0': { base: 600_000, inc: 0, label: '10 min' },
};

export const START_CRYSTALS = 100;

// Amounts are in units of 10 play cents (see money.js), and `stars` in messages and code means those units.
// `step` is how much more each half-move holds than the one before, in quarter units.
// What the creator of an open game may choose each half-move to add: $0.01 to $5, in whole cents.
export const STEPS = [0.4, 2, 10, 20, 40, 80, 200]; // the buttons: 1c, 5c, 25c, 50c, $1, $2, $5
export const stepOf = (units) => (typeof units === 'number' && units >= MIN_STAKE && units <= MAX_STAKE && Math.round(units * 10) / 10 === units ? units * 4 : null);

export function createGame(tc = '5+0', step = 2) {
  if (!Object.hasOwn(TIME_CONTROLS, tc)) tc = '5+0';
  const { base } = TIME_CONTROLS[tc];
  return { tc, moves: [], clocks: { w: base, b: base }, turnStartedAt: null, result: null, drawOffer: null, step, flat: true, reserved: { w: 0, b: 0 } };
}

export function replay(moves) {
  const chess = new Chess();
  for (const m of moves) chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  return chess;
}

export const turnOf = (game) => (game.moves.length % 2 ? 'b' : 'w');
// Inside a game, stars are counted in quarter stars (a step of 0.10 stars is 0.4 of them).
// Each half-move adds `step` more to the pot than the one before.
export const moveCost = (game) => (game.flat ? 1 : game.moves.length + 1) * (game.step ?? 1);
export const cents = (stars) => Math.round(stars * 100) / 100; // balances never drift past two decimals
export const starsOf = (quarters) => cents(quarters / 4);

export function remaining(game, color, now) {
  const running = !game.result && game.turnStartedAt != null && turnOf(game) === color;
  return Math.max(0, game.clocks[color] - (running ? now - game.turnStartedAt : 0));
}

export function finish(game, winner, reason, now) {
  if (game.result) return game;
  const color = turnOf(game);
  game.clocks[color] = remaining(game, color, now);
  game.turnStartedAt = null;
  game.drawOffer = null;
  game.short = null;
  game.result = { winner, reason };
  return game;
}

// Can `color` still deliver mate by some sequence of legal moves? Used when the opponent flags.
function canMate(chess, color) {
  const pieces = chess.board().flat().filter(Boolean);
  const own = pieces.filter((p) => p.color === color && p.type !== 'k');
  if (!own.length) return false;
  if (own.length === 1 && (own[0].type === 'n' || own[0].type === 'b')) {
    return pieces.some((p) => p.color !== color && p.type !== 'k' && p.type !== 'q');
  }
  return true;
}

export function checkFlag(game, now) {
  if (game.result || game.turnStartedAt == null) return false;
  const color = turnOf(game);
  if (remaining(game, color, now) > 0) return false;
  const other = color === 'w' ? 'b' : 'w';
  finish(game, canMate(replay(game.moves), other) ? other : null, 'timeout', now);
  return true;
}

export function applyMove(game, { from, to, promotion }, now) {
  if (game.result) return { ok: false, error: 'game_over' };
  if (checkFlag(game, now)) return { ok: false, error: 'flagged' };
  if (game.short) return { ok: false, error: 'short' };
  const chess = replay(game.moves);
  let move;
  try {
    move = chess.move({ from, to, promotion });
  } catch {
    return { ok: false, error: 'illegal' };
  }
  const color = move.color;
  const cost = moveCost(game);
  const { inc } = TIME_CONTROLS[game.tc];
  if (game.turnStartedAt != null) game.clocks[color] = remaining(game, color, now) + inc;
  game.moves.push({ from: move.from, to: move.to, promotion: move.promotion, san: move.san });
  game.reserved[color] += cost;
  // Clocks start once both sides have made their first move.
  game.turnStartedAt = game.moves.length >= 2 ? now : null;
  if (game.drawOffer && game.drawOffer !== color) game.drawOffer = null;

  if (chess.isCheckmate()) finish(game, color, 'checkmate', now);
  else if (chess.isStalemate()) finish(game, null, 'stalemate', now);
  else if (chess.isInsufficientMaterial()) finish(game, null, 'insufficient material', now);
  else if (chess.isThreefoldRepetition()) finish(game, null, 'threefold repetition', now);
  else if (chess.isDrawByFiftyMoves()) finish(game, null, 'fifty-move rule', now);
  return { ok: true, move, cost };
}

export function toPgn(game, white = 'White', black = 'Black') {
  const chess = replay(game.moves);
  const r = game.result;
  const score = !r ? '*' : r.winner === 'w' ? '1-0' : r.winner === 'b' ? '0-1' : r.reason === 'aborted' ? '*' : '1/2-1/2';
  chess.setHeader('Event', 'Chessbuck');
  chess.setHeader('White', white);
  chess.setHeader('Black', black);
  chess.setHeader('Result', score);
  return chess.pgn();
}

// The game's share: the percentage, to the nearest cent, and at least `minimum` when there is a winner.
export const cutOf = (quarters, percent) => (quarters > 0 && percent > 0 ? Math.round((quarters * percent) / 40) / 10 : 0); // whole cents

// Who gets what when a game ends. `stakes` are each side's quarter stars in the pot.
// The winner takes the pot less the cut, a draw returns each stake less its percentage, an aborted game returns everything.
// The demo cash out keeps a fee, to the nearest cent like the game's cut. Play money only.
export const cashOf = (amount, percent) => {
  const fee = Math.round((amount * percent) / 10) / 10;
  return { amount, fee, net: cents(amount - fee) };
};

export function settlePot(game, stakes, percent, minimum = 0) {
  const delta = { w: 0, b: 0 };
  const pot = starsOf(stakes.w + stakes.b);
  const r = game.result;
  if (!r || r.reason === 'aborted') return { pot, cut: 0, delta };
  if (r.winner) {
    const loser = r.winner === 'w' ? 'b' : 'w';
    const lost = starsOf(stakes[loser]);
    // Capped by the loser's stake, so winning never costs the winner stars.
    const cut = percent > 0 ? Math.min(Math.max(minimum, cutOf(stakes.w + stakes.b, percent)), lost) : 0;
    delta[loser] = -lost || 0;
    delta[r.winner] = cents(lost - cut);
    return { pot, cut, delta };
  }
  let cut = 0;
  for (const color of ['w', 'b']) {
    const own = cutOf(stakes[color], percent);
    delta[color] = -own || 0;
    cut = cents(cut + own);
  }
  return { pot, cut, delta };
}

// What a player can lose: never more than they have. Unlimited players put in the full amount.
export const stakeOf = (quarters, balance, unlimited) => (unlimited ? quarters : Math.min(quarters, Math.max(0, balance * 4)));

// A player who cannot cover their next move has up to a minute to top up.
// Their game clock keeps running, so running short never buys thinking time.
export const SHORT_MS = 60_000;
export const needStars = (game, balance) => Math.max(0, cents(starsOf(game.reserved[turnOf(game)] + moveCost(game)) - balance));

export function checkStars(game, balance, now) {
  if (game.result) return;
  const short = needStars(game, balance) > 0;
  if (short && !game.short) game.short = { color: turnOf(game), until: now + SHORT_MS };
  else if (!short) game.short = null;
}

export function checkShort(game, now) {
  if (game.result || !game.short?.until || now < game.short.until) return false;
  finish(game, game.short.color === 'w' ? 'b' : 'w', 'out of stars', now);
  return true;
}
