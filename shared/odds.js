// Win chance for White as a whole percentage.
import { Chess } from 'chess.js';

// Same logistic curve lichess uses to turn centipawns into winning chances.
const curve = (cp) => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp))));
const clamp = (v) => Math.max(1, Math.min(99, Math.round(v)));

// `score` is from the side to move, as UCI engines report it.
export function fromScore(score, turn) {
  if (!score) return null;
  const sign = turn === 'w' ? 1 : -1;
  if (score.type === 'mate') return score.value * sign > 0 ? 99 : 1;
  return clamp(curve(score.value * sign));
}

export const fromResult = (result) => (result.winner === 'w' ? 100 : result.winner === 'b' ? 0 : 50);

// Material-only fallback for copies that have no engine (the single-file build).
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
export function fromMaterial(fen) {
  const chess = new Chess(fen);
  const score = chess.board().flat().filter(Boolean).reduce((n, p) => n + VALUE[p.type] * (p.color === 'w' ? 1 : -1), 0);
  return clamp(curve(score));
}
