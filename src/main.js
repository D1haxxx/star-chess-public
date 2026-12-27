import '@fontsource-variable/nunito';
import './style.css';
import { Chess } from 'chess.js';
import ChevronFirst from '@phosphor-icons/core/assets/fill/caret-line-left-fill.svg?raw';
import ChevronLast from '@phosphor-icons/core/assets/fill/caret-line-right-fill.svg?raw';
import ChevronLeft from '@phosphor-icons/core/assets/fill/caret-left-fill.svg?raw';
import ChevronRight from '@phosphor-icons/core/assets/fill/caret-right-fill.svg?raw';
import Handshake from '@phosphor-icons/core/assets/fill/handshake-fill.svg?raw';
import ListOrdered from '@phosphor-icons/core/assets/fill/list-numbers-fill.svg?raw';
import Play from '@phosphor-icons/core/assets/fill/play-fill.svg?raw';
import Users from '@phosphor-icons/core/assets/fill/users-fill.svg?raw';
import Zap from '@phosphor-icons/core/assets/fill/lightning-fill.svg?raw';
import X from '@phosphor-icons/core/assets/fill/x-fill.svg?raw';
import { TIME_CONTROLS, START_CRYSTALS, createGame, applyMove, checkFlag, finish, remaining, replay, turnOf, moveCost, starsOf, settlePot, stakeOf, needStars, checkStars, checkShort, toPgn } from '../shared/game.js';
import { Board } from './board.js';
import { Net } from './net.js';
import { PIECES, SETS, preview, useSet } from './pieces.js';
import starIcon from './icons/star.svg';
import clockIcon from '@phosphor-icons/core/assets/fill/clock-counter-clockwise-fill.svg?raw';
import profileIcon from '@phosphor-icons/core/assets/fill/user-circle-fill.svg?raw';
import trophyIcon from '@phosphor-icons/core/assets/fill/trophy-fill.svg?raw';
import flagIcon from '@phosphor-icons/core/assets/fill/flag-fill.svg?raw';
import boardIcon from '@phosphor-icons/core/assets/fill/castle-turret-fill.svg?raw';
import { play } from './sound.js';
import { Engine } from './engine.js';
import { countTo, floatDelta, burst, confetti } from './fx.js';
import { fromScore, fromResult, fromMaterial } from '../shared/odds.js';
import { terms, PLAY_MONEY } from '../shared/terms.js';
import { initTelegram, initData, backButton, haptic } from './telegram.js';

