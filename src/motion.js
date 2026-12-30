// How things move: like heavy wooden pieces on a table. Wind up, fly, hit, freeze for a blink, and
// everything near feels it. Hard stops instead of soft fades. Nothing ever waits for any of it.
import { haptic } from './telegram.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fresh = (el) => el.getAnimations().forEach((a) => a.cancel());
const SLAM = 'cubic-bezier(.7,0,1,.6)'; // slow to start, fastest at the moment of impact
const SNAP = 'cubic-bezier(.1,.9,.2,1)'; // away at once
const at = (ms, fn) => setTimeout(fn, ms);

// ---- the board ----

export const FLIGHT = 230; // ms from leaving a square to hitting the next

// Crouch, leap, hang, slam. `from`/`to` are board x, y. `weight`: 0 a move, 1 a capture, 2 the mating blow.
export function glide(piece, from, to, code, weight = 0) {
  if (still()) return;
  const art = piece.firstChild;
  const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const high = (code[1] === 'N' ? 95 : Math.min(55, 24 + far * 7)) + weight * 30;
  const lean = Math.max(-18, Math.min(18, (to[0] - from[0]) * 7));
  fresh(art);
  art.animate([
    { translate: '0 0', scale: '1 1', rotate: '0deg', easing: 'ease-out' },
    { translate: '0 6%', scale: '1.2 .78', rotate: `${-lean / 2}deg`, offset: 0.16, easing: SNAP },
    { translate: `0 ${-high}%`, scale: '1.16 1.34', rotate: `${lean}deg`, offset: 0.52, easing: 'linear' },
    { translate: `0 ${-high * 1.08}%`, scale: '1.28 1.28', rotate: `${lean}deg`, offset: 0.68, easing: SLAM },
    { translate: '0 0', scale: '.86 1.24', rotate: '0deg' },
  ], { duration: FLIGHT });
  land(piece, FLIGHT, weight);
}

// The hit: flat as it can go, held for a beat, then it rings out.
export function land(piece, delay = 0, weight = 0) {
  if (still()) return haptic(weight ? 'medium' : 'light');
  const hold = 0.16 + weight * 0.07;
  piece.firstChild.animate([
    { scale: `${1.42 + weight * 0.12} ${0.6 - weight * 0.06}` },
    { scale: `${1.42 + weight * 0.12} ${0.6 - weight * 0.06}`, offset: hold, easing: SNAP },
    { scale: '.84 1.2', offset: hold + 0.22 },
    { scale: '1.1 .92', offset: hold + 0.44 },
    { scale: '.97 1.03', offset: hold + 0.62 },
    { scale: '1 1' },
  ], { duration: 300 + weight * 90, delay });
  at(delay, () => haptic(weight > 1 ? 'heavy' : weight ? 'medium' : 'light'));
}

// The pieces standing nearby jump when something lands next to them.
export function shockwave(pieces, spot, place, weight = 0) {
  if (still()) return;
  const reach = [1.5, 3, 12][weight];
  for (const [square, p] of pieces) {
    const [x, y] = place(square);
    const d = Math.hypot(x - spot[0], y - spot[1]);
    if (!d || d > reach || p.img === undefined) continue;
    const high = ([14, 34, 62][weight]) / Math.sqrt(d);
    const tip = (x >= spot[0] ? 1 : -1) * high * 0.3;
    p.img.firstChild.animate([
      { translate: '0 0', rotate: '0deg', easing: SNAP },
      { translate: `0 ${-high}%`, rotate: `${tip}deg`, offset: 0.42, easing: SLAM },
      { translate: '0 0', rotate: '0deg', scale: '1.12 .86', offset: 0.78 },
      { translate: '0 0', scale: '1 1' },
    ], { duration: 240 + weight * 70, delay: FLIGHT + d * 30, composite: 'add' });
  }
}

