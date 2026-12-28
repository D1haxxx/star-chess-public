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

// The place behind each card on the main screen. It fills the whole card: a wall above, a floor (or
// snow, or a shelf) below, and the picture stands on the line between them.
const INK = '#2a0a10';
const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, ink, w = 1.4, extra = '') => P(d, 'none', `stroke="${ink}" stroke-width="${w}" ${extra}`);
const range = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
const wall = (body) => `<svg class="bg-wall" viewBox="0 0 600 240" preserveAspectRatio="xMidYMax slice">${body}</svg>`;
const floor = (body) => `<svg class="bg-floor" viewBox="0 0 600 100" preserveAspectRatio="none">${body}</svg>`;

function castle(face = '#6c1c2a') {
  const top = 'M0,240 V96 ' + range(0, 600, 60).map((x) => `V74 H${x + 34} V96 H${x + 60}`).join(' ') + ' V240Z';
  const bricks = range(122, 240, 26).map((y, row) => line(`M0,${y} H600`, INK, 1.2) + range(row % 2 * 24, 600, 48).map((x) => line(`M${x},${y} v26`, INK, 1.2)).join('')).join('') + line('M0,96 H600', INK, 1.2);
  return wall((face === '#6c1c2a' ? far() : '') + P(top, face, `stroke="${INK}" stroke-width="1.6"`) + `<g opacity=".45">${bricks}</g>` + (face === '#6c1c2a' ? worn() : ''));
}

function boards(dark = '#6a1a27', light = '#8c2b34') { // a chessboard floor, seen from a little above
  const rows = [0, 20, 46, 100];
  const at = (i, y) => 300 + (i - 6) * 56 * (1 + y / 90);
  const tiles = rows.slice(0, -1).map((y0, j) => range(0, 12, 1).map((i) => { const y1 = rows[j + 1]; return P(`M${at(i, y0)},${y0} L${at(i + 1, y0)},${y0} L${at(i + 1, y1)},${y1} L${at(i, y1)},${y1}Z`, (i + j) % 2 ? dark : light); }).join('')).join('');
  return floor(tiles + line('M0,1 H600', INK, 3, 'vector-effect="non-scaling-stroke"'));
}

