// One way of celebrating, used everywhere: rays turn, the picture jumps in, sparks burst, then it flies to
// where it belongs. It sits over the screen and never takes a tap, so nothing ever waits for it.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const queue = [];
let busy = false;

export function moment(options) {
  if (still()) return;
  queue.push(options);
  if (!busy) next();
}

function next() {
  const o = queue.shift();
  busy = Boolean(o);
  if (!o) return;
  const el = document.createElement('div');
  el.className = `moment ${o.tone ?? 'gold'}`;
  el.setAttribute('role', 'status');
  el.innerHTML = '<div class="m-rays"></div><div class="m-box"><img class="m-art" alt=""><b></b><small></small></div>';
  el.querySelector('img').src = o.art;
  el.querySelector('b').textContent = o.title;
  el.querySelector('small').textContent = o.sub ?? '';
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('i');
    const a = (i / 22) * Math.PI * 2;
    const d = 110 + Math.random() * 90;
    s.style.cssText = `--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--w:${8 + Math.random() * 14}px;--d:${Math.random() * 120}ms`;
    el.append(s);
  }
  // Dialogs sit above the page, so go inside the open one.
  (document.querySelector('dialog[open]') ?? document.body).append(el);
  const leave = () => {
    const art = el.querySelector('.m-art');
    const to = o.to && document.querySelector(o.to);
    const a = art.getBoundingClientRect();
    const b = to?.getBoundingClientRect();
    el.classList.add('out');
    if (b?.width) {
      art.animate([{ translate: '0 0', scale: '1' }, { translate: `${b.x + b.width / 2 - a.x - a.width / 2}px ${b.y + b.height / 2 - a.y - a.height / 2}px`, scale: '.12' }], { duration: 420, easing: 'cubic-bezier(.55,0,.6,1)', fill: 'forwards' }).onfinish = () => to.animate([{ scale: '1' }, { scale: '1.22', offset: 0.4 }, { scale: '1' }], { duration: 300 });
    }
    setTimeout(() => { el.remove(); next(); }, 440);
  };
  setTimeout(leave, o.ms ?? 1300);
}

// A wrong or used promo code: the box shakes and flashes.
export function refuse(node) {
  if (!node || still()) return;
  node.animate([0, -10, 9, -7, 5, -2, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 420 });
  node.animate([{ boxShadow: '0 0 0 3px #ff4a5a, 0 0 22px #ff4a5a' }, { boxShadow: '0 0 0 3px #ff4a5a00' }], { duration: 900 });
}

// The frost screen goes as soon as the pictures on screen are ready. It never adds waiting of its own.
export function thaw() {
  const el = document.getElementById('loader');
  if (!el) return;
  const ready = Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  Promise.race([ready, new Promise((r) => setTimeout(r, 5000))]).then(() => {
    el.classList.add('gone');
    setTimeout(() => el.remove(), 500);
  });
}