// A taken piece goes white for an instant and breaks into its own splinters.
const SHARDS = [
  ['0 0, 55% 0, 42% 38%, 0 30%', -1, 1.5], ['55% 0, 100% 0, 100% 34%, 42% 38%', 1, 1.6],
  ['0 30%, 42% 38%, 56% 62%, 0 68%', -1.4, 0.8], ['42% 38%, 100% 34%, 100% 70%, 56% 62%', 1.3, 0.9],
  ['0 68%, 56% 62%, 45% 100%, 0 100%', -0.8, 0.35], ['56% 62%, 100% 70%, 100% 100%, 45% 100%', 0.9, 0.45],
];
export function knock(piece, dir, done) {
  if (still()) return done();
  const art = piece.firstChild;
  const push = Math.sign(dir[0]) * 45;
  piece.style.zIndex = 2;
  at(FLIGHT - 20, () => {
    art.style.filter = 'brightness(0) invert(1)';
    at(90, () => {
      for (const [shape, side, up] of SHARDS) {
        const bit = art.cloneNode();
        bit.style.filter = 'drop-shadow(0 2px 1px #0009)';
        bit.style.clipPath = `polygon(${shape})`;
        piece.append(bit);
        const x = side * (60 + Math.random() * 60) + push;
        const spin = side * (120 + Math.random() * 260);
        bit.animate([
          { translate: '0 0', rotate: '0deg', scale: '1', opacity: 1, easing: SNAP },
          { translate: `${x * 0.55}% ${-up * 85}%`, rotate: `${spin * 0.5}deg`, scale: '1.06', opacity: 1, offset: 0.4, easing: SLAM },
          { translate: `${x}% ${70 + Math.random() * 60}%`, rotate: `${spin}deg`, scale: '.9', opacity: 1, offset: 0.88 },
          { translate: `${x * 1.04}% ${70 + Math.random() * 60}%`, rotate: `${spin}deg`, scale: '.6', opacity: 0 },
        ], { duration: 640, fill: 'forwards' });
      }
      art.remove();
      at(660, done);
    });
  });
}

// The whole board takes the hit: hard jumps, no easing between them.
export function punch(weight = 1) {
  const wrap = document.querySelector('.board-wrap');
  if (!wrap || still()) return;
  const s = weight;
  const jolt = [[0, 0], [0, 9], [-7, -6], [6, 4], [-4, -2], [2, 1], [0, 0]];
  wrap.animate(jolt.map(([x, y]) => ({ translate: `${x * s}px ${y * s}px` })), { duration: 250 + 60 * s, delay: FLIGHT, easing: 'steps(12, end)' });
}

// The king in check jumps out of his skin.
export function flinch(piece) {
  if (!piece || still()) return;
  piece.firstChild.animate([
    { translate: '0 0', rotate: '0deg' }, { translate: '0 -45%', rotate: '0deg', offset: 0.2 },
    { translate: '0 0', rotate: '-24deg', offset: 0.36 }, { rotate: '21deg', offset: 0.52 },
    { rotate: '-15deg', offset: 0.68 }, { rotate: '9deg', offset: 0.84 }, { translate: '0 0', rotate: '0deg' },
  ], { duration: 520, delay: FLIGHT + 60, composite: 'add' });
}

// Mate: a white blink, then the camera snaps onto the king and the lights go out around him.
export function mateCamera(x, y) {
  const wrap = document.querySelector('.board-wrap');
  if (!wrap || still()) return;
  at(FLIGHT, () => {
    const flash = document.createElement('i');
    flash.className = 'mate-flash';
    wrap.append(flash);
    at(90, () => flash.remove());
    at(220, () => haptic('heavy'));
  });
  at(FLIGHT + 260, () => {
    const dim = document.createElement('i');
    dim.className = 'mate-dim';
    dim.style.setProperty('--x', `${x}%`);
    dim.style.setProperty('--y', `${y}%`);
    wrap.append(dim);
    at(1300, () => dim.remove());
    wrap.style.transformOrigin = `${x}% ${y}%`;
    wrap.animate([
      { scale: '1', easing: SNAP }, { scale: '1.34', offset: 0.08 }, { scale: '1.24', offset: 0.14 }, { scale: '1.3', offset: 0.9, easing: SLAM }, { scale: '1' },
    ], { duration: 1300 }).onfinish = () => { wrap.style.transformOrigin = ''; };
  });
}

// Big words that are stamped on one letter at a time.
export function slam(el, words) {
  el.setAttribute('aria-label', words);
  el.replaceChildren(...[...words].map((c, i) => {
    const s = document.createElement('span');
    s.textContent = c;
    s.style.setProperty('--i', i);
    s.setAttribute('aria-hidden', 'true');
    return s;
  }));
}

// ---- money ----

const coinAt = (host, src) => {
  const coin = document.createElement('img');
  coin.src = src;
  coin.alt = '';
  coin.className = 'flying';
  host.append(coin);
  return coin;
};
const clink = (to) => {
  to.animate([{ scale: '1 1' }, { scale: '1.16 .8', offset: 0.25 }, { scale: '.94 1.1', offset: 0.6 }, { scale: '1 1' }], { duration: 150 });
  haptic('light');
};

