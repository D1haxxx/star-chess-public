// Shown after a confirmed test balance credit of $5 or more.
import { confetti } from './fx.js';
import './payment-moment.css';

export function paymentMoment(amount) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'payment-moment';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="payment-rays"></div>
    <div class="payment-note">
      <svg viewBox="0 0 300 156" aria-hidden="true">
        <defs><pattern id="payment-grid" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 0L8 8" stroke="#48724d" opacity=".3"/></pattern></defs>
        <rect x="2" y="2" width="296" height="152" rx="14" fill="#bce6a5" stroke="#365d39" stroke-width="4"/>
        <rect x="9" y="9" width="282" height="138" rx="10" fill="url(#payment-grid)" stroke="#638858"/>
        <circle cx="150" cy="78" r="52" fill="#e1f3bd" stroke="#638858" stroke-width="2"/>
        <text x="150" y="101" text-anchor="middle" font-size="66" font-weight="800" fill="#315c38">$</text>
        <path d="M27 48h36M27 56h27M237 100h36M246 108h27" stroke="#638858" stroke-width="3"/>
      </svg>
    </div><div class="payment-label"><b></b><small>Test top up complete</small></div>`;
  el.querySelector('b').textContent = `+$${(amount / 100).toFixed(2)}`;
  (document.querySelector('dialog[open]') ?? document.body).append(el);
  confetti();
  setTimeout(() => el.remove(), 2300);
}
