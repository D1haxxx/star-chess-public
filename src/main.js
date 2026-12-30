import { shareFor } from './winbar.js';
import { moment, thaw } from './moments.js';
import { fxMove } from './movefx.js';
import '@fontsource-variable/rubik';
import './style.css';
import { Chess } from 'chess.js';
import { clockIcon, movesIcon, playIcon, pawnsIcon, quickIcon, closeIcon, firstIcon, prevIcon, nextIcon, lastIcon } from './icons.js';
import { TIME_CONTROLS, STEPS, stepOf, cents, START_CRYSTALS, createGame, applyMove, checkFlag, finish, remaining, replay, turnOf, moveCost, starsOf, settlePot, stakeOf, needStars, checkStars, checkShort, toPgn, cashOf } from '../shared/game.js';
import { Board } from './board.js';
import { Net } from './net.js';
import { PIECES } from './pieces.js';
import starIcon from './art/star.webp';
import pileArt from './art/pile.webp';
import sackArt from './art/sack.webp';
import chestArt from './art/chest.webp';
import giftArt from './art/gift.webp';
import verifiedCheck from './art/verified-check.svg';
import ticketArt from './art/ticket.webp';
import { scene, backdrop, wind } from './scene.js';
import crownArt from './art/crown.webp';
import medalArt from './art/medal.webp';
import trophyArt from './art/trophy.webp';
import dayArt from './art/sday.webp';
import streakArt from './art/swin.webp';
import playArt from './art/tplay.webp';
import gamesArt from './art/tgames.webp';
import starsArt from './art/tstars.webp';
import meArt from './art/tme.webp';
import offerArt from './art/idraw.webp';
import clockArt from './art/clock.webp';
import resignArt from './art/iflagp.webp';
import { openGift } from './xmas.js';
import { Engine } from './engine.js';
import { countTo, floatDelta, burst } from './fx.js';
import { usd, unitsOf, parseUsd, MIN_STAKE, MAX_STAKE } from '../shared/money.js';
import { promoInk } from '../shared/promo-ink.js';
import promoPaper from '../server/banners/promo-paper.png';
import { fromScore, fromResult, fromMaterial } from '../shared/odds.js';
import { terms, PLAY_MONEY } from '../shared/terms.js';
import { PLACEMENT_GAMES, RANKS, standing, isPlacing, gamesPlayed, rankName } from '../shared/rank.js';
import { initSocial, onSocial, myInvite, createFriend, friendPage, topPage, invitePage, socialCards, homeDoors, openPage, refreshDoors, askRematch, crownMark, ownerSocialCards, wireOwnerSocial, ownerAutoCard, wireOwnerAuto, lookAtLink } from './social.js';
import { initTour, onTour, tourCard, tourPage, tourKey, askTour, ownerTourCard, wireOwnerTour, toursOn } from './tour.js';
import { initOwnerTest, onOwnerTest, askOwnerTest, ownerPage, ownerTab, wireOwnerTest } from './ownertest.js'; // ownertest
import { initElo, onElo, eloPage, offerElo } from './elotest.js';
import { practicePage } from './practice.js';
import { initTelegram, initData, backButton, haptic, shareToChat } from './telegram.js';
import './dollars.css';
import { punch, mateCamera, slam, flyCoins, rise, payday, initTouch } from './motion.js';
import './motion.css';
import './lobby.css';
import { chance } from './market.js';

const $ = (s) => document.querySelector(s);
// Quick Play and Pass and play are switched off: you create a game or join one. true brings them back.
const SOLO = false;
const RANK_ART = import.meta.glob('./art/rank-*.webp', { eager: true, query: '?url', import: 'default' });
const titleArt = { Grandmaster: 'King', 'International Master': 'Queen', 'FIDE Master': 'Rook', 'Candidate Master': 'Bishop' };
const rankArt = (name) => RANK_ART[`./art/rank-${String(titleArt[name] ?? name).toLowerCase()}.webp`] ?? RANK_ART['./art/rank-pawn.webp'];
const TOPUP = 500;
const MAX_STARS = 100_000;
const PACKS = [[100, 'Pile', pileArt], [500, 'Sack', sackArt], [1000, 'Chest', chestArt]];
const MAXED = `You can hold at most ${usd(MAX_STARS)} of play money.`;
// What a top up may still add to a balance.
const room = (balance, amount) => Math.max(0, Math.min(amount, MAX_STARS - balance));
const BIG = 999_999_999;
const big = (n) => Math.min(n, BIG).toLocaleString('en-US'); // a count
const money = (n) => (n >= BIG ? '\u221e' : usd(n)); // an amount of play money
const gain$ = (n) => `${n > 0 ? '+' : ''}${usd(n)}`;
const many = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;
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

const prefs = { tc: '5+0', name: '', ...load('prefs', {}) };
let step = 1; // quarter stars each half-move adds; the server's setting replaces it
let local = load('local', null) ?? { game: createGame(prefs.tc), wallet: { w: START_CRYSTALS, b: START_CRYSTALS }, started: false };
if (!local.game.moves.length) local.game.step = step;
let online = null; // last server snapshot of my game
let me = null; // server profile
let cut = 5; // percent of the pot the game keeps, set by the server
let minCut = 0.5; // and at least this much from a game with a winner
let giftsOn = false; // the server says whether gifts and checks are switched on
let isOwner = false;
let dollarsTab = false; // ownertest: the owner's bottom button opens the dollars page, the stars chip the usual one
let telegramId = null;
let ownerStats = null;
let welcomeState = null;
let ownerPromos = [];
let ownerGifts = null;
let ownerActivity = null;
let ownerSummary = null;
const giftForm = { stars: '0.50', other: '', people: '100', hours: '24', confirm: false }; // kept while the page redraws
let promo = null; // the code waiting for the next top up
let searching = null; // time control while queued
let hosting = null; // stars per move of your open game while it waits
let lobby = []; // open games anyone can join
let listed = false; // the server has sent that list at least once
let mode = 'local'; // 'local' | 'online' | 'review'
let review = null; // saved game being looked at
let viewPly = null; // null follows the live position
let offset = 0; // server clock minus local clock
let toast = null;
let settled = null; // online game whose result was already shown
let evalOn = false;
let evalInfo = null;
let evalFen = '';
let table = false; // the board is on screen; otherwise the Play tab shows the home screen

// What the player can spend right now.
// Stars in a running pot are not spendable, though the balance only changes when the game ends.
const held = (game, color) => (game && !game.result ? starsOf(game.reserved[color]) : 0);
const online$ = () => (me?.unlimited ? BIG : cents(me.crystals - (online ? held(online.game, online.color) : 0)));
const wallet = (color) => (prefs.unlimited ? BIG : cents(local.wallet[color] - held(local.game, color)));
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
  setTimeout(() => burst(x, y, size, code[0] === 'w' ? ['#fff0c6', '#f6b566', '#ffffff'] : ['#8a3a17', '#e8913f', '#ffd23a']), 170);
  punch(code[1] === 'Q' ? 1.8 : 1.2);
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
const announce = () => setTimeout(showResult, current().result?.reason === 'checkmate' ? 2100 : 1100);

