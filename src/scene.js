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

const candle = ([x, y, h, up]) => {
  const [fill, shade] = up ? UP : DOWN;
  return line(`M${x},${y - 18} V${y + h + 18}`, EDGE, 7, 'stroke-linecap="round"')
    + `<rect x="${x - 12}" y="${y}" width="24" height="${h}" rx="3" fill="${fill}" stroke="${EDGE}" stroke-width="5"/><rect x="${x + 3}" y="${y + 3}" width="6" height="${h - 6}" fill="${shade}"/>`;
};
const CANDLES = [[62, 150, 40, 1], [104, 138, 28, 0], [146, 104, 62, 1], [188, 92, 34, 1], [230, 108, 28, 0], [370, 96, 34, 1], [412, 90, 30, 0], [454, 66, 56, 1], [496, 52, 40, 0], [538, 30, 62, 1]];
const grid = (ink) => range(0, 601, 50).map((x) => line(`M${x},-200 V240`, ink, 1.6)).join('') + range(-160, 241, 40).map((y) => line(`M0,${y} H600`, ink, 1.6)).join('');
const volume = () => [18, 30, 22, 40, 26, 48, 34, 38, 52, 36, 58, 46, 40, 66].map((h, i) => `<rect x="${14 + i * 42}" y="${240 - h}" width="28" height="${h + 6}" fill="#2b3a70" stroke="${EDGE}" stroke-width="3"/>`).join('');
const chart = (base = '#17213f', ink = '#27355f', candles = true) => wall(P('M0,-200 H600 V240 H0Z', base) + grid(ink) + (candles ? CANDLES.map(candle).join('') : '') + volume());
const ledge = () => floor(P('M0,0 H600 V100 H0Z', '#26335f') + P('M0,0 H600 V12 H0Z', '#35467c') + line('M0,1 H600', EDGE, 4, 'vector-effect="non-scaling-stroke"'));

const props = import.meta.glob('./art/props/*.webp', { eager: true, query: '?url', import: 'default' });
const thing = (name, cls) => `<img class="pr ${cls}" alt="" draggable="false" src="${props[`./art/props/${name}.webp`]}">`;
const coins = () => ['a', 'b', 'c'].map((k) => `<img class="pr coin ${k}" alt="" draggable="false" src="${files['./art/star.webp']}">`).join('');
const pawns = () => thing('pawnW', 'pawn a') + thing('pawnB', 'pawn c');
const RICH = {
  cups: () => thing('books', 'books') + pawns(),
  vault: coins,
  won: pawns,
  play: () => thing('lN', 'knight') + thing('lP', 'pawn a') + thing('dB', 'bishop') + thing('dP', 'pawn c')
    + `<img class="pr pile" alt="" draggable="false" src="${src('heap')}">`,
};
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

const quiet = () => chart('#1a2547', '#2a3964', false) + ledge();
const hall = () => chart() + ledge();
const PLACES = {
  play: hall, hall, gift: quiet, open: quiet, cups: hall, vault: hall, lost: hall, won: hall,
  tour: () => chart('#163a35', '#245048') + ledge(), // the tournament card
};
// pictures that bring their own place with them (the main screen cards add theirs themselves)
const AT = { create: 'play', trophy: 'cups', treasure: 'vault', winw: 'won', lose: 'lost', draw: 'lost' };
export const backdrop = (name) => `<span class="bg bg-${name}" aria-hidden="true">${PLACES[name]()}${RICH[name]?.() ?? ''}</span>`;
