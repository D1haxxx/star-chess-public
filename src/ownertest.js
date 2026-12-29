// TEMPORARY: the owner's payment tests, part of the Stars page. A test dollar balance, topped up with Telegram
// Stars or test coins and cashed out as test coins on Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';
import pileArt from './art/pile.webp';
import sackArt from './art/sack.webp';
import chestArt from './art/chest.webp';

let app = null; // { net, notify, esc, rerender }
let data = { payments: [], ton: null, cents: 0, note: '' };
let way = 'stars'; // what the top up is paid with: Stars, TON or USDT
let coin = 'TON';
let confirming = false;
let noteIn = 'top'; // the section the last answer belongs to
let waiting = false;
const typed = { stars: '', ton: '', out: '' }; // Stars, coins and dollars, kept while the page redraws; nothing is chosen
const PICKS = { stars: [100, 500, 1000], TON: [1, 5, 10], USDT: [10, 50, 100] };
const ART = [pileArt, sackArt, chestArt];
const MAX_STARS = 1000; // server/paytest.js
const STAR_USD = 0.013; // server/dollars.js

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => {
  document.querySelector('#page')?.classList.remove('xt-still'); // coming to the page, it may rise in as usual
  app.net.send({ type: 'test_state' });
};

const coinData = (name = coin) => data.ton?.coins.find((c) => c.coin === name);


const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="decimal" maxlength="7" autocomplete="off" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const check = () => `<button data-xsend="check" ${off()}>Check payment</button>`;
const TEST = '<p class="xt-test">TON and USDT here are test coins, worth nothing.</p>';
const choice = (attr, options, on) => `<div class="xt-row">${options.map(([key, label]) => `<button ${attr}="${key}" aria-pressed="${key === on}">${label}</button>`).join('')}</div>`;
const COINS = [['TON', 'TON'], ['USDT', 'USDT']];
const note = (section) => (noteIn !== section ? '' : waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : '');

