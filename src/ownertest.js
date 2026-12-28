// TEMPORARY: the owner's payment tests, part of the Stars page. test diamonds, bought with
// Telegram Stars or test coins and cashed out as test coins on Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';
import gemArt from './art/diamond.webp';

let app = null; // { net, notify, esc, rerender }
let data = { payments: [], ton: null, diamonds: 0, note: '' };
let way = 'stars'; // what the top up is paid with: Stars, TON or USDT
let coin = 'TON';
let confirming = false;
let noteIn = 'top'; // the section the last answer belongs to
let waiting = false;
const typed = { stars: '', ton: '', out: '100' }; // numbers of diamonds, kept while the page redraws; nothing is chosen to buy
const PICKS = [100, 500, 1000];
const MAX_STARS = 1000; // server/paytest.js

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => {
  document.querySelector('#page')?.classList.remove('xt-still'); // coming to the page, it may rise in as usual
  app.net.send({ type: 'test_state' });
};

const coinData = (name = coin) => data.ton?.coins.find((c) => c.coin === name);


const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="numeric" maxlength="6" autocomplete="off" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const check = () => `<button data-xsend="check" ${off()}>Check payment</button>`;
const TEST = '<p class="xt-test">TON and USDT here are test coins, worth nothing.</p>';
const choice = (attr, options, on) => `<div class="xt-row">${options.map(([key, label]) => `<button ${attr}="${key}" aria-pressed="${key === on}">${label}</button>`).join('')}</div>`;
const COINS = [['TON', 'TON'], ['USDT', 'USDT']];
const note = (section) => (noteIn !== section ? '' : waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : '');

// The diamond with the rook (from star-chess-logo/diamond/), alone or heaped.
const gem = (x, y, k) => `<image href="${gemArt}" x="${x - 46 * k}" y="${y - 46 * k}" width="${92 * k}" height="${92 * k}"/>`;
const GEMS = [[[50, 40, 0.86]], [[50, 28, 0.58], [30, 50, 0.58], [70, 50, 0.58]], [[50, 20, 0.44], [33, 36, 0.46], [67, 36, 0.46], [19, 55, 0.46], [81, 55, 0.46], [50, 56, 0.5]]];
const picture = (i, cls) => `<svg class="${cls}" viewBox="0 0 100 80" aria-hidden="true">${GEMS[i].map((g) => gem(...g)).join('')}</svg>`;

const RATE = { stars: '1 diamond = 1 Star' };
const rate = (kind) => RATE[kind] ?? `${coinData(kind).per} diamonds = 1 ${kind}`;
const price = (amount) => figure(amount / coinData().per); // what that many diamonds cost, or give, in the chosen coin
// What that much TON is worth at today's market price. Nothing is shown without a price that was just loaded.
function value(name) {
  const usdt = data.ton?.usdt;
  const amount = num(name);
  if (coin !== 'TON' || !usdt || !(amount > 0)) return '';
  return `${price(amount)} TON is about ${(Number(price(amount)) * usdt).toFixed(2)} USDT at market price`;
}
const money = (name) => `<p class="muted" data-xvalue="${name}">${value(name)}</p>`;
const ready = () => (!data.ton ? '<p class="muted">Asking Crypto Bot…</p>' : data.ton.problem ? `<p class="xt-note">${app.esc(data.ton.problem)}</p>` : null);

// The three ready amounts, drawn like the game's packs, with the field for any other number under them.
const short = (n) => (n >= 1000 ? `${n / 1000}K` : String(n));
const packs = (name) => `<div class="packs">${PICKS.map((n, i) => `<button data-xpick="${n}" data-xfor="${name}" aria-pressed="${num(name) === n}">
  ${picture(i, 'art')}<strong>${short(n)}</strong><span class="muted">diamonds</span></button>`).join('')}</div>`;
const plain = (limit) => Number(limit).toLocaleString('en-US');
const range = (name) => (name === 'stars' ? [1, MAX_STARS] : [coinData().min, coinData().maxBuy]);
const allowed = (name) => {
  const [min, max] = range(name);
  return Number.isInteger(num(name)) && num(name) >= min && num(name) <= max;
};

