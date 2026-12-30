// TEMPORARY: the owner's payment tests, part of the Dollars page. A test dollar balance, topped up with Telegram
// Stars or test coins and cashed out as test coins on Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';
import coinArt from './art/dollar.webp';
import { starCents, starsForCents } from '../shared/stars.js';
import { paymentMoment } from './payment-moment.js';

let app = null; // { net, notify, esc, rerender }
let data = { payments: [], ton: null, cents: 0, note: '' };
let lastBalance = null;
let way = 'stars'; // what the top up is paid with: Stars, TON or USDT
let coin = 'TON'; // what the cash out is paid in
let confirming = false;
let noteIn = 'top'; // the section the last answer belongs to
let waiting = false;
const typed = { top: '', out: '' }; // dollars, kept while the page redraws; nothing is chosen
const PICKS = [1, 5, 10];
const COINS = ['TON', 'USDT', 'BTC', 'ETH', 'USDC', 'LTC']; // server/tontest.js
const PLACES = { BTC: 8, ETH: 7, LTC: 6 };
const places = (name) => PLACES[name] ?? 4;
const MAX_STARS = 1000; // server/paytest.js

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => {
  document.querySelector('#page')?.classList.remove('xt-still'); // coming to the page, it may rise in as usual
  app.net.send({ type: 'test_state' });
};

