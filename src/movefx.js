// What a move looks like: a puff where the piece lands, shards when something is taken, a red alarm for check,
// a flash and falling stars for mate. All of it is drawn over the board and never takes a tap.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function bit(layer, cls, x, y, frames, ms, delay = 0) {
  const el = document.createElement('i');
  el.className = cls;
  el.style.left = `${x}%`;
  el.style.top = `${y}%`;
  layer.append(el);
  el.animate(frames, { duration: ms, delay, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'both' }).onfinish = () => el.remove();
  return el;
}
export function fxMove({ square, flipped, capture, check, mate, star }) {
  const wrap = document.querySelector('.board-wrap');
  if (!wrap || still()) return;
  let layer = wrap.querySelector('.movefx');
  if (!layer) wrap.append((layer = Object.assign(document.createElement('div'), { className: 'movefx' })));
  const file = square.charCodeAt(0) - 97;
  const rank = +square[1] - 1;
  const x = ((flipped ? 7 - file : file) + 0.5) * 12.5;
  const y = ((flipped ? rank : 7 - rank) + 0.5) * 12.5;
  bit(layer, 'fx-ring', x, y, [{ scale: '.3', opacity: 1 }, { scale: '1.7', opacity: 0 }], 520, 110);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    bit(layer, 'fx-puff', x, y + 4, [{ translate: '0 0', scale: '.4', opacity: 0.9 }, { translate: `${Math.cos(a) * 28}px ${Math.sin(a) * 12}px`, scale: '1.5', opacity: 0 }], 520, 110);
  }
  if (capture) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 30 + Math.random() * 62;
      bit(layer, i % 3 ? 'fx-chip' : 'fx-spark', x, y, [{ translate: '0 0', rotate: '0deg', opacity: 1 }, { translate: `${Math.cos(a) * d}px ${Math.sin(a) * d - 20}px`, rotate: `${Math.random() * 500 - 250}deg`, opacity: 1, offset: 0.55 }, { translate: `${Math.cos(a) * d * 1.2}px ${Math.sin(a) * d + 34}px`, rotate: `${Math.random() * 700 - 350}deg`, opacity: 0 }], 800, 90);
    }
    wrap.animate([0, -7, 6, -4, 2, 0].map((v) => ({ translate: `${v}px 0` })), { duration: 340, delay: 110 });
  }
  if (check || mate) bit(layer, 'fx-alarm', 50, 50, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0.3, offset: 0.5 }, { opacity: 0.9, offset: 0.7 }, { opacity: 0 }], 1200);
  if (mate) {
    bit(layer, 'fx-flash', 50, 50, [{ opacity: 0.95 }, { opacity: 0 }], 700);
    for (let i = 0; i < 34; i++) {
      const el = bit(layer, 'fx-star', Math.random() * 100, -6, [{ translate: '0 0', rotate: '0deg', opacity: 1 }, { translate: `${Math.random() * 60 - 30}px ${wrap.clientHeight * (0.7 + Math.random() * 0.4)}px`, rotate: `${Math.random() * 600 - 300}deg`, opacity: 0 }], 1500 + Math.random() * 900, Math.random() * 600);
      el.style.backgroundImage = `url("${star}")`;
    }
  }
}
