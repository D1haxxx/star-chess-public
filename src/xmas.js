// The gift that pops open. (The lights and snow are gone; their two calls stay as empty functions until
// main.js drops them.)
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function hangLights() {}
export function snow() {}

export function openGift(gift, star, amount) {
  if (still()) return;
  const d = document.createElement('div');
  d.className = 'gift-pop';
  d.innerHTML = `<img class="box" alt="" src="${gift}"><b>+${amount}</b>${Array.from({ length: 14 }, (_, i) => `<img class="bit" alt="" src="${star}" style="--a:${(i / 14) * 360}deg;--r:${90 + (i % 3) * 34}px">`).join('')}`;
  (document.querySelector('dialog[open]') ?? document.body).append(d);
  setTimeout(() => d.remove(), 2100);
}