const $ = (s) => document.querySelector(s);
const TOPUP = 500;
const PACKS = [[100, 'Handful', 1], [500, 'Pouch', 3], [2500, 'Chest', 5]];
const BIG = 999_999_999;
const big = (n) => (n >= BIG ? BIG.toLocaleString('en-US') : n);
const ICON = (svg) => (svg.startsWith('<svg') ? svg : `<img class="ico" alt="" src="${svg}">`);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`sc.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(`sc.${key}`, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the game still works, it just is not remembered.
  }
};

const prefs = { sound: true, tc: '5+0', name: '', pieces: 'royal', ...load('prefs', {}) };
useSet(prefs.pieces);
let step = 1; // quarter stars each half-move adds; the server's setting replaces it
let local = load('local', null) ?? { game: createGame(prefs.tc), wallet: { w: START_CRYSTALS, b: START_CRYSTALS }, started: false };
if (!local.game.moves.length) local.game.step = step;
let online = null; // last server snapshot of my game
let me = null; // server profile
let cut = 5; // percent of the pot the game keeps, set by the server
let isOwner = false;
let telegramId = null;
let ownerStats = null;
let searching = null; // time control while queued
let mode = 'local'; // 'local' | 'online' | 'review'
let review = null; // saved game being looked at
let viewPly = null; // null follows the live position
let offset = 0; // server clock minus local clock
let toast = null;
let settled = null; // online game whose result was already shown
let evalOn = false;
let evalInfo = null;
let evalFen = '';

// What the player can spend right now.
// Stars in a running pot are not spendable, though the balance only changes when the game ends.
const held = (game, color) => (game && !game.result ? starsOf(game.reserved[color]) : 0);
const online$ = () => (me?.unlimited ? BIG : me.crystals - (online ? held(online.game, online.color) : 0));
const wallet = (color) => (prefs.unlimited ? BIG : local.wallet[color] - held(local.game, color));
const shortGame = () => (mode !== 'review' && current().short) || null;
const current = () => (mode === 'online' ? online.game : mode === 'review' ? review.game : local.game);
const now = () => (mode === 'online' ? Date.now() + offset : Date.now());
const ply = () => viewPly ?? current().moves.length;
const live = () => ply() === current().moves.length;
const position = () => replay(current().moves.slice(0, ply()));

/* ---------- board ---------- */

function movable() {
  const g = current();
  if (mode === 'review' || g.result || g.short || !live()) return null;
  if (mode === 'online') return net.online && turnOf(g) === online.color ? online.color : null;
  return turnOf(g);
}

const board = new Board($('#board'), {
  canMoveFrom: (sq) => {
    const color = movable() ?? premover();
    return color != null && position().get(sq)?.color === color;
  },
  targets: (sq) => (movable() ? position() : premoveBoard())?.moves({ square: sq, verbose: true }).map((m) => m.to) ?? [],
  onMove: (from, to, opts) => (movable() ? tryMove(from, to, opts) : setPremove(from, to)),
  onSelect: () => haptic('soft'),
});
const analyst = new Engine();
const oddsEngine = new Engine();
board.onCapture = (square, code) => {
  const { x, y, size } = board.squareCentre(square);
  burst(x, y, size, code[0] === 'w' ? ['#f0e3c2', '#c9a86a', '#fff'] : ['#5a3a2e', '#2b1d18', '#5fe1ea']);
};
board.onPress = () => board.premove && setPremove();
board.onCancel = () => { board.selected = null; setPremove(); };

// Premove: queue one move during the opponent's turn in an online game.
function premover() {
  if (mode !== 'online' || online.game.result || !net.online || !live()) return null;
  return turnOf(online.game) === online.color ? null : online.color;
}

function premoveBoard() {
  if (!premover()) return null;
  const fen = position().fen().split(' ');
  fen[1] = online.color;
  fen[3] = '-';
  try {
    return new Chess(fen.join(' '), { skipValidation: true });
  } catch {
    return null;
  }
}

function setPremove(from, to) {
  board.premove = from ? { id: online.id, from, to } : null;
  board.paint();
}

function runPremove() {
  const p = board.premove;
  if (!p || !movable()) return;
  setPremove();
  if (p.id !== online.id) return;
  const legal = position().moves({ square: p.from, verbose: true }).find((m) => m.to === p.to);
  // A premoved pawn always becomes a queen.
  if (legal) tryMove(p.from, p.to, { promotion: legal.promotion ? 'q' : undefined });
}

async function tryMove(from, to, { dropped = false, promotion } = {}) {
  const chess = position();
  const piece = chess.get(from);
  if (!promotion && piece?.type === 'p' && (to[1] === '8' || to[1] === '1')) {
    promotion = await choosePromotion(piece.color);
    if (!promotion) return render();
  }
  if (!movable()) return render();
  const g = current();
  const color = turnOf(g);
  const moveNumber = g.moves.length;
  if (mode === 'local' && local.paused) {
    local.paused = false;
    g.turnStartedAt = Date.now();
  }
  if (mode === 'online') {
    // Show the move at once; the server's snapshot confirms or corrects it.
    const copy = structuredClone(g);
    if (!applyMove(copy, { from, to, promotion }, now()).ok) return render();
    if (!net.send({ type: 'move', gameId: online.id, from, to, promotion, ply: moveNumber })) return render();
    online.game = copy;
  } else {
    const res = applyMove(g, { from, to, promotion }, now());
    if (res.ok) {
      local.started = true;
      if (g.result) endLocal();
      else checkLocalStars();
    }
  }
  toast = null;
  moveFeedback();
  render({ animate: !dropped });
  if (mode === 'local' && g.result) announce();
}

// Lets the pot reach the winner before the result covers the board.
const announce = () => setTimeout(showResult, 1100);

function moveFeedback() {
  const g = current();
  const last = g.moves.at(-1);
  if (prefs.sound && last) play(/[+#]/.test(last.san) ? 'check' : last.san.includes('x') ? 'capture' : 'move');
  haptic();
}

function choosePromotion(color) {
  return new Promise((done) => {
    const m = openDialog('#modal', 'Promote to', `<div class="row promo">${['q', 'r', 'b', 'n']
      .map((t) => `<button data-p="${t}" aria-label="${{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]}"><img alt="" src="${PIECES[color + t.toUpperCase()]}"></button>`)
      .join('')}</div>`);
    let choice = null;
    m.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { choice = b.dataset.p; m.close(); }));
    m.addEventListener('close', () => done(choice), { once: true });
  });
}

/* ---------- local games ---------- */

const localActive = () => !local.game.result && local.game.moves.length > 0;

function checkLocalStars() {
  const g = local.game;
  checkStars(g, prefs.unlimited ? Infinity : local.wallet[turnOf(g)], Date.now());
  save('local', local);
}

function pauseLocal() {
  const g = local.game;
  if (mode !== 'local' || g.result) return;
  // The top-up minute waits too while pass and play is off the board.
  if (g.short?.until) {
    g.short.left = Math.max(0, g.short.until - Date.now());
    g.short.until = null;
    save('local', local);
  }
  if (g.turnStartedAt == null) return;
  g.clocks[turnOf(g)] = remaining(g, turnOf(g), Date.now());
  g.turnStartedAt = null;
  local.paused = true;
  save('local', local);
}

function resumeLocal() {
  const short = local.game.short;
  if (short && !short.until) short.until = Date.now() + short.left;
  if (local.paused && !short?.paused) local.game.turnStartedAt = Date.now();
  local.paused = false;
  save('local', local);
  mode = 'local';
  viewPly = null;
  toast = null;
  if (board.flipped) board.flip();
  render();
}

function returnOnline() {
  pauseLocal();
  mode = 'online';
  viewPly = null;
  toast = null;
  if (board.flipped !== (online.color === 'b')) board.flip();
  render();
}

function newLocal(tc) {
  if (!local.game.result && local.game.moves.length) {
    // An abandoned game releases the stars it held.
    finish(local.game, null, 'aborted', Date.now());
    endLocal();
  }
  local.game = createGame(tc, step);
  local.paused = false;
  board.topple(null);
  queueMicrotask(() => board.deal());
  local.started = false;
  save('local', local);
  mode = 'local';
  viewPly = null;
  toast = null;
  board.flipped && board.flip();
  render();
}

function endLocal() {
  const g = local.game;
  if (!g.pot) {
    const stakes = {};
    for (const c of ['w', 'b']) stakes[c] = stakeOf(g.reserved[c], local.wallet[c], prefs.unlimited);
    g.pot = settlePot(g, stakes, cut);
    if (!prefs.unlimited) for (const c of ['w', 'b']) local.wallet[c] += g.pot.delta[c];
  }
  if (g.moves.length) remember({ id: crypto.randomUUID?.() ?? String(Date.now()), white: 'White', black: 'Black', mode: 'local', game: g });
  save('local', local);
}

// Typed as a display name. Nothing in the interface mentions it.
function secret() {
  // Online, the server decides who may use it; the profile it sends back settles the switch.
  if (net.send({ type: 'unlimited', on: !me?.unlimited })) return;
  prefs.unlimited = !prefs.unlimited;
  save('prefs', prefs);
  celebrate();
}

function celebrate() {
  if (prefs.sound) play('end');
  burst(innerWidth / 2, innerHeight / 3, 90, ['#ffd75a', '#ffb224', '#fff4cf']);
  render();
}

function topup(amount = TOPUP, color = turnOf(local.game)) {
  if (mode === 'online' || (me && mode !== 'local')) {
    if (!net.send({ type: 'topup', amount })) return notify('Not connected. Try again in a moment.');
  } else {
    local.wallet[color] += amount;
    if (local.game.short) checkLocalStars();
    save('local', local);
  }
  toast = null;
  render();
}

// Demo cash out. It moves play stars into a demo wallet and records it. Nothing is paid.
function cashOut(amount) {
  if (me) return net.send({ type: 'cashout', amount }) || notify('Not connected. Try again in a moment.');
  const count = load('cashouts', []);
  const entry = { ref: `DEMO-${1001 + count.length}`, amount, at: Date.now() };
  local.wallet.w -= amount;
  save('local', local);
  save('cashouts', [entry, ...count]);
  render();
  cashedOut(entry);
}

function cashedOut(entry) {
  renderPage();
  openDialog('#modal', 'Demo cash out done', `<p class="ref">${entry.ref}</p><p>${entry.amount.toLocaleString('en-US')} play stars moved to your demo wallet.</p><p class="muted">${PLAY_MONEY} Nothing is paid out.</p>`);
}

function remember(entry) {
  const list = load('history', []).filter((h) => h.id !== entry.id);
  list.unshift({ ...entry, date: Date.now() });
  save('history', list.slice(0, 50));
}

/* ---------- online ---------- */

const net = new Net({
  hello: () => ({ token: load('token', null), name: prefs.name, initData: initData(), lastGame: online && !online.game.result ? online.id : undefined }),
  onStatus: () => {
    if (net.online && searching) net.send({ type: 'queue', tc: searching });
    render();
  },
  onMessage,
});

const ERRORS = {
  illegal: 'The server rejected that move.',
  server: 'The server hit an error.',
  flagged: 'Time ran out.',
  short: 'Top up first.',
  cashout_in_game: 'Finish your game before cashing out.',
  cashout_amount: 'Enter a whole number you have.',
  not_confirmed: 'Confirm that you are over 18 first.',
  too_many_accounts: 'Too many new accounts from this network. Try again in an hour.',
};

function onMessage(msg) {
  if (msg.type === 'welcome' || msg.type === 'profile') queueMicrotask(renderPage);
  if (msg.type === 'welcome') {
    me = msg.player;
    syncConsent(me);
    syncUnlimited();
    cut = msg.cut ?? 5;
    step = msg.step ?? 1;
    if (!local.game.moves.length) local.game.step = step;
    isOwner = !!msg.owner;
    telegramId = msg.telegramId;
    if (msg.token) save('token', msg.token);
  } else if (msg.type === 'odds') {
    if (online?.id === msg.id) (online.game.odds ??= [50])[msg.ply] = msg.value;
  } else if (msg.type === 'presence') {
    if (online?.id === msg.id) online.opponentOnline = msg.online;
  } else if (msg.type === 'profile') {
    const was = me?.unlimited;
    me = msg.player;
    syncUnlimited();
    if (!was && me.unlimited) queueMicrotask(celebrate);
  } else if (msg.type === 'owner') {
    ownerStats = msg.stats;
    queueMicrotask(renderPage);
  } else if (msg.type === 'cashed') {
    queueMicrotask(() => cashedOut(msg.entry));
  } else if (msg.type === 'queued') {
    searching = msg.tc;
  } else if (msg.type === 'cancelled') {
    searching = null;
  } else if (msg.type === 'replaced') {
    notify('Star Chess was opened in another tab. Online play continues there.');
  } else if (msg.type === 'error') {
    if (msg.code === 'need_star') {
      searching = null;
      notify('You need 1 game star to start an online match.', [['Get stars', () => showTab('stars')]]);
    } else if (ERRORS[msg.code]) notify(ERRORS[msg.code]);
  } else if (msg.type === 'game') {
    onSnapshot(msg);
  }
  render();
}

function onSnapshot(msg) {
  const before = online?.id === msg.id ? online.game : null;
  // Keep percentages already received if this snapshot was taken before them.
  before?.odds?.forEach((v, i) => v != null && i <= msg.game.moves.length && ((msg.game.odds ??= [50])[i] ??= v));
  const isNew = !before;
  offset = msg.now - Date.now();
  online = msg;
  if (isNew) {
    searching = null;
    pauseLocal();
    board.premove = null;
    mode = 'online';
    viewPly = null;
    toast = null;
    evalOn = false;
    closeDialogs();
    showTab('play');
    if (board.flipped !== (msg.color === 'b')) board.flip();
    if (prefs.sound) play('end');
    if (!msg.game.result && !msg.game.moves.length) queueMicrotask(() => versus(msg));
  } else if (msg.game.moves.length > before.moves.length && mode === 'online') {
    queueMicrotask(moveFeedback);
  }
  queueMicrotask(runPremove);
  // The mover's optimistic copy may already hold the result, so track what was announced.
  if (msg.game.result && settled !== msg.id) {
    settled = msg.id;
    board.premove = null;
    pauseLocal();
    mode = 'online';
    viewPly = null;
    if (msg.game.moves.length) remember({ id: msg.id, white: msg.players.w.name, black: msg.players.b.name, mode: 'online', color: msg.color, game: msg.game });
    queueMicrotask(announce);
  }
}

function quickPlay(tc) {
  if (tab !== 'play') showTab('play');
  if (!net.available) return notify('Online play needs the game server. This copy can only do pass and play.');
  searching = tc;
  toast = null;
  pauseLocal();
  net.connect();
  net.send({ type: 'queue', tc });
  render();
}

function cancelSearch() {
  searching = null;
  net.send({ type: 'cancel' });
  if (mode === 'local' && local.paused) return resumeLocal();
  render();
}

/* ---------- rendering ---------- */

function notify(text, actions = []) {
  toast = { text, actions };
  renderNotice();
}

const clockText = (ms) => {
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

function captured(chessMoves) {
  const taken = { w: [], b: [] };
  for (const m of chessMoves) if (m.captured) taken[m.color].push(m.captured);
  return taken;
}

function renderStrips() {
  const g = current();
  const chess = position();
  const taken = captured(chess.history({ verbose: true }));
  const material = chess.board().flat().filter(Boolean).reduce((n, p) => n + (VALUE[p.type] ?? 0) * (p.color === 'w' ? 1 : -1), 0);
  const bottom = board.flipped ? 'b' : 'w';
  for (const [id, color] of [['#strip-top', bottom === 'w' ? 'b' : 'w'], ['#strip-bottom', bottom]]) {
    let name = color === 'w' ? 'White' : 'Black';
    let extra = '';
    if (mode === 'online') {
      const p = online.players[color];
      name = p.name;
      extra = ` <span>${p.rating}${color === online.color ? ' · you' : ''}</span>`;
    } else if (mode === 'review') {
      name = color === 'w' ? review.white : review.black;
    } else {
      extra = ` <span class="spent">${ICON(starIcon)} ${big(wallet(color))}</span>`;
    }
    const lead = color === 'w' ? material : -material;
    const other = color === 'w' ? 'b' : 'w';
    const el = $(id);
    el.dataset.color = color;
    el.innerHTML = `${mode === 'online' ? face(name, online.players[color].photo) : `<div class="avatar ${color}"><img alt="" src="${PIECES[color + 'K']}"></div>`}
      <div class="who"><b><span class="nm">${esc(name)}</span>${extra}</b><div class="row2"><div class="taken">${taken[color]
        .sort((a, b) => VALUE[a] - VALUE[b])
        .map((t) => `<img alt="" src="${PIECES[other + t.toUpperCase()]}">`)
        .join('')}${lead > 0 ? `<em>+${lead}</em>` : ''}</div></div></div>
      ${mode === 'online' && color !== online.color && !g.result && online.opponentOnline === false ? '<span class="away">Disconnected</span>' : ''}
      <div class="clock" aria-label="Clock"></div>`;
  }
  renderClocks();
}

function renderClocks() {
  const g = current();
  for (const el of document.querySelectorAll('.strip')) {
    const color = el.dataset.color;
    const clock = el.querySelector('.clock');
    if (!clock) continue;
    const ms = remaining(g, color, now());
    const text = clockText(ms);
    if (clock.textContent !== text) clock.textContent = text;
    clock.classList.toggle('on', !g.result && turnOf(g) === color);
    clock.classList.toggle('low', ms < 20_000);
  }
}

function renderNotice() {
  const el = $('#notice');
  let text = '';
  let actions = [];
  let spin = false;
  let count = null;
  const short = current().result ? null : shortGame();
  if (short?.waiting) {
    text = 'Waiting for opponent';
    spin = true;
  } else if (short) {
    count = () => Math.max(0, Math.ceil(((short.until ?? now() + short.left) - now()) / 1000));
    text = mode === 'online' ? 'Out of stars. Top up or you lose' : `${short.color === 'w' ? 'White' : 'Black'} is out of stars. Top up or lose`;
    actions = [['Top up free', () => topup()]];
    if (mode === 'local' && local.paused) actions = [['Resume', resumeLocal]];
  } else if (toast) ({ text, actions } = { text: toast.text, actions: [...toast.actions, ['OK', () => { toast = null; renderNotice(); }]] });
  else if (searching) {
    text = '';
  } else if (mode !== 'online' && online && !online.game.result) {
    text = 'Your online game is still running.';
    actions = [['Return', returnOnline]];
  } else if (mode === 'local' && local.paused && !local.game.result) {
    text = 'Pass and play is paused.';
    actions = [['Resume', resumeLocal]];
  } else if (mode === 'online' && !online.game.result && !net.online) {
    spin = !net.replaced;
    text = net.replaced ? 'This game is open in another tab.' : 'Reconnecting… your clock keeps running.';
  } else if (mode === 'online' && !online.game.result && online.game.drawOffer) {
    if (online.game.drawOffer === online.color) text = 'Draw offer sent.';
    else {
      text = 'Your opponent offers a draw.';
      actions = [['Accept', () => net.send({ type: 'draw', gameId: online.id, accept: true })], ['Decline', () => net.send({ type: 'draw', gameId: online.id, accept: false })]];
    }
  } else if (mode === 'online' && !online.game.result && online.game.moves.length < 2) {
    text = turnOf(online.game) === online.color ? 'Make your first move (30 seconds).' : 'Waiting for the first move…';
  } else if (!live()) {
    text = `Viewing move ${ply()} of ${current().moves.length}`;
    actions = [['Back to latest', () => go(current().moves.length)]];
  }
  el.hidden = !text || (!toast && tab !== 'play');
  // The top-up minute takes the win chance plaque's place, so it never covers Resign or Draw.
  const inflow = Boolean(short) && tab === 'play';
  if (inflow !== el.classList.contains('inflow')) {
    el.classList.toggle('inflow', inflow);
    document.body.classList.toggle('short', inflow);
    if (inflow) $('#market').before(el);
    else document.body.append(el);
  }
  renderOverlay();
  const key = `${text} ${actions.map((a) => a[0])} ${spin}`;
  if (el.dataset.key === key) {
    if (count) el.querySelector('em').textContent = `0:${String(count()).padStart(2, '0')}`.replace('0:60', '1:00');
    return;
  }
  el.dataset.key = key;
  el.innerHTML = `<span>${esc(text)}${count ? ` <em>${count() > 59 ? '1:00' : `0:${String(count()).padStart(2, '0')}`}</em>` : ''}</span>`;
  for (const [label, fn] of actions) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = fn;
    el.append(b);
  }
}

function resultText() {
  const { winner, reason } = current().result;
  if (reason === 'aborted') return 'Game aborted.';
  if (reason === 'out of stars') return `${winner === 'w' ? 'White' : 'Black'} wins: ${winner === 'w' ? 'Black' : 'White'} ran out of stars.`;
  return winner ? `${winner === 'w' ? 'White' : 'Black'} wins by ${reason}.` : `Draw: ${reason}.`;
}

function button(label, icon, fn, { cls = '', disabled = false } = {}) {
  const b = document.createElement('button');
  b.className = cls;
  b.disabled = disabled;
  b.innerHTML = `${ICON(icon)}<span>${label}</span>`;
  b.title = label;
  b.onclick = fn;
  return b;
}

let controlsKey = '';
function renderControls() {
  const g = current();
  const playing = !g.result && (mode === 'online' || (mode === 'local' && g.moves.length > 0));
  const key = `${mode} ${playing} ${g.moves.length >= 2} ${prefs.tc} ${searching} ${net.available}`;
  if (key === controlsKey) return;
  controlsKey = key;
  const game = (cls) => [
    button(g.moves.length < 2 ? 'Abort' : 'Resign', flagIcon, resign, { cls: `danger ${cls}` }),
    button('Draw', Handshake, offerDraw, { cls: `tint ${cls}`, disabled: g.moves.length < 2 }),
  ];
  const tools = [['Moves', ListOrdered, showMoves]];
  $('#controls').replaceChildren(
    ...(playing ? game('wide') : [button('Play', Play, showPlay, { cls: 'primary wide' })]),
    ...tools.map(([label, icon, fn]) => button(label, icon, fn, { cls: 'icon' })),
  );

  const side = $('#side-actions');
  const row = (...children) => {
    const div = document.createElement('div');
    div.className = 'row';
    div.append(...children);
    return div;
  };
  if (playing) return side.replaceChildren(row(...game('')));
  const seg = row(...Object.entries(TIME_CONTROLS).map(([k, t]) => {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.setAttribute('aria-pressed', String(k === prefs.tc));
    b.onclick = () => { prefs.tc = k; save('prefs', prefs); renderControls(); };
    return b;
  }));
  seg.classList.add('seg');
  side.replaceChildren(
    seg,
    button('Quick Play', Zap, () => quickPlay(prefs.tc), { cls: 'primary big', disabled: !net.available || Boolean(searching) }),
    row(button('Pass and play', Users, startLocal), button('More', Play, showPlay)),
  );
}

function startLocal() {
  const begin = () => {
    if (searching) { searching = null; net.send({ type: 'cancel' }); }
    newLocal(prefs.tc);
  };
  if (localActive()) confirmDialog('Start a new game?', 'The current pass and play game will be abandoned.', 'New game', begin);
  else begin();
}

/* ---------- win chance ---------- */

const pending = new WeakMap(); // game -> plies being evaluated
let shownPct = null;
let shownGame = '';
let shownPly = -1;

// The server supplies online percentages. Local and review games are worked out here.
function fillOdds(g) {
  g.odds ??= [50];
  if (mode === 'online') return;
  let busy = pending.get(g);
  if (!busy) pending.set(g, (busy = new Set()));
  const chess = replay([]);
  g.moves.forEach((move, i) => {
    chess.move(move);
    const n = i + 1;
    if (g.odds[n] != null || busy.has(n)) return;
    const fen = chess.fen();
    if (!net.available) return (g.odds[n] = fromMaterial(fen));
    if (chess.isGameOver()) return (g.odds[n] = chess.isCheckmate() ? (chess.turn() === 'w' ? 0 : 100) : 50);
    busy.add(n);
    oddsEngine.search(fen, { depth: 12 }).then((info) => {
      busy.delete(n);
      g.odds[n] = fromScore(info, fen.split(' ')[1]) ?? fromMaterial(fen);
      if (mode === 'local') save('local', local);
      if (current() === g) renderOdds();
    });
  });
}

function series(g) {
  const out = [50];
  for (let i = 1; i <= g.moves.length; i++) out[i] = g.odds?.[i] ?? out[i - 1];
  if (g.result && g.result.reason !== 'aborted') out[g.moves.length] = fromResult(g.result);
  return out;
}

function renderOdds() {
  const g = current();
  fillOdds(g);
  const values = series(g);
  const at = ply();
  // The plaque speaks for you. In pass and play and replays it speaks for White.
  const side = mode === 'online' ? online.color : 'w';
  const share = (i) => (side === 'w' ? values[i] : 100 - values[i]);
  const pct = share(at);
  const names = mode === 'online' ? [online.players.w.name, online.players.b.name] : mode === 'review' ? [review.white, review.black] : ['White', 'Black'];
  $('#label-me').textContent = mode === 'online' ? 'Your win chance' : `${names[0]} win chance`;
  $('#name-them').textContent = names[side === 'w' ? 1 : 0];
  $('#after').textContent = at ? `after ${Math.ceil(at / 2)}${at % 2 ? '.' : '\u2026'} ${g.moves[at - 1].san}` : 'before the first move';
  countTo($('#pct-me'), pct, { suffix: '%' });
  countTo($('#pct-them'), 100 - pct, { suffix: '%' });
  const change = at ? pct - share(at - 1) : 0;
  const trend = $('#trend');
  trend.textContent = change ? `${change > 0 ? '\u25b2' : '\u25bc'} ${Math.abs(change)}` : '';
  trend.className = `trend ${change > 0 ? 'up' : 'down'}`;
  const id = `${mode} ${mode === 'online' ? online.id : mode === 'review' ? review.id : ''}`;
  if (shownGame === id && shownPly === at && Math.abs(pct - shownPct) >= 3) floatDelta($('#pct-me'), pct - shownPct);
  [shownPct, shownGame, shownPly] = [pct, id, at];
  slide(pct);
  renderRecord();
}

// The split springs to its new place with a glint on the seam, and a strip shows what just changed hands.
let barPct = 50;
function slide(pct) {
  const from = barPct;
  barPct = pct;
  $('#fill').style.width = `${pct}%`;
  $('#glint').style.left = `${pct}%`;
  if (from === pct || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ghost = $('#ghost');
  ghost.style.left = `${Math.min(from, pct)}%`;
  ghost.style.width = `${Math.abs(pct - from)}%`;
  ghost.className = pct > from ? 'up' : 'down';
  ghost.animate([{ opacity: 0.95 }, { opacity: 0.8, offset: 0.45 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
  $('#glint').animate([{ opacity: 0, scale: '.4 .6' }, { opacity: 1, scale: '1.6 1.25', offset: 0.3 }, { opacity: 0, scale: '.6 1' }], { duration: 800, easing: 'ease-out' });
  if (Math.abs(pct - from) >= 12) {
    // A big swing gets a jolt and a bigger number.
    $('.rail').animate([0, -5, 4, -3, 2, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 380, delay: 120 });
    $('#pct-me').animate([{ scale: '1' }, { scale: '1.14', offset: 0.35 }, { scale: '1' }], { duration: 520, easing: 'ease-out' });
  }
}

// Share of all finished online games that you won. Aborted games do not count.
function renderRecord() {
  const played = me ? me.wins + me.losses + me.draws : 0;
  const html = played
    ? `${ICON(trophyIcon)} Win <b>${Math.round((me.wins / played) * 100)}%</b> <span>${me.wins} of ${played} games</span>`
    : `${ICON(trophyIcon)} Win <b>\u2014</b> <span>no finished games yet</span>`;
  const el = $('#record');
  if (el.dataset.html !== html) el.innerHTML = el.dataset.html = html;
}

/* ---------- board overlay ---------- */

let overlayKey = '';
function renderOverlay() {
  const el = $('#overlay');
  if (versusUntil > Date.now()) return;
  const key = searching ? `search ${searching} ${net.online}` : '';
  if (key === overlayKey) return;
  overlayKey = key;
  el.hidden = !key;
  el.className = 'overlay';
  if (!key) return el.replaceChildren();
  el.innerHTML = `<div class="radar"></div><b>${net.online ? 'Looking for an opponent' : 'Connecting to the game server…'}</b>
    <span>${net.online ? `Rated ${me.rating - 100}–${me.rating + 100} · ${TIME_CONTROLS[searching].label}` : ''}</span><button>Cancel</button>`;
  el.querySelector('button').onclick = cancelSearch;
}

let versusUntil = 0;
let versusTimer;
function versus({ players }) {
  const el = $('#overlay');
  versusUntil = Date.now() + 1500;
  overlayKey = 'versus';
  el.hidden = false;
  el.className = 'overlay vs';
  el.innerHTML = `<div class="p w">${esc(players.w.name)} · ${players.w.rating}</div><div class="x">VS</div><div class="p b">${esc(players.b.name)} · ${players.b.rating}</div>`;
  board.deal();
  clearTimeout(versusTimer);
  versusTimer = setTimeout(() => { versusUntil = 0; renderOverlay(); }, 1550);
}

function render({ animate = true } = {}) {
  const chess = position();
  const g = current();
  const map = {};
  for (const p of chess.board().flat()) if (p) map[p.square] = p.color + p.type.toUpperCase();
  const last = g.moves[ply() - 1] ?? null;
  const check = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  updateEval(chess);
  const best = evalOn && evalInfo?.best;
  board.set(map, { last, check, animate, arrow: best ? { from: best.slice(0, 2), to: best.slice(2, 4) } : null });
  renderStrips();
  renderPot();
  renderRibbon();
  renderOdds();
  const mated = g.result?.reason === 'checkmate' && live() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  board.topple(mated);
  renderNotice();
  renderControls();
  renderWallet();
  // Phones hide the tabs during a live game so nothing crowds the board.
  document.body.classList.toggle('playing', !g.result && g.moves.length > 0 && mode !== 'review');
  $('#ribbon').classList.toggle('none', !g.moves.length);
  renderTabs();
  renderMoves($('#side-moves'));
  if ($('#sheet').open && $('#sheet [data-moves]')) renderMoves($('#sheet [data-moves]'));
  $('#conn').textContent = net.available ? (net.online ? 'Online' : 'Offline') : 'Local only';
  $('#conn').style.color = net.online ? 'var(--green)' : '';
}

/* ---------- the shared pot ---------- */

let potSeen = { key: null, moves: 0, over: false };

// Little stars travel between a player's side and the pot.
function flyStars(from, to, count) {
  if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!a.width || !b.width) return;
  for (let i = 0; i < count; i++) {
    const star = document.createElement('img');
    star.src = starIcon;
    star.alt = '';
    star.className = 'flying';
    document.body.append(star);
    const x = a.x + a.width / 2 - 10 + (Math.random() - 0.5) * 24;
    const y = a.y + a.height / 2 - 10 + (Math.random() - 0.5) * 16;
    const endX = b.x + b.width / 2 - 10;
    const endY = b.y + b.height / 2 - 10;
    star.animate([
      { transform: `translate(${x}px, ${y}px) scale(.5)`, opacity: 0 },
      { transform: `translate(${x}px, ${y - 14}px) scale(1.2)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${endX}px, ${endY}px) scale(.8)`, opacity: 1 },
    ], { duration: 650, delay: i * 70, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'backwards' }).onfinish = () => {
      star.remove();
      to.animate([{ scale: '1' }, { scale: '1.09', offset: 0.4 }, { scale: '1' }], { duration: 220 });
    };
  }
}

const sideOf = (color) => document.querySelector(`.strip[data-color="${color}"] > :first-child`);

// One pot for both players, in the top bar for as long as a game is on the board.
function renderPot() {
  const g = current();
  const key = mode === 'online' ? online.id : mode === 'local' ? local.game : null;
  const show = tab === 'play' && key != null && (mode === 'online' || g.moves.length > 0);
  const el = $('#pot');
  el.hidden = !show;
  document.body.classList.toggle('has-pot', show);
  // The server's final figures arrive with its snapshot; hold the running total until then.
  if (!show || (g.result && !(mode === 'online' ? online.pot : g.pot))) return;
  if (!el.firstChild) el.innerHTML = `${ICON(starIcon)}<span>Pot</span><b></b>`;
  const number = el.lastChild;
  const won = g.result && g.result.reason !== 'aborted';
  const total = g.result ? (mode === 'online' ? online.pot : g.pot)?.pot ?? 0 : starsOf(g.reserved.w + g.reserved.b);
  const same = potSeen.key === key;
  if (!same) delete number.dataset.value;
  if (same && g.moves.length === potSeen.moves + 1) flyStars(sideOf(potSeen.moves % 2 ? 'b' : 'w'), el, Math.min(7, 2 + Math.floor(g.moves.length / 6)));
  if (same && g.result && !potSeen.over && total) {
    // The pot goes to the winner; a draw sends each side its share back.
    for (const color of g.result.winner ? [g.result.winner] : ['w', 'b']) if (won) flyStars(el, sideOf(color), 9);
  }
  el.classList.toggle('paid', Boolean(won));
  countTo(number, total);
  potSeen = { key, moves: g.moves.length, over: Boolean(g.result) };
}

function renderRibbon() {
  const el = $('#ribbon');
  const at = ply();
  el.replaceChildren();
  current().moves.forEach((move, i) => {
    if (i % 2 === 0) el.insertAdjacentHTML('beforeend', `<span>${i / 2 + 1}.</span>`);
    const b = document.createElement('button');
    b.textContent = move.san;
    b.classList.toggle('on', at === i + 1);
    b.onclick = () => go(i + 1);
    el.append(b);
  });
  const on = el.querySelector('.on');
  if (on) el.scrollLeft = on.offsetLeft - el.clientWidth + on.offsetWidth + 24;
}

function renderWallet() {
  // The online balance, except while a pass and play game is on the board.
  const value = me && (mode === 'online' || !localActive()) ? online$() : wallet(turnOf(local.game));
  const el = $('#wallet');
  if (!el.firstChild) el.innerHTML = `${ICON(starIcon)}<span></span>`;
  const number = el.lastChild;
  if (number.dataset.value !== undefined && Number(number.dataset.value) !== value) {
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }
  el.classList.toggle('huge', value >= BIG);
  countTo(number, value);
}

/* ---------- moves, review, analysis ---------- */

function go(n) {
  const total = current().moves.length;
  const target = Math.max(0, Math.min(total, n));
  viewPly = target === total ? null : target;
  board.selected = null;
  render();
}

const analysable = () => net.available && (mode !== 'online' || Boolean(online.game.result));

function updateEval(chess) {
  if (!evalOn || !analysable()) {
    evalInfo = null;
    evalFen = '';
    return;
  }
  const fen = chess.fen();
  if (fen === evalFen) return;
  evalFen = fen;
  evalInfo = null;
  if (chess.isGameOver()) return;
  const show = (info) => {
    if (fen !== evalFen) return;
    const changed = info?.best !== evalInfo?.best;
    evalInfo = info ?? { failed: true };
    if (changed) board.drawArrow(info ? { from: info.best.slice(0, 2), to: info.best.slice(2, 4) } : null);
    document.querySelectorAll('.eval').forEach((el) => (el.textContent = evalText()));
  };
  analyst.search(fen, { depth: 15, progress: show, replace: true }).then((info) => fen === evalFen && !evalInfo && show(info));
}

function evalText() {
  if (!evalOn) return '';
  if (!evalInfo) return position().isGameOver() ? 'Game over in this position.' : 'Thinking…';
  if (evalInfo.failed) return 'The engine could not start.';
  const sign = position().turn() === 'w' ? 1 : -1;
  const v = evalInfo.value * sign;
  const score = evalInfo.type === 'mate' ? `Mate in ${Math.abs(v)} for ${v > 0 ? 'White' : 'Black'}` : `${v >= 0 ? '+' : ''}${(v / 100).toFixed(2)}`;
  return `${score} · depth ${evalInfo.depth}`;
}

function renderMoves(el) {
  const g = current();
  const at = ply();
  el.innerHTML = `<div class="stepper"></div><div class="moves"></div>`;
  const stepper = el.firstChild;
  for (const [label, icon, n] of [['First', ChevronFirst, 0], ['Back', ChevronLeft, at - 1], ['Forward', ChevronRight, at + 1], ['Latest', ChevronLast, g.moves.length]]) {
    const b = button('', icon, () => go(n));
    b.setAttribute('aria-label', label);
    stepper.append(b);
  }
  const list = el.lastChild;
  g.moves.forEach((m, i) => {
    if (i % 2 === 0) list.insertAdjacentHTML('beforeend', `<span>${i / 2 + 1}.</span>`);
    const b = document.createElement('button');
    b.textContent = m.san;
    b.classList.toggle('on', at === i + 1);
    b.onclick = () => go(i + 1);
    list.append(b);
  });
  if (!g.moves.length) list.innerHTML = '<span></span><span>No moves yet.</span>';
  if (at === g.moves.length) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight }));
  if (net.available) {
    const b = document.createElement('button');
    b.className = 'analyse';
    b.textContent = evalOn ? 'Stop analysis' : 'Analyze with Stockfish';
    b.disabled = !analysable();
    b.onclick = () => { evalOn = !evalOn; render(); };
    el.append(b);
    el.insertAdjacentHTML('beforeend', `<p class="eval">${esc(analysable() ? evalText() : 'Analysis unlocks when the online game ends.')}</p>`);
  }
}

/* ---------- tabs and pages ---------- */

let tab = 'play';
const TABS = { play: ['Play', boardIcon], history: ['History', clockIcon], stars: ['Stars', starIcon], profile: ['Profile', profileIcon] };

function renderTabs() {
  const el = $('#tabs');
  if (!el.firstChild) {
    for (const [key, [label]] of Object.entries(TABS)) {
      const b = document.createElement('button');
      b.dataset.tab = key;
      b.innerHTML = `${ICON(TABS[key][1])}<span>${label}</span>`;
      b.onclick = () => showTab(key);
      el.append(b);
    }
  }
  for (const b of el.children) {
    b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
  }
}

function showTab(name) {
  tab = name;
  closeDialogs();
  $('main').hidden = name !== 'play';
  $('#page').hidden = name === 'play';
  $('#page').scrollTop = 0;
  renderTabs();
  renderPot();
  if (name === 'profile' && isOwner) net.send({ type: 'owner' });
  renderPage();
  backButton(name !== 'play');
}

function renderPage() {
  if (tab === 'stars' && document.activeElement?.matches('[data-amount]')) return;
  if (tab === 'history') historyPage($('#page'));
  if (tab === 'stars') starsPage($('#page'));
  if (tab === 'profile') profilePage($('#page'));
}

function historyPage(el) {
  const list = load('history', []);
  el.innerHTML = `<h2>History</h2>${list.length ? `<div class="history">${list.map((h, i) => {
    const r = h.game.result;
    const score = r.reason === 'aborted' ? 'Aborted' : r.winner === 'w' ? '1 – 0' : r.winner === 'b' ? '0 – 1' : '½ – ½';
    return `<button data-i="${i}"><img alt="" src="${PIECES[r.winner === 'b' ? 'bK' : 'wK']}">
      <span class="grow"><b>${esc(h.white)} vs ${esc(h.black)}</b><span class="muted">${TIME_CONTROLS[h.game.tc].label} · ${Math.ceil(h.game.moves.length / 2)} moves · ${new Date(h.date).toLocaleDateString()}</span></span>
      <strong>${score}</strong></button>`;
  }).join('')}</div>` : `<div class="card empty">${ICON(clockIcon)}<p>Finished games appear here.</p></div>`}`;
  el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
    if (online && !online.game.result) return notify('Finish your online game first.');
    review = list[b.dataset.i];
    pauseLocal();
    mode = 'review';
    viewPly = null;
    toast = null;
    showTab('play');
    render();
  }));
}

// Telegram photo when the player shares one, otherwise their initial.
const face = (name, photo) => `<span class="face"><b>${esc([...(name || 'P')][0].toUpperCase())}</b>${photo ? `<img alt="" referrerpolicy="no-referrer" src="${esc(photo)}" onerror="this.remove()">` : ''}</span>`;

function ratingChart(values) {
  if (values.length < 2) return '<span class="muted">Your rating line starts after two online games.</span>';
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 300).toFixed(1)},${(64 - ((v - lo) / span) * 56).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 300 72" preserveAspectRatio="none" role="img" aria-label="Rating over your last ${values.length} games"><polygon points="0,72 ${pts} 300,72"/><polyline points="${pts}"/></svg>`;
}