const usd = (cents) => `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const price = () => data.ton?.usd?.[coin]; // dollars for one of the chosen coin now, or nothing
const priceText = () => `1 ${coin} = $${price().toFixed(2)}`;
const amountOf = (n) => Number(n.toFixed(4)).toString();
// What an amount of Stars or coins is converted to, in cents.
const gives = (name, n) => (name === 'stars' ? Math.round(n * STAR_USD * 100) : Math.floor(n * price() * 100 + 1e-6));
const ready = () => (!data.ton ? '<p class="muted">Asking Crypto Bot…</p>' : data.ton.problem ? `<p class="xt-note">${app.esc(data.ton.problem)}</p>`
  : !price() ? '<p class="xt-note">No current price from Crypto Bot. Try again in a moment.</p>' : null);

// "1,000" means a thousand; otherwise a comma is a decimal point.
const num = (name) => {
  const text = typed[name].trim();
  return Number(/^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.') || NaN);
};

// The three ready amounts with the field for any other under them. Stars are drawn like the game's packs.
const short = (n) => (n >= 1000 ? `${n / 1000}K` : String(n));
const packs = (name) => `<div class="packs">${PICKS[name === 'stars' ? 'stars' : coin].map((n, i) => `<button data-xpick="${n}" data-xfor="${name}" aria-pressed="${num(name) === n}">
  ${name === 'stars' ? `<img class="art" alt="" src="${ART[i]}">` : ''}<strong>${short(n)}</strong><span class="muted">${name === 'stars' ? 'Stars' : coin}</span><span class="muted">≈ ${usd(gives(name, n))}</span></button>`).join('')}</div>`;
const plain = (limit) => Number(limit).toLocaleString('en-US');
const range = (name) => (name === 'stars' ? [1, MAX_STARS] : [coinData().min, coinData().max]);
const allowed = (name) => {
  const [min, max] = range(name);
  return num(name) >= min && num(name) <= max && (name !== 'stars' || Number.isInteger(num(name)));
};

// The pay button says exactly what will be paid, and the line above it what that becomes.
function payLabel(name) {
  if (!allowed(name)) return 'Choose an amount';
  if (name === 'ton') return `Pay ${amountOf(num(name))} test ${coin}`;
  return `Pay ${plain(num(name))} Star${num(name) === 1 ? '' : 's'}`;
}
const gets = (name) => (allowed(name) ? `You get ${usd(gives(name, num(name)))}` : '');
const payButton = (what, name) => `<p class="xt-get" data-xgets="${name}">${gets(name)}</p><button class="primary" data-xsend="${what}" data-xpay="${name}" ${waiting || !allowed(name) ? 'disabled' : ''}>${payLabel(name)}</button>`;
const amountField = (name, unit) => field(name, `${unit}, ${plain(range(name)[0])} to ${plain(range(name)[1])}`);

function starsPart() {
  const open = data.payments.filter((p) => !p.refunded);
  return `<p class="muted">1 Star = $${STAR_USD}. Refundable here.</p>
    ${packs('stars')}${amountField('stars', 'Stars')}
    ${payButton('buy', 'stars')}
    ${open.map((p) => `<div class="line"><span>${p.stars} Star${p.stars === 1 ? '' : 's'} · ${new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${p.id}" ${off()}>Refund</button></div>`).join('')}`;
}

function coinsPart() {
  const wait = ready();
  if (wait) return wait;
  return `${TEST}<p class="muted">${priceText()}</p>${packs('ton')}${amountField('ton', coin)}
    ${payButton('topup', 'ton')}
    ${data.ton.waiting ? check() : ''}`;
}

// What a cash out of the typed dollars comes to, shown before anything is pressed.
function quote() {
  const value = num('out') > 0 ? num('out') / price() : 0;
  const cost = (value * data.ton.feePercent) / 100;
  const line = (title, n) => `<div class="line"><span>${title}</span><b>${value ? `${amountOf(n)} test ${coin}` : '–'}</b></div>`;
  return `${line(`Commission ${data.ton.feePercent}%`, cost)}${line('You get', value - cost)}`;
}

function outPart() {
  const wait = ready();
  if (wait) return wait;
  if (confirming) return confirmPart();
  return `${TEST}<p class="muted">${priceText()}</p>${field('out', `Dollars, you have ${usd(data.cents)}`)}
    <div data-xquote>${quote()}</div>
    <button class="primary" data-xreview ${off()}>Cash out</button>`;
}

function confirmPart() {
  return `${TEST}<div class="line"><span>Cash out</span><b>${usd(Math.round(num('out') * 100))}</b></div>
    <div class="line"><span>Price</span><b>${priceText()}</b></div>${quote()}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
    <button data-xback ${off()}>Back</button>`;
}

// The owner's top up and cash out stand in place of the demo ones.
export function ownerTopUp(owner) {
  if (!owner) return '';
  return `<div class="card xt-money"><span>Test dollars</span><b>${usd(data.cents)}</b></div>
    <h3>Top up</h3><div class="card xt" data-xsection="top">
    ${choice('data-xtop', [['stars', 'Stars'], ...COINS], way)}${way === 'stars' ? starsPart() : coinsPart()}${note('top')}</div>`;
}

export function ownerCashOut(owner) {
  if (!owner) return '';
  return `<h3>Cash out</h3><div class="card xt" data-xsection="out">
    ${choice('data-xcoin', COINS, coin)}${outPart()}${note('out')}</div>`;
}

export const demoHidden = (owner) => (owner ? 'hidden' : '');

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
  // One coin for both sections: choosing it in either place shows it in both.
  const pick = (name) => {
    if (name !== coin) typed.ton = '';
    coin = name;
    confirming = false;
    data.note = '';
  };
  on('[data-xtop]', (b) => {
    way = b.dataset.xtop;
    data.note = '';
    if (way !== 'stars' && way !== coin) pick(way);
    redraw();
  });
  on('[data-xcoin]', (b) => {
    pick(b.dataset.xcoin);
    if (way !== 'stars') way = coin;
    redraw();
  });
  // Pressing a pack, or typing its number, marks it; the pay button follows.
  const chosen = (name) => {
    el.querySelectorAll(`[data-xfor="${name}"]`).forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.xpick) === num(name))));
    const pay = el.querySelector(`[data-xpay="${name}"]`);
    if (!pay) return;
    pay.textContent = payLabel(name);
    el.querySelector(`[data-xgets="${name}"]`).textContent = gets(name);
    pay.disabled = waiting || !allowed(name);
  };
  on('[data-xpick]', (b) => {
    const name = b.dataset.xfor;
    typed[name] = b.dataset.xpick;
    el.querySelector(`[data-xfield="${name}"]`).value = typed[name];
    chosen(name);
  });
  el.querySelectorAll('[data-xfield]').forEach((i) => (i.oninput = () => {
    typed[i.dataset.xfield] = i.value;
    chosen(i.dataset.xfield);
    const box = el.querySelector('[data-xquote]');
    if (box && i.dataset.xfield === 'out') box.innerHTML = quote(); // our own words and numbers only
  }));
  on('[data-xreview]', () => {
    const cents = Math.round(num('out') * 100);
    const { min, max } = data.ton.cashOut;
    noteIn = 'out';
    data.note = '';
    if (!(cents >= min && cents <= max)) data.note = `Choose ${usd(min)} to ${usd(max)}.`;
    else if (cents > data.cents) data.note = `Your balance is ${usd(data.cents)}.`;
    else confirming = true;
    redraw();
  });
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
  if (what === 'buy') return send('top', { type: 'test_stars_buy', stars: num('stars') });
  if (what === 'topup') return send('top', { type: 'test_ton_topup', amount: String(num('ton')), coin });
  if (what === 'withdraw') {
    confirming = false; // the answer shows on the cash out form
    return send('out', { type: 'test_ton_withdraw', amount: num('out').toFixed(2), coin, price: price() });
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
  waiting = false;
  data = { payments: msg.payments, cents: msg.cents, ton: msg.ton ?? data.ton, note: msg.note || '' };
  if (msg.link) pay(msg.link);
  redraw();
  return true;
}
