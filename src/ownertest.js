// TEMPORARY: the owner's payment tests, part of the Stars page. Real Telegram Stars (refund only) and Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';

let app = null; // { net, notify, esc, rerender }
let data = { payments: [], ton: null, note: '' };
const tab = { top: 'stars', out: 'coins' }; // which way of paying in and out is open
let coin = 'TON';
let confirming = false;
let noteIn = 'top'; // the section the last answer belongs to
let waiting = false;
const typed = { stars: '1', ton: '1', out: '1', pretend: '100' }; // kept while the page redraws

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => {
  document.querySelector('#page')?.classList.remove('xt-still'); // coming to the page, it may rise in as usual
  app.net.send({ type: 'test_state' });
};

const coinData = (name = coin) => data.ton?.coins.find((c) => c.coin === name);


const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="decimal" maxlength="6" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const check = () => `<button data-xsend="check" ${off()}>Check payment</button>`;
const TEST = '<p class="xt-test">Test coins only. They are worth nothing.</p>';
const choice = (attr, options, on) => `<div class="xt-row">${options.map(([key, label]) => `<button ${attr}="${key}" aria-pressed="${key === on}">${label}</button>`).join('')}</div>`;
const picker = () => choice('data-xcoin', data.ton.coins.map((c) => [c.coin, c.coin]), coin);
const note = (section) => (noteIn !== section ? '' : waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : '');

// What that much real TON would be worth. Nothing is shown without a rate that was just loaded.
function value(name) {
  const rate = data.ton?.usdt;
  const amount = Number(typed[name].trim().replace(',', '.'));
  if (coin !== 'TON' || !rate || !(amount > 0)) return '';
  return `${amount} real TON ≈ ${(amount * rate).toFixed(2)} USDT. Test TON is worth nothing.`;
}
const money = (name) => `<p class="muted" data-xvalue="${name}">${value(name)}</p>`;
const ready = () => (!data.ton ? '<p class="muted">Asking Crypto Bot…</p>' : data.ton.problem ? `<p class="xt-note">${app.esc(data.ton.problem)}</p>` : null);

function starsPart() {
  const open = data.payments.filter((p) => !p.refunded);
  return `<p class="muted">Real Stars from your Telegram account. They add nothing in the game, and you can refund them here.</p>
    ${field('stars', 'Telegram Stars, 1 to 50')}
    <button class="primary" data-xsend="buy" ${off()}>Pay with Telegram Stars</button>
    ${open.map((p) => `<div class="line"><span>${p.stars} real Star${p.stars === 1 ? '' : 's'} · ${new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${p.id}" ${off()}>Refund</button></div>`).join('')}`;
}

function coinsPart() {
  const wait = ready();
  if (wait) return wait;
  const c = coinData();
  return `${TEST}${picker()}${field('ton', `Test ${coin}, ${c.min} to ${c.max}`)}
    ${money('ton')}
    <button class="primary" data-xsend="topup" ${off()}>Pay with Crypto Bot</button>
    ${data.ton.waiting ? check() : ''}
    ${coin === 'TON' ? `${field('pretend', `Or convert pretend stars, up to ${data.ton.maxStars}`)}
    <button data-xsend="convert" ${off()}>Convert</button>` : ''}`;
}

function outPart() {
  const wait = ready();
  if (wait) return wait;
  if (confirming) return confirmPart();
  const c = coinData();
  const all = (key) => data.ton.coins.map((x) => `${x[key]} ${x.coin}`).join(' · ');
  return `${TEST}${picker()}<div class="line"><span>Test balance</span><b>${all('balance')}</b></div>
    <div class="line"><span>Your commission</span><b>${all('commission')}</b></div>
    ${field('out', `Amount, ${c.min} to ${c.max} test ${coin}`)}
    ${money('out')}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xreview ${off()}>Continue</button>`;
}

const num = (name) => Number(typed[name].trim().replace(',', '.'));
const figure = (n) => Number(n.toFixed(6)).toString();

function confirmPart() {
  const amount = num('out');
  const fee = (amount * data.ton.feePercent) / 100;
  const line = (title, n) => `<div class="line"><span>${title}</span><b>${figure(n)} test ${coin}</b></div>`;
  return `${TEST}${line('Cash out', amount)}${line(`Commission ${data.ton.feePercent}%`, fee)}${line('You get', amount - fee)}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
    <button data-xback ${off()}>Back</button>`;
}

// The owner's ways in and out sit where the demo ones are; the demo stays one press away.
export function ownerTopUp(owner) {
  if (!owner) return '';
  const body = tab.top === 'stars' ? starsPart() : tab.top === 'coins' ? coinsPart() : '';
  return `<h3>Top up</h3><div class="card xt" data-xsection="top">
    ${choice('data-xtop', [['stars', 'Real Stars'], ['coins', 'Test coins'], ['demo', 'Free demo']], tab.top)}${body}${note('top')}</div>`;
}

export function ownerCashOut(owner) {
  if (!owner) return '';
  return `<h3>Cash out</h3><div class="card xt" data-xsection="out">
    ${choice('data-xout', [['coins', 'Test coins'], ['demo', 'Demo']], tab.out)}${tab.out === 'coins' ? outPart() : ''}${note('out')}</div>`;
}

// What of the demo is out of sight for the owner: its heading always, its buttons unless "demo" is chosen.
export const demoHidden = (owner, section) => (owner && (!section || tab[section] !== 'demo') ? 'hidden' : '');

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
  on('[data-xtop]', (b) => { tab.top = b.dataset.xtop; data.note = ''; redraw(); });
  on('[data-xout]', (b) => { tab.out = b.dataset.xout; confirming = false; data.note = ''; redraw(); });
  on('[data-xcoin]', (b) => {
    coin = b.dataset.xcoin;
    typed.ton = typed.out = coinData().min.replace(/\.0$/, '');
    confirming = false;
    data.note = '';
    redraw();
  });
  el.querySelectorAll('[data-xfield]').forEach((i) => (i.oninput = () => {
    typed[i.dataset.xfield] = i.value;
    // The same amount field can be on the page once only, so its value line is next to it.
    const line = el.querySelector(`[data-xvalue="${i.dataset.xfield}"]`);
    if (line) line.textContent = value(i.dataset.xfield);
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
  if (what === 'buy') return send('top', { type: 'test_stars_buy', stars: Number(typed.stars.trim()) });
  if (what === 'topup') return send('top', { type: 'test_ton_topup', amount: typed.ton, coin });
  if (what === 'withdraw') {
    confirming = false; // the answer shows on the cash out form
    return send('out', { type: 'test_ton_withdraw', amount: typed.out, coin });
  }
  if (what === 'convert') return send('top', { type: 'test_ton_convert', stars: Number(typed.pretend.trim()) });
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