function ownerCard() {
  if (!isOwner) return '';
  const s = ownerStats;
  return `<div class="card"><b>Owner (only you see this)</b>${s
    ? `<div class="line"><span>Games with a cut</span><b>${s.matches}</b></div><div class="line"><span>Simulated ${cut}% cut</span><b>${ICON(starIcon)} ${s.fees}</b></div>`
    : '<span class="muted">Loading…</span>'}
    <span class="muted">${PLAY_MONEY} This is not income.</span></div>`;
}

const pile = (count) => `<span class="pile n${count}">${`<img alt="" src="${starIcon}">`.repeat(count)}</span>`;

// What can be cashed out: the real balance, even with the hidden command on.
const account = () => (me ? me.crystals - (online ? held(online.game, online.color) : 0) : wallet('w'));

function starsPage(el) {
  const rows = [
    ...(me ? [['Online', online$()]] : []),
    ['Pass and play, White', wallet('w')],
    ['Pass and play, Black', wallet('b')],
  ];
  const playing = mode === 'online' ? online.game : local.game;
  const busy = !playing.result && playing.moves.length > 0;
  const pot = busy ? starsOf(playing.reserved.w + playing.reserved.b) : 0;
  const most = Math.max(0, Math.floor(account()));
  const history = me ? me.cashouts ?? [] : load('cashouts', []);
  const total = me ? me.cashed ?? 0 : history.reduce((n, h) => n + h.amount, 0);
  const playingOnline = online && !online.game.result;
  const blocked = me ? playingOnline : localActive();
  const typed = el.querySelector('[data-amount]')?.value ?? '';
  el.innerHTML = `<h2>Stars</h2>
    <p class="school">${PLAY_MONEY}</p>
    <div class="card hero"><img alt="" src="${starIcon}"><strong>${big(me ? online$() : wallet('w'))}</strong><span>${me ? 'your online play stars' : 'White’s play stars'}</span></div>
    <div class="card">${rows.map(([k, v]) => `<div class="line"><span>${k}</span><b>${ICON(starIcon)} ${big(v)}</b></div>`).join('')}<div class="line"><span>In the pot now</span><b>${ICON(starIcon)} ${pot}</b></div></div>
    <h3>Top up (demo, free)</h3>
    <div class="packs">${PACKS.map(([amount, name, count]) => `<button data-pack="${amount}">${pile(count)}
      <strong>${amount.toLocaleString('en-US')}</strong><span class="muted">${name}</span><em>Free</em></button>`).join('')}</div>
    <h3>Cash out (demo)</h3>
    <div class="card cash">
      <label class="field"><span>Whole play stars, up to ${most.toLocaleString('en-US')}</span><input type="text" inputmode="numeric" maxlength="9" data-amount value="${esc(typed)}" ${blocked ? 'disabled' : ''}></label>
      <button class="primary" data-cashout ${blocked || !most ? 'disabled' : ''}>Cash out</button>
      <span class="muted">${blocked ? 'Finish your game before cashing out.' : 'Moves play stars to your demo wallet. Nothing is paid out.'}</span></div>
    <div class="card"><div class="line"><span>Demo wallet</span><b>${ICON(starIcon)} ${total.toLocaleString('en-US')}</b></div>${history.length
      ? history.map((h) => `<div class="line entry"><span><b>${esc(h.ref)}</b><span class="muted">${new Date(h.at).toLocaleDateString()} · Demo, nothing paid</span></span><b>${h.amount.toLocaleString('en-US')}</b></div>`).join('')
      : '<span class="muted">Your demo cash outs appear here.</span>'}</div>
    <p class="muted">Each half-move adds ${starsOf(step)} stars more than the one before. The winner takes the pot, less ${cut}% in whole stars.</p>`;
  el.querySelector('[data-cashout]').onclick = () => {
    const input = el.querySelector('[data-amount]');
    const amount = Number(input.value.trim());
    if (!Number.isInteger(amount) || amount < 1 || amount > most) return notify('Enter a whole number you have.');
    confirmDialog('Demo cash out?', `${amount.toLocaleString('en-US')} play stars move to your demo wallet. This is a school project: nothing is paid out.`, 'Cash out', () => {
      input.value = '';
      cashOut(amount);
    });
  };
  el.querySelectorAll('[data-pack]').forEach((b) => (b.onclick = () => {
    const amount = Number(b.dataset.pack);
    burstAt(b.querySelector('.pile'));
    if (me) {
      if (!net.send({ type: 'topup', amount })) return notify('Not connected. Try again in a moment.');
    } else {
      local.wallet.w += amount;
      local.wallet.b += amount;
      if (local.game.short) checkLocalStars();
      save('local', local);
      render();
      starsPage(el);
    }
  }));
}

