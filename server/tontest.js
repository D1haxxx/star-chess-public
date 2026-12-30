// TEMPORARY: the owner's demo of topping up a test dollar balance and cashing it out through Crypto Pay's TEST network
// (@CryptoTestnetBot), in TON or USDT, with a commission that is counted apart.
// The coins are worthless. Only the owner sees it, on the app's Stars page. The dollars (dollars.js) are kept apart
// from game balances. Coins are converted at Crypto Pay's current exchange rate, never a made-up one.
// The address below is fixed: there is no setting for the main network, and a real Crypto Bot token is refused there.
// The token comes only from CRYPTO_PAY_TOKEN on the server, and is never sent anywhere else or written to the log.
// To remove: see the list in server/ownertest.js.
import { dollars, testUsd } from './dollars.js';

const API = 'https://testnet-pay.crypt.bot/api/';
const NANO = 1_000_000_000n;
export const CASH_OUT = { min: 200, max: 10_000 }; // cents in one cash out
export const TOP_UP = { min: 100, max: 10_000 }; // cents in one top up with coins
const COINS = ['TON', 'USDT', 'BTC', 'ETH', 'USDC', 'LTC']; // the ones Crypto Pay's test network can send
const PLACES = { BTC: 8, ETH: 7, LTC: 6 }; // decimals that matter for a few dollars; the rest use 4
const places = (coin) => PLACES[coin] ?? 4;
export const FEE_PERCENT = 5n; // the same as the demo cash out

// Refusals that the owner can put right in @CryptoTestnetBot.
const REASONS = {
  METHOD_DISABLED: 'Transfers are off for your app. In @CryptoTestnetBot open Crypto Pay, My Apps, your app, Security, and turn Transfers on.',
  USER_NOT_FOUND: 'Open @CryptoTestnetBot and press Start once, then try again.',
  NOT_ENOUGH_COINS: 'Your test app has too little of this coin. Top it up with test coins first.',
};
const ton = (nano) => `${nano / NANO}.${String(nano % NANO).padStart(9, '0').replace(/0+$/, '') || '0'}`;
// "1.5" or "1,5" to nano; 0 when it is not an amount.
const parse = (text) => {
  const typed = String(text ?? '').trim().replace(',', '.').match(/^(\d{1,3})(?:\.(\d{1,9}))?$/);
  return typed ? BigInt(typed[1]) * NANO + BigInt((typed[2] ?? '').padEnd(9, '0')) : 0n;
};
// "12" or "12.50" dollars to cents; 0 when it is not an amount.
const cents = (text) => {
  const typed = String(text ?? '').trim().match(/^(\d{1,4})(?:\.(\d{1,2}))?$/);
  return typed ? Number(typed[1]) * 100 + Number((typed[2] ?? '').padEnd(2, '0')) : 0;
};

