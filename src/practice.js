// Clearly labelled, free computer practice. No game balances or ratings are changed.
import { Chess } from 'chess.js';
import { Board } from './board.js';
import { Engine } from './engine.js';
import { botRating } from '../shared/bot-rating.js';
import { TIME_CONTROLS } from '../shared/game.js';
import './practice.css';

const engine = new Engine();
let rating = 1200;
let chess = new Chess();
let board = null;
let thinking = false;
let round = 0;
let last = null;
let page = null;
let control = '5+0';
let clocks = { w: 300000, b: 300000 };
let stamp = 0;
let flagged = null;
const clockLabel = (ms) => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, '0')}`;

function updateClock() {
  const now = performance.now();
  if (!flagged && !chess.isGameOver()) {
    const side = chess.turn();
    clocks[side] = Math.max(0, clocks[side] - (now - stamp));
    if (!clocks[side]) flagged = side;
  }
  stamp = now;
  for (const side of ['w', 'b']) {
    const label = page?.querySelector(`[data-practice-clock="${side}"]`);
    if (label) label.textContent = clockLabel(clocks[side]);
  }
}
setInterval(() => {
  if (!page?.querySelector('.practice-board') || page.hidden) { stamp = performance.now(); return; }
  const before = flagged;
  updateClock();
  if (!before && flagged) paint();
}, 200);

function paint() {
  if (!board || !page?.isConnected || !page.querySelector('.practice-board')) return;
  const position = {};
  for (const row of chess.board()) for (const p of row) if (p) position[p.square] = p.color + p.type.toUpperCase();
  const king = chess.inCheck() ? Object.keys(position).find((sq) => position[sq] === `${chess.turn()}K`) : null;
  board.set(position, { last, check: king });
  const status = page.querySelector('[data-practice-status]');
  status.textContent = flagged ? (flagged === 'w' ? 'Computer wins on time.' : 'You win on time.')
    : chess.isCheckmate() ? (chess.turn() === 'w' ? 'Computer wins by checkmate.' : 'You win by checkmate.')
    : chess.isDraw() ? 'Game drawn.' : thinking ? 'Computer is thinking…' : 'Your move · White';
}

async function reply() {
  const id = round;
  thinking = true;
  paint();
  const legal = chess.moves({ verbose: true });
  // Stockfish's Elo limiter starts at 1320. Below it, mix legal moves with shallow searches.
  const search = rating >= 1400 || Math.random() < 0.05 + (rating - 100) / 1800;
  const result = search ? await engine.search(chess.fen(), {
    depth: rating >= 1400 ? 14 : 4 + Math.floor(rating / 200), elo: rating, replace: true,
  }) : null;
  if (id !== round) return;
  updateClock();
  if (flagged) { thinking = false; paint(); return; }
  const uci = result?.best;
  const move = legal.find((m) => m.from + m.to + (m.promotion ?? '') === uci) ?? legal[Math.floor(Math.random() * legal.length)];
  if (move) { chess.move(move); last = { from: move.from, to: move.to }; }
  thinking = false;
  paint();
}

function reset() {
  round++;
  chess = new Chess();
  thinking = false;
  last = null;
  clocks = { w: TIME_CONTROLS[control].base, b: TIME_CONTROLS[control].base };
  flagged = null;
  stamp = performance.now();
  paint();
}

export function preparePractice(tc) {
  control = Object.hasOwn(TIME_CONTROLS, tc) ? tc : '5+0';
  reset();
}

export function practicePage(el, playerRating) {
  const target = botRating(playerRating);
  if (rating !== target) { rating = target; reset(); }
  page = el;
  stamp = performance.now();
  el.innerHTML = `<h2>Play the computer</h2>
    <p class="muted">Practice for free. No pot, rating changes or rewards.</p>
    <div class="card practice-level"><b>Computer · ${rating} Elo</b><span class="muted">Matched in 100 Elo steps. More than 10 Elo above a step moves you up. Bot ratings are approximate.</span></div>
    <div class="practice-clocks"><span>Computer <b data-practice-clock="b"></b></span><span>You <b data-practice-clock="w"></b></span></div>
    <div class="board-wrap practice-board"><div class="board" aria-label="Practice chess board"></div></div>
    <p class="practice-status" role="status" data-practice-status></p>
    <button class="primary" data-practice-reset>New practice game</button>`;
  board = new Board(el.querySelector('.board'), {
    canMoveFrom: (sq) => !flagged && !thinking && !chess.isGameOver() && chess.turn() === 'w' && chess.get(sq)?.color === 'w',
    targets: (sq) => !flagged && !thinking && chess.turn() === 'w' ? chess.moves({ square: sq, verbose: true }).map((m) => m.to) : [],
    onMove: (from, to) => {
      updateClock();
      if (flagged) return paint();
      try { chess.move({ from, to, promotion: 'q' }); } catch { return; }
      last = { from, to };
      paint();
      if (!chess.isGameOver()) void reply();
    },
  });
  el.querySelector('[data-practice-reset]').onclick = reset;
  updateClock();
  paint();
}