function moveFeedback() {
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

const localActive = () => SOLO && !local.game.result && local.game.moves.length > 0;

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

// The clock stops whenever the app is put away. If it was killed without warning,
// the next start counts only up to the last moment it was seen running.
function putAway() {
  if (mode !== 'local') return;
  pauseLocal();
  render();
}
addEventListener('pagehide', putAway);
document.addEventListener('visibilitychange', () => document.hidden && putAway());

function pauseAfterRestart() {
  const g = local.game;
  if (g.result) return;
  const seen = load('seen', Date.now());
  if (g.short?.until) {
    g.short.left = Math.max(0, g.short.until - seen);
    g.short.until = null;
    local.paused = true;
  }
  if (g.turnStartedAt != null) {
    g.clocks[turnOf(g)] = remaining(g, turnOf(g), Math.max(seen, g.turnStartedAt));
    g.turnStartedAt = null;
    local.paused = true;
  }
}

function resumeLocal() {
  const short = local.game.short;
  if (short && !short.until) short.until = Date.now() + short.left;
  if (local.paused) local.game.turnStartedAt = Date.now();
  local.paused = false;
  save('local', local);
  mode = 'local';
  viewPly = null;
  toast = null;
  if (board.flipped) board.flip();
  showTab('play', true);
  render();
}

function returnOnline() {
  pauseLocal();
  mode = 'online';
  viewPly = null;
  toast = null;
  if (board.flipped !== (online.color === 'b')) board.flip();
  showTab('play', true);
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
  showTab('play', true);
  render();
}

function endLocal() {
  const g = local.game;
  if (!g.pot) {
    const stakes = {};
    for (const c of ['w', 'b']) stakes[c] = stakeOf(g.reserved[c], local.wallet[c], prefs.unlimited);
    g.pot = settlePot(g, stakes, cut, minCut);
    if (!prefs.unlimited) for (const c of ['w', 'b']) local.wallet[c] = cents(local.wallet[c] + g.pot.delta[c]);
  }
  if (g.moves.length) remember({ id: crypto.randomUUID?.() ?? String(Date.now()), white: 'White', black: 'Black', mode: 'local', game: g });
  save('local', local);
}

// Typed as a display name. Nothing in the interface mentions it.
function secret() {
  // Online, the server decides who may use it; the profile it sends back settles the switch.
  if (net.send({ type: 'unlimited', on: !me?.unlimited }) || net.blocked) return;
  prefs.unlimited = !prefs.unlimited;
  save('prefs', prefs);
  celebrate();
}

function celebrate() {
  burst(innerWidth / 2, innerHeight / 3, 90, ['#ffd75a', '#ffb224', '#fff4cf']);
  render();
}

let topped = null;
const toppedUp = (amount) => moment({ art: amount >= 1000 ? chestArt : amount >= 500 ? sackArt : pileArt, title: `+${usd(amount)}`, sub: 'play euros', to: '#wallet' });
function topup(amount = TOPUP, color = turnOf(local.game)) {
  if (mode === 'online' || (me && mode !== 'local')) {
    if (!net.send({ type: 'topup', amount })) return notify('Not connected. Try again in a moment.');
    topped = amount;
  } else {
    local.wallet[color] += room(local.wallet[color], amount);
    if (local.game.short) checkLocalStars();
    save('local', local);
  }
  toast = null;
  render();
}

const feeOf = () => me?.cashFee ?? 5;

// Demo cash out. It moves play euros into a demo wallet and records it. Nothing is paid.
function cashOut(amount, way) {
  if (me) return net.send({ type: 'cashout', amount, way }) || notify('Not connected. Try again in a moment.');
  const count = load('cashouts', []);
  const entry = { ref: `DEMO-${1001 + count.length}`, ...cashOf(amount, feeOf()), way, at: Date.now() };
  local.wallet.w -= amount;
  save('local', local);
  save('cashouts', [entry, ...count]);
  render();
  cashedOut(entry);
}

function cashedOut(entry) {
  renderPage();
  setTimeout(() => moment({ art: chestArt, title: usd(entry.net ?? entry.amount), sub: 'moved to your demo wallet', tone: 'blue' }), 60);
  openDialog('#modal', 'Demo cash out done', `<p class="ref">${entry.ref}</p><p>${usd(entry.net ?? entry.amount)} moved to your demo wallet. Fee: ${usd(entry.fee ?? 0)}.</p><p class="muted">Demo, nothing is paid out.</p>`);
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
    if (net.online && searching) net.send(hosting ? { type: 'open', tc: searching, stars: hosting } : { type: 'queue', tc: searching });
    if (!net.online) lobby = [];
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
  cashout_amount: 'Enter an amount you have.',
  offer_gone: 'That game is gone. Pick another.',
  bad_stake: 'Choose from €0.01 to €5 a move.',
  draw_wait: 'You can offer a draw again in a few moves.',
  telegram_only: 'Open Chessbuck from your Telegram bot to show your name and photo and play online.',
  sign_in_failed: 'Telegram sign in failed: this game is connected to a different bot than the one you opened it from.',
  session_expired: 'Your Telegram session has expired. Close Chessbuck and open it again from the bot.',
  not_confirmed: 'Confirm that you are over 18 first.',
  too_many_accounts: 'Too many new accounts from this network. Try again in an hour.',
};

let check = null; // this player's welcome check
let gift = null; // a gift check still open to this player
let linkedGiftTaken = false; // the link's check is asked for once, not on every reconnect
const claimGift = (code) => {
  toast = null;
  if (gift?.code === code) gift = null;
  net.send({ type: 'gift', code });
  renderNotice();
};
const claimCheck = () => {
  toast = null;
  net.send({ type: 'claim' });
  renderNotice();
};
const checkCard = () =>
  check && !check.claimedAt
    ? `<div class="card why check-card"><img alt="" src="${verifiedCheck}"><strong>Welcome check</strong><span>${money(check.amount)} of play money.</span><button class="primary" data-claim>Add ${money(check.amount)}</button></div>`
    : '';

const giftCard = () =>
  gift
    ? `<div class="card why check-card"><img alt="" src="${verifiedCheck}"><strong>Gift check</strong><span>${money(gift.stars)} of play money.</span><button class="primary" data-gift>Add ${money(gift.stars)}</button></div>`
    : '';

const describe = (p) =>
  `+${usd(p.bonus)}${p.requireTopup === 0 ? ' when claimed' : p.min ? ` on a top up of ${usd(p.min)} or more` : ' on a top up'}${p.firstOnly ? ', first top up only' : ''}`;

// Codes arrive only by link. The Euros page just shows the one that is waiting.
const promoCard = () =>
  me && promo ? `<div class="card why"><strong class="with-art"><img alt="" src="${ticketArt}">Promo code</strong><span>${esc(promo.code)} applied: ${esc(describe(promo))}.</span></div>` : '';

const chip = (key, value, label) => `<button type="button" data-gc="${key}" data-v="${value}" aria-pressed="${giftForm[key] === value && !(key === 'stars' && giftForm.other)}">${label}</button>`;
const giftOwnerCards = () => (!ownerGifts ? '' : `
    <form class="card why" data-newgift><b>New gift check</b>
      <span class="muted">Play euros each</span>
      <div class="seg steps three">${['0.50', '1', '1.50', '2.50', '5', '10'].map((n) => chip('stars', n, '€' + n)).join('')}</div>
      <label class="field"><span>Other amount</span><input type="text" inputmode="decimal" maxlength="6" data-gi="other" value="${esc(giftForm.other)}"></label>
      <label class="field"><span>How many players</span><input type="text" inputmode="numeric" maxlength="6" data-gi="people" value="${esc(giftForm.people)}"></label>
      <span class="muted">Open for</span>
      <div class="seg steps three">${chip('hours', '1', '1 hour')}${chip('hours', '24', '1 day')}${chip('hours', '168', '7 days')}</div>
      <button type="button" class="primary" data-post>${giftForm.confirm ? `Press again to send to ${ownerGifts.players}` : `Send to all players (${ownerGifts.players})`}</button>
      <button>Only give me the link</button></form>
    ${ownerGifts.list.map((g) => `<div class="card why"><b>${usd(g.stars)} for ${g.people.toLocaleString('en-US')}</b>
      <span>${g.claimed} taken. ${g.open ? `Open until ${new Date(g.ends).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : 'Closed.'}</span>
      ${g.open && g.link ? `<input type="text" readonly aria-label="Gift check link" value="${esc(g.link)}" data-link>
      <button type="button" class="primary" data-share="${g.id}">Send to a chat</button>
      <div class="row"><button type="button" data-copy="${esc(g.link)}">Copy link</button><button type="button" data-stop="${g.id}">Stop</button></div>` : ''}</div>`).join('')}`);
function wireGiftCards(el) {
  const form = el.querySelector('[data-newgift]');
  if (!form) return;
  const make = (post) => {
    const whole = (v) => (/^\d+$/.test(v.trim()) ? Number(v) : -1);
    giftForm.confirm = false;
    giftForm.sent = post;
    net.send({ type: 'gift_new', stars: parseUsd(giftForm.other || giftForm.stars), people: whole(giftForm.people), hours: whole(giftForm.hours), post });
    document.activeElement?.blur();
  };
  form.onsubmit = (e) => { e.preventDefault(); make(false); };
  // Posting reaches other people, so it takes two presses.
  form.querySelector('[data-post]').onclick = () => {
    if (giftForm.confirm) return make(true);
    giftForm.confirm = true;
    renderPage();
  };
  form.querySelectorAll('[data-gc]').forEach((b) => (b.onclick = () => {
    Object.assign(giftForm, { [b.dataset.gc]: b.dataset.v, confirm: false }, b.dataset.gc === 'stars' && { other: '' });
    renderPage();
  }));
  form.querySelectorAll('[data-gi]').forEach((input) => (input.oninput = () => { giftForm[input.dataset.gi] = input.value; giftForm.confirm = false; }));
  el.querySelectorAll('[data-share]').forEach((b) => (b.onclick = () => net.send({ type: 'gift_share', id: Number(b.dataset.share) })));
  el.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => navigator.clipboard?.writeText(b.dataset.copy).then(() => notify('Link copied.'), () => notify('Press and hold the link to copy it.'))));
  el.querySelectorAll('[data-stop]').forEach((b) => (b.onclick = () => net.send({ type: 'gift_off', id: Number(b.dataset.stop) })));
}

const at = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const HOW = { timeout: 'on time', 'out of stars': 'out of money', resignation: 'by resignation', checkmate: 'by checkmate', agreement: 'agreed' };
function gameLine(g) {
  const name = { w: g.white, b: g.black };
  const gone = g.away.map((c) => esc(name[c])).join(' and ');
  const said = g.reason === 'aborted' ? `${esc(g.white)} and ${esc(g.black)}: aborted`
    : g.winner ? `<b>${esc(name[g.winner])}</b> beat ${esc(name[g.winner === 'w' ? 'b' : 'w'])} ${HOW[g.reason] ?? esc(g.reason)}`
      : `${esc(g.white)} and ${esc(g.black)} drew, ${HOW[g.reason] ?? esc(g.reason)}`;
  return `<span>${said}.${gone ? ` ${gone} had left.` : ''} <span class="muted">${at(g.at)}</span></span>`;
}
const line = (label, value) => `<div class="line"><span>${label}</span><b>${value}</b></div>`;
function summaryCards() {
  const s = ownerSummary;
  if (!s) return '';
  const breakdown = (title, list, name) => (list.length ? `<span class="muted">${title}</span>${list.map(([key, n]) => line(name(key), n)).join('')}` : '');
  const ENDS = { checkmate: 'Checkmate', resignation: 'Resignation', timeout: 'Out of time', 'out of stars': 'Out of money', agreement: 'Agreed draw' };
  return `<div class="card why"><b>Last 7 days</b>
      ${line('Players', s.players)}${line('Came back another day', s.cameBack)}${line('Games started', s.started)}${line('Games finished', s.finished)}${line('Aborted', s.aborted)}${line('Left during a game', s.leftDuring)}${line('Ended with someone gone', s.goneAtEnd)}
      ${breakdown('How games ended', s.how, (k) => ENDS[k] ?? esc(k))}
      ${breakdown('Time picked', s.times, (k) => TIME_CONTROLS[k]?.label ?? esc(k))}
      ${breakdown('Stake a move picked', s.stars, (k) => usd(Number(k)))}</div>
    <div class="card why"><b>Day by day (UTC)</b>${s.days.map((d) => line(new Date(d.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), `${many(d.players, 'player')}, ${many(d.games, 'game')}`)).join('')}</div>`;
}
const WENT = { came: 'came', left: 'left', left_game: 'left during a game' };
const activityCards = () => (!ownerActivity ? '' : `
    <div class="card why"><b>Last games</b>${ownerActivity.games.map(gameLine).join('') || '<span class="muted">None yet.</span>'}</div>
    <div class="card why"><b>Who came and left</b>${ownerActivity.visits.map((v) => `<span>${esc(v.name)} ${WENT[v.kind]}. <span class="muted">${at(v.at)}</span></span>`).join('') || '<span class="muted">Nobody yet.</span>'}</div>`);

const promoOwnerCards = () => `
    <form class="card why" data-newpromo><b>New promo code</b>
      <label class="field"><span>Code</span><input type="text" name="code" maxlength="24" autocomplete="off"></label>
      <label class="field"><span>Bonus, €</span><input type="text" name="bonus" inputmode="decimal" value="20"></label>
      <label class="check"><span>Require a top up to claim</span><input type="checkbox" name="requireTopup" checked></label>
      <label class="field"><span>Smallest top up, €</span><input type="text" name="min" inputmode="decimal" value="100"></label>
      <label class="field"><span>How many people</span><input type="text" name="uses" inputmode="numeric" value="100"></label>
      <label class="field"><span>Last day (optional)</span><input type="date" name="ends"></label>
      <label class="check"><span>First top up only</span><input type="checkbox" name="firstOnly" checked></label>
      <div class="promo-check-preview" data-promo-preview aria-label="Live promo check preview">
        <img src="${promoPaper}" alt=""><svg viewBox="0 0 1280 720" aria-hidden="true"></svg>
      </div>
      <button class="primary">Create code</button></form>
    ${ownerPromos.map((p) => `<div class="card why"><label class="check"><span><b>${esc(p.code)}</b></span><input type="checkbox" data-code="${esc(p.code)}" ${p.active ? 'checked' : ''}></label>
      <span>${esc(describe(p))}. Used by ${p.used} of ${p.uses}.${p.ends ? ` Ends ${new Date(p.ends).toISOString().slice(0, 10)}.` : ''}</span>
      <input type="text" readonly aria-label="Link for ${esc(p.code)}" value="${esc(p.link)}" data-link></div>`).join('')}`;

let botName = null; // for the link to the bot, when this page was not opened from it
const openBot = () => window.open(`https://t.me/${botName}`, '_blank', 'noopener');
// Where online play is closed, the button for it leads to the bot instead of going gray.
const playInTelegram = () => (botName ? openBot() : notify(ERRORS[net.blocked]));

const serverStatus = async () => {
  try {
    return await (await fetch('/status.json')).json();
  } catch {
    return {};
  }
};

async function sayWhyNotSignedIn() {
  const status = await serverStatus();
  botName = status.username ?? null;
  if (status.private) return showPrivate(status);
  render();
  renderPage();
}

// A private game shows nothing but this to anyone who has not been let in.
let telegramNumber = null;
function showPrivate({ ownerSet, username } = {}) {
  let d = $('#private');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="private" class="private"></dialog>');
    d = $('#private');
    d.addEventListener('cancel', (e) => e.preventDefault());
    d.addEventListener('close', () => d.isConnected && d.showModal());
  }
  const link = username ? `<a class="primary" target="_blank" rel="noopener" href="https://t.me/${esc(username)}">Open @${esc(username)}</a>` : '';
  let body = '<p>Checking who you are…</p>';
  if (net.blocked === 'private' && telegramNumber) {
    body = `<p>Your Telegram ID is <strong>${esc(telegramNumber)}</strong>.</p><p>${ownerSet ? 'Ask the owner to add it if you should have access.' : 'No owner is set yet. If this is your game, put this number in OWNER_ID in Coolify, then press Redeploy.'}</p>`;
  } else if (net.blocked === 'private') body = '<p>It is not set up for sign in yet.</p>';
  else if (net.blocked) body = `<p>${esc(net.blocked === 'telegram_only' ? 'Open it from the Telegram bot.' : ERRORS[net.blocked])}</p>${link}`;
  d.innerHTML = `<h2>This game is private</h2>${body}`;
  if (!d.open) d.showModal();
}

