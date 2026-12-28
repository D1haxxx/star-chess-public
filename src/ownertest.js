// TEMPORARY: the owner's payment tests on the Stars page. Real Telegram Stars (refund only) and Crypto Bot's test network.
// The server checks that it is the owner (server/ownertest.js, where the list of what to remove is).
import './ownertest.css';

let app = null; // { net, openDialog, notify, esc, rerender }
let data = { payments: [], ton: null, note: '' };
let step = null; // 'pick', 'stars', 'ton', 'out' or 'confirm'
let coin = 'TON';
let waiting = false;
const typed = { stars: '1', ton: '1', out: '1', pretend: '100' }; // kept while the dialog redraws

export const initOwnerTest = (ctx) => { app = ctx; };
export const askOwnerTest = () => app.net.send({ type: 'test_state' });

const coinData = (name = coin) => data.ton?.coins.find((c) => c.coin === name);

export function ownerTestCard(owner) {
  if (!owner) return '';
  const coins = data.ton?.coins ?? [];
  const line = (title, key) => `<div class="line"><span>${title}</span><b>${coins.length ? coins.map((c) => `${c[key]} ${c.coin}`).join(' · ') : '…'}</b></div>`;
  return `<div class="card xt"><div class="line"><span><b>Test system</b></span><span class="muted">only you · test coins</span></div>
    ${line('Test balance', 'balance')}${line('Your commission', 'commission')}
    ${data.ton?.problem ? `<p class="muted">${app.esc(data.ton.problem)}</p>` : ''}
    <div class="xt-two"><button class="primary" data-xt="pick">Top up</button><button data-xt="out">Cash out</button></div></div>`;
}

export function wireOwnerTest(el) {
  el.querySelectorAll('[data-xt]').forEach((b) => (b.onclick = () => {
    data.note = '';
    show(b.dataset.xt);
    askOwnerTest();
  }));
}

const field = (name, label) => `<label class="field"><span>${label}</span><input type="text" inputmode="decimal" maxlength="6" data-xfield="${name}" value="${app.esc(typed[name])}"></label>`;
const off = () => (waiting ? 'disabled' : '');
const check = () => `<button data-xsend="check" ${off()}>Check payment</button>`;
const TEST = '<p class="xt-test">Test coins only. They are worth nothing.</p>';
const picker = () => `<div class="xt-two">${data.ton.coins.map((c) => `<button data-xcoin="${c.coin}" aria-pressed="${c.coin === coin}">${c.coin}</button>`).join('')}</div>`;

// What that much real TON would be worth. Nothing is shown without a rate that was just loaded.
function value(name) {
  const rate = data.ton?.usdt;
  const amount = Number(typed[name].trim().replace(',', '.'));
  if (coin !== 'TON' || !rate || !(amount > 0)) return '';
  return `${amount} real TON ≈ ${(amount * rate).toFixed(2)} USDT. Test TON is worth nothing.`;
}
const money = (name) => `<p class="muted" data-xvalue="${name}">${value(name)}</p>`;
const ready = () => (!data.ton ? '<p class="muted">Asking Crypto Bot…</p>' : data.ton.problem ? `<p class="xt-note">${app.esc(data.ton.problem)}</p>` : null);

