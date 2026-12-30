// TEMPORARY: goes away with server/tontest.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../server/store.js';
import { ownerTest } from '../server/ownertest.js';
import { tonTest } from '../server/tontest.js';

// A stand-in for Crypto Pay's test service.
function cryptoPay() {
  const t = { calls: [], invoices: new Map(), refuse: null, down: false, hold: null, rates: true };
  t.fetch = async (url, { headers, body }) => {
    const method = url.split('/').pop();
    const params = JSON.parse(body);
    t.calls.push({ url, method, params, token: headers['Crypto-Pay-API-Token'] });
    if (t.down) throw new Error('timeout');
    if (method === 'transfer' && t.hold) await t.hold;
    const ok = (result) => ({ status: 200, json: async () => ({ ok: true, result }) });
    if (t.refuse?.[0] === method) return { status: 400, json: async () => ({ ok: false, error: { code: 400, name: t.refuse[1] } }) };
    if (method === 'getBalance') return ok([{ currency_code: 'TON', available: '5' }, { currency_code: 'USDT', available: '0' }]);
    if (method === 'getExchangeRates') return ok(t.rates ? [{ source: 'TON', target: 'USD', rate: '3', is_valid: true }, { source: 'USDT', target: 'USD', rate: '1', is_valid: true }] : []);
    if (method === 'createInvoice') {
      const invoice = { invoice_id: t.invoices.size + 1, status: 'active', asset: params.asset, amount: params.amount, mini_app_invoice_url: 'https://t.me/CryptoTestnetBot/app?startapp=x' };
      t.invoices.set(invoice.invoice_id, invoice);
      return ok(invoice);
    }
    if (method === 'getInvoices') return ok({ items: params.invoice_ids.split(',').map((id) => t.invoices.get(Number(id))) });
    return ok({ status: 'completed' });
  };
  return t;
}

test('test coins become dollars and are cashed out to the owner, once, apart from the game', async () => {
  const store = new Store();
  const player = store.byTelegram(7, 'O').player;
  const pay = cryptoPay(); // 1 TON = $3, 1 USDT = $1
  const logged = [];
  const app = ownerTest({ store, bot: null, ton: tonTest({ store, token: '"123:SECRET"', fetch: pay.fetch, log: { error: (x) => logged.push(x) } }) });
  const seen = [];
  const ask = async (type, more) => { const out = await app({ type, ...more }, 7); seen.push(out); return out; };
  const transfers = () => pay.calls.filter((c) => c.method === 'transfer');
  const of = (out, coin) => out.ton.coins.find((c) => c.coin === coin);
  const out = (amount, coin, price = coin === 'TON' ? 3 : 1) => ask('test_ton_withdraw', { amount, coin, price });

  store.setSetting('test_diamonds', '100'); // left over from the version before: $1.30
  const first = await ask('test_state');
  assert.deepEqual(first.ton.usd, { TON: 3, USDT: 1 });
  assert.equal(first.cents, 130);
  assert.equal((await ask('test_state')).cents, 130, 'converted once');
  store.setSetting('test_dollars', '0');

  const top = (amount, coin, price = coin === 'TON' ? 3 : 1) => ask('test_ton_topup', { amount, coin, price });
  for (const amount of ['0.5', '101', 'x', '-1']) assert.match((await top(amount, 'TON')).note, /Choose \$1\.00 to \$100\.00/);
  assert.match((await top('1', 'DOGE')).note, /from the list/);
  assert.match((await top('5', 'TON', 2)).note, /price changed/);
  assert.equal(pay.invoices.size, 0);
  const made = await top('6.00', 'TON');
  assert.match(made.link, /^https:\/\/t\.me\/CryptoTestnetBot/);
  assert.equal(pay.invoices.get(1).amount, '2.0');
  assert.match((await ask('test_ton_check')).note, /Not paid/);
  pay.invoices.get(1).status = 'paid';
  assert.match((await ask('test_ton_check')).note, /Arrived: \$6\.00/);
  assert.equal((await ask('test_ton_check')).cents, 600, 'counted once');

  assert.match((await out('1', 'TON')).note, /Choose \$2\.00 to \$100\.00/);
  assert.match((await out('7', 'TON')).note, /balance is \$6\.00/);
  assert.match((await out('3', 'TON', 2.5)).note, /price changed/);
  assert.match((await ask('test_ton_withdraw', { amount: '3', coin: 'TON' })).note, /price changed/, 'no price, nothing sent');
  assert.equal(transfers().length, 0);
  store.setSetting('test_dollars', '600');
  pay.refuse = ['transfer', 'NOT_ENOUGH_COINS'];
  assert.match((await out('3', 'TON')).note, /NOT_ENOUGH_COINS/);
  assert.equal(store.setting('test_dollars'), '600', 'a refusal gives it back');
  assert.equal(store.setting('tontest_fee_TON'), null, 'and takes no commission');
  pay.refuse = null;

  let release;
  pay.hold = new Promise((r) => { release = r; });
  const going = out('3', 'TON');
  await new Promise((r) => setTimeout(r, 20));
  assert.match((await out('3', 'TON')).note, /Still busy/);
  release();
  pay.hold = null;
  assert.match((await going).note, /Cashed out \$3\.00\. 0\.95 test TON sent to your Crypto Bot test wallet\. Commission 0\.05 test TON\./);
  assert.equal(transfers().at(-1).params.amount, '0.95');
  assert.equal(transfers().at(-1).params.user_id, 7);
  assert.equal(store.setting('test_dollars'), '300');
  assert.equal(of(await ask('test_state'), 'TON').commission, '0.05');

  // The same balance goes out as USDT.
  await top('10', 'USDT');
  pay.invoices.get(2).status = 'paid';
  assert.match((await ask('test_ton_check')).note, /Arrived: \$10\.00/);
  assert.match((await out('10.00', 'USDT')).note, /9\.5 test USDT sent/);
  assert.equal(transfers().at(-1).params.asset, 'USDT');
  const end = await ask('test_state');
  assert.deepEqual([end.cents, of(end, 'USDT').commission], [300, '0.5']);
  assert.equal(new Set(transfers().map((c) => c.params.spend_id)).size, transfers().length);

  assert.ok(pay.calls.every((c) => c.url.startsWith('https://testnet-pay.crypt.bot/api/') && c.token === '123:SECRET'));
  assert.ok(!JSON.stringify([seen, logged]).includes('SECRET'), 'the token stays on the server');
  assert.equal(store.player(player.id).crystals, 100, 'the game balance is untouched');
});

test('it says when the token is missing or refused, and shows no rate it could not load', async () => {
  const store = new Store();
  const none = tonTest({ store, token: '', fetch: () => assert.fail('nothing is called without a token') });
  assert.match((await none.state()).problem, /missing/);
  assert.match((await none.withdraw('1', 'TON', 7)).note, /missing/);
  const pay = cryptoPay();
  pay.rates = false;
  const t = tonTest({ store, token: 't', fetch: pay.fetch, log: { error() {} } });
  assert.equal((await t.state()).usd, null);
  pay.refuse = ['getBalance', 'UNAUTHORIZED'];
  assert.match((await t.state()).problem, /test token/);
});