function burstAt(node) {
  const box = node.getBoundingClientRect();
  burst(box.x + box.width / 2, box.y + box.height / 2, box.width, ['#ffd75a', '#ffb224', '#fff4cf']);
}

function profilePage(el) {
  if (el.contains(document.activeElement) && document.activeElement.matches('input[type="text"]')) return;
  const { wins = 0, losses = 0, draws = 0 } = me ?? {};
  const played = wins + losses + draws;
  const deg = (n) => (played ? (n / played) * 360 : 0);
  const ring = played
    ? `conic-gradient(var(--win) 0 ${deg(wins)}deg, var(--draw) 0 ${deg(wins + draws)}deg, var(--loss) 0)`
    : '#00000055';
  // Only finished online games count; pass and play has one person on both sides.
  const form = load('history', [])
    .filter((h) => h.mode === 'online' && h.color && h.game.result.reason !== 'aborted')
    .slice(0, 10)
    .reverse()
    .map((h) => (!h.game.result.winner ? ['d', 'D', 'Draw'] : h.game.result.winner === h.color ? ['w', 'W', 'Won'] : ['l', 'L', 'Lost']));
  const who = me?.name ?? (prefs.name || 'Player');
  el.innerHTML = `<h2>Profile</h2>
    <div class="card"><div class="pf-who">${face(who, me?.photo)}<span><strong>${esc(who)}</strong><span class="muted">${me ? (telegramId ? `Telegram ID ${telegramId}` : 'Guest') : 'Offline player'}</span></span></div>
      <div class="kpis"><div><span>Rating</span><strong>${me?.rating ?? '—'}</strong></div><div><span>Games</span><strong>${played}</strong></div><div><span>Play stars</span><strong>${me ? (me.unlimited ? '∞' : online$()) : wallet('w')}</strong></div></div>
      ${ratingChart(me?.history ?? [])}</div>
    <div class="card record-card">
      <div class="ring" style="background:${ring}"><div><strong>${played ? `${Math.round((wins / played) * 100)}%` : '—'}</strong><span>Win</span></div></div>
      <dl><div class="w"><dt>Won</dt><dd>${wins}</dd></div><div class="l"><dt>Lost</dt><dd>${losses}</dd></div><div class="d"><dt>Drawn</dt><dd>${draws}</dd></div></dl>
    </div>
    <div class="card"><span>Last games</span>${form.length
      ? `<div class="form">${form.map(([k, letter, word]) => `<i class="${k}" title="${word}">${letter}</i>`).join('')}</div>`
      : '<span class="muted">Finish an online game to start your record.</span>'}</div>
    ${ownerCard()}
    <div class="card"><label class="field"><span>Display name</span><input type="text" maxlength="20" data-name value="${esc(me?.name ?? prefs.name)}"></label></div>
    <div class="card"><span>Pieces</span><div class="sets">${Object.entries(SETS).map(([key, label]) => `<button data-set="${key}" aria-pressed="${key === prefs.pieces}"><span><img alt="" src="${preview(key, 'wK')}"><img alt="" src="${preview(key, 'bN')}"></span>${label}</button>`).join('')}</div></div>
    <div class="card"><label class="check"><span>Sound</span><input type="checkbox" data-sound ${prefs.sound ? 'checked' : ''}></label></div>`;
  el.querySelector('[data-name]').onchange = (e) => {
    if (e.target.value.trim().toLowerCase() === '/unlimited') {
      e.target.value = me?.name ?? prefs.name;
      return secret();
    }
    prefs.name = e.target.value.trim();
    save('prefs', prefs);
    if (prefs.name) net.send({ type: 'name', name: prefs.name });
  };
  el.querySelector('[data-sound]').onchange = (e) => { prefs.sound = e.target.checked; save('prefs', prefs); };
  el.querySelectorAll('[data-set]').forEach((b) => (b.onclick = () => {
    prefs.pieces = b.dataset.set;
    save('prefs', prefs);
    useSet(prefs.pieces);
    board.restyle();
    profilePage(el);
    renderTabs();
    render();
  }));
}