// Coins are tossed up one after another and drop into place with a clink each.
export function flyCoins(from, to, count, src) {
  if (!from || !to || still()) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const host = document.querySelector('dialog[open]') ?? document.body;
  for (let i = 0; i < count; i++) {
    const coin = coinAt(host, src);
    const x = a.x + a.width / 2 - 10;
    const y = a.y + a.height / 2 - 10;
    const ex = b.x + b.width / 2 - 10 + (Math.random() - 0.5) * 30;
    const ey = b.y + b.height / 2 - 10;
    const top = Math.min(y, ey) - 40 - Math.random() * 40;
    coin.animate([
      { transform: `translate(${x}px, ${y}px) scale(.6) rotateY(0deg)`, easing: SNAP },
      { transform: `translate(${x + (ex - x) * 0.55}px, ${top}px) scale(1.5) rotateY(360deg)`, offset: 0.52, easing: SLAM },
      { transform: `translate(${ex}px, ${ey}px) scale(.9) rotateY(720deg)` },
    ], { duration: 440, delay: i * 80, fill: 'backwards' }).onfinish = () => { coin.remove(); clink(to); };
  }
}

// "+$0.15" stamped beside the pot.
export function rise(anchor, text) {
  if (!anchor || still()) return;
  const box = anchor.getBoundingClientRect();
  if (!box.width) return;
  const el = document.createElement('b');
  el.className = 'rise-tag';
  el.textContent = text;
  el.style.left = `${box.right - 34}px`;
  el.style.top = `${box.top + box.height / 2}px`;
  document.body.append(el);
  // Room is left for the stamp, which starts bigger than it ends.
  el.style.left = `${Math.max(8, Math.min(box.right - 34, innerWidth - el.offsetWidth * 1.3 - 14))}px`;
  el.animate([
    { opacity: 1, scale: '1.4', rotate: '-14deg', easing: SLAM },
    { opacity: 1, scale: '.9', rotate: '-6deg', offset: 0.12 },
    { opacity: 1, scale: '1.1', rotate: '-6deg', offset: 0.18 },
    { opacity: 1, scale: '1', rotate: '-6deg', offset: 0.85 },
    { opacity: 0, scale: '.4', rotate: '-6deg' },
  ], { duration: 850, delay: 520, fill: 'both' }).onfinish = () => el.remove();
}

// ---- screens ----

// The result: the amount ratchets up, coins drop into it, and the final figure is stamped.
export function payday(dialog, gain, money, src) {
  const b = dialog.querySelector('[data-gain]');
  if (!b || !(gain > 0) || still()) return;
  const final = b.textContent;
  const TICKS = 12;
  const start = 520;
  b.textContent = money(0);
  for (let i = 1; i <= TICKS; i++) {
    at(start + i * 70, () => {
      if (!b.isConnected) return;
      b.textContent = i === TICKS ? final : money(Math.floor(((gain * i) / TICKS) * 10) / 10);
      const box = b.parentElement;
      const r = box.getBoundingClientRect();
      const coin = coinAt(dialog, src);
      const x = r.x + r.width / 2 - 10 + (Math.random() - 0.5) * 110;
      const y = r.y + r.height / 2 - 10;
      coin.animate([
        { transform: `translate(${x}px, ${y - 190}px) scale(1.5) rotateY(0deg)`, easing: SLAM },
        { transform: `translate(${x}px, ${y}px) scale(1.1) rotateY(540deg)` },
      ], { duration: 260 }).onfinish = () => { coin.remove(); clink(box); };
    });
  }
  at(start + TICKS * 70 + 300, () => {
    if (!b.isConnected) return;
    haptic('heavy');
    b.parentElement.animate([{ scale: '1' }, { scale: '1.55', rotate: '-6deg', offset: 0.18 }, { scale: '.9', offset: 0.4 }, { scale: '1.08', offset: 0.65 }, { scale: '1' }], { duration: 420 });
    dialog.animate([[0, 0], [0, 7], [-5, -4], [3, 2], [0, 0]].map(([x, y]) => ({ translate: `${x}px ${y}px` })), { duration: 240, delay: 80, easing: 'steps(8, end)' });
  });
}

// A button goes down like a real key and springs back up.
export function initTouch() {
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('button');
    if (!b || b.disabled || still() || b.closest('.board-wrap')) return;
    const small = b.getBoundingClientRect().width < 200;
    b.animate([
      { translate: '0 0', scale: '1', filter: 'brightness(1)' },
      { translate: '0 5px', scale: small ? '.9' : '.955', filter: 'brightness(1.3)', offset: 0.18 },
      { translate: '0 5px', scale: small ? '.9' : '.955', filter: 'brightness(1.15)', offset: 0.42, easing: SNAP },
      { translate: '0 -3px', scale: small ? '1.08' : '1.02', filter: 'brightness(1)', offset: 0.7 },
      { translate: '0 0', scale: '1' },
    ], { duration: 260 });
  }, { passive: true });
}