// The same explanation wherever a player would look for their name or for online play.
const whyCard = (link = true) =>
  net.blocked
    ? `<div class="card why"><strong>Not signed in with Telegram</strong><span>${esc(ERRORS[net.blocked])}</span>${link && botName ? `<a class="primary" target="_blank" rel="noopener" href="https://t.me/${esc(botName)}">Open @${esc(botName)}</a>` : ''}</div>`
    : '';

let ownerSocial = null;
function onMessage(msg) {
  if (onElo(msg)) return;
  if (onTour(msg)) return;
  if (onOwnerTest(msg)) return; // ownertest
  if (onSocial(msg)) return;
  if (msg.type === 'welcome' || msg.type === 'profile') queueMicrotask(renderPage);
  if (msg.type === 'welcome') {
    const cover = $('#private');
    if (cover) { cover.remove(); ageGate(); }
    me = msg.player;
    syncConsent(me);
    syncUnlimited();
    cut = msg.cut ?? 5;
    minCut = msg.minCut ?? 0.5;
    giftsOn = msg.giftsOn === true;
    step = msg.step ?? 1;
    if (!local.game.moves.length) local.game.step = step;
    isOwner = !!msg.owner;
    telegramId = msg.telegramId;
    check = msg.check ?? null;
    gift = msg.gift ?? null;
    // Opened from the button under a gift message: take it straight away.
    const offered = new URLSearchParams(location.search).get('gift');
    if (offered && telegramId && !linkedGiftTaken) {
      linkedGiftTaken = true;
      queueMicrotask(() => claimGift(offered));
    }
    promo = msg.promo ?? null;
    const linked = new URLSearchParams(location.search).get('promo');
    if (linked && (promo?.code !== linked.toUpperCase() || promo?.requireTopup === 0)) queueMicrotask(() => net.send({ type: 'promo', code: linked }));
    // Opened from the button under the check: add the stars straight away.
    if (check && !check.claimedAt) {
      if (new URLSearchParams(location.search).has('check')) queueMicrotask(claimCheck);
    }
    if (msg.token) save('token', msg.token);
    queueMicrotask(() => net.send({ type: 'lobby' }));
  } else if (msg.type === 'odds') {
    if (online?.id === msg.id) (online.game.odds ??= [50])[msg.ply] = msg.value;
  } else if (msg.type === 'presence') {
    if (online?.id === msg.id) online.opponentOnline = msg.online;
  } else if (msg.type === 'profile') {
    const was = me?.unlimited;
    const before = me;
    me = msg.player;
    if (topped) {
      const got = before ? Math.min(topped, cents(me.crystals - before.crystals)) : topped;
      if (got > 0) toppedUp(got);
      topped = null;
    }
    if (before) {
      const rank = (p) => (isPlacing(gamesPlayed(p)) ? null : rankName(p.rating));
      const [a, b] = [rank(before), rank(me)];
      if (b && a !== b && me.rating > before.rating - (a ? 0 : 1e9)) setTimeout(() => moment({ art: rankArt(b), title: b, sub: 'New rank', tone: 'blue', ms: 1900 }), 4200); // after the mate and the winnings
    }
    syncUnlimited();
    if (!was && me.unlimited) queueMicrotask(celebrate);
  } else if (msg.type === 'owner') {
    ownerStats = msg.stats;
    welcomeState = msg.welcome ?? null;
    ownerPromos = msg.promos ?? [];
    ownerGifts = msg.gifts ?? null;
    ownerActivity = msg.activity ?? null;
    ownerSummary = msg.summary ?? null;
    ownerSocial = { top: msg.top, referral: msg.referral, tour: msg.tour, auto: msg.auto };
    if (msg.madeCheck) queueMicrotask(() => notify(giftForm.sent ? 'The bot will message you who got it.' : 'Check made.', [['Send to a chat', () => net.send({ type: 'gift_share', id: msg.madeCheck })]]));
    if (msg.made) queueMicrotask(() => notify(`Code ${msg.made} created. Copy its link below.`));
    queueMicrotask(renderPage);
  } else if (msg.type === 'gift_share') {
    queueMicrotask(() => shareToChat(msg.prepared, msg.url));
  } else if (msg.type === 'claimed') {
    check = msg.check;
    queueMicrotask(() => { notify(`Welcome check added: ${money(check.amount)}.`); moment({ art: chestArt, title: `+${money(check.amount)}`, sub: 'play euros', to: '#wallet', ms: 1600 }); celebrate(); renderPage(); });
  } else if (msg.type === 'promo') {
    if (msg.promo) promo = msg.promo;
    queueMicrotask(() => { if (msg.error) notify(msg.error); renderPage(); if (!msg.error && !$('#gate')) moment({ art: ticketArt, title: msg.promo.code, sub: describe(msg.promo), tone: 'violet', ms: 1600 }); });
  } else if (msg.type === 'daily') {
    if (msg.error) notify(msg.error);
    else moment({ art: chestArt, title: `+${money(msg.stars)}`, sub: 'play euros', to: '#wallet', ms: 1600 });
    homeKey = '';
    renderHome();
  } else if (msg.type === 'gift') {
    gift = null;
    queueMicrotask(() => { notify(msg.error ?? `Gift check added: ${money(msg.stars)}.`); if (!msg.error) { moment({ art: NIGHT['./art/night/dgift.png'], title: `+${money(msg.stars)}`, sub: 'play euros', to: '#wallet', ms: 1600 }); celebrate(); } renderPage(); });
  } else if (msg.type === 'bonus') {
    promo = null;
    queueMicrotask(() => { notify(`Code ${msg.code}: ${usd(msg.bonus)} extra added.`); celebrate(); renderPage(); moment({ art: sackArt, title: `+${usd(msg.bonus)}`, sub: 'bonus', to: '#wallet' }); });
  } else if (msg.type === 'promo_error') {
    notify(msg.error);
  } else if (msg.type === 'capped') {
    notify(MAXED);
  } else if (msg.type === 'receipt') {
    notify(msg.sent ? `Receipt ${msg.ref} sent to your Telegram chat.` : `Cashed out. The receipt could not be sent: open the bot, press Start, and try another time.`);
  } else if (msg.type === 'cashed') {
    queueMicrotask(() => cashedOut(msg.entry));
  } else if (msg.type === 'lobby') {
    lobby = msg.games;
    listed = true;
    queueMicrotask(renderLobby);
  } else if (msg.type === 'opened') {
    searching = msg.tc;
    hosting = msg.stars;
  } else if (msg.type === 'queued') {
    searching = msg.tc;
    hosting = null;
  } else if (msg.type === 'cancelled') {
    searching = null;
  } else if (msg.type === 'replaced') {
    notify('Chessbuck was opened in another tab. Online play continues there.');
  } else if (msg.type === 'error') {
    if (['telegram_only', 'session_expired', 'sign_in_failed', 'private'].includes(msg.code)) {
      net.blocked = msg.code;
      telegramNumber = msg.telegramId ?? null;
      searching = null;
      sayWhyNotSignedIn();
      return render();
    }
    if (msg.code === 'need_star') {
      searching = null;
      showTab('play');
      needMoney();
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
    showTab('play', true);
    if (board.flipped !== (msg.color === 'b')) board.flip();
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
    if (msg.game.moves.length) remember({ id: msg.id, white: msg.players.w.name, black: msg.players.b.name, mode: 'online', color: msg.color, change: msg.ratingChange?.[msg.color], game: msg.game });
    queueMicrotask(announce);
  }
}

function quickPlay(tc) {
  if (!net.available) return notify('Online play needs the game server.');
  if (net.blocked) return notify(ERRORS[net.blocked]);
  searching = tc;
  hosting = null;
  toast = null;
  pauseLocal();
  net.connect();
  net.send({ type: 'queue', tc });
  showTab('play', true);
  render();
}

// An open game: you choose the stars and the clock, then anyone can join it.
const needMoney = () => notify('You need at least €0.01 of play money to start a game.', [['Get euros', () => { dollarsTab = false; showTab('stars'); }]]);

function openGame(tc, stars) {
  if (net.blocked) return playInTelegram();
  if (me && me.crystals < MIN_STAKE) return needMoney();
  searching = tc;
  hosting = stars;
  toast = null;
  pauseLocal();
  net.connect();
  net.send({ type: 'open', tc, stars });
  showTab('play', true);
  render();
}

function joinGame(id) {
  if (net.blocked) return playInTelegram();
  searching = null;
  toast = null;
  pauseLocal();
  if (!net.send({ type: 'take', id })) notify('Not connected. Try again in a moment.');
}

const GRAPH_MOVES = 20; // ten each
// Half-move n adds n stakes, so after n half-moves the pot holds n(n+1)/2 of them and the line bends upwards.
const potAt = (n) => (n * (n + 1)) / 2;
const GX = (n) => (n / GRAPH_MOVES) * 300;
const GY = (n) => 96 - (potAt(n) / potAt(GRAPH_MOVES)) * 84;
const potLine = Array.from({ length: GRAPH_MOVES + 1 }, (_, n) => `${n ? 'L' : 'M'}${GX(n)},${GY(n).toFixed(1)}`).join('');
const potDot = (n, cls) => `<i class="dot ${cls}" style="left:${(n / GRAPH_MOVES) * 100}%;top:${GY(n).toFixed(1)}px"></i>`;
const potGraph = (stake) => `<div class="graph">
  <div class="ghead"><small>Pot after 10 moves each (20 turns)</small><b>${usd(stake * potAt(GRAPH_MOVES))}</b></div>
  <div class="gplot"><svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="potfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fdc93" stop-opacity=".34"/><stop offset="1" stop-color="#6fdc93" stop-opacity="0"/></linearGradient></defs>
    <path class="rule" d="M0,12H300M0,40H300M0,68H300M0,96H300" vector-effect="non-scaling-stroke"/>
    <path fill="url(#potfill)" d="${potLine}L300,96L0,96Z"/><path class="line" d="${potLine}" vector-effect="non-scaling-stroke"/></svg>
    ${potDot(10, 'mid')}${potDot(20, 'end')}<em style="top:${(GY(10) - 26).toFixed(1)}px">${usd(stake * potAt(10))}</em></div>
  <div class="gaxis"><span>Start</span><span>Move 5</span><span>Move 10</span></div></div>`;

const lobbyRow = (o, i) => {
  const odds = me && !o.mine ? chance(me.rating, o.rating) : null;
  return `<div class="market offer" style="--i:${i}">
    <div class="mhead">${face(o.name, o.photo)}<span class="mabout"><b>${o.mine ? 'Your game is waiting' : `Can you beat ${esc(o.name)}?`}</b><small>${crownMark(o.crown)}${o.rating} Elo · ${TIME_CONTROLS[o.tc].label}</small></span>
    ${odds == null ? '' : `<span class="odds"><b>${odds}%</b><small>your chance</small></span>`}</div>
    ${potGraph(o.stars)}
    ${o.mine ? '<button class="bet quiet" data-unopen>Cancel</button>' : `<button class="bet" data-take="${esc(o.id)}">Play ${usd(o.stars)} a move</button>`}</div>`;
};

// Redraws only the list, so the rest of the home screen stays put.
let lobbyHtml = '';
// Set a few seconds after the server stops answering, so a quick reconnect says nothing.
let offlineFor = 0;
setInterval(() => {
  const before = offlineFor > 0;
  offlineFor = net.available && !net.online ? Math.max(0, offlineFor) + 1 : -3;
  if (before !== offlineFor > 0) renderPage();
}, 1000);

function renderLobby() {
  const live = document.querySelector('[data-live]');
  if (live) { const n = lobby.filter((g) => !g.mine).length; live.hidden = !n; live.textContent = n; }
  const list = document.querySelector('#lobby-list');
  if (!list) return;
  // Grey shapes hold the place until the first list arrives.
  const off = net.available && !net.online && !net.blocked && offlineFor > 0;
  const loading = !listed && net.available && !off;
  const html = off ? '<div class="card why"><strong>No connection</strong><span>Trying again…</span></div>' : loading ? '<div class="skeleton"></div><div class="skeleton"></div>' : lobby.length ? lobby.map(lobbyRow).join('') : '<p class="nobody">Nobody is waiting right now. Create a game and someone can join it.</p>';
  if (list.dataset.drawn && html === lobbyHtml) return;
  lobbyHtml = html;
  list.dataset.drawn = '1';
  list.innerHTML = html;
  list.querySelectorAll('[data-take]').forEach((b) => (b.onclick = () => joinGame(b.dataset.take)));
  list.querySelector('[data-unopen]')?.addEventListener('click', cancelSearch);
}

let stake = 0.5; // what each move adds in the next game you create: 5 cents to start with

// What the + and - buttons step through, in cents.
const NOTCHES = [1, 2, 3, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500].map((c) => c / 10);
const typedStake = (units) => (units / 10).toFixed(2);

function openGamesPage(el) {
  if (!el.querySelector('.open-create')) {
    el.innerHTML = `<h2>Open games</h2>${net.blocked ? whyCard() : '<div id="lobby-list" class="lobby"></div>'}<button class="primary open-create" data-new>Create game</button>`;
    el.querySelector('[data-new]').onclick = () => showTab('new');
    lobbyHtml = '';
  }
  renderLobby();
}

function createPage(el) {
  if (el.querySelector('[data-stake]')) return;
  el.innerHTML = `<h2>Set up your game</h2><p class="muted">Choose the starting cost and time, then invite a friend or wait for a player.</p>
    <div class="create-form">
    <div class="card"><b>1. Starting cost per turn</b>
      <div class="stepper-big"><button class="round" data-less aria-label="Less">&minus;</button>
        <label><span class="cur">€</span><input type="text" inputmode="decimal" maxlength="4" data-stake aria-label="Price of the first move in euros" value="${typedStake(stake)}"></label>
        <button class="round" data-more aria-label="More">+</button></div>
      <div class="seg">${['0.01', '0.05', '0.25', '1', '5'].map((v) => `<button data-quick-stake="${parseUsd(v)}">€${v}</button>`).join('')}</div></div>
    <div class="card"><b>2. Time for each player</b>
      <div class="seg">${Object.entries(TIME_CONTROLS).map(([k, t]) => `<button data-tc="${k}" aria-pressed="${k === prefs.tc}">${t.label}</button>`).join('')}</div></div>
    <div class="card terms" data-cost></div>
    <details class="card"><summary>See pot calculation</summary><div data-graph></div></details>
    <button class="primary big" data-create>Find a player</button>
    <button class="friend-btn" data-friend>Play a friend</button>
    </div>`;
  const input = el.querySelector('[data-stake]');
  const show = (from) => {
    const step = stepOf(stake);
    el.querySelector('[data-cost]').innerHTML = step == null ? '<p class="muted">Choose from €0.01 to €5.</p>'
      : `<p class="muted">Each turn adds ${usd(stake)} more than the previous turn. White starts at ${usd(stake)}, Black adds ${usd(stake * 2)}, then White adds ${usd(stake * 3)}.</p>
        <p class="muted">After 10 moves each, the 20 turns add up to ${usd(stake)} × 210 = <b>${usd(stake * potAt(20))}</b>. The winner takes the pot less the game fee (${cut}%, at least ${usd(minCut)}).</p>`;
    el.querySelector('[data-graph]').innerHTML = step == null ? '' : potGraph(stake);
    el.querySelector('[data-graph]').hidden = step == null;
    el.querySelectorAll('[data-quick-stake]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.quickStake) === stake)));
    el.querySelector('[data-create]').disabled = step == null;
    el.querySelector('[data-friend]').disabled = step == null;
    if (from !== input) input.value = typedStake(stake);
  };
  const set = (v, from) => {
    stake = v;
    show(from);
    haptic('soft');
  };
  const nudge = (way) => {
    const from = stepOf(stake) == null ? 0.5 : stake;
    set((way > 0 ? NOTCHES.find((n) => n > from) : NOTCHES.findLast((n) => n < from)) ?? from);
  };
  el.querySelector('[data-less]').onclick = () => nudge(-1);
  el.querySelector('[data-more]').onclick = () => nudge(1);
  el.querySelectorAll('[data-quick-stake]').forEach((b) => (b.onclick = () => set(Number(b.dataset.quickStake))));
  input.oninput = () => set(parseUsd(input.value), input);
  el.querySelectorAll('[data-tc]').forEach((b) => (b.onclick = () => {
    prefs.tc = b.dataset.tc;
    save('prefs', prefs);
    el.querySelectorAll('[data-tc]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderControls();
  }));
  el.querySelector('[data-create]').onclick = () => openGame(prefs.tc, stake);
  el.querySelector('[data-friend]').onclick = () => createFriend(prefs.tc, stake);
  show();
}

function openCreate() {
  if (net.blocked) return playInTelegram();
  if (!net.available) return notify('Online play needs the game server.');
  showTab('new');
}

/* ---------- home ---------- */

// Shown beside the tiles where there is room for it.
function meCard() {
  if (!me) return '';
  const level = climb(me.rating, gamesPlayed(me));
  return `<button class="me-card" data-me>${face(me.name, me.photo)}<span class="me-about"><b>${esc(me.name)}</b><small><span>${esc(level.name)}</span> <span>${me.rating} Elo</span></small><i><u style="--to:${Math.min(1, level.share)}"></u></i></span>
    <img class="me-rank" alt="" src="${rankArt(level.name)}"><span class="me-score"><b>${me.wins}</b><small>won</small></span></button>`;
}
const outcome = (h) => {
  const { winner, reason } = h.game.result;
  if (reason === 'aborted') return ['none', 'Aborted'];
  if (!winner) return ['drew', 'Draw'];
  if (h.mode === 'online' && h.color) return winner === h.color ? ['won', 'Won'] : ['lost', 'Lost'];
  return [winner === 'w' ? 'white' : 'black', winner === 'w' ? '1 – 0' : '0 – 1'];
};
function recentCard() {
  const list = load('history', []).slice(0, 3);
  if (!list.length) return '';
  return `<button class="recent" data-games><b>Last games</b>${list
    .map((h) => `<span><span class="nm">${esc(h.white)} vs ${esc(h.black)}</span><em class="badge ${outcome(h)[0]}">${outcome(h)[1]}</em></span>`)
    .join('')}</button>`;
}
const createArtIcon = PIECES.wN;
const howCard = () => `<div class="how-card">
    <div><img alt="" src="${createArtIcon}"><span><b>Create or join</b><small>Pick the stake and the time</small></span></div>
    <div><img alt="" src="${starIcon}"><span><b>Every move adds money</b><small>They pile up in one pot</small></span></div>
    <div><img alt="" src="${trophyArt}"><span><b>Win the pot</b><small>The winner takes it</small></span></div>
  </div>`;

let homeKey = '';
const NIGHT = import.meta.glob('./art/night/*.{png,webp}', { eager: true, query: '?url', import: 'default' });
function renderHome() {
  const el = $('#home');
  const streak = me?.streak ?? { days: 0, wins: 0 };
  const key = `${giftsOn} ${myInvite()?.code} ${JSON.stringify(me?.daily)} ${net.available} ${net.blocked} ${offlineFor > 0} ${streak.days} ${streak.wins} ${me?.rating} ${check && !check.claimedAt} ${gift?.code} ${prefs.tc} ${me?.name} ${me?.wins} ${me?.losses} ${load('history', [])[0]?.id} ${tourKey()} ${me ? JSON.stringify(homeDoors()) : ''} ${me ? online$() : ''}`;
  if (key === homeKey && el.firstChild) return renderLobby();
  homeKey = key;
  const gifts = me?.daily;
  const doors = me ? homeDoors() : [];
  const tile = (attr, title, sub, art, extra = '') => `<button class="ltile" ${attr}>${extra}<b>${title}</b><small>${sub}</small><img alt="" src="${art}"></button>`;
  el.innerHTML = `<div class="col main-col">
      <div class="play-intro"><h2>Play chess</h2><p>Choose an opponent to get started.</p></div>
      ${giftCard()}${checkCard()}${tourCard()}
      ${myInvite() ? '<button class="card friend-open" data-friend-open><span><b>Your friend link is open</b><small>Waiting for your friend</small></span><i>Open</i></button>' : ''}
      ${giftsOn && gifts?.ready && !net.blocked && !(offlineFor > 0) ? `<button class="card friend-open" data-daily><span><b>Daily gift</b><small>Day ${gifts.day} · ${money(gifts.stars)}</small></span><i>Take</i></button>` : ''}
      <div class="lhero"><span class="lfloor"></span><small>Online chess</small><strong>Play a game</strong>
        <img class="q" alt="" src="${PIECES.wQ}"><img class="p" alt="" src="${pileArt}"><img class="k" alt="" src="${PIECES.bK}">
        <button class="lbig" data-new>${net.blocked ? 'Play in Telegram' : 'Set up a game'}</button></div>
      <div class="ltiles">
        ${tile('data-new-friend', 'Play a friend', 'Invite by link', PIECES.wN)}
        ${tile('data-open', 'Join a game', 'See open games', clockArt, '<em data-live hidden></em>')}
        ${tile('data-practice', 'Computer', 'Free practice', PIECES.wK)}
        ${doors.map((d) => tile(`data-go="${d.page}"`, d.page === 'top' ? 'Most wins' : 'Invite', d.sub, d.page === 'top' ? trophyArt : chestArt)).join('')}
      </div>
      ${net.blocked ? whyCard() : ''}
      ${recentCard()}
    </div>
    <div class="col side-col">${meCard()}<p class="streakline">Day streak <b>${streak.days}</b> · Win streak <b>${streak.wins}</b></p></div>`;
  el.querySelector('[data-me]')?.addEventListener('click', () => showTab('profile'));
  el.querySelector('[data-games]')?.addEventListener('click', () => showTab('history'));
  el.querySelector('[data-new]').onclick = openCreate;
  el.querySelector('[data-new-friend]').onclick = openCreate;
  el.querySelectorAll('.ltiles [data-go]').forEach((b) => (b.onclick = () => openPage(b.dataset.go)));
  el.querySelector('[data-tour]')?.addEventListener('click', () => { askTour(); showTab('tour'); });
  el.querySelector('[data-friend-open]')?.addEventListener('click', () => showTab('friend'));
  el.querySelector('[data-open]').onclick = () => showTab('open');
  el.querySelector('[data-practice]').onclick = () => showTab('practice');
  el.querySelector('[data-daily]')?.addEventListener('click', () => { if (!net.send({ type: 'daily' })) notify('Not connected. Try again in a moment.'); });
  el.querySelector('[data-quick]')?.addEventListener('click', () => (net.blocked ? playInTelegram() : quickPlay(prefs.tc)));
  el.querySelector('[data-local]')?.addEventListener('click', () => (localActive() ? resumeLocal() : startLocal()));
  el.querySelector('[data-claim]')?.addEventListener('click', claimCheck);
  el.querySelector('[data-gift]')?.addEventListener('click', () => { claimGift(gift.code); renderHome(); });
  renderLobby();
}

function goBack() {
  showTab(tab === 'top' || tab === 'invite' ? 'profile' : 'play');
}

function cancelSearch() {
  searching = null;
  hosting = null;
  net.send({ type: 'cancel' });
  showTab('play');
  render();
}

/* ---------- rendering ---------- */

function notify(text, actions = [], why = false) {
  const said = (toast = { text, actions, why });
  renderNotice();
  // News with nothing to press leaves by itself.
  if (!actions.length && !why) setTimeout(() => { if (toast === said) { toast = null; renderNotice(); } }, 4500);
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
    let purse = ''; // your own stars sit under your name
    if (mode === 'online') {
      const p = online.players[color];
      name = p.name;
      extra = ` <span>${standing(p.rating, p.games ?? PLACEMENT_GAMES).replace('Qualification', 'Qual.')} · ${p.rating}${color === online.color ? '<i class="you"> · you</i>' : ''}</span>`;
      if (color === online.color) purse = `<span class="spent">${ICON(starIcon)} ${money(online$())}</span>`;
    } else if (mode === 'review') {
      name = color === 'w' ? review.white : review.black;
    } else {
      purse = `<span class="spent">${ICON(starIcon)} ${money(wallet(color))}</span>`;
    }
    const lead = color === 'w' ? material : -material;
    const other = color === 'w' ? 'b' : 'w';
    const el = $(id);
    el.dataset.color = color;
    el.innerHTML = `${mode === 'online' ? face(name, online.players[color].photo) : `<div class="avatar ${color}"><img alt="" src="${PIECES[color + 'K']}"></div>`}
      <div class="who"><b><span class="nm">${esc(name)}</span>${extra}</b><div class="row2">${purse}<div class="taken">${taken[color]
        .sort((a, b) => VALUE[a] - VALUE[b])
        .map((t) => `<img alt="" src="${PIECES[other + t.toUpperCase()]}">`)
        .join('')}${lead > 0 ? `<em>+${lead}</em>` : ''}</div></div></div>
      ${mode === 'online' && color !== online.color && !g.result && online.opponentOnline === false ? '<span class="away">Disconnected</span>' : ''}
      <div class="clock" aria-label="Clock"></div>`;
    const pic = el.firstElementChild;
    const ring = document.createElement('span');
    ring.className = 'ring';
    pic.replaceWith(ring);
    ring.append(pic, Object.assign(new Image(), { className: 'side-piece', src: PIECES[color + 'K'], alt: '' }));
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
    el.classList.toggle('turn', !g.result && turnOf(g) === color);
    clock.classList.toggle('low', ms < 20_000);
    const gameKey = `${mode === 'online' ? online.id : local?.game}`;
    if (el.dataset.game !== gameKey || !(Number(el.dataset.max) >= ms)) Object.assign(el.dataset, { game: gameKey, max: ms });
    el.style.setProperty('--t', (ms / Number(el.dataset.max)).toFixed(4));
    el.classList.toggle('hurry', ms < 20_000);
  }
}

function renderNotice() {
  const el = $('#notice');
  let text = '';
  let actions = [];
  let spin = false;
  let count = null;
  const short = current().result ? null : shortGame();
  if (!table && !toast) {
    if (online && !online.game.result) {
      text = 'Your online game is still running.';
      actions = [['Return', returnOnline]];
    } else if (localActive() && !searching && tab === 'play') {
      text = 'Pass and play is paused.';
      actions = [['Resume', resumeLocal]];
    }
  } else if (!table) {
    ({ text, actions } = { text: toast.text, actions: [...toast.actions, ['OK', () => { toast = null; renderNotice(); }]] });
  } else if (short?.waiting) {
    const offered = mode === 'online' && online.game.drawOffer === online.color;
    text = offered ? 'Draw offer sent.' : 'Waiting for opponent';
    spin = !offered;
  } else if (short) {
    count = () => Math.max(0, Math.ceil(((short.until ?? now() + short.left) - now()) / 1000));
    text = mode === 'online' ? (online.game.drawOffer && online.game.drawOffer !== online.color ? 'Not enough money' : 'Out of money. Top up or you lose') : `${short.color === 'w' ? 'White' : 'Black'} is out of money. Top up or lose`;
    actions = [['Top up free', () => topup(unitsOf(10))]];
    if (mode === 'local' && local.paused) actions = [['Resume', resumeLocal]];
    if (mode === 'online' && online.game.drawOffer && online.game.drawOffer !== online.color) actions.push(['Accept draw', () => net.send({ type: 'draw', gameId: online.id, accept: true })]);
  } else if (toast && !(toast.why && tab !== 'play')) ({ text, actions } = { text: toast.text, actions: [...toast.actions, ['OK', () => { toast = null; renderNotice(); }]] });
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
  el.hidden = !text || (Boolean(toast?.why) && tab !== 'play');
  // The top-up minute takes the win chance plaque's place, so it never covers Resign or Draw.
  // On the play screen a game message takes the win chance plaque's place, so it never covers anything.
  // While stepping back through moves the plaque stays, and the message sits above it.
  const viewing = !live() && !short && !toast;
  const inflow = Boolean(text) && (!toast || toast.why) && table && !(viewing && matchMedia('(min-width: 900px)').matches);
  document.body.classList.toggle('short', inflow && !viewing);
  if (inflow !== el.classList.contains('inflow')) {
    el.classList.toggle('inflow', inflow);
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
  if (reason === 'win') return `${winner === 'w' ? 'White' : 'Black'} wins.`;
  if (reason === 'out of stars') return `${winner === 'w' ? 'White' : 'Black'} wins: ${winner === 'w' ? 'Black' : 'White'} ran out of money.`;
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
  const key = `${mode} ${playing} ${g.moves.length >= 2} ${prefs.tc} ${searching} ${net.available} ${net.blocked}`;
  if (key === controlsKey) return;
  controlsKey = key;
  const game = () => [
    button('Draw', offerArt, offerDraw, { cls: 'quiet', disabled: g.moves.length < 2 }),
    button(g.moves.length < 2 ? 'Abort' : 'Resign', resignArt, resign, { cls: 'quiet resign' }),
  ];
  const after = () => [
    button(mode === 'local' && !g.result ? 'New game' : 'Play again', playIcon, showPlay, { cls: 'primary wide' }),
    button('Moves', movesIcon, showMoves),
  ];
  $('#controls').replaceChildren(...(playing ? game() : after()));
  $('#side-actions').replaceChildren(...(playing ? game() : after().slice(0, 1)));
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
  const share = (i) => shareFor(side, values[i]);
  const pct = share(at);
  countTo($('#pct-me'), pct, { suffix: '%' });
  countTo($('#pct-them'), 100 - pct, { suffix: '%' });
  const change = at ? pct - share(at - 1) : 0;
  const trend = $('#trend');
  trend.textContent = change ? `${change > 0 ? '\u25b2' : '\u25bc'} ${Math.abs(change)}` : '';
  trend.className = `trend ${change > 0 ? 'up' : 'down'}`;
  const id = `${mode} ${mode === 'online' ? online.id : mode === 'review' ? review.id : ''}`;
  if (shownGame === id && shownPly === at && Math.abs(pct - shownPct) >= 3) floatDelta($('#pct-me'), pct - shownPct);
  [shownPct, shownGame, shownPly] = [pct, id, at];
  $('#market').dataset.side = side;
  slide(pct);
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

/* ---------- board overlay ---------- */

let overlayKey = '';
function renderOverlay() {
  const el = $('#overlay');
  if (versusUntil > Date.now()) return;
  const key = searching ? `search ${searching} ${hosting} ${net.online}` : '';
  if (key === overlayKey) return;
  overlayKey = key;
  el.hidden = !key;
  el.className = 'overlay';
  if (!key) return el.replaceChildren();
  const waiting = hosting ? 'Waiting for someone to join' : 'Looking for an opponent';
  const detail = hosting ? `${usd(hosting)} a move · ${TIME_CONTROLS[searching].label}` : `Elo ${me?.rating - 100}–${me?.rating + 100} · ${TIME_CONTROLS[searching].label}`;
  const words = net.online ? waiting : 'Connecting to the game server…';
  el.innerHTML = `<div class="wait-art">${scene('clock')}</div><b class="sweep" aria-label="${words}">${[...words].map((c, i) => `<i aria-hidden="true" style="--i:${i}">${c}</i>`).join('')}</b>
    <span>${net.online ? detail : ''}</span><button>Cancel</button>`;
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
  el.innerHTML = `<div class="p w"><span>${esc(players.w.name)}</span> · ${players.w.rating}</div><div class="x">VS</div><div class="p b"><span>${esc(players.b.name)}</span> · ${players.b.rating}</div>`;
  board.deal();
  clearTimeout(versusTimer);
  versusTimer = setTimeout(() => { versusUntil = 0; renderOverlay(); }, 1550);
}

let called = '';
function shout(text) {
  const el = document.createElement('b');
  el.className = 'shout';
  slam(el, text);
  $('.board-wrap').append(el);
  setTimeout(() => el.remove(), 1300);
}

let fxSeen = {};
function render({ animate = true } = {}) {
  const chess = position();
  const g = current();
  const map = {};
  for (const p of chess.board().flat()) if (p) map[p.square] = p.color + p.type.toUpperCase();
  const last = g.moves[ply() - 1] ?? null;
  const check = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  updateEval(chess);
  const best = evalOn && evalInfo?.best;
  board.set(map, { last, check, animate, mate: g.result?.reason === 'checkmate' && live(), arrow: best ? { from: best.slice(0, 2), to: best.slice(2, 4) } : null });
  renderStrips();
  renderPot();
  renderRibbon();
  renderOdds();
  const mated = g.result?.reason === 'checkmate' && live() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  board.topple(mated);
  if (mated && !board.filmed) {
    const [x, y] = board.xy(mated);
    mateCamera((x + 0.5) * 12.5, (y + 0.5) * 12.5);
  }
  board.filmed = Boolean(mated);
  const calling = table && live() && check && g.moves.length ? `${g.moves.length}` : '';
  if (calling && calling !== called) shout(mated ? 'Checkmate!' : 'Check!');
  called = calling;
  const moveKey = `${mode} ${mode === 'online' ? online.id : mode === 'review' ? review.id : local?.game}`;
  if (table && animate && fxSeen.key === moveKey && ply() === fxSeen.ply + 1 && last) {
    const san = g.moves[ply() - 1].san ?? '';
    const to = last.to ?? san.match(/[a-h][1-8](?!.*[a-h][1-8])/)?.[0];
    if (to) fxMove({ square: to, flipped: board.flipped, capture: san.includes('x'), check: Boolean(check), mate: Boolean(mated), star: starIcon });
  }
  fxSeen = { key: moveKey, ply: ply() };
  renderNotice();
  renderControls();
  renderWallet();
  if (!table && tab === 'play') renderHome();
  document.body.classList.toggle('searching', Boolean(searching));
  $('#ribbon').classList.toggle('none', !g.moves.length);
  renderTabs();
  renderMoves($('#side-moves'));
  if ($('#sheet').open && $('#sheet [data-moves]')) renderMoves($('#sheet [data-moves]'));
  $('#conn').textContent = net.available ? (net.online ? 'Online' : net.blocked ? 'Not signed in' : 'Offline') : 'Local only';
  $('#conn').style.color = net.online ? 'var(--green)' : '';
  $('#conn').classList.toggle('off', net.available && !net.online);
}

/* ---------- the shared pot ---------- */

let potSeen = { key: null, moves: 0, over: false };

// Coins travel between a player's side and the pot.
const flyStars = (from, to, count) => flyCoins(from, to, count, starIcon);

const sideOf = (color) => document.querySelector(`.strip[data-color="${color}"] .ring`);

// One pot for both players, in the top bar for as long as a game is on the board.
function renderPot() {
  const g = current();
  const key = mode === 'online' ? online.id : mode === 'local' ? local.game : null;
  const show = table && !searching && key != null && !(mode === 'online' && online.tour) && (mode === 'online' || g.moves.length > 0);
  const el = $('#pot');
  el.hidden = !show;
  document.body.classList.toggle('has-pot', show);
  // The server's final figures arrive with its snapshot; hold the running total until then.
  if (!show || (g.result && !(mode === 'online' ? online.pot : g.pot))) return;
  if (!el.firstChild) el.innerHTML = `<img class="heap" alt=""><b aria-label="Pot"></b>`;
  const heap = el.firstChild;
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
  const tier = total >= 12 ? 3 : total >= 4 ? 2 : 1;
  if (heap.dataset.tier !== String(tier)) {
    heap.dataset.tier = tier;
    heap.src = NIGHT[`./art/night/pile${tier}.webp`];
  }
  if (same && g.moves.length > potSeen.moves) heap.animate([{ scale: '1' }, { scale: '1.22 .86', offset: 0.35 }, { scale: '.94 1.1', offset: 0.65 }, { scale: '1' }], { duration: 480, delay: 500 });
  if (same && g.moves.length === potSeen.moves + 1 && total > Number(number.dataset.value)) rise(el, `+${usd(total - Number(number.dataset.value))}`);
  countMoney(number, total);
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

// The top bar names the player: picture, name and rating.
function renderWho() {
  const brand = document.querySelector('.brand');
  let el = document.getElementById('who');
  if (!me) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'who'; brand.append(el); }
  const html = `${face(me.name, me.photo)}<span><b>${esc(me.name)}</b><small>Elo ${me.rating}</small></span>`;
  if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
}
function renderWallet() {
  // The online balance, except while a pass and play game is on the board.
  const value = me && (!table || mode === 'online' || !localActive()) ? online$() : wallet(table ? turnOf(local.game) : 'w');
  renderWho();
  const el = $('#wallet');
  if (!el.firstChild) el.innerHTML = `${ICON(starIcon)}<span></span>`;
  const number = el.lastChild;
  if (number.dataset.value !== undefined && Number(number.dataset.value) !== value) {
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }
  el.classList.toggle('huge', value >= BIG);
  if (value < 10_000) return countMoney(number, value); // under €1,000 in full
  // Big balances are shortened so the pot beside them keeps its full size.
  cancelAnimationFrame(number.raf);
  number.dataset.value = value;
  number.textContent = short$(value);
}

// An amount that rolls to its new value, always in whole cents.
function countMoney(el, value, ms = 600) {
  const from = el.dataset.value === undefined ? value : Number(el.dataset.value);
  el.dataset.value = value;
  cancelAnimationFrame(el.raf);
  if (from === value || matchMedia('(prefers-reduced-motion: reduce)').matches || value >= BIG) return (el.textContent = money(value));
  const t0 = performance.now();
  const frame = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = money(k < 1 ? from + (value - from) * (1 - (1 - k) ** 3) : value);
    if (k < 1) el.raf = requestAnimationFrame(frame);
  };
  el.raf = requestAnimationFrame(frame);
}

// €1.2K, €10K, or the infinity sign for the hidden command. Rounded down, never up.
function short$(n) {
  if (n >= BIG) return '\u221e';
  return `$${Math.floor(n / 1000) / 10}K`;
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
  for (const [label, icon, n] of [['First', firstIcon, 0], ['Back', prevIcon, at - 1], ['Forward', nextIcon, at + 1], ['Latest', lastIcon, g.moves.length]]) {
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
const TABS = { play: ['Play', playArt], history: ['Games', gamesArt], stars: ['Dollars', starsArt] };

function renderTabs() {
  const el = $('#tabs');
  if (!el.firstChild) {
    el.append(document.createElement('i'));
    el.firstChild.className = 'glide';
    for (const [key, [label, art]] of Object.entries(TABS)) {
      const b = document.createElement('button');
      b.dataset.tab = key;
      b.innerHTML = `<img alt="" src="${art}"><span>${label}</span>`;
      b.onclick = () => { dollarsTab = key === 'stars'; showTab(key); }; // ownertest
      el.append(b);
    }
    $('#me-btn').innerHTML = `<img alt="" src="${meArt}">`;
    $('#me-btn').onclick = () => showTab('profile');
  }
  for (const b of el.querySelectorAll('button')) {
    const away = isOwner && !dollarsTab && b.dataset.tab === 'stars'; // ownertest: the usual Stars page is not the dollars one
    b.setAttribute('aria-current', b.dataset.tab === tab && !away ? 'page' : 'false');
    if (isOwner && b.dataset.tab === 'stars') ownerTab(b); // ownertest
  }
  const index = Object.keys(TABS).indexOf(tab);
  const lit = index >= 0 && !(isOwner && !dollarsTab && tab === 'stars'); // ownertest
  el.dataset.at = lit ? index : '';
  if (lit) el.style.setProperty('--at', index);
  $('#me-btn').setAttribute('aria-current', tab === 'profile' ? 'page' : 'false');
}

// 'play' is the home screen, or the board when a game is on it.
function showTab(name, onBoard = false) {
  const next = name === 'play' && onBoard;
  const leaving = table && !next;
  const changed = name !== tab || next !== table;
  const order = ['play', 'history', 'stars', 'profile'];
  document.body.style.setProperty('--from', `${order.indexOf(name) < order.indexOf(tab) ? -30 : 30}px`);
  if (leaving && searching) {
    searching = null;
    hosting = null;
    net.send({ type: 'cancel' });
  }
  // A pass and play game waits while it is off the board.
  if (leaving) pauseLocal();
  const arriving = next && !table;
  tab = name;
  table = next;
  if (arriving) queueMicrotask(() => board.deal());
  closeDialogs();
  const home = name === 'play' && !table;
  $('#home').hidden = !home;
  $('main').hidden = !table;
  $('#page').hidden = home || table;
  document.body.classList.toggle('table', table);
  document.body.classList.toggle('at-home', home);
  document.body.classList.toggle('onboard', name === 'elo');
  $('#back').hidden = !table && !['new', 'open', 'friend', 'top', 'invite', 'tour', 'practice'].includes(name);
  if (changed) {
    scrollTo(0, 0);
    // Forces the page to be built afresh, so its entrance plays.
    if (name === 'new' || name === 'open' || name === 'practice') $('#page').replaceChildren();
    if (name === 'open') net.send({ type: 'lobby' });
    const shown = home ? $('#home') : table ? $('main') : $('#page');
    shown.classList.remove('enter');
    void shown.offsetWidth;
    shown.classList.add('enter');
  }
  renderTabs();
  if (home) {
    net.send({ type: 'lobby' });
    renderHome();
  }
  renderPot();
  renderWallet();
  if (name === 'profile' && isOwner) net.send({ type: 'owner' });
  if (name === 'stars' && isOwner) askOwnerTest(); // ownertest
  if (name === 'profile') refreshDoors();
  renderPage();
  renderNotice();
  backButton(!home);
}

function renderPage() {
  if (tab === 'stars' && document.activeElement?.matches('[data-amount], [data-xfield]')) return;
  $('#page').dataset.page = tab;
  if (tab === 'new') createPage($('#page'));
  if (tab === 'open') openGamesPage($('#page'));
  if (tab === 'history') historyPage($('#page'));
  if (tab === 'stars') starsPage($('#page'));
  if (tab === 'profile') profilePage($('#page'));
  if (tab === 'friend') friendPage($('#page'));
  if (tab === 'top') topPage($('#page'));
  if (tab === 'invite') invitePage($('#page'));
  if (tab === 'tour') tourPage($('#page'));
  if (tab === 'elo') eloPage($('#page'));
  if (tab === 'practice' && !$('#page .practice-board')) practicePage($('#page'), me?.rating ?? 1200);
}

function historyPage(el) {
  const list = load('history', []);
  el.innerHTML = `<h2>Games</h2>${list.length ? '' : `<div class="lempty"><img alt="" src="${trophyArt}"><b>No games yet</b></div>`}${list.length ? `<div class="history">${list.map((h, i) => {
    const [kind, word] = outcome(h);
    return `<button data-i="${i}" style="--i:${Math.min(i, 8)}"><img alt="" src="${PIECES[h.game.result.winner === 'b' ? 'bK' : 'wK']}">
      <span class="grow"><b>${esc(h.white)} vs ${esc(h.black)}</b><span class="muted">${TIME_CONTROLS[h.game.tc].label} · ${many(Math.ceil(h.game.moves.length / 2), 'move')} · ${new Date(h.date).toLocaleDateString()}${h.change != null ? ` · Elo ${h.change >= 0 ? '+' : ''}${h.change}` : ''}</span></span>
      <em class="badge ${kind}">${word}</em></button>`;
  }).join('')}</div>` : `<div class="card empty"><button class="primary" data-play>Play a game</button></div>`}`;
  el.querySelector('[data-play]')?.addEventListener('click', () => showTab('play'));
  el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
    if (online && !online.game.result) return notify('Finish your online game first.');
    review = list[b.dataset.i];
    pauseLocal();
    mode = 'review';
    viewPly = null;
    toast = null;
    showTab('play', true);
    render();
  }));
}

// Telegram photo when the player shares one, otherwise their initial.
const face = (name, photo) => `<span class="face"><b>${esc([...(name || 'P')][0].toUpperCase())}</b>${photo ? `<img alt="" referrerpolicy="no-referrer" src="${esc(photo)}" onerror="this.remove()">` : ''}</span>`;

function ratingChart(values) {
  if (values.length < 2) return '';
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 300).toFixed(1)},${(64 - ((v - lo) / span) * 56).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 300 72" preserveAspectRatio="none" role="img" aria-label="Elo over your last ${values.length} games"><polygon points="0,72 ${pts} 300,72"/><polyline points="${pts}"/></svg>`;
}

// The last few gains and losses, newest first. Players start at 1200, or where the Elo test put them.
function eloChanges(history, start = 1200) {
  if (!history.length) return '';
  const steps = history.map((v, i) => v - (i ? history[i - 1] : history.length < 30 ? start : v));
  return `<div class="elo-changes">${steps.slice(-6).reverse().map((d) => `<i class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' : ''}${d}</i>`).join('')}</div>`;
}

// Pawn to King, with yours lit.
function ladderCard() {
  const placing = isPlacing(gamesPlayed(me));
  const mine = RANKS.find(([from]) => me.rating >= from)[1];
  return `<div class="card"><b>Ranks</b><div class="ladder">${[...RANKS].reverse()
    .map(([from, name], i) => `<div class="${!placing && name === mine ? 'mine' : ''}" style="--i:${i}"><img alt="" src="${rankArt(name)}"><span>${name}</span><small>${from || 'start'}</small></div>`)
    .join('')}</div></div>`;
}
function badgeCard() {
  const played = gamesPlayed(me);
  const streak = me.streak ?? { days: 0, wins: 0 };
  const badges = [
    [medalArt, 'First win', me.wins, 1],
    [streakArt, '3 in a row', streak.wins, 3],
    [dayArt, 'Week of chess', streak.days, 7],
    [crownArt, 'Ranked', played, PLACEMENT_GAMES],
    [trophyArt, '25 wins', me.wins, 25],
    [chestArt, '100 games', played, 100],
  ];
  return `<div class="card"><b>Badges</b><div class="badges">${badges
    .map(([art, name, have, need], i) => `<div class="${have >= need ? 'got' : ''}" style="--i:${i}"><img alt="" src="${art}"><span>${name}</span><small>${Math.min(have, need)} of ${need}</small></div>`)
    .join('')}</div></div>`;
}

function ownerCard() {
  if (!isOwner) return '';
  const s = ownerStats;
  return `<div class="card"><b>Owner (only you see this)</b>${s
    ? `<div class="line"><span>Games with a cut</span><b>${s.matches}</b></div><div class="line"><span>Simulated cut (${cut}% or ${usd(minCut)})</span><b>${ICON(starIcon)} ${usd(s.fees)}</b></div>`
    : '<span class="muted">Loading…</span>'}
    <span class="muted">Game fees kept, not income.</span></div>${welcomeState ? `
    <div class="card why"><label class="check"><span><b>Welcome checks</b></span><input type="checkbox" data-welcome ${welcomeState.on ? 'checked' : ''}></label>
    <div class="line"><span>Given</span><b>${welcomeState.issued} of ${welcomeState.players}</b></div><div class="line"><span>Claimed</span><b>${welcomeState.claimed} of ${welcomeState.players}</b></div>
    <span class="muted">The next new players to open the game get ${usd(welcomeState.stars)} each. Only you see this.</span></div>` : ''}${summaryCards()}${giftOwnerCards()}${promoOwnerCards()}${activityCards()}`;
}


// What can be cashed out: the real balance, even with the hidden command on.
const account = () => (me ? cents(me.crystals - (online ? held(online.game, online.color) : 0)) : wallet('w'));

// Ways to move play euros. All of them are practice: nothing is charged or paid, and no details are asked.
const WAYS = { stars: 'Stars', ton: 'TON', usdt: 'USDT', card: 'Card' };
let topWay = 'stars';
let outWay = 'ton';
const wayRow = (name, on) => `<div class="ways">${Object.entries(WAYS).map(([key, label]) => `<button data-${name}="${key}" aria-pressed="${key === on}">${label}</button>`).join('')}</div>`;

function starsPage(el) {
  if (isOwner && dollarsTab) { el.innerHTML = ownerPage(); wireOwnerTest(el); return; } // ownertest
  const rows = [
    ...(me ? [['Online', online$()]] : []),
    ...(SOLO ? [['Pass and play, White', wallet('w')], ['Pass and play, Black', wallet('b')]] : []),
  ];
  const playing = mode === 'online' ? online.game : local.game;
  const busy = (SOLO || mode === 'online') && !playing.result && playing.moves.length > 0;
  const pot = busy ? starsOf(playing.reserved.w + playing.reserved.b) : 0;
  const most = Math.max(0, Math.floor(account() * 10 + 1e-6) / 10); // whole cents
  const history = me ? me.cashouts ?? [] : load('cashouts', []);
  const total = me ? me.cashed ?? 0 : history.reduce((n, h) => n + (h.net ?? h.amount), 0);
  const playingOnline = online && !online.game.result;
  const blocked = me ? playingOnline : localActive();
  const typed = el.querySelector('[data-amount]')?.value ?? '';
  const other = el.querySelector('[data-other]')?.value ?? '';
  el.innerHTML = `<h2>Play euros</h2>
    <div class="card balance"><img alt="" src="${starIcon}"><strong>${money(me ? online$() : wallet('w'))}</strong>${pot ? `<span class="muted">${usd(pot)} in the pot</span>` : ''}</div>
    ${rows.length > 1 ? `<div class="card">${rows.map(([k, v]) => `<div class="line"><span>${k}</span><b>${money(v)}</b></div>`).join('')}</div>` : ''}
    ${promoCard()}
    <h3>Top up</h3>
    ${wayRow('topway', topWay)}
    <div class="packs small">${PACKS.map(([amount, name, art]) => `<button data-pack="${amount}" aria-label="Add ${usd(amount)}"><img class="art" alt="" src="${art}">
      <strong>${usd(amount)}</strong></button>`).join('')}</div>
    <div class="card cash"><div class="cash-row"><label class="field"><span class="cur">€</span><input type="text" inputmode="decimal" maxlength="6" data-other aria-label="Other amount to add" placeholder="Other: 1 to 100" value="${esc(other)}"></label>
      <button class="primary" data-add>Add</button></div>
      </div>
    <h3>Cash out</h3>
    ${wayRow('outway', outWay)}
    <div class="card cash">
      <div class="cash-row"><label class="field"><span class="cur">€</span><input type="text" inputmode="decimal" maxlength="9" data-amount aria-label="Amount to cash out" placeholder="${(most / 10).toFixed(2)}" value="${esc(typed)}" ${blocked ? 'disabled' : ''}></label>
      <button class="primary" data-cashout ${blocked || !most ? 'disabled' : ''}>Cash out</button></div>
      <span class="muted">${blocked ? 'Finish your game first.' : `Fee ${feeOf()}%`}</span></div>
    ${history.length ? `<div class="card history"><div class="line"><span>Cashed out</span><b>${usd(total)}</b></div>${
      history.slice(0, 3).map((h) => `<div class="line entry"><span><b>${esc(h.ref)}</b><span class="muted">${h.way && WAYS[h.way] ? `${WAYS[h.way]} · ` : ''}${new Date(h.at).toLocaleDateString()} · fee ${usd(h.fee ?? 0)}</span></span><b>${usd(h.net ?? h.amount)}</b></div>`).join('')}</div>` : ''}`;
  el.querySelector('[data-cashout]').onclick = () => {
    const input = el.querySelector('[data-amount]');
    const amount = parseUsd(input.value);
    if (!(amount >= MIN_STAKE) || amount > most) return notify('Enter an amount you have.');
    const { fee, net: left } = cashOf(amount, feeOf());
    confirmDialog('Cash out?', `To: ${WAYS[outWay]}\nAmount: ${usd(amount)}\nFee ${feeOf()}%: ${usd(fee)}\nYou get: ${usd(left)}\nDemo, nothing is paid out.`, 'Cash out', () => {
      input.value = '';
      cashOut(amount, outWay);
    });
  };
  el.querySelectorAll('[data-topway]').forEach((b) => (b.onclick = () => { topWay = b.dataset.topway; starsPage(el); }));
  el.querySelectorAll('[data-outway]').forEach((b) => (b.onclick = () => { outWay = b.dataset.outway; starsPage(el); }));
  const add = (amount, node) => {
    burstAt(node);
    if (toast) { toast = null; renderNotice(); } // an earlier complaint no longer applies
    if (me) {
      if (!net.send({ type: 'topup', amount })) return notify('Not connected. Try again in a moment.');
      topped = amount;
    } else {
      if (!room(local.wallet.w, amount) && !room(local.wallet.b, amount)) return notify(MAXED);
      if (room(local.wallet.w, amount) < amount || room(local.wallet.b, amount) < amount) notify(MAXED);
      local.wallet.w += room(local.wallet.w, amount);
      local.wallet.b += room(local.wallet.b, amount);
      if (local.game.short) checkLocalStars();
      save('local', local);
      render();
      starsPage(el);
      toppedUp(amount);
    }
  };
  el.querySelectorAll('[data-pack]').forEach((b) => (b.onclick = () => add(Number(b.dataset.pack), b.querySelector('.art'))));
  el.querySelector('[data-add]').onclick = () => {
    const input = el.querySelector('[data-other]');
    const amount = parseUsd(input.value);
    if (!Number.isInteger(amount) || amount < 10 || amount > 1000) return notify('Choose €1 to €100.');
    input.value = '';
    add(amount, el.querySelector('[data-add]'));
  };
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
    : '#3a4058';
  // Only finished online games count; pass and play has one person on both sides.
  const form = load('history', [])
    .filter((h) => h.mode === 'online' && h.color && h.game.result.reason !== 'aborted')
    .slice(0, 10)
    .reverse()
    .map((h) => (!h.game.result.winner ? ['d', 'D', 'Draw'] : h.game.result.winner === h.color ? ['w', 'W', 'Won'] : ['l', 'L', 'Lost']));
  const who = me?.name ?? (prefs.name || 'Player');
  const level = me ? climb(me.rating, gamesPlayed(me)) : null;
  el.innerHTML = `<h2>Profile</h2>${whyCard()}${checkCard()}
    ${me ? socialCards() : ''}
    <div class="card pf-head"><div class="pf-art">${face(who, me?.photo)}<img class="rank-big ${level && !isPlacing(gamesPlayed(me)) ? '' : 'locked'}" alt="" src="${rankArt(level?.name)}"></div><strong>${esc(who)} ${crownMark(me?.crown)}</strong>
      ${level ? `<div class="rankup"><div><b>${esc(level.name)}</b><span>Elo ${me.rating}</span></div><i><u style="--to:${Math.min(1, level.share)}"></u></i></div>` : ''}</div>
    <div class="card">
      <div class="kpis"><div><span>Elo</span><strong>${me?.rating ?? '—'}</strong></div><div><span>Best</span><strong>${me?.best ?? '—'}</strong></div><div><span>Games</span><strong>${big(played)}</strong></div><div><span>Balance</span><strong>${money(me ? online$() : wallet('w'))}</strong></div></div>
      <div class="line total-won"><span>Total won</span><b>${ICON(starIcon)} ${usd(me?.won ?? 0)}</b></div>
      ${ratingChart(me?.history ?? [])}${eloChanges(me?.history ?? [], me?.startRating ?? 1200)}</div>
    <div class="card record-card">
      <div class="ring" style="background:${ring}"><div><strong>${played ? `${Math.round((wins / played) * 100)}%` : '—'}</strong><span>Win</span></div></div>
      <dl><div class="w"><dt>Won</dt><dd>${big(wins)}</dd></div><div class="l"><dt>Lost</dt><dd>${big(losses)}</dd></div><div class="d"><dt>Drawn</dt><dd>${big(draws)}</dd></div></dl>
    </div>
    ${me ? ladderCard() + badgeCard() : ''}
    ${me?.streak ? `<div class="streaks"><div><img class="flame" alt="" src="${dayArt}"><span><b>${me.streak.days}</b><small>Day streak</small></span></div><div><img class="bolt" alt="" src="${streakArt}"><span><b>${me.streak.wins}</b><small>Win streak</small></span></div></div>` : ''}
    ${form.length ? `<div class="card"><span>Last games</span><div class="form">${form.map(([k, letter, word]) => `<i class="${k}" title="${word}">${letter}</i>`).join('')}</div></div>` : ''}
    ${ownerCard()}${isOwner ? ownerSocialCards(ownerSocial) + ownerTourCard(ownerSocial) + ownerAutoCard(ownerSocial?.auto, toursOn()) : ''}
    <div class="card"><label class="field"><span>Display name</span><input type="text" maxlength="20" data-name value="${esc(me?.name ?? prefs.name)}"></label></div>`;
  wireGiftCards(el);
  wireOwnerSocial(el);
  wireOwnerTour(el);
  wireOwnerAuto(el);
  el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => openPage(b.dataset.go)));
  el.querySelector('[data-claim]')?.addEventListener('click', claimCheck);
  const promoForm = el.querySelector('[data-newpromo]');
  if (promoForm) {
    const updatePreview = () => {
      const required = promoForm.elements.requireTopup.checked;
      promoForm.elements.min.disabled = !required;
      promoForm.elements.firstOnly.disabled = !required;
      const f = new FormData(promoForm);
      const amount = (key) => { const n = parseUsd(f.get(key)); return Number.isFinite(n) && n > 0 ? n : 0; };
      const date = f.get('ends');
      const ends = date ? Date.parse(`${date}T23:59:59.999Z`) : null;
      promoForm.querySelector('[data-promo-preview] svg').innerHTML = promoInk({
        code: String(f.get('code') ?? '').trim().toUpperCase(), bonus: amount('bonus'), min: amount('min'),
        uses: Math.max(0, Number(f.get('uses')) || 0), firstOnly: f.has('firstOnly'), requireTopup: required, ends: Number.isFinite(ends) ? ends : null,
      });
    };
    promoForm.addEventListener('input', updatePreview);
    promoForm.addEventListener('change', updatePreview);
    updatePreview();
  }
  promoForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const number = (k) => (/^\d+$/.test(f.get(k).trim()) ? Number(f.get(k)) : -1);
    net.send({ type: 'promo_new', code: f.get('code'), bonus: parseUsd(f.get('bonus')), min: f.has('min') ? parseUsd(f.get('min')) : 0, uses: number('uses'), ends: f.get('ends'), firstOnly: f.has('firstOnly'), requireTopup: f.has('requireTopup') });
  });
  el.querySelectorAll('[data-code]').forEach((box) => (box.onchange = () => net.send({ type: 'promo_switch', code: box.dataset.code, on: box.checked })));
  el.querySelectorAll('[data-link]').forEach((input) => (input.onfocus = () => input.select()));
  el.querySelector('[data-welcome]')?.addEventListener('change', (e) => net.send({ type: 'welcome_switch', on: e.target.checked }));
  el.querySelector('[data-name]').onchange = (e) => {
    if (e.target.value.trim().toLowerCase() === '/unlimited') {
      e.target.value = me?.name ?? prefs.name;
      return secret();
    }
    prefs.name = e.target.value.trim();
    save('prefs', prefs);
    if (prefs.name) net.send({ type: 'name', name: prefs.name });
  };
}