export function tonTest({ store, token = process.env.CRYPTO_PAY_TOKEN, fetch = globalThis.fetch, log = console }) {
  token = String(token ?? '').trim().replace(/^["']|["']$/g, '');
  let busy = false;
  let rate = { at: 0, testUsd: null };
  let code = null;

  const nano = (key) => BigInt(store.setting(key) || '0');
  const wallet = dollars(store);
  const fees = (coin) => nano(`tontest_fee_${coin}`); // the owner's commission
  const addFee = (coin, value) => store.setSetting(`tontest_fee_${coin}`, String(fees(coin) + value));
  const pending = () => JSON.parse(store.setting('tontest_usd_current_invoices') || '[]');
  const setPending = (list) => store.setSetting('tontest_usd_current_invoices', JSON.stringify(list.slice(-20))); // { id, cents }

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

  // What one coin is worth in dollars now, or null. Never an old or a made-up figure.
  async function prices() {
    if (Date.now() - rate.at < 60_000) return rate.testUsd;
    try {
      const rates = await api('getExchangeRates');
      const name = await asset('TON');
      const of = (source) => Number(rates.find((r) => r.source === source && r.target === 'USD' && r.is_valid)?.rate);
      const found = Object.fromEntries(COINS.map((coin) => [coin, of(coin === 'TON' ? name : coin)]).filter(([, n]) => n > 0 && Number.isFinite(n)));
      if (!found.TON || !found.USDT) return null;
      rate = { at: Date.now(), testUsd: found };
      return found;
    } catch {
      return null;
    }
  }
  const noPrice = { note: 'Could not get the current price. Try again in a moment.' };
  const worthIn = (value, price) => Math.floor((Number(value) / 1e9) * price * 100 + 1e-6); // nano coins to cents, rounded as the app shows it

  const limits = () => ({
    cents: wallet.balance(), cashOut: CASH_OUT, topUp: TOP_UP,
    coins: COINS.map((coin) => ({ coin, commission: ton(fees(coin)) })),
    waiting: pending().length, feePercent: Number(FEE_PERCENT), busy,
  });

  // What the app shows.
  async function state() {
    if (!token) return { ...limits(), problem: 'The Crypto Bot test token is missing. Add CRYPTO_PAY_TOKEN in Coolify and redeploy.' };
    try {
      code = codeIn(await api('getBalance'));
      return { ...limits(), testUsd: await prices() };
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
      if (e.refused && REASONS[e.message]) return { note: `${REASONS[e.message]} (${e.message})` };
      return { note: e.refused ? `Crypto Bot said no: ${e.message}.` : 'Crypto Bot did not answer. Check again before you retry.' };
    } finally {
      busy = false;
    }
  }

  const coinOf = (name) => (COINS.includes(name) ? name : null);
  const label = (value, coin) => `${ton(value)} test ${coin}`;
  const moved = { note: 'The price changed. Look at the new amount and confirm again.' };
  const near = (price, seen) => Math.abs(price - seen) <= price / 100;
  // Four decimals are enough to read.
  const short = (value, coin) => Number(ton(value)).toFixed(places(coin)).replace(/\.?0+$/, '');

  // An invoice the owner pays inside @CryptoTestnetBot for a number in your balance, in coins at the price shown.
  const topUp = (text, name, seen) => alone(async () => {
    const coin = coinOf(name);
    if (!coin) return { note: 'Choose a coin from the list.' };
    const count = cents(text);
    if (count < TOP_UP.min || count > TOP_UP.max) return { note: `Choose ${testUsd(TOP_UP.min)} to ${testUsd(TOP_UP.max)}.` };
    const price = await prices();
    if (!price?.[coin]) return noPrice;
    if (!near(price[coin], seen)) return { note: 'The price changed. Check the new amount and press Pay again.' };
    const value = BigInt(Math.ceil((count / 100 / price[coin]) * 10 ** places(coin) - 1e-6)) * 10n ** BigInt(9 - places(coin));
    const invoice = await api('createInvoice', { asset: await asset(coin), amount: ton(value), description: `Test top up of ${testUsd(count)}. Test network coins, worth nothing.`, payload: 'ownertest', expires_in: 3600 });
    setPending([...pending(), { id: invoice.invoice_id, cents: count }]);
    const link = invoice.mini_app_invoice_url ?? invoice.bot_invoice_url;
    return /^https:\/\/t\.me\//.test(link) ? { link, note: 'Pay in Crypto Bot, then press Check payment.' } : { note: 'Crypto Bot gave no payment link.' };
  });

  const check = () => alone(async () => {
    // The version before this one kept only the invoice's number.
    const waiting = pending().map((p) => (typeof p === 'object' ? p : { id: p }));
    if (!waiting.length) return { note: '' };
    const found = await api('getInvoices', { invoice_ids: waiting.map((p) => p.id).join(',') });
    const items = Array.isArray(found) ? found : found.items ?? [];
    const names = { ...Object.fromEntries(COINS.map((c) => [c, c])), [await asset('TON')]: 'TON' };
    const price = waiting.some((p) => p.cents === undefined) ? await prices() : null;
    let added = 0;
    const done = new Set();
    for (const invoice of items) {
      const entry = waiting.find((p) => p.id === invoice.invoice_id);
      if (invoice.status === 'active' || !entry) continue;
      const coin = names[invoice.asset];
      if (invoice.status === 'paid' && coin) {
        if (entry.cents === undefined && !price) continue; // left waiting until a price can be had
        added += entry.cents ?? worthIn(parse(invoice.amount), price[coin]);
      }
      done.add(invoice.invoice_id);
    }
    // Nothing is waited for from here on, so a payment is counted once.
    setPending(pending().filter((p) => !done.has(typeof p === 'object' ? p.id : p)));
    if (added) wallet.add(added);
    return { note: added ? `Arrived: ${testUsd(added)}.` : 'Not paid yet.' };
  });

  // Turns dollars into test coins and pays the owner's own Crypto Bot test account what is left after the
  // commission. "seen" is the price the app showed: if it has moved by more than 1%, nothing is sent.
  const withdraw = (text, name, userId, seen) => alone(async () => {
    const coin = coinOf(name);
    if (!coin) return { note: 'Choose a coin from the list.' };
    const count = cents(text);
    if (count < CASH_OUT.min || count > CASH_OUT.max) return { note: `Choose ${testUsd(CASH_OUT.min)} to ${testUsd(CASH_OUT.max)}.` };
    if (count > wallet.balance()) return { note: `Your balance is ${testUsd(wallet.balance())}.` };
    const price = await prices();
    if (!price?.[coin]) return noPrice;
    if (!near(price[coin], seen)) return moved;
    const digits = Math.max(6, places(coin));
    const step = 10n ** BigInt(9 - digits);
    const value = BigInt(Math.floor((count / 100 / price[coin]) * 10 ** digits)) * step;
    const fee = ((value * FEE_PERCENT) / 100n / step) * step;
    const net = value - fee;
    const send = await asset(coin);
    const id = Number(store.setting('tontest_spend') || '0') + 1;
    store.setSetting('tontest_spend', String(id));
    wallet.add(-count); // taken off first, so it cannot go twice
    try {
      await api('transfer', { user_id: Number(userId), asset: send, amount: ton(net), spend_id: `ownertest-${Date.now()}-${id}`, comment: 'Test cash out. Test coins, worth nothing.' });
    } catch (e) {
      if (e.refused) wallet.add(count); // nothing was sent
      throw e;
    }
    addFee(coin, fee);
    return { note: `Cashed out ${testUsd(count)}. ${short(net, coin)} test ${coin} sent to your Crypto Bot test wallet. Commission ${short(fee, coin)} test ${coin}.` };
  });

  return { state, check, topUp, withdraw };
}