/* ---------- dialogs ---------- */

function openDialog(selector, title, body) {
  const d = $(selector);
  if (d.open) d.close();
  d.innerHTML = `<div class="dialog-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${ICON(X)}</button></div><div class="dialog-body">${body}</div>`;
  d.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  backButton(true);
  return d;
}

function closeDialogs() {
  for (const d of document.querySelectorAll('dialog[open]:not(#gate)')) d.close();
}

for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.addEventListener('close', () => backButton(Boolean($('dialog[open]'))));
}

function confirmDialog(title, text, label, fn) {
  const d = openDialog('#modal', title, `<p>${esc(text)}</p><div class="row"><button data-no>Cancel</button><button class="primary" data-yes>${esc(label)}</button></div>`);
  d.querySelector('[data-no]').onclick = () => d.close();
  d.querySelector('[data-yes]').onclick = () => { d.close(); fn(); };
}

// 18+ and terms, asked once. The server keeps its own record per account.
function ageGate(declined = false) {
  let gate = $('#gate');
  if (load('rules2', false)) return gate?.remove();
  if (!gate) {
    gate = document.createElement('dialog');
    gate.id = 'gate';
    gate.className = 'modal';
    gate.addEventListener('cancel', (e) => e.preventDefault());
    // Escape pressed twice can still close it: open it again until answered.
    gate.addEventListener('close', () => setTimeout(() => gate.isConnected && !load('rules2', false) && !gate.open && gate.showModal()));
    document.body.append(gate);
  }
  gate.innerHTML = declined
    ? `<h2>18 and over only</h2><p>Star Chess is for adults, so you can’t play.</p><button data-back>Go back</button>`
    : `<h2>Before you play</h2><ul class="terms">${terms({ cut, step: starsOf(step) }).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <button class="primary big" data-yes>I’m over 18 and I accept</button><button data-no>Decline</button>`;
  gate.querySelector('[data-yes]')?.addEventListener('click', () => {
    save('rules2', true);
    net.send({ type: 'consent', adult: true });
    gate.remove();
  });
  gate.querySelector('[data-no]')?.addEventListener('click', () => ageGate(true));
  gate.querySelector('[data-back]')?.addEventListener('click', () => ageGate());
  if (!gate.open) gate.showModal();
}