// The pay button says exactly what will be paid.
function payLabel(name) {
  if (!allowed(name)) return 'Choose an amount';
  if (name === 'ton') return `Pay ${price(num(name))} test ${coin}`;
  return `Pay ${plain(num(name))} Star${num(name) === 1 ? '' : 's'}`;
}
const payButton = (what, name) => `<button class="primary" data-xsend="${what}" data-xpay="${name}" ${waiting || !allowed(name) ? 'disabled' : ''}>${payLabel(name)}</button>`;
const amountField = (name) => field(name, `Diamonds, ${plain(range(name)[0])} to ${plain(range(name)[1])}`);

function starsPart() {
  const open = data.payments.filter((p) => !p.refunded);
  return `<p class="muted">${rate('stars')}. Refundable here.</p>
    ${packs('stars')}${amountField('stars')}
    ${payButton('buy', 'stars')}
    ${open.map((p) => `<div class="line"><span>${p.stars} Star${p.stars === 1 ? '' : 's'} · ${new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${p.id}" ${off()}>Refund</button></div>`).join('')}`;
}

function coinsPart() {
  const wait = ready();
  if (wait) return wait;
  return `${TEST}<p class="muted">${rate(coin)}</p>${packs('ton')}${amountField('ton')}${money('ton')}
    ${payButton('topup', 'ton')}
    ${data.ton.waiting ? check() : ''}`;
}

function outPart() {
  const wait = ready();
  if (wait) return wait;
  if (confirming) return confirmPart();
  return `${TEST}<p class="muted">${rate(coin)}</p>${field('out', `Diamonds, you have ${plain(data.diamonds)}`)}${money('out')}
    <div class="line"><span>Commission ${data.ton.feePercent}%</span><b data-xfee>${fee()}</b></div>
    <button class="primary" data-xreview ${off()}>Cash out</button>`;
}

// Diamonds are whole, so "1,000" means a thousand.
const num = (name) => {
  const text = typed[name].trim();
  return Number(/^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text || NaN);
};
const figure = (n) => Number(n.toFixed(6)).toString();
function fee() {
  const amount = num('out');
  return amount > 0 ? `${figure((amount / coinData().per) * (data.ton.feePercent / 100))} ${coin}` : '';
}

function confirmPart() {
  const amount = num('out');
  const value = amount / coinData().per;
  const cost = (value * data.ton.feePercent) / 100;
  const line = (title, what) => `<div class="line"><span>${title}</span><b>${what}</b></div>`;
  return `${TEST}${line('Diamonds', plain(amount))}${line('Rate', rate(coin))}${line(`Commission ${data.ton.feePercent}%`, `${figure(cost)} test ${coin}`)}${line('You get', `${figure(value - cost)} test ${coin}`)}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
    <button data-xback ${off()}>Back</button>`;
}

// The owner's top up and cash out stand in place of the demo ones.
export function ownerTopUp(owner) {
  if (!owner) return '';
  return `<div class="card xt-gems"><span>Test diamonds</span><b>${picture(0, 'xt-gem')}${plain(data.diamonds)}</b></div>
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
    pay.disabled = waiting || !allowed(name);
  };
  on('[data-xpick]', (b) => {
    const name = b.dataset.xfor;
    typed[name] = b.dataset.xpick;
    el.querySelector(`[data-xfield="${name}"]`).value = typed[name];
    const line = el.querySelector(`[data-xvalue="${name}"]`);
    if (line) line.textContent = value(name);
    chosen(name);
  });
  el.querySelectorAll('[data-xfield]').forEach((i) => (i.oninput = () => {
    typed[i.dataset.xfield] = i.value;
    chosen(i.dataset.xfield);
    // The same amount field can be on the page once only, so its value line is next to it.
    const line = el.querySelector(`[data-xvalue="${i.dataset.xfield}"]`);
    if (line) line.textContent = value(i.dataset.xfield);
    const cost = el.querySelector('[data-xfee]');
    if (cost && i.dataset.xfield === 'out') cost.textContent = fee();
  }));
  on('[data-xreview]', () => {
    const c = coinData();
    const amount = num('out');
    noteIn = 'out';
    data.note = '';
    if (!(Number.isInteger(amount) && amount >= c.min && amount <= c.max)) data.note = `Choose ${plain(c.min)} to ${plain(c.max)} diamonds.`;
    else if (amount > data.diamonds) data.note = `You have ${plain(data.diamonds)} diamonds.`;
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
    return send('out', { type: 'test_ton_withdraw', amount: String(num('out')), coin });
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
  data = { payments: msg.payments, diamonds: msg.diamonds, ton: msg.ton ?? data.ton, note: msg.note || '' };
  if (msg.link) pay(msg.link);
  redraw();
  return true;
}
