// The cash out receipt, drawn as a picture. Play money: nothing is paid to anyone.
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const font = fileURLToPath(new URL('./receipt/nunito-800.ttf', import.meta.url));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Only letters the receipt font can draw.
const plain = (s) => [...String(s)].filter((c) => /[ -~\u00a0-\u024f\u0400-\u052f]/.test(c)).join('').trim();
export const when = (at) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;

const figure = (n) => n.toLocaleString('en-US');
const fees = ({ fee, net }) => (fee ? `Fee: ${figure(fee)}\nTo demo wallet: ${figure(net)}\n` : '');

export const caption = ({ ref, amount, fee, net, at }) =>
  `Star Chess cash out receipt\n${figure(amount)} play stars\n${fees({ fee, net })}Number: ${ref}\nDate: ${when(at)}\n\nPlay money. Nothing is paid out.`;

export const checkCaption = ({ amount, number, players }) =>
  `Star Chess welcome check ${number} of ${players}\n${amount} play stars for you.\n\nPlay money. It cannot be exchanged for anything.`;

export const receiptPng = ({ ref, amount, fee, net, at, name }) =>
  slip({ title: 'CASH OUT RECEIPT', amount, rows: [...(fee ? [['Fee', figure(fee)], ['To demo wallet', figure(net)]] : []), ['Number', ref], ['Date', when(at)], ['Player', plain(name) || 'Player']], stamp: 'Play money. Nothing is paid out.' });

export const checkPng = ({ amount, number, players, at, name }) =>
  slip({ title: 'WELCOME CHECK', amount, rows: [['Check', `${number} of ${players}`], ['Date', when(at)], ['Player', plain(name) || 'Player']], stamp: 'Play money. Not real money.' });

// The gift check says only what it is and, at the bottom, how much. The rest is in the message text.
// server/banners/check-<amount>.png is used as it is. Other amounts are written on check-blank.png.
export function giftPng({ stars }) {
  const art = (name) => fileURLToPath(new URL(`./banners/check-${name}.png`, import.meta.url));
  if (existsSync(art(Number(stars)))) return readFileSync(art(Number(stars)));
  // Star and number centred together, as in the ready-made pictures.
  const number = Number(stars).toLocaleString('en-US');
  const left = 640 - (150 + 26 + number.length * 90) / 2;
  const image = (name) => `data:image/png;base64,${readFileSync(art(name)).toString('base64')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" font-family="Nunito" font-weight="800">
    <image href="${image('blank')}" width="1280" height="720"/>
    <image href="${image('star')}" x="${left}" y="360" width="150" height="150"/>
    <text x="${left + 176}" y="492" font-size="150" fill="#c25a02">${number}</text>
  </svg>`;
  return new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'Nunito' } }).render().asPng();
}

// One slip of paper on wood, for every kind of check.
function slip({ title, amount, rows, stamp }) {
  const text = (y, size, fill, value, extra = '') => `<text x="400" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" ${extra}>${esc(value)}</text>`;
  const row = (y, label, value) => `<text x="120" y="${y}" font-size="30" fill="#8a5a34">${label}</text><text x="680" y="${y}" font-size="30" fill="#3a1d0b" text-anchor="end">${esc(value)}</text>`;
  // server/banners/slip.png is the paper with its star, in the game's art; the words go on top.
  const paper = `data:image/png;base64,${readFileSync(fileURLToPath(new URL('./banners/slip.png', import.meta.url))).toString('base64')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000" font-family="Nunito" font-weight="800">
    <image href="${paper}" width="800" height="1000"/>
    ${text(350, 46, '#3a1d0b', 'Star Chess')}${text(394, 26, '#8a5a34', title, 'letter-spacing="4"')}
    ${text(520, 112, '#3a1d0b', amount.toLocaleString('en-US'))}${text(566, 30, '#8a5a34', 'play stars')}
    <path d="M110 610h580" stroke="#c9a46a" stroke-width="3" stroke-dasharray="12 10"/>
    ${rows.map(([label, value], i) => row(rows.length > 3 ? 645 + i * 34 : 668 + i * 54, label, value)).join('')}
    <rect x="120" y="808" width="560" height="62" rx="14" fill="none" stroke="#a8321e" stroke-width="4" stroke-dasharray="14 8"/>
    ${text(849, 27, '#a8321e', stamp)}
    ${text(960, 24, '#fbe7bd', 'School project')}
  </svg>`;
  return new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'Nunito' } }).render().asPng();
}
