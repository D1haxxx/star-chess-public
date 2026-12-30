// The cash out receipt, drawn as a picture. Play money: nothing is paid to anyone.
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { usd } from '../shared/money.js';
import { promoInk } from '../shared/promo-ink.js';

const font = fileURLToPath(new URL('./receipt/nunito-800.ttf', import.meta.url));
const promoFont = fileURLToPath(new URL('./receipt/rubik-800.ttf', import.meta.url));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const draw = (width, height, body, scale = 1) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Nunito" font-weight="800">${body}</svg>`,
  { fitTo: { mode: 'width', value: width * scale }, font: { fontFiles: [font, promoFont], loadSystemFonts: false, defaultFontFamily: 'Nunito' } }).render().asPng();
const banner = (name) => fileURLToPath(new URL(`./banners/${name}.png`, import.meta.url));
const picture = (name) => `data:image/png;base64,${readFileSync(banner(name)).toString('base64')}`;

export function giftPng({ stars }) {
  if (existsSync(banner(`check-${Number(stars)}`))) return readFileSync(banner(`check-${Number(stars)}`));
  return giftArt(stars);
}

export function giftArt(stars) {
  const number = usd(Number(stars));
  const width = Math.round(176 + [...number].reduce((w, c) => w + (c === ',' || c === '.' ? 22 : 50), 0));
  return draw(1280, 720, `<image href="${picture('check-blank')}" width="1280" height="720"/>
    <rect x="56" y="546" width="${width}" height="112" rx="56" fill="#1c0a04"/>
    <rect x="56" y="538" width="${width}" height="112" rx="56" fill="#ffc938" stroke="#1c0a04" stroke-width="6"/>
    <image href="${picture('check-star')}" x="80" y="550" width="88" height="88"/>
    <text x="184" y="623" font-size="82" fill="#2a1604">${number}</text>`);
}
// Only letters the receipt font can draw.
const plain = (s) => [...String(s)].filter((c) => /[ -~\u00a0-\u024f\u0400-\u052f]/.test(c)).join('').trim();
export const when = (at) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;

const short = (name) => plain(name).slice(0, 24) || 'Player';
const figure = usd;
const fees = ({ fee, net }) => (fee ? `Fee: ${figure(fee)}\nTo demo wallet: ${figure(net)}\n` : '');

export const caption = ({ ref, amount, fee, net, at }) =>
  `Chessbuck cash out receipt\n${figure(amount)} play money\n${fees({ fee, net })}Number: ${ref}\nDate: ${when(at)}\n\nPlay money. Nothing is paid out.`;

export const checkCaption = ({ amount, number, players }) =>
  `Chessbuck welcome check ${number} of ${players}\n${usd(amount)} play money for you.`;

export const receiptPng = ({ ref, amount, fee, net, at, name }) =>
  slip({ art: 'slip-cash', amount, rows: [...(fee ? [['Fee', figure(fee)], ['To demo wallet', figure(net)]] : []), ['Number', ref], ['Date', when(at)], ['Player', short(name)]], stamp: 'Play money. Nothing is paid out.' });

export const checkPng = ({ amount, number, players, at, name }) =>
  slip({ art: 'slip-welcome', amount, rows: [['Check', `${number} of ${players}`], ['Date', when(at)], ['Player', short(name)]], stamp: 'Welcome to Chessbuck' });

// A promo is printed on the same paper as the game's other checks.
export function promoPng(p) {
  return draw(1280, 720, `<image href="${picture('promo-paper')}" width="1280" height="720"/><g font-family="Chessbuck Promo">${promoInk(p)}</g>`, 2);
}

// The welcome check and the receipt: the words on the left are in the picture, the details go on its paper.
function slip({ art, amount, rows, stamp }) {
  const text = (x, y, size, fill, value, anchor = 'middle') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${esc(value)}</text>`;
  const many = rows.length > 3;
  return draw(1280, 720, `<image href="${picture(art)}" width="1280" height="720"/>
    ${text(952, 268, 100, '#3a1d0b', usd(amount))}${text(952, 308, 30, '#8a5a34', 'play dollars')}
    <path d="M716 336h472" stroke="#c9a46a" stroke-width="3" stroke-dasharray="12 10"/>
    ${rows.map(([label, value], i) => { const y = many ? 384 + i * 39 : 396 + i * 58; return text(716, y, 29, '#8a5a34', label, 'start') + text(1188, y, 29, '#3a1d0b', value, 'end'); }).join('')}
    ${stamp ? `<rect x="716" y="566" width="472" height="58" rx="14" fill="none" stroke="#a8321e" stroke-width="4" stroke-dasharray="14 8"/>
    ${text(952, 604, 25, '#a8321e', stamp)}` : ''}`);
}
