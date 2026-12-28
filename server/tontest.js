// TEMPORARY: the owner's demo of top up and cash out through Crypto Pay's TEST network (@CryptoTestnetBot), in TON or USDT,
// with a commission that is counted into a separate owner's balance.
// The coins are worthless. Only the owner sees it, on the app's Stars page. The test balance is kept apart from
// game balances. Real Telegram Stars never go in (they stay fully refundable).
// The address below is fixed: there is no setting for the main network, and a real Crypto Bot token is refused there.
// The token comes only from CRYPTO_PAY_TOKEN on the server, and is never sent anywhere else or written to the log.
// To remove: see the list in server/ownertest.js.
const API = 'https://testnet-pay.crypt.bot/api/';
const NANO = 1_000_000_000n;
export const PER_STAR = 10_000_000n; // a made-up test rate: 1 Star = 0.01 test TON
const COINS = { TON: { min: NANO, max: 10n * NANO }, USDT: { min: 2n * NANO, max: 100n * NANO } }; // Crypto Bot sends nothing worth much under a dollar
export const FEE_PERCENT = 5n; // the same as the demo cash out
const MAX_BALANCE = 1000n * NANO;
const MAX_PRETEND = 100;

const ton = (nano) => `${nano / NANO}.${String(nano % NANO).padStart(9, '0').replace(/0+$/, '') || '0'}`;
// "1.5" or "1,5" to nano; 0 when it is not an amount.
const parse = (text) => {
  const typed = String(text ?? '').trim().replace(',', '.').match(/^(\d{1,3})(?:\.(\d{1,9}))?$/);
  return typed ? BigInt(typed[1]) * NANO + BigInt((typed[2] ?? '').padEnd(9, '0')) : 0n;
};