function night() {
  const dots = [[40, 60, 2], [120, 130, 1.4], [190, 40, 1.6], [262, 96, 1.2], [330, 150, 2], [405, 70, 1.4], [470, 120, 1.8], [548, 46, 1.2], [575, 160, 1.5], [90, 185, 1.2], [230, 190, 1.6], [500, 195, 1.3]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#c9d4ff" opacity=".55"/>`).join('');
  return wall(dots + P('M0,240 V212 C90,182 170,196 260,214 C350,184 450,176 600,206 V240Z', '#1c2850') + pines());
}
const snow = () => floor(P('M0,0 H600 V100 H0Z', '#485a94') + P('M0,42 C120,22 230,62 350,46 C450,32 530,44 600,36 V100 H0Z', '#3d4d83') + line('M0,1 H600', '#9fb0e6', 2.5, 'vector-effect="non-scaling-stroke"'));

function planks() {
  return wall(range(0, 600, 46).map((x, i) => P(`M${x},0 h46 V240 h-46Z`, i % 2 ? '#233260' : '#263766', 'stroke="#131c3a" stroke-width="1.4"')).join(''));
}
function shelf() {
  const under = range(0, 600, 46).map((x, i) => P(`M${x},0 h46 V100 h-46Z`, i % 2 ? '#1d2a52' : '#202e58', 'stroke="#131c3a" stroke-width="1.4" vector-effect="non-scaling-stroke"')).join('');
  return floor(under) + '<span class="bg-shelf"></span>';
}

const props = import.meta.glob('./art/props/*.webp', { eager: true, query: '?url', import: 'default' });
const thing = (name, cls) => `<img class="pr ${cls}" alt="" draggable="false" src="${props[`./art/props/${name}.webp`]}">`;
const torch = (side) => `<span class="torch ${side}"><i class="glow"></i>${thing('flame', 'fire')}${thing('torch', 'stick')}</span>`;

function far() { // towers beyond the wall
  return [[34, 30, 46], [252, 44, 30], [300, 18, 40], [548, 34, 44]].map(([x, y, w]) => P(`M${x},100 V${y} h${w / 5} v8 h${w / 5} v-8 h${w / 5} v8 h${w / 5} v-8 h${w / 5} V100Z`, '#8d2c34', `stroke="${INK}" stroke-width="1.2" opacity=".8"`)
    + P(`M${x + w / 2 - 4},${y + 30} v-9 q4,-7 8,0 v9Z`, '#ffc95a', 'opacity=".7"')).join('');
}
function worn() { // a few odd bricks, cracks and moss
  const odd = [[48, 122], [168, 148], [312, 174], [96, 200], [432, 122], [504, 174], [240, 122], [384, 200]].map(([x, y], i) => P(`M${x},${y} h48 v26 h-48Z`, i % 2 ? '#7d2631' : '#561420', 'opacity=".75"')).join('');
  const cracks = line('M140,150 l7,10 -4,8 9,9 M470,130 l-8,9 5,10 M360,205 l10,6 2,11', INK, 1.4);
return odd + cracks;
}
const pines = () => [[46, 206, 1], [86, 214, .7], [140, 192, .55], [452, 190, .6], [508, 204, .95], [556, 214, .7]].map(([x, y, k]) =>
  `<g transform="translate(${x} ${y}) scale(${k})" opacity=".85">${P('M0,-92 L20,-56 L9,-58 L28,-28 L14,-31 L36,0 L-36,0 L-14,-31 L-28,-28 L-9,-58 L-20,-56Z', '#1b3350', 'stroke="#0b1630" stroke-width="2"')}${P('M0,-92 L11,-72 L4,-75 L0,-68 L-5,-75 L-11,-72Z', '#aebbe8')}</g>`).join('');
const flakes = () => `<span class="snowfall">${range(0, 18, 1).map((i) => `<i style="left:${(i * 37) % 100}%;animation-delay:-${(i * 0.73) % 6}s;animation-duration:${5 + (i % 4)}s"></i>`).join('')}</span>`;
const prints = () => `<svg class="pr prints" viewBox="0 0 120 50">${[[10, 38, -20], [30, 30, -8], [50, 36, -18], [72, 22, -6], [92, 28, -16], [110, 14, -4]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="4" transform="rotate(${r} ${x} ${y})" fill="#1d2a55" stroke="#7385c0" stroke-width="1"/>`).join('')}</svg>`;

const coins = () => [['a', 'star'], ['b', 'star'], ['c', 'star']].map(([k]) => `<img class="pr coin ${k}" alt="" draggable="false" src="${files['./art/star.webp']}">`).join('');
const RICH = {
  cups: () => torch('left') + torch('right') + thing('books', 'books') + thing('pawnW', 'pawn a') + thing('pawnB', 'pawn c'),
  vault: () => torch('left') + torch('right') + thing('giftB', 'small l') + thing('giftG', 'small r') + coins(),
  won: () => torch('left') + torch('right') + thing('pawnW', 'pawn a') + thing('pawnB', 'pawn c'),
  lost: () => torch('left') + torch('right'),
  play: () => torch('left') + torch('right') + thing('flagA', 'flag one') + thing('flagB', 'flag two') + thing('lN', 'knight') + thing('lP', 'pawn a') + thing('dB', 'bishop') + thing('dP', 'pawn c')
    + `<img class="pr pile" alt="" draggable="false" src="${src('heap')}">`,
  gift: () => '<i class="beam"></i>' + prints() + thing('giftG', 'small l') + thing('giftB', 'small r') + flakes(),
  open: () => '<i class="lampglow"></i>' + torch('left') + torch('right'),
};
// Nobody is waiting: only the wind goes by, with a little snow and a stray leaf.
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
  ${Array.from({ length: 12 }, (_, i) => `<i class="fleck" style="top:${8 + (i * 37) % 74}%;--d:${(2.8 + (i % 5) * 0.55).toFixed(2)}s;--w:-${(i * 0.83).toFixed(2)}s;--s:${3 + (i % 3) * 2}px"></i>`).join('')}
  <span class="leaf l1">${LEAF}</span><span class="leaf l2">${LEAF}</span>
  <svg class="ground" viewBox="0 0 390 40" preserveAspectRatio="none"><path d="M0 40V22C70 4 130 12 196 22C262 32 320 6 390 16V40Z" fill="#4a5c94"/><path d="M0 40V34C80 22 150 34 230 32C300 30 340 24 390 30V40Z" fill="#7285bd"/></svg></span>`;

const PLACES = {
  play: () => castle() + boards(), gift: () => night() + snow(), open: () => PLACES.hall(),
  cups: () => PLACES.hall(), vault: () => PLACES.hall(), lost: () => PLACES.hall(), won: () => PLACES.play(),
  hall: () => castle('#2b3763') + boards('#232d52', '#35426f'), // trophy, chest, a lost or drawn game
  tour: () => castle('#27633f') + boards('#1d5034', '#2a6b46'), // the tournament card
};
// pictures that bring their own place with them (the main screen cards add theirs themselves)
const AT = { create: 'play', trophy: 'cups', treasure: 'vault', winw: 'won', lose: 'lost', draw: 'lost' };
export const backdrop = (name) => `<span class="bg bg-${name}" aria-hidden="true">${PLACES[name]()}${RICH[name]?.() ?? ''}</span>`;
