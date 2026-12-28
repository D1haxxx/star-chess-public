// Visual effects. None of them block input.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function countTo(el, value, { suffix = '', ms = 600 } = {}) {
  const from = el.dataset.value === undefined ? value : Number(el.dataset.value);
  el.dataset.value = value;
  cancelAnimationFrame(el.raf);
  if (from === value || still() || value >= 999_999_999) return (el.textContent = `${value.toLocaleString("en-US", { useGrouping: value >= 999_999_999 })}${suffix}`);
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    // Counts in quarters, the smallest step a star amount can have.
    el.textContent = `${Math.round((from + (value - from) * (1 - (1 - k) ** 3)) * (Number.isInteger(value) && Number.isInteger(from) ? 1 : 4)) / (Number.isInteger(value) && Number.isInteger(from) ? 1 : 4)}${suffix}`;
    if (k < 1) el.raf = requestAnimationFrame(step);
  };
  el.raf = requestAnimationFrame(step);
}

// A "+8" that rises and fades beside a number that changed.
export function floatDelta(anchor, delta, suffix = '') {
  if (!delta || still()) return;
  const box = anchor.getBoundingClientRect();
  const tag = document.createElement('span');
  tag.className = `delta ${delta > 0 ? 'up' : 'down'}`;
  tag.textContent = `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}${suffix}`;
  tag.style.left = `${box.right + 4}px`;
  tag.style.top = `${box.top + 4}px`;
  document.body.append(tag);
  tag.addEventListener('animationend', () => tag.remove());
}

let canvas;
let parts = [];
let raf = 0;

function loop(last) {
  return (t) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    parts = parts.filter((p) => (p.life -= dt) > 0);
    for (const p of parts) {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += p.spin * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      if (p.img) ctx.drawImage(p.img, -p.w / 2, -p.w / 2, p.w, p.w);
      else {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    raf = parts.length ? requestAnimationFrame(loop(t)) : 0;
  };
}

function emit(list) {
  if (still()) return;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx';
  }
  // Open dialogs sit in the top layer, so draw inside the dialog when there is one.
  const host = document.querySelector('dialog[open]') ?? document.body;
  if (canvas.parentNode !== host) host.append(canvas);
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  parts.push(...list);
  if (!raf) raf = requestAnimationFrame(loop(performance.now()));
}

const rand = (a, b) => a + Math.random() * (b - a);

export function burst(x, y, size, colors) {
  emit(Array.from({ length: 22 }, () => {
    const angle = rand(0, Math.PI * 2);
    const speed = rand(size, size * 5);
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - size * 2, g: size * 12, a: rand(0, 6), spin: rand(-9, 9), w: rand(3, 7), h: rand(3, 7), life: rand(0.35, 0.75), color: colors[Math.floor(Math.random() * colors.length)] };
  }));
}

export function confetti() {
  emit(Array.from({ length: 160 }, () => ({ x: rand(0, innerWidth), y: rand(-innerHeight * 0.5, -10), vx: rand(-60, 60), vy: rand(80, 260), g: 160, a: rand(0, 6), spin: rand(-8, 8), w: rand(5, 9), h: rand(8, 14), life: rand(1.8, 3), color: ['#ff5a52', '#ffd34d', '#4fd07a', '#ffffff', '#52b4ff'][Math.floor(Math.random() * 5)] })));
}

// Painted stars tumbling down the screen for a win.
export function starRain(src) {
  const img = new Image();
  img.src = src;
  img.onload = () => emit(Array.from({ length: 30 }, () => ({ img, x: rand(0, innerWidth), y: rand(-innerHeight * 0.7, -20), vx: rand(-20, 20), vy: rand(120, 260), g: 90, a: rand(0, 6), spin: rand(-3, 3), w: rand(16, 34), h: 0, life: rand(2.2, 3.4) })));
}