export function tonTest({ store, token = process.env.CRYPTO_PAY_TOKEN, fetch = globalThis.fetch, log = console }) {
  token = String(token ?? '').trim().replace(/^["']|["']$/g, '');
  let busy = false;
  let rate = { at: 0, usdt: null };
  let code = null;

  const nano = (key) => BigInt(store.setting(key) || '0');
  const balance = (coin) => nano(`tontest_bal_${coin}`);
  const setBalance = (coin, value) => store.setSetting(`tontest_bal_${coin}`, String(value < 0n ? 0n : value > MAX_BALANCE ? MAX_BALANCE : value));
  const fees = (coin) => nano(`tontest_fee_${coin}`); // the owner's commission
  const addFee = (coin, value) => store.setSetting(`tontest_fee_${coin}`, String(fees(coin) + value));
  const pending = () => JSON.parse(store.setting('tontest_invoices') || '[]');
  const setPending = (ids) => store.setSetting('tontest_invoices', JSON.stringify(ids.slice(-20)));

  // Throws with "refused" set when Crypto Pay itself said no, so nothing was done.
  async function api(method, params = {}) {
    const res = await fetch(API + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Crypto-Pay-API-Token': token },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json();
    if (!body.ok) throw Object.assign(new Error(String(body.error?.name ?? res.status)), { refused: true });
    return body.result;
  }

  // Toncoin was renamed Gram in 2026: use whichever name Crypto Pay lists.
  const codeIn = (list) => (list.some((b) => b.currency_code === 'GRAM') ? 'GRAM' : 'TON');
  async function asset(coin) {
    if (coin !== 'TON') return coin;
    code ??= codeIn(await api('getBalance'));
    return code;
  }

  // What one real coin is worth in USDT, or null. Never an old or a made-up figure.
  async function worth() {
    if (Date.now() - rate.at < 60_000) return rate.usdt;
    try {
      const rates = await api('getExchangeRates');
      const name = await asset('TON');
      const usd = (source) => Number(rates.find((r) => r.source === source && r.target === 'USD' && r.is_valid)?.rate);
      const usdt = usd(name) / usd('USDT');
      if (!(usdt > 0 && Number.isFinite(usdt))) return null;
      rate = { at: Date.now(), usdt };
      return usdt;
    } catch {
      return null;
    }
  }

  const limits = () => ({
    coins: Object.entries(COINS).map(([coin, c]) => ({ coin, balance: ton(balance(coin)), commission: ton(fees(coin)), min: ton(c.min), max: ton(c.max) })),
    waiting: pending().length, feePercent: Number(FEE_PERCENT), maxStars: MAX_PRETEND, busy,
  });

  // What the app shows.
  async function state() {
    if (!token) return { ...limits(), problem: 'The Crypto Bot test token is missing. Add CRYPTO_PAY_TOKEN in Coolify and redeploy.' };
    try {
      code = codeIn(await api('getBalance'));
      return { ...limits(), usdt: await worth() };
    } catch (e) {
      log.error(`tontest: ${e.message}`);
      return { ...limits(), problem: /UNAUTHORIZED|401/.test(e.message) ? 'Crypto Bot refused the token. It has to be a test token from @CryptoTestnetBot.' : 'Crypto Bot’s test service did not answer. Try again in a moment.' };
    }
  }

  // One thing at a time, so nothing is counted or sent twice.
  async function alone(work) {
    if (!token) return { note: 'The Crypto Bot test token is missing.' };
    if (busy) return { note: 'Still busy with the last one. Wait a moment.' };
    busy = true;
    try {
      return await work();
    } catch (e) {
      log.error(`tontest: ${e.message}`);
      return { note: e.refused ? `Crypto Bot said no: ${e.message}.` : 'Crypto Bot did not answer. Check again before you retry.' };
    } finally {
      busy = false;
    }
  }

  const coinOf = (name) => (Object.hasOwn(COINS, name) ? name : null);
  const label = (value, coin) => `${ton(value)} test ${coin}`;
  const range = (coin) => `Choose ${ton(COINS[coin].min)} to ${label(COINS[coin].max, coin)}.`;
  const inRange = (value, coin) => value >= COINS[coin].min && value <= COINS[coin].max;

  // An invoice the owner pays inside @CryptoTestnetBot.
  const topUp = (text, name) => alone(async () => {
    const coin = coinOf(name);
    if (!coin) return { note: 'Choose TON or USDT.' };
    const value = parse(text);
    if (!inRange(value, coin)) return { note: range(coin) };
    const invoice = await api('createInvoice', { asset: await asset(coin), amount: ton(value), description: 'Test top up. Test network coins, worth nothing.', payload: 'ownertest', expires_in: 3600 });
    setPending([...pending(), invoice.invoice_id]);
    const link = invoice.mini_app_invoice_url ?? invoice.bot_invoice_url;
    return /^https:\/\/t\.me\//.test(link) ? { link, note: 'Pay it in Crypto Bot, then press Check.' } : { note: 'Crypto Bot gave no payment link.' };
  });

  const check = () => alone(async () => {
    const ids = pending();
    if (!ids.length) return { note: '' };
    const found = await api('getInvoices', { invoice_ids: ids.join(',') });
    const items = Array.isArray(found) ? found : found.items ?? [];
    const names = { [await asset('TON')]: 'TON', USDT: 'USDT' };
    const added = { TON: 0n, USDT: 0n };
    const done = new Set();
    for (const invoice of items) {
      if (invoice.status === 'active' || !ids.includes(invoice.invoice_id)) continue;
      const coin = names[invoice.asset];
      if (invoice.status === 'paid' && coin) added[coin] += parse(invoice.amount);
      done.add(invoice.invoice_id);
    }
    // Nothing is waited for from here on, so a payment is counted once.
    setPending(pending().filter((id) => !done.has(id)));
    const got = Object.entries(added).filter(([, value]) => value > 0n);
    for (const [coin, value] of got) setBalance(coin, balance(coin) + value);
    return { note: got.length ? `Arrived: ${got.map(([coin, value]) => label(value, coin)).join(' and ')}.` : 'Not paid yet.' };
  });

  // Pays the owner's own Crypto Bot test account what is left after the commission.
  const withdraw = (text, name, userId) => alone(async () => {
    const coin = coinOf(name);
    if (!coin) return { note: 'Choose TON or USDT.' };
    const value = parse(text);
    if (!inRange(value, coin)) return { note: range(coin) };
    if (value > balance(coin)) return { note: `The test balance is only ${label(balance(coin), coin)}.` };
    const fee = ((value * FEE_PERCENT) / 100n / 1000n) * 1000n;
    const net = value - fee;
    const send = await asset(coin);
    const id = Number(store.setting('tontest_spend') || '0') + 1;
    store.setSetting('tontest_spend', String(id));
    setBalance(coin, balance(coin) - value); // taken off first, so it cannot go twice
    try {
      await api('transfer', { user_id: Number(userId), asset: send, amount: ton(net), spend_id: `ownertest-${Date.now()}-${id}`, comment: 'Test cash out. Test coins, worth nothing.' });
    } catch (e) {
      if (e.refused) setBalance(coin, balance(coin) + value); // nothing was sent
      throw e;
    }
    addFee(coin, fee);
    return { note: `Cashed out ${label(value, coin)}. Commission ${label(fee, coin)}. ${label(net, coin)} sent to your Crypto Bot test wallet.` };
  });

  // Pretend stars: nothing is paid for them.
  function convert(stars) {
    if (!Number.isInteger(stars) || stars < 1 || stars > MAX_PRETEND) return { note: `Choose 1 to ${MAX_PRETEND} pretend stars.` };
    const value = BigInt(stars) * PER_STAR;
    setBalance('TON', balance('TON') + value);
    return { note: `${stars} pretend stars = ${ton(value)} test TON.` };
  }

  return { state, check, topUp, withdraw, convert };
}