function starsStep() {
  const open = data.payments.filter((p) => !p.refunded);
  return `<p class="muted">Real Stars from your Telegram account. They add nothing in the game, and you can refund them here.</p>
    ${field('stars', 'Telegram Stars, 1 to 50')}
    <button class="primary" data-xsend="buy" ${off()}>Pay with Telegram Stars</button>
    ${open.map((p) => `<div class="line"><span>${p.stars} Star${p.stars === 1 ? '' : 's'} · ${new Date(p.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><button class="xt-small" data-xrefund="${p.id}" ${off()}>Refund</button></div>`).join('')}`;
}

function tonStep() {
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

function outStep() {
  const wait = ready();
  if (wait) return wait;
  const c = coinData();
  return `${TEST}${picker()}<div class="line"><span>Test balance</span><b>${c.balance} ${coin}</b></div>
    ${field('out', `Amount, ${c.min} to ${c.max} test ${coin}`)}
    ${money('out')}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xreview ${off()}>Continue</button>`;
}

const num = (name) => Number(typed[name].trim().replace(',', '.'));
const figure = (n) => Number(n.toFixed(6)).toString();

function confirmStep() {
  const wait = ready();
  if (wait) return wait;
  const amount = num('out');
  const fee = (amount * data.ton.feePercent) / 100;
  const line = (title, n) => `<div class="line"><span>${title}</span><b>${figure(n)} test ${coin}</b></div>`;
  return `${TEST}${line('Cash out', amount)}${line(`Commission ${data.ton.feePercent}%`, fee)}${line('You get', amount - fee)}
    <div class="line"><span>To</span><b>Your Crypto Bot test wallet</b></div>
    <button class="primary" data-xsend="withdraw" ${off()}>Confirm cash out</button>
    <button data-xback ${off()}>Back</button>`;
}

const STEPS = {
  pick: ['Top up', () => `<button class="primary" data-xt-step="stars">Telegram Stars (real)</button><button data-xt-step="ton">Test TON or USDT</button>`],
  stars: ['Top up with Stars', starsStep],
  ton: ['Top up test coins', tonStep],
  out: ['Cash out test coins', outStep],
  confirm: ['Check and confirm', confirmStep],
};

function show(next) {
  step = next;
  const [title, body] = STEPS[step];
  const d = app.openDialog('#modal', title, `<div class="xt-body" data-xtest>${body()}${waiting ? '<p class="xt-note">Working…</p>' : data.note ? `<p class="xt-note">${app.esc(data.note)}</p>` : ''}</div>`);
  d.querySelectorAll('[data-xt-step]').forEach((b) => (b.onclick = () => { data.note = ''; show(b.dataset.xtStep); }));
  d.querySelectorAll('[data-xfield]').forEach((i) => (i.oninput = () => {
    typed[i.dataset.xfield] = i.value;
    const line = d.querySelector(`[data-xvalue="${i.dataset.xfield}"]`);
    if (line) line.textContent = value(i.dataset.xfield);
  }));
  d.querySelectorAll('[data-xcoin]').forEach((b) => (b.onclick = () => {
    coin = b.dataset.xcoin;
    typed.ton = typed.out = coinData().min.replace(/\.0$/, '');
    data.note = '';
    show(step);
  }));
  d.querySelector('[data-xreview]')?.addEventListener('click', () => {
    const c = coinData();
    const amount = num('out');
    if (!(amount >= Number(c.min) && amount <= Number(c.max))) data.note = `Choose ${c.min} to ${c.max} test ${coin}.`;
    else if (amount > Number(c.balance)) data.note = `The test balance is only ${c.balance} ${coin}.`;
    else { data.note = ''; return show('confirm'); }
    show('out');
  });
  d.querySelector('[data-xback]')?.addEventListener('click', () => { data.note = ''; show('out'); });
  d.querySelectorAll('[data-xsend]').forEach((b) => (b.onclick = () => act(b.dataset.xsend)));
  d.querySelectorAll('[data-xrefund]').forEach((b) => (b.onclick = () => send({ type: 'test_stars_refund', id: Number(b.dataset.xrefund) })));
}

const redraw = () => {
  const d = document.querySelector('#modal');
  if (step && d.open && d.querySelector('[data-xtest]')) show(step);
};

function send(msg) {
  if (waiting) return;
  data.note = '';
  if (!app.net.send(msg)) data.note = 'Not connected. Try again in a moment.';
  else waiting = true;
  redraw();
}

function act(what) {
  document.activeElement?.blur();
  if (what === 'buy') return send({ type: 'test_stars_buy', stars: Number(typed.stars.trim()) });
  if (what === 'topup') return send({ type: 'test_ton_topup', amount: typed.ton, coin });
  if (what === 'withdraw') {
    step = 'out'; // the answer shows on the cash out screen
    return send({ type: 'test_ton_withdraw', amount: typed.out, coin });
  }
  if (what === 'convert') return send({ type: 'test_ton_convert', stars: Number(typed.pretend.trim()) });
  return send({ type: 'test_ton_check' });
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
    if (status === 'paid') [1500, 5000].forEach((ms) => setTimeout(askOwnerTest, ms));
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
  app.rerender();
  return true;
}