// Keeps this device and the server's record in step.
function syncUnlimited() {
  prefs.unlimited = !!me.unlimited;
  save('prefs', prefs);
}

function syncConsent(player) {
  if (player.adult) {
    save('rules2', true);
    $('#gate')?.remove();
  } else if (load('rules2', false)) net.send({ type: 'consent', adult: true });
}

function showPlay() {
  if (tab !== 'play') showTab('play');
  const d = openDialog('#sheet', 'New game', `
    <div class="row seg">${Object.entries(TIME_CONTROLS).map(([k, t]) => `<button data-tc="${k}" aria-pressed="${k === prefs.tc}">${t.label}</button>`).join('')}</div>
    <button class="primary big" data-quick ${net.available ? '' : 'disabled'}>Quick Play online</button>
    <p class="muted">Every move adds to the pot and the winner takes it, less ${cut}%. You can lose your play stars.</p>
    <p class="school">${PLAY_MONEY}</p>
    <p class="muted">${net.available ? `Pairs you with a live player within 100 rating points${me ? ` of ${me.rating}` : ''}.` : 'Online play needs the game server. See the README.'}</p>
    ${online && !online.game.result ? '<button class="primary" data-return>Return to your online game</button>' : ''}
    ${localActive() && (mode !== 'local' || local.paused) ? '<button data-resume>Resume pass and play</button>' : ''}
    <button data-local>New pass and play game</button>
    <button data-history>${ICON(clockIcon)} Past games</button>`);
  d.querySelectorAll('[data-tc]').forEach((b) => (b.onclick = () => {
    prefs.tc = b.dataset.tc;
    save('prefs', prefs);
    d.querySelectorAll('[data-tc]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  d.querySelector('[data-quick]').onclick = () => { d.close(); quickPlay(prefs.tc); };
  d.querySelector('[data-resume]')?.addEventListener('click', () => { d.close(); resumeLocal(); });
  d.querySelector('[data-return]')?.addEventListener('click', () => { d.close(); returnOnline(); });
  d.querySelector('[data-local]').onclick = () => {
    d.close();
    startLocal();
  };
  d.querySelector('[data-history]').onclick = () => { d.close(); showTab('history'); };
}

function showMoves() {
  if (matchMedia('(min-width: 900px)').matches) return $('#side-moves button')?.focus();
  const d = openDialog('#sheet', 'Moves', '<div data-moves class="dialog-body" style="padding:0"></div>');
  d.style.background = '';
  renderMoves(d.querySelector('[data-moves]'));
}

function showResult() {
  const g = current();
  if (!g.result) return;
  if (prefs.sound) play('end');
  const change = mode === 'online' ? online.ratingChange?.[online.color] : null;
  const rating = change != null ? online.players[online.color].rating + change : null;
  const pot = mode === 'online' ? online.pot : g.pot;
  const side = mode === 'online' ? online.color : g.result.winner;
  const gain = side ? pot?.delta[side] ?? 0 : 0;
  const stats = [
    ...(g.result.reason === 'aborted' ? [] : [[pot?.pot ?? 0, 'pot'], [pot?.cut ?? 0, `${cut}% cut`]]),
    ...(side && g.result.reason !== 'aborted' ? [[Math.abs(gain), gain < 0 ? 'you lost' : mode === 'online' ? 'you gained' : `${side === 'w' ? 'White' : 'Black'} gained`]] : []),
    [Math.ceil(g.moves.length / 2), 'moves'],
    ...(rating != null ? [[rating, `rating ${change >= 0 ? '+' : ''}${change}`]] : []),
  ];
  const d = openDialog('#modal', resultText(), `<div class="stats">${stats.map(([v, label]) => `<div><strong data-n="${v}">0</strong><span>${label}</span></div>`).join('')}</div>
    <p class="muted">Play stars only. School project.</p><div class="row"><button data-review>Review</button><button class="primary" data-again>New game</button></div>`);
  d.querySelectorAll('[data-n]').forEach((el) => {
    el.dataset.value = el.dataset.n > 100 ? el.dataset.n - 40 : 0;
    countTo(el, Number(el.dataset.n), { ms: 900 });
  });
  const won = g.result.winner && (mode !== 'online' || g.result.winner === online.color);
  if (won) confetti();
  d.querySelector('[data-review]').onclick = () => { d.close(); showMoves(); };
  d.querySelector('[data-again]').onclick = () => { d.close(); showPlay(); };
  render();
}

function resign() {
  const g = current();
  const abort = g.moves.length < 2;
  const loser = mode === 'online' ? online.color : turnOf(g);
  confirmDialog(abort ? 'Abort game?' : 'Resign?', abort ? 'No result is recorded.' : `${loser === 'w' ? 'White' : 'Black'} resigns and loses the game.`, abort ? 'Abort' : 'Resign', () => {
    if (mode === 'online') return net.send({ type: 'resign', gameId: online.id });
    if (g.result) return;
    finish(g, abort ? null : loser === 'w' ? 'b' : 'w', abort ? 'aborted' : 'resignation', Date.now());
    endLocal();
    render();
    announce();
  });
}

function offerDraw() {
  if (mode === 'online') return net.send({ type: 'draw', gameId: online.id, accept: true });
  confirmDialog('Agree to a draw?', 'Both players accept a draw.', 'Draw', () => {
    finish(local.game, null, 'agreement', Date.now());
    endLocal();
    render();
    announce();
  });
}

/* ---------- start ---------- */

$('#btn-play-top').onclick = showPlay;
$('#wallet').onclick = () => showTab('stars');
addEventListener('keydown', (e) => {
  if (e.target !== document.body) return;
  if (e.key === 'ArrowLeft') go(ply() - 1);
  if (e.key === 'ArrowRight') go(ply() + 1);
});

let warned = '';
function lowTimeWarning() {
  if (mode === 'review' || (mode === 'online' && !online)) return;
  const g = current();
  if (g.result || g.turnStartedAt == null) return;
  const color = mode === 'online' ? online.color : turnOf(g);
  const key = `${mode} ${online?.id} ${color} ${g.tc}`;
  const left = remaining(g, color, now());
  if (turnOf(g) === color && left < 10_000 && warned !== key) {
    warned = key;
    if (prefs.sound) play('check');
    haptic('heavy');
  }
}

setInterval(() => {
  renderClocks();
  lowTimeWarning();
  if (shortGame()) renderNotice();
  // The server decides online timeouts; local ones are decided here.
  if (mode === 'local' && (checkFlag(local.game, Date.now()) || checkShort(local.game, Date.now()))) {
    endLocal();
    render();
    announce();
  }
}, 100);

render();
board.deal();
ageGate();
initTelegram(() => ($('dialog[open]') ? closeDialogs() : showTab('play'))).then(() => net.connect());