/* ---------- dialogs ---------- */

function openDialog(selector, title, body) {
  const d = $(selector);
  if (d.open) d.close();
  d.classList.remove('win');
  d.innerHTML = `<div class="dialog-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${ICON(closeIcon)}</button></div><div class="dialog-body">${body}</div>`;
  d.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  backButton(true);
  return d;
}

function closeDialogs() {
  for (const d of document.querySelectorAll('dialog[open]:not(#gate, #private)')) d.close();
}

for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.addEventListener('close', () => backButton(Boolean($('dialog[open]'))));
}

function confirmDialog(title, text, label, fn, art) {
  const d = openDialog('#modal', title, `${art ? `<img class="ask-art" alt="" src="${art}">` : ''}<p class="lines">${esc(text)}</p><div class="row"><button data-no>Cancel</button><button class="primary" data-yes>${esc(label)}</button></div>`);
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
    ? `<h2>18 and over only</h2><p>Chessbuck is for adults, so you can’t play.</p><button data-back>Go back</button>`
    : `<div class="gate-art">${backdrop('play')}${scene('hero')}</div><h2>Welcome to Chessbuck</h2>
      <div class="gate-points"><span><img alt="" src="${PIECES.wN}">Chess with friends</span><span><img alt="" src="${starIcon}">Play euros in the pot</span><span><img alt="" src="${trophyArt}">Play money only</span></div>
      <h3>Before you play</h3><ul class="terms">${terms({ cut, minCut, step: starsOf(step) }).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <button class="primary big" data-yes autofocus>I’m over 18 and I accept</button><button data-no>Decline</button>`;
  gate.querySelector('[data-yes]')?.addEventListener('click', () => {
    save('rules2', true);
    net.send({ type: 'consent', adult: true });
    gate.remove();
    lookAtLink();
    offerElo();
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
  if (!SOLO) return showTab('play');
  const d = openDialog('#sheet', 'New game', `
    <div class="row seg">${Object.entries(TIME_CONTROLS).map(([k, t]) => `<button data-tc="${k}" aria-pressed="${k === prefs.tc}">${t.label}</button>`).join('')}</div>
    ${whyCard(false)}
    ${net.available ? `<button class="primary big" data-quick>${net.blocked ? 'Play in Telegram' : 'Quick Play online'}</button>${net.blocked ? '' : '<button data-lobby>Create a game</button>'}` : ''}
    <p class="muted">Every move adds to the pot and the winner takes it, less ${cut}%. You can lose your play euros.</p>
    <p class="muted">${net.available ? `Pairs you with a live player within 100 Elo${me ? ` of your ${me.rating}` : ''}.` : 'This copy has no game server, so it plays pass and play only.'}</p>
    ${online && !online.game.result ? '<button class="primary" data-return>Return to your online game</button>' : ''}
    ${localActive() && (mode !== 'local' || local.paused) ? '<button data-resume>Resume pass and play</button>' : ''}
    <button data-local>New pass and play game</button>
    <button data-history>${ICON(clockIcon)} Past games</button>`);
  d.querySelectorAll('[data-tc]').forEach((b) => (b.onclick = () => {
    prefs.tc = b.dataset.tc;
    save('prefs', prefs);
    d.querySelectorAll('[data-tc]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  d.querySelector('[data-quick]')?.addEventListener('click', () => { d.close(); if (net.blocked) playInTelegram(); else quickPlay(prefs.tc); });
  d.querySelector('[data-lobby]')?.addEventListener('click', () => { d.close(); openCreate(); });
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

// How far the Elo is from the next rank name.
function climb(rating, games) {
  if (games != null && isPlacing(games)) return { name: `Qualification ${games} of ${PLACEMENT_GAMES}`, share: games / PLACEMENT_GAMES, note: `${PLACEMENT_GAMES - games} more to get your rank` };
  const at = RANKS.findIndex(([from]) => rating >= from);
  const [from, name] = RANKS[at];
  if (!at) return { name, share: 1, note: 'Top rank' };
  const [next, nextName] = RANKS[at - 1];
  const floor = from || next - 200;
  return { name, share: Math.max(0.04, (rating - floor) / (next - floor)), note: `${next - rating} more to ${nextName}` };
}

function showResult() {
  const g = current();
  if (!g.result) return;
  const change = mode === 'online' ? online.ratingChange?.[online.color] : null;
  const rating = change != null ? online.players[online.color].rating + change : null;
  const pot = mode === 'online' ? online.pot : g.pot;
  const tourGame = mode === 'online' && Boolean(online.tour);
  const side = mode === 'online' ? online.color : g.result.winner;
  const gain = side ? pot?.delta[side] ?? 0 : 0;
  const { winner, reason } = g.result;
  const aborted = reason === 'aborted';
  const won = Boolean(winner) && (mode !== 'online' || winner === online.color);
  // A winner is shown everything that comes to them: the pot less the game's share, their own part included.
  const whole = won && pot ? cents(pot.pot - pot.cut) : null;
  const shown = whole ?? gain;
  const title = aborted ? 'Game aborted' : !winner ? 'Draw' : mode === 'online' ? (won ? 'You won' : 'You lost') : `${winner === 'w' ? 'White' : 'Black'} wins`;
  const rank = rating != null ? climb(rating, online.players[online.color].games + 1) : null; // this game counts too
  const streak = mode === 'online' ? me?.streak : null;
  const d = openDialog('#modal', title, `<div class="result-art ${winner ? 'bright' : ''}">${scene(winner === 'w' ? 'winw' : winner === 'b' ? 'lose' : 'draw')}</div>
    <p class="how">${esc(resultText())}</p>
    ${side && !aborted && !tourGame ? `<div class="prize ${gain < 0 ? 'minus' : ''}">${ICON(starIcon)}<b data-gain>${gain$(shown)}</b></div>` : ''}
    ${whole != null && !tourGame ? `<p class="split">${usd(cents(whole - gain))} of it was yours, ${usd(gain)} is profit</p>` : ''}
    ${aborted || tourGame ? '' : `<p class="split">Pot ${usd(pot?.pot ?? 0)}, the game keeps ${usd(pot?.cut ?? 0)} · ${many(Math.ceil(g.moves.length / 2), 'move')}</p>`}
    ${streak && (streak.wins > 1 || streak.days > 1) ? `<div class="chips">${streak.wins > 1 && won ? `<span><img alt="" src="${streakArt}"><b>${streak.wins}</b> wins in a row</span>` : ''}${streak.days > 1 ? `<span><img alt="" src="${dayArt}"><b>${streak.days}</b> day streak</span>` : ''}</div>` : ''}
    ${rank ? `<div class="rankup with-badge"><img alt="" src="${rankArt(rank.name)}"><div><b>${esc(rank.name)}</b><span>Elo ${rating} <em class="${change < 0 ? 'down' : 'up'}">${change >= 0 ? '+' : ''}${change}</em></span></div><i><u style="--to:${Math.min(1, rank.share)}"></u></i></div>` : ''}
    <button class="primary big" data-again>${tourGame ? 'Back to the tournament' : 'Play again'}</button>
    <div class="row"><button data-review>Review</button><button data-home>Home</button></div>`);
  d.classList.add('win');
  payday(d, shown, gain$, starIcon);
  if (won) {
    haptic('heavy');
  }
  d.querySelector('[data-review]').onclick = () => { d.close(); showMoves(); };
  d.querySelector('[data-home]').onclick = () => { d.close(); showTab('play'); };
  d.querySelector('[data-again]').onclick = () => {
    if (tourGame) { d.close(); askTour(); return showTab('tour'); }
    // Online: ask the same player. The result stays up behind the request.
    if (mode === 'online') return askRematch(online.id);
    d.close();
    showTab('play');
    if (!SOLO) openCreate();
    else if (mode === 'online') quickPlay(g.tc);
    else newLocal(g.tc);
  };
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
  }, resignArt);
}

function offerDraw() {
  if (mode === 'online') return net.send({ type: 'draw', gameId: online.id, accept: true });
  confirmDialog('Agree to a draw?', 'Both players accept a draw.', 'Draw', () => {
    finish(local.game, null, 'agreement', Date.now());
    endLocal();
    render();
    announce();
  }, offerArt);
}

/* ---------- start ---------- */

$('#wallet').onclick = () => { dollarsTab = false; showTab('stars'); };
$('#back').innerHTML = ICON(prevIcon);
initElo({
  net, notify,
  show: () => { if (tab !== 'elo') showTab('elo'); },
  leave: () => showTab('play'),
  changed: () => { if (tab === 'elo') renderPage(); },
  accepted: () => load('rules2', false),
  busy: () => table,
});
initOwnerTest({ net, notify, esc, rerender: () => tab === 'stars' && renderPage() }); // ownertest
initTour({
  net, esc, face, ICON, starIcon, big, money, notify, showTab,
  tab: () => tab,
  offset: () => offset,
  changed: () => {
    if (tab === 'tour') renderPage();
    else if (tab === 'play' && !table) renderHome();
  },
});
initSocial({
  net, esc, face, ICON, starIcon, big, money, notify, showTab, openDialog, openCreate,
  offset: () => offset,
  accepted: () => load('rules2', false),
  opponent: () => (online ? online.players[online.color === 'w' ? 'b' : 'w'].name : 'Your opponent'),
  changed: () => { homeKey = ''; if (tab === 'play' && !table) renderHome(); else renderPage(); },
});
$('#back').onclick = goBack;
// Every button answers a press on phones that can.
addEventListener('click', (e) => e.target.closest('button') && haptic('light'), true);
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
    haptic('heavy');
  }
}

let seenAt = 0;
setInterval(() => {
  if (mode === 'local' && !local.paused && !local.game.result && Date.now() - seenAt > 1000) save('seen', (seenAt = Date.now()));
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

pauseAfterRestart();
showTab('play');
render();
ageGate();
initTelegram(() => ($('dialog[open]') ? closeDialogs() : goBack())).then(() => net.connect());
serverStatus().then((status) => {
  if (status.private && !me) showPrivate(status);
});

thaw();
