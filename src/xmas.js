// The Christmas dressing: falling snow, a string of lights and a gift that pops open.
// Nothing here takes input, and a phone set to reduce motion gets the lights standing still and no snow.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A drooping wire with a bulb every so often, drawn to the width it is given.
export function hangLights(el) {
  const draw = () => {
    const width = el.clientWidth;
    if (!width || el.dataset.width === String(width)) return;
    el.dataset.width = width;
    const swags = Math.max(2, Math.round(width / 130));
    const span = width / swags;
    let wire = 'M0 2';
    for (let i = 0; i < swags; i++) wire += ` Q${(i + 0.5) * span} 18 ${(i + 1) * span} 2`;
    const bulbs = [];
    const colors = ['#ff5a52', '#ffd34d', '#4fd07a', '#52b4ff', '#f07ad9'];
    for (let i = 0; i < swags; i++) {
      for (const [k, t] of [0.18, 0.5, 0.82].entries()) {
        const x = (i + t) * span;
        const y = 2 + 32 * t * (1 - t);
        const n = i * 3 + k;
        bulbs.push(`<i style="left:${x}px;top:${y}px;--c:${colors[n % colors.length]};--d:${(n % 4) * -0.55}s"></i>`);
      }
    }
    el.innerHTML = `<svg width="${width}" height="22" viewBox="0 0 ${width} 22"><path d="${wire}" fill="none" stroke="#2f4a38" stroke-width="2"/></svg>${bulbs.join('')}`;
  };
  new ResizeObserver(draw).observe(el);
  draw();
}

// Soft snow behind the menus in three depths, and now and then a big six-armed flake that turns as it
// falls. It stops on the board, when the app is hidden and when motion is reduced.
function drawFlake(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  g.lineCap = 'round';
  const r = size * 0.44;
  for (const [color, width] of [['rgba(120,160,235,.45)', size / 11], ['#f4f8ff', size / 24]]) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -r);
      for (const [at, len] of [[0.42, 0.26], [0.68, 0.18]]) {
        g.moveTo(-r * len, -r * (at + len * 0.8));
        g.lineTo(0, -r * at);
        g.lineTo(r * len, -r * (at + len * 0.8));
      }
      g.stroke();
      g.rotate(Math.PI / 3);
    }
  }
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i * Math.PI / 3) * r * 0.2, Math.sin(i * Math.PI / 3) * r * 0.2);
  g.closePath();
  g.stroke();
  return c;
}

// big flakes appear below the top bar and the page title, so they never cross them
const TOP = 170;

export function snow(canvas) {
  const ctx = canvas.getContext('2d');
  const sprite = drawFlake(96);
  const rand = (a, b) => a + Math.random() * (b - a);
  let flakes = [];
  let big = [];
  let next = 1;
  let last = 0;
  let raf = 0;
  let w = 0;
  let h = 0;
  const size = () => {
    const k = Math.min(2, devicePixelRatio || 1);
    w = innerWidth;
    h = innerHeight;
    canvas.width = w * k;
    canvas.height = h * k;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const count = Math.max(36, Math.min(96, Math.round((w * h) / 7000)));
    flakes = Array.from({ length: count }, (_, i) => {
      const depth = i % 8 === 0 ? 2 : i % 3 === 0 ? 1 : 0; // most are small and far
      return { x: rand(0, w), y: rand(0, h), r: [rand(0.7, 1.3), rand(1.4, 2.1), rand(2.4, 3.3)][depth], s: [rand(13, 22), rand(24, 36), rand(40, 56)][depth], a: [0.38, 0.6, 0.78][depth], sway: rand(5, 15), p: rand(0, 7) };
    });
    big = [];
  };
  const tick = (t) => {
    raf = requestAnimationFrame(tick);
    if (t - last < 32) return;
    const dt = Math.min(0.06, (t - last) / 1000);
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e6eeff';
    for (const f of flakes) {
      f.y += f.s * dt;
      f.p += dt;
      f.x += Math.sin(f.p) * f.sway * dt;
      if (f.y > h + 4) Object.assign(f, { y: -4, x: rand(0, w) });
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 7);
      ctx.fill();
    }
    next -= dt;
    if (next <= 0 && big.length < (w < 900 ? 2 : 3)) {
      const d = rand(18, 34);
      big.push({ x: rand(d, w - d), y: TOP, age: 0, d, s: rand(22, 38), turn: rand(0, 6), spin: rand(0.25, 0.6) * (Math.random() < 0.5 ? -1 : 1), p: rand(0, 7) });
      next = rand(2.5, 6);
    }
    big = big.filter((f) => f.y < h + f.d);
    for (const f of big) {
      f.y += f.s * dt;
      f.p += dt;
      f.age += dt;
      f.x += Math.sin(f.p * 0.8) * 14 * dt;
      f.turn += f.spin * dt;
      ctx.save();
      ctx.globalAlpha = 0.85 * Math.min(1, f.age / 1.5);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.turn);
      ctx.drawImage(sprite, -f.d / 2, -f.d / 2, f.d, f.d);
      ctx.restore();
    }
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const run = () => {
    const on = !document.hidden && !still() && !document.body.classList.contains('table');
    if (on && !raf) raf = requestAnimationFrame(tick);
    if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, w, h);
    }
  };
  size();
  addEventListener('resize', size);
  document.addEventListener('visibilitychange', run);
  reduce.addEventListener?.('change', run);
  new MutationObserver(run).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  run();
}

// A wrapped gift that shakes and bursts into the stars inside it.
export function openGift(gift, star, amount) {
  if (still()) return;
  const d = document.createElement('div');
  d.className = 'gift-pop';
  d.innerHTML = `<img class="box" alt="" src="${gift}"><b>+${amount}</b>${Array.from({ length: 14 }, (_, i) => `<img class="bit" alt="" src="${star}" style="--a:${(i / 14) * 360}deg;--r:${90 + (i % 3) * 34}px">`).join('')}`;
  (document.querySelector('dialog[open]') ?? document.body).append(d);
  setTimeout(() => d.remove(), 2100);
}