const testUsd = (cents) => `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const whole = (cents) => testUsd(cents).replace(/\.00$/, '');
const price = (name) => data.ton?.testUsd?.[name]; // dollars for one coin now, or nothing
const amountOf = (n, name) => n.toFixed(places(name)).replace(/\.?0+$/, '') || '0';

// The bottom bar's button for this page.
export function ownerTab(button) {
  button.querySelector('img').src = coinArt;
  button.querySelector('span').textContent = 'Dollars';
}

// "1,000" means a thousand; otherwise a comma is a decimal point. In cents, or nothing.
const cents = (name) => {
  const text = typed[name].trim().replace(/^\$/, '');
  const n = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.');
  return /^\d*(\.\d{0,2})?$/.test(n) && Number(n) > 0 ? Math.round(Number(n) * 100) : 0;
};

const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="decimal" maxlength="7" autocomplete="off" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const coinName = (key) => key === 'TON' ? 'Gram (TON)' : key;
const choice = (attr, options, on) => `<div class="xt-row">${options.map((key) => `<button ${attr}="${key === 'Stars' ? 'stars' : key}" aria-pressed="${key === on || (key === 'Stars' && on === 'stars')}">${key === 'Stars' ? key : coinName(key)}</button>`).join('')}</div>`;
const note = (section) => (noteIn !== section ? '' : waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : '');

// What the chosen dollars cost in the chosen way of paying. The button says exactly that.
const coinsFor = (amount) => Math.ceil((amount / 100 / price(way)) * 10 ** places(way) - 1e-6) / 10 ** places(way);
function payment() {
  const amount = cents('top');
  if (!amount) return { label: 'Choose an amount' };
  if (way === 'stars') {
    const stars = starsForCents(amount) || 1;
    if (stars > MAX_STARS) return { label: `Up to ${whole(starCents(MAX_STARS))} with Stars` };
    return { ok: true, stars, amount, label: `Pay ${stars.toLocaleString('en-US')} Star${stars === 1 ? '' : 's'}` };
  }
  if (!price(way)) return { label: data.ton?.problem ? `${way} is not set up` : 'Getting the price…' };
  const { min, max } = data.ton.topUp;
  if (amount < min || amount > max) return { label: `${whole(min)} to ${whole(max)} with ${way}` };
  return { ok: true, amount, label: `Pay ${amountOf(coinsFor(amount), way)} test ${coinName(way)}` };
}

function topPart() {
  const p = payment();
  const open = way === 'stars' ? data.payments.filter((x) => !x.refunded) : [];
  return `${choice('data-xtop', ['Stars', ...COINS.slice(0, 5)], way)}
    <p class="muted">100 Stars credit $1.00. Crypto coins are test coins.</p>
    <div class="xt-picks">${PICKS.map((n) => `<button data-xpick="${n}" aria-pressed="${cents('top') === n * 100}">$${n}</button>`).join('')}
      <input type="text" inputmode="decimal" maxlength="7" autocomplete="off" data-xfield="top" aria-label="Your amount in dollars" placeholder="Other $" value="${app.esc(typed.top)}"></div>
    <button class="primary" data-xsend="pay" ${waiting || !p.ok ? 'disabled' : ''}>${p.label}</button>
    ${way !== 'stars' && data.ton?.waiting ? `<button data-xsend="check" ${off()}>Check payment</button>` : ''}
    ${note('top')}
    ${open.map((x) => `<div class="line"><span>${x.stars.toLocaleString('en-US')} Star${x.stars === 1 ? '' : 's'} · ${x.currency === 'EUR' ? `€${(x.cents / 100).toFixed(2)}` : testUsd(x.cents)} · ${new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${x.id}" ${off()}>Refund</button></div>`).join('')}`;
}

// The cash out button: ready, or why not.
function cashOut() {
  const amount = cents('out');
  const { min, max } = data.ton.cashOut;
  if (data.cents < min) return { label: `Cash out from ${whole(min)}` };
  if (!amount) return { label: 'Choose an amount' };
  if (amount < min || amount > max) return { label: `${whole(min)} to ${whole(max)}` };
  if (amount > data.cents) return { label: 'Not enough balance' };
  return { ok: true, label: 'Cash out' };
}

// What a cash out comes to, shown before anything is pressed.
function quote() {
  const value = cents('out') / 100 / price(coin);
  const cost = (value * data.ton.feePercent) / 100;
  const line = (title, n) => `<div class="line"><span>${title}</span><b>${value ? `${amountOf(n, coin)} test ${coinName(coin)}` : '–'}</b></div>`;
  return `${line(`Commission ${data.ton.feePercent}%`, cost)}${line('You get', value - cost)}`;
}

function outPart() {
  const tabs = choice('data-xcoin', COINS, coin);
  if (!data.ton) return `${tabs}<p class="muted">Asking Crypto Bot…</p>`;
  if (data.ton.problem || !price(coin)) return `${tabs}<p class="xt-note">${app.esc(data.ton.problem || 'No current price from Crypto Bot. Try again in a moment.')}</p>`;
  if (confirming) {
    return `<div class="line"><span>Cash out</span><b>${testUsd(cents('out'))}</b></div>${quote()}
      <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
      <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
      <button data-xback ${off()}>Back</button>`;
  }
  const c = cashOut();
  return `${tabs}${field('out', `Amount, $ (you have ${testUsd(data.cents)})`)}<div data-xquote>${quote()}</div>
    <button class="primary" data-xreview ${waiting || !c.ok ? 'disabled' : ''}>${c.label}</button>`;
}

// The owner's whole page, in place of the players' one.
export function ownerPage() {
  return `<h2>Test dollars</h2>
    <div class="card xt-money"><img alt="" src="${coinArt}"><b>${testUsd(data.cents)}</b></div>
    <div class="xt-box"><h3>Top up</h3><div class="card xt" data-xsection="top">${topPart()}</div></div>
    <div class="xt-box"><h3>Cash out</h3><div class="card xt" data-xsection="out">${outPart()}${note('out')}</div></div>`;
}

// Redrawn in place: without this the whole page would fade out and rise again at every press.
const redraw = () => {
  const page = document.querySelector('#page');
  page.classList.add('xt-still');
  // Someone typing keeps their place: the page is not redrawn around a focused field, so let go and take it again.
  const field = page.contains(document.activeElement) ? document.activeElement.dataset.xfield : null;
  if (field) document.activeElement.blur();
  app.rerender();
  if (field) page.querySelector(`[data-xfield="${field}"]`)?.focus({ preventScroll: true });
};

export function wireOwnerTest(el) {
  const on = (selector, fn) => el.querySelectorAll(selector).forEach((b) => (b.onclick = () => fn(b)));
  on('[data-xtop]', (b) => { way = b.dataset.xtop; data.note = ''; redraw(); });
  on('[data-xcoin]', (b) => { coin = b.dataset.xcoin; confirming = false; data.note = ''; redraw(); });
  // An answer about the amount before goes away once another is chosen.
  const quiet = (section) => {
    if (waiting || noteIn !== section) return;
    data.note = '';
    el.querySelector(`[data-xsection="${section}"] .xt-note`)?.remove();
  };
  // Pressing an amount, or typing it, marks it; the pay button follows.
  const chosen = () => {
    el.querySelectorAll('[data-xpick]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.xpick) * 100 === cents('top'))));
    const button = el.querySelector('[data-xsend="pay"]');
    const p = payment();
    button.textContent = p.label;
    button.disabled = waiting || !p.ok;
  };
  on('[data-xpick]', (b) => {
    typed.top = b.dataset.xpick;
    el.querySelector('[data-xfield="top"]').value = typed.top;
    quiet('top');
    chosen();
  });
  el.querySelectorAll('[data-xfield]').forEach((i) => (i.oninput = () => {
    typed[i.dataset.xfield] = i.value;
    quiet(i.dataset.xfield);
    if (i.dataset.xfield === 'top') return chosen();
    el.querySelector('[data-xquote]').innerHTML = quote(); // our own words and numbers only
    const button = el.querySelector('[data-xreview]');
    const c = cashOut();
    button.textContent = c.label;
    button.disabled = waiting || !c.ok;
  }));
  on('[data-xreview]', () => { confirming = true; data.note = ''; redraw(); });
  on('[data-xback]', () => { confirming = false; data.note = ''; redraw(); });
  on('[data-xsend]', (b) => act(b.dataset.xsend));
  on('[data-xrefund]', (b) => send('top', { type: 'test_stars_refund', id: Number(b.dataset.xrefund) }));
}

function send(section, msg) {
  if (waiting) return;
  noteIn = section;
  data.note = '';
  if (!app.net.send(msg)) data.note = 'Not connected. Try again in a moment.';
  else waiting = true;
  redraw();
}

function act(what) {
  document.activeElement?.blur();
  if (what === 'pay') {
    const p = payment();
    if (!p.ok) return;
    if (way === 'stars') return send('top', { type: 'test_stars_buy', stars: p.stars, cents: p.amount });
    return send('top', { type: 'test_ton_topup', amount: (p.amount / 100).toFixed(2), coin: way, price: price(way) });
  }
  if (what === 'withdraw') {
    confirming = false; // the answer shows on the cash out form
    return send('out', { type: 'test_ton_withdraw', amount: (cents('out') / 100).toFixed(2), coin, price: price(coin) });
  }
  return send('top', { type: 'test_ton_check' });
}

// A Star payment opens in Telegram's own window on top of the app; a Crypto Bot one opens Crypto Bot.
function pay(link) {
  const tg = window.Telegram?.WebApp;
  if (/CryptoTestnetBot/i.test(link)) {
    if (tg?.openTelegramLink) tg.openTelegramLink(link);
    else window.open(link, '_blank', 'noopener');
    return;
  }
  if (!tg?.openInvoice) return void (data.note = 'Open the game inside Telegram to pay.');
  tg.openInvoice(link, (status) => {
    data.note = status === 'paid' ? 'Paid. It shows here in a few seconds.' : status === 'failed' ? 'The payment failed.' : '';
    if (status === 'paid') [1500, 5000].forEach((ms) => setTimeout(() => app.net.send({ type: 'test_state' }), ms));
    redraw();
  });
}

// True when the message was one of these.
export function onOwnerTest(msg) {
  if (msg.type !== 'test') return false;
  if (lastBalance !== null && msg.cents - lastBalance >= 500) paymentMoment(msg.cents - lastBalance);
  lastBalance = msg.cents;
  waiting = false;
  data = { payments: msg.payments, cents: msg.cents, ton: msg.ton ?? data.ton, note: msg.note || '' };
  if (msg.link) pay(msg.link);
  redraw();
  return true;
}
