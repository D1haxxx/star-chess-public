// Clearly labelled, free computer practice. No game balances or ratings are changed.
import { Chess } from 'chess.js';
import { Board } from './board.js';
import { Engine } from './engine.js';
import './practice.css';

const engine = new Engine();
const levels = { Easy: 9, Medium: 14, Hard: 19 };
let level = 'Medium';
let chess = new Chess();
let board = null;
let thinking = false;
let round = 0;
let last = null;
let page = null;

function paint() {
  if (!board || !page?.isConnected) return;
  const position = {};
  for (const row of chess.board()) for (const p of row) if (p) position[p.square] = p.color + p.type.toUpperCase();
  const king = chess.inCheck() ? Object.keys(position).find((sq) => position[sq] === `${chess.turn()}K`) : null;
  board.set(position, { last, check: king });
  const status = page.querySelector('[data-practice-status]');
  status.textContent = chess.isCheckmate() ? (chess.turn() === 'w' ? 'Computer wins by checkmate.' : 'You win by checkmate.')
    : chess.isDraw() ? 'Game drawn.' : thinking ? 'Computer is thinking…' : 'Your move · White';
}

async function reply() {
  const id = round;
  thinking = true;
  paint();
  const result = await engine.search(chess.fen(), { depth: levels[level], replace: true });
  if (id !== round) return;
  const legal = chess.moves({ verbose: true });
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
  paint();
}

export function practicePage(el) {
  page = el;
  el.innerHTML = `<h2>Play the computer</h2>
    <p class="muted">Practice for free. No pot, rating changes or rewards.</p>
    <div class="card practice-level"><b>Difficulty</b><div class="seg">${Object.keys(levels).map((name) =>
      `<button data-level="${name}" aria-pressed="${name === level}">${name}</button>`).join('')}</div></div>
    <div class="board-wrap practice-board"><div class="board" aria-label="Practice chess board"></div></div>
    <p class="practice-status" role="status" data-practice-status></p>
    <button class="primary" data-practice-reset>New practice game</button>`;
  board = new Board(el.querySelector('.board'), {
    canMoveFrom: (sq) => !thinking && !chess.isGameOver() && chess.turn() === 'w' && chess.get(sq)?.color === 'w',
    targets: (sq) => !thinking && chess.turn() === 'w' ? chess.moves({ square: sq, verbose: true }).map((m) => m.to) : [],
    onMove: (from, to) => {
      try { chess.move({ from, to, promotion: 'q' }); } catch { return; }
      last = { from, to };
      paint();
      if (!chess.isGameOver()) void reply();
    },
  });
  el.querySelectorAll('[data-level]').forEach((b) => b.onclick = () => {
    level = b.dataset.level;
    el.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (thinking) { reset(); }
  });
  el.querySelector('[data-practice-reset]').onclick = reset;
  paint();
}
