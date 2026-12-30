// The big pictures: one subject each, drawn from the same set as the board pieces and the star.
const files = import.meta.glob(['./art/scene/*.webp', './art/star.webp'], { eager: true, query: '?url', import: 'default' });
const src = (key) => files[`./art/scene/${key}.webp`];
const img = (key, cls) => `<img class="${cls}" alt="" draggable="false" src="${key === 'star' ? files['./art/star.webp'] : src(key)}">`;

const PICTURES = {
  hero: [['wR', 'main']],
  create: [['wR', 'main']],
  treasure: [['chest', 'main']],
  trophy: [['trophy', 'main']],
  clock: [['clock', 'main']],
  open: [['openroom', 'main']],
  gift: [['gift', 'main']],
  winw: [['wK', 'k stand'], ['bK', 'k fallen']],
  lose: [['bK', 'k stand'], ['wK', 'k fallen']],
  draw: [['wK', 'k stand'], ['bK', 'k stand']],
};

export function scene(name) {
  return `${AT[name] ? backdrop(AT[name]) : ''}<span class="pic pic-${name}"><span>${PICTURES[name].map(([key, cls]) => img(key, cls)).join('')}</span></span>`;
}

// The place behind each card on the main screen. It fills the whole card: a price chart on the wall, a
// ledge below, and the picture stands on the line between them.
const EDGE = '#2a1206';
const UP = ['#4ec96f', '#2f9e55'], DOWN = ['#e8615a', '#b8433e'];
const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, ink, w = 1.4, extra = '') => P(d, 'none', `stroke="${ink}" stroke-width="${w}" ${extra}`);
const range = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
const wall = (body) => `<svg class="bg-wall" viewBox="0 0 600 240" preserveAspectRatio="xMidYMax slice">${body}</svg>`;
const floor = (body) => `<svg class="bg-floor" viewBox="0 0 600 100" preserveAspectRatio="none">${body}</svg>`;

const grid = () => range(-160, 241, 48).map((y) => line(`M0,${y} H600`, '#2a2c33', 1.5)).join('');
// A rising line behind the picture, like the graphs on the game cards.
const RISE = 'M0,206 C150,202 260,188 360,158 S520,82 600,40';
const chart = () => wall(P('M0,-200 H600 V240 H0Z', '#1c1d22') + grid() + P(`${RISE} V240 H0Z`, '#2f9cf41f') + line(RISE, '#2f9cf4', 4));
const ledge = () => floor(P('M0,0 H600 V100 H0Z', '#23252b') + line('M0,1 H600', '#2a2c33', 2, 'vector-effect="non-scaling-stroke"'));

// Nobody is waiting: only the wind goes by, with a stray leaf.
const GUSTS = [
  'M-20 46C40 30 104 66 176 48C214 38 244 44 246 62C248 78 222 82 214 70C208 60 220 50 232 56',
  'M-30 98C50 118 126 74 208 92C266 106 318 92 420 70',
  'M-10 140C62 122 122 156 190 140C244 126 300 122 312 140C320 156 296 166 286 154C280 146 290 136 302 140',
  'M40 76C120 62 190 82 264 30C280 18 306 16 314 30C320 44 300 54 292 42',
  'M120 166C190 180 270 150 420 158',
];
const LEAF = '<svg viewBox="0 0 40 40"><path d="M5 34C6 16 18 5 36 4C36 22 25 34 5 34Z" fill="#d9822b" stroke="#2e1306" stroke-width="3" stroke-linejoin="round"/><path d="M5 34C14 26 22 18 29 11M15 25l-1-8M20 20l8 1" fill="none" stroke="#2e1306" stroke-width="2" stroke-linecap="round"/></svg>';
export const wind = () => `<span class="wind" aria-hidden="true">
  <svg class="gusts" viewBox="0 0 390 190" preserveAspectRatio="none">${GUSTS.map((d, i) => `<g class="g${i}"><path class="edge" pathLength="100" d="${d}"/><path pathLength="100" d="${d}"/></g>`).join('')}</svg>
  <span class="leaf l1">${LEAF}</span><span class="leaf l2">${LEAF}</span></span>`;

const place = () => chart() + ledge();
const PLACES = Object.fromEntries(['play', 'hall', 'gift', 'open', 'cups', 'vault', 'lost', 'won', 'tour'].map((k) => [k, place]));
// pictures that bring their own place with them (the main screen cards add theirs themselves)
const AT = { create: 'play', trophy: 'cups', treasure: 'vault', winw: 'won', lose: 'lost', draw: 'lost' };
export const backdrop = (name) => `<span class="bg bg-${name}" aria-hidden="true">${PLACES[name]()}</span>`;
