// Elo test: offered once, to a new player, right after the rules. Three short rounds against the
// computer give the Elo they start at. Free, no stars, and it can be skipped.
// The server plays and judges; this draws the page and sends the player's moves.
import { Chess } from 'chess.js';
import { Board } from './board.js';
import { scene, backdrop } from './scene.js';

let app = null; // { net, notify, show, leave, changed, accepted, busy }
let state = null; // the last elo message
let chess = null; // the position of the test under way
let board = null;
let wrap = null;
let sent = false; // a move is on its way to the server
let finished = false; // the test ended while the player was on this page

export const initElo = (ctx) => { app = ctx; };

const test = () => state?.test ?? null;
const mine = () => { const t = test(); return Boolean(t && !t.thinking && !sent && app.net.online && chess.turn() === t.color); };

function makeBoard() {
  wrap = document.createElement('div');
  wrap.className = 'board-wrap elo-board';
  const el = wrap.appendChild(document.createElement('div'));
  el.className = 'board';
  el.setAttribute('aria-label', 'Test chess board');
  board = new Board(el, {
    canMoveFrom: (sq) => mine() && chess.get(sq)?.color === test().color,
    targets: (sq) => (mine() ? chess.moves({ square: sq, verbose: true }).map((m) => m.to) : []),
    onMove: (from, to) => {
      chess.move({ from, to, promotion: 'q' });
      sent = true;
      app.net.send({ type: 'elo_move', from, to, promotion: 'q' });
      draw({ from, to });
    },
  });
}

function draw(last) {
  const position = {};
  for (const row of chess.board()) for (const p of row) if (p) position[p.square] = p.color + p.type.toUpperCase();
  if (board.flipped !== (test().color === 'b')) board.flip();
  const king = chess.inCheck() ? Object.keys(position).find((sq) => position[sq] === `${chess.turn()}K`) : null;
  board.set(position, { last, check: king });
}

// Opens the test for a player who still has to take it, once the rules are accepted.
export function offerElo() {
  if (!state || state.off || !(state.offer || state.test) || !app.accepted() || app.busy()) return;
  app.show();
}

export function eloPage(el) {
  if (!state) {
    el.innerHTML = '<h2>Elo test</h2><div class="skeleton"></div>';
    return;
  }
  const t = test();
  if (!t) return finished && state.result ? resultPage(el) : startPage(el);
  if (!board) makeBoard();
  if (!el.querySelector('.elo-board')) {
    el.innerHTML = '<h2>Elo test</h2><div class="card elo-head"><b data-elo-round></b><span class="muted" data-elo-count></span></div><div data-elo-slot></div><p class="elo-say" role="status" data-elo-say></p><button class="elo-skip" data-elo-skip>Skip</button>';
    el.querySelector('[data-elo-slot]').replaceWith(wrap);
    el.querySelector('[data-elo-skip]').onclick = skip;
  }
  el.querySelector('[data-elo-round]').textContent = `Round ${t.round} of ${t.rounds}`;
  el.querySelector('[data-elo-count]').textContent = `${t.moves} of ${t.movesPerRound} moves`;
  el.querySelector('[data-elo-say]').textContent = t.thinking || sent ? 'The computer is thinking…' : `Your move. You are ${t.color === 'w' ? 'White' : 'Black'}.`;
  draw(t.last);
}

function skip() {
  app.net.send({ type: 'elo_skip' });
  state = { ...state, offer: false, test: null };
  app.leave();
}

function startPage(el) {
  el.innerHTML = `<h2>Find your level</h2>
    <div class="card hero elo-hero">${backdrop('cups')}${scene('clock')}</div>
    <div class="card elo-how"><p>3 short games against the computer, 10 moves each.</p><p class="muted">It sets the Elo you start at. Free, no money.</p>
      <button class="primary big" data-start>Start the test</button></div>
    <button class="elo-skip" data-elo-skip>Skip</button>`;
  el.querySelector('[data-start]').onclick = () => app.net.send({ type: 'elo_start' });
  el.querySelector('[data-elo-skip]').onclick = skip;
}

function resultPage(el) {
  el.innerHTML = `<h2>Done</h2>
    <div class="card hero elo-hero">${backdrop('cups')}${scene('trophy')}</div>
    <div class="card elo-result"><span class="muted">You start at</span><b>${state.result.elo}</b><span class="muted">Elo. Your games move it from here.</span></div>
    <button class="primary big" data-go-play>Play</button>`;
  el.querySelector('[data-go-play]').onclick = () => { finished = false; app.leave(); };
}

export const askElo = () => app.net.send({ type: 'elo' });

// True when the message was one of these.
export function onElo(msg) {
  if (msg.type === 'welcome') {
    queueMicrotask(askElo);
    return false;
  }
  if (msg.type === 'elo') {
    finished ||= Boolean(state?.test && !msg.test && msg.result);
    state = msg;
    sent = false;
    chess = msg.test ? new Chess(msg.test.fen) : null;
    app.changed();
    offerElo();
    return true;
  }
  if (msg.type === 'error' && msg.code === 'elo_unavailable') {
    app.notify('The test is not available right now.');
    app.leave();
  } else if (msg.type === 'error' && msg.code === 'elo_limit') app.leave();
  else if (msg.type === 'error' && msg.code === 'illegal_move' && sent) askElo();
  else return false;
  return true;
}
