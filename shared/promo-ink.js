import { usd } from './money.js';

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Used on both the live form preview and the image sent by the bot.
export function promoInk({ code, bonus, min, uses, firstOnly, ends, requireTopup = true }) {
  const text = (x, y, size, fill, value, anchor = 'start') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${escape(value)}</text>`;
  code = String(code || 'YOUR_CODE').slice(0, 24);
  const size = Math.min(57, Math.floor(400 / code.length * 1.35));
  return `${text(510, 347, 20, '#89531e', 'PROMO CODE')}
    <rect x="503" y="357" width="414" height="70" rx="14" fill="#ffc938" stroke="#6b3a12" stroke-width="4"/>
    ${text(710, 407, size, '#30180d', code, 'middle')}
    ${text(510, 479, 38, '#3a1d0b', `+${usd(bonus)}`)}
    ${text(510, 504, 19, '#89531e', 'PLAY DOLLARS')}
    <path d="M510 520h410" stroke="#bd8a42" stroke-width="3" stroke-dasharray="10 8"/>
    ${text(510, 549, 22, '#70431d', !requireTopup ? 'No top up required' : min ? `Min. top up ${usd(min)}` : 'Any top up')}
    ${text(510, 578, 21, '#70431d', `${uses || 0} uses` + (firstOnly ? ' · first top up' : ''))}
    ${text(510, 607, 20, '#70431d', ends ? `Until ${new Date(ends).toISOString().slice(0, 10)}` : 'No expiration date')}`;
}
