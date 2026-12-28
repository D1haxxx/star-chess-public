// TEMPORARY: the owner's payment tests, part of the Stars page. Real Telegram Stars (refund only) and Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';

let app = null; // { net, notify, esc, art, rerender }
let data = { payments: [], ton: null, note: '' };
let way = 'stars'; // what the top up is paid with: Stars, TON or USDT
let coin = 'TON';
let confirming = false;
let noteIn = 'top'; // the section the last answer belongs to
let waiting = false;
const typed = { stars: '', ton: '', out: '1' }; // kept while the page redraws; nothing is chosen to start with
const PICKS = { stars: [100, 500, 1000], TON: [1, 5, 10], USDT: [10, 50, 100] };

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => {
  document.querySelector('#page')?.classList.remove('xt-still'); // coming to the page, it may rise in as usual
  app.net.send({ type: 'test_state' });
};

const coinData = (name = coin) => data.ton?.coins.find((c) => c.coin === name);


const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="decimal" maxlength="6" autocomplete="off" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const check = () => `<button data-xsend="check" ${off()}>Check payment</button>`;
const TEST = '<p class="xt-test">Test coins, not real money.</p>';
const choice = (attr, options, on) => `<div class="xt-row">${options.map(([key, label]) => `<button ${attr}="${key}" aria-pressed="${key === on}">${label}</button>`).join('')}</div>`;
const COINS = [['TON', 'TON'], ['USDT', 'USDT']];
const note = (section) => (noteIn !== section ? '' : waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : '');

// What that much real TON would be worth. Nothing is shown without a rate that was just loaded.
function value(name) {
  const rate = data.ton?.usdt;
  const amount = Number(typed[name].trim().replace(',', '.'));
  if (coin !== 'TON' || !rate || !(amount > 0)) return '';
  return `${amount} real TON ≈ ${(amount * rate).toFixed(2)} USDT`;
}
const money = (name) => `<p class="muted" data-xvalue="${name}">${value(name)}</p>`;
const ready = () => (!data.ton ? '<p class="muted">Asking Crypto Bot…</p>' : data.ton.problem ? `<p class="xt-note">${app.esc(data.ton.problem)}</p>` : null);

// The three ready amounts, drawn like the game's star packs, with the field for any other amount under them.
const short = (n) => (n >= 1000 ? `${n / 1000}K` : String(n));
const packs = (name, kind, unit) => `<div class="packs">${PICKS[kind].map((n, i) => `<button data-xpick="${n}" data-xfor="${name}" aria-pressed="${num(name) === n}">
  <img class="art" alt="" src="${app.art[i]}"><strong>${short(n)}</strong><span class="muted">${unit}</span></button>`).join('')}</div>`;
const plain = (limit) => Number(limit).toLocaleString('en-US');

// The pay button says exactly what will be paid.
function payLabel(name) {
  const amount = num(name);
  if (!(amount > 0)) return 'Choose an amount';
  if (name === 'ton') return `Pay ${plain(amount)} test ${coin}`;
  return `Pay ${plain(amount)} real Star${amount === 1 ? '' : 's'}`;
}
const payButton = (what, name) => `<button class="primary" data-xsend="${what}" data-xpay="${name}" ${waiting || !(num(name) > 0) ? 'disabled' : ''}>${payLabel(name)}</button>`;

function starsPart() {
  const open = data.payments.filter((p) => !p.refunded);
  return `<p class="muted">Real Stars, refundable here. They add nothing in the game.</p>
    ${packs('stars', 'stars', 'Stars')}
    ${field('stars', 'Your amount, 1 to 1,000')}
    ${payButton('buy', 'stars')}
    ${open.map((p) => `<div class="line"><span>${p.stars} real Star${p.stars === 1 ? '' : 's'} · ${new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${p.id}" ${off()}>Refund</button></div>`).join('')}`;
}

function coinsPart() {
  const wait = ready();
  if (wait) return wait;
  const c = coinData();
  return `${TEST}${packs('ton', coin, coin)}${field('ton', `Your amount, ${plain(c.min)} to ${plain(c.max)}`)}${money('ton')}
    ${payButton('topup', 'ton')}
    ${data.ton.waiting ? check() : ''}`;
}

function outPart() {
  const wait = ready();
  if (wait) return wait;
  if (confirming) return confirmPart();
  const c = coinData();
  return `${TEST}${field('out', `Amount, you have ${c.balance} ${coin}`)}${money('out')}
    <div class="line"><span>Commission ${data.ton.feePercent}%</span><b data-xfee>${fee()}</b></div>
    <button class="primary" data-xreview ${off()}>Cash out</button>`;
}

// Stars are whole, so "1,000" means a thousand; in the coin fields a comma is a decimal point.
const num = (name) => {
  const text = typed[name].trim();
  return Number(name === 'stars' && /^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.'));
};
const figure = (n) => Number(n.toFixed(6)).toString();
function fee() {
  const amount = num('out');
  return amount > 0 ? `${figure((amount * data.ton.feePercent) / 100)} ${coin}` : '';
}

function confirmPart() {
  const amount = num('out');
  const cost = (amount * data.ton.feePercent) / 100;
  const line = (title, n) => `<div class="line"><span>${title}</span><b>${figure(n)} test ${coin}</b></div>`;
  return `${TEST}${line('Cash out', amount)}${line(`Commission ${data.ton.feePercent}%`, cost)}${line('You get', amount - cost)}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
    <button data-xback ${off()}>Back</button>`;
}

// The owner's top up and cash out stand in place of the demo ones.
export function ownerTopUp(owner) {
  if (!owner) return '';
  return `<h3>Top up</h3><div class="card xt" data-xsection="top">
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
    if (data.ton?.coins) typed.ton = '';
    if (data.ton?.coins) typed.out = coinData().min.replace(/\.0$/, '');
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
    pay.disabled = waiting || !(num(name) > 0);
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
    if (!(amount >= Number(c.min) && amount <= Number(c.max))) data.note = `Choose ${c.min} to ${c.max} test ${coin}.`;
    else if (amount > Number(c.balance)) data.note = `The test balance is only ${c.balance} ${coin}.`;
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
  if (what === 'topup') return send('top', { type: 'test_ton_topup', amount: typed.ton, coin });
  if (what === 'withdraw') {
    confirming = false; // the answer shows on the cash out form
    return send('out', { type: 'test_ton_withdraw', amount: typed.out, coin });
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
  data = { payments: msg.payments, ton: msg.ton ?? data.ton, note: msg.note || '' };
  if (msg.link) pay(msg.link);
  redraw();
  return true;
}
