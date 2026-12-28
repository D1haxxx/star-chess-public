// TEMPORARY: the owner's test withdrawal on TON's TEST network. The coins are worthless. To be removed after the test.
// Off until the owner sends /tontest on. The test balance is in test TON and kept apart from game balances:
// test TON topped up from a second test wallet that stands for the owner's own, or pretend test stars at a made-up rate.
// Real Telegram Stars never go in (the payment test's Star stays fully refundable).
// Both test wallets are made here, so no wallet app is needed; their words stay in the server's data and are never sent anywhere.
// There is no setting for the main network: the address and the wallet version are tied to the test network.
// To remove: delete this file and test/tontest.test.js, the lines marked "tontest" in bot.js and index.js,
// and the three @ton packages from package.json (then npm install).
const ENDPOINT = 'https://testnet.toncenter.com/api/v2/jsonRPC';
const TESTNET = -3;
const NANO = 1_000_000_000n;
export const PER_STAR = 10_000_000n; // a made-up test rate: 1 Star = 0.01 test TON
const MAX_OUT = NANO; // at most 1 test TON in one withdrawal
const MAX_BALANCE = 100n * NANO;
const PRETEND = 100; // pretend stars converted by one press
const TOP_UP = NANO / 2n;
const EXTRA = NANO / 10n; // sent along with a top up and left in the bot's wallet for network fees
const FEES = 50_000_000n; // left in the wallet for the network's fees

const ton = (nano) => `${nano / NANO}.${String(nano % NANO).padStart(9, '0').replace(/0+$/, '') || '0'}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The free service allows about one request a second.
async function patiently(work) {
  for (let attempt = 0; ; attempt++) {
    await sleep(1100);
    try {
      return await work();
    } catch (e) {
      if (attempt >= 3 || !/429|rate/i.test(e.message)) throw e;
    }
  }
}

export function testnet() {
  async function open(words) {
    const [{ TonClient, WalletContractV5R1 }, { mnemonicToPrivateKey }] = await Promise.all([import('@ton/ton'), import('@ton/crypto')]);
    const keys = await mnemonicToPrivateKey(words.split(' '));
    const client = new TonClient({ endpoint: ENDPOINT, timeout: 15_000 });
    const wallet = WalletContractV5R1.create({ publicKey: keys.publicKey, workchain: 0, walletId: { networkGlobalId: TESTNET } });
    return { client, keys, wallet, contract: client.open(wallet) };
  }
  return {
    async newWords() {
      const { mnemonicNew } = await import('@ton/crypto');
      return (await mnemonicNew(24)).join(' ');
    },
    // Not bounceable, so that the first coins from the faucet stay in a wallet that has not been used yet.
    async address(words) {
      return (await open(words)).wallet.address.toString({ testOnly: true, bounceable: false });
    },
    async balance(words) {
      const { client, wallet } = await open(words);
      return patiently(() => client.getBalance(wallet.address));
    },
    // Test coins that arrived from one address after the given point, oldest first.
    async incoming(words, from, after) {
      const { Address } = await import('@ton/core');
      const { client, wallet } = await open(words);
      const list = await patiently(() => client.getTransactions(wallet.address, { limit: 30 }));
      const sender = Address.parse(from);
      return list.flatMap(({ lt, inMessage }) => {
        const info = inMessage?.info;
        const counts = info?.type === 'internal' && !info.bounced && info.src.equals(sender) && BigInt(lt) > BigInt(after) && info.value.coins > 0n;
        return counts ? [{ lt: String(lt), nano: info.value.coins }] : [];
      }).sort((a, b) => (BigInt(a.lt) < BigInt(b.lt) ? -1 : 1));
    },
    // Resolves to true once the wallet has taken the order, false if that was not seen within about a minute.
    async send(words, to, nano) {
      const [{ Address, SendMode }, { internal }] = await Promise.all([import('@ton/core'), import('@ton/ton')]);
      const { keys, contract } = await open(words);
      const seqno = await patiently(() => contract.getSeqno());
      await patiently(() => contract.sendTransfer({
        seqno, secretKey: keys.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY | SendMode.IGNORE_ERRORS,
        messages: [internal({ to: Address.parse(to), value: nano, bounce: false, body: 'Star Chess test' })],
      }));
      for (let i = 0; i < 20; i++) {
        await sleep(2000);
        if (await patiently(() => contract.getSeqno()).catch(() => seqno) > seqno) return true;
      }
      return false;
    },
  };
}

export function tonTest({ store, isOwner, call, reply, chain = testnet(), log = console, wait = 3000 }) {
  const isOn = () => store.setting('tontest') === 'on';
  let busy = false;

  async function wallet(setting) {
    if (!store.setting(setting)) store.setSetting(setting, await chain.newWords());
    return store.setting(setting);
  }
  const house = () => wallet('tontest_words'); // the bot's side
  const mine = () => wallet('tontest_my_words'); // stands for the owner's own wallet

  const balance = () => BigInt(store.setting('tontest_nano') || '0');
  const setBalance = (nano) => store.setSetting('tontest_nano', String(nano < 0n ? 0n : nano > MAX_BALANCE ? MAX_BALANCE : nano));
  // Test TON first, the stars it comes to next to it.
  const amount = (nano) => `${ton(nano)} test TON (${nano / PER_STAR} test stars)`;
  const RATE = `1 test star = ${ton(PER_STAR)} test TON (a made-up test rate; test coins are worth nothing).`;
  const out = () => (balance() < MAX_OUT ? balance() : MAX_OUT);
  const onChain = async (words) => chain.balance(words).then((n) => `${ton(n)} test TON`, () => 'not known just now');

  const withdrawButton = (nano) => [`Withdraw ${ton(nano)} test TON`, `tontest:withdraw:${nano}`];
  const buttons = () => [[`Top up ${ton(TOP_UP)} test TON`, 'tontest:topup'], [`Convert ${PRETEND} pretend stars`, 'tontest:stars'], ...(balance() ? [withdrawButton(out())] : []), ['Refresh balances', 'tontest:check']];

  const panel = async () => {
    const [my, bots] = [await mine(), await house()];
    const [own, held] = [await onChain(my), await onChain(bots)];
    return {
      text: `TON test (test network only).\n\nIn the game: ${amount(balance())}\nYour test wallet: ${own}\nThe bot's test wallet: ${held}\n${RATE}\n\nFree test coins: send this address to @testgiver_ton_bot (your test wallet):\n${await chain.address(my)}\n\nThe bot's wallet, for its fees if you only convert pretend stars:\n${await chain.address(bots)}`,
      buttons: buttons(),
    };
  };

  // Pretend stars: nothing is paid for them.
  function convert(chatId) {
    const nano = BigInt(PRETEND) * PER_STAR;
    setBalance(balance() + nano);
    return reply(chatId, { text: `${PRETEND} pretend stars = ${ton(nano)} test TON.\nTest balance: ${amount(balance())}.`, buttons: buttons() });
  }

  // One thing at a time, so nothing is counted or sent twice.
  async function alone(chatId, work) {
    if (busy) return reply(chatId, 'Still busy with the last one. Wait a moment.');
    busy = true;
    try {
      await work();
    } catch (e) {
      log.error(`tontest: ${e.message}`);
      await reply(chatId, `The test network did not answer as expected: ${String(e.message).slice(0, 200)}. Press Refresh balances before you try again.`);
    } finally {
      busy = false;
    }
  }

  // Counts what has arrived at the bot from the owner's test wallet. Resolves to what it added.
  async function collect() {
    const found = await chain.incoming(await house(), await chain.address(await mine()), store.setting('tontest_lt') || '0');
    if (!found.length) return null;
    const added = found.reduce((sum, t) => sum + (t.nano > EXTRA ? t.nano - EXTRA : 0n), 0n);
    store.setSetting('tontest_lt', found.at(-1).lt);
    setBalance(balance() + added);
    return added;
  }

  const check = (chatId) => alone(chatId, async () => {
    const added = await collect();
    if (added !== null) await reply(chatId, `Arrived: ${amount(added)}.`);
    await reply(chatId, await panel());
  });

  const topUp = (chatId) => alone(chatId, async () => {
    const my = await mine();
    const held = await chain.balance(my);
    const need = TOP_UP + EXTRA + FEES;
    if (held < need) return reply(chatId, `Your test wallet has ${ton(held)} test TON and a top up needs ${ton(need)}. Send this address to @testgiver_ton_bot for free test coins:\n${await chain.address(my)}`);
    await reply(chatId, `Topping up ${ton(TOP_UP)} test TON from your test wallet. ${ton(EXTRA)} more stays with the bot for network fees…`);
    await chain.send(my, await chain.address(await house()), TOP_UP + EXTRA);
    let added = null;
    for (let i = 0; i < 6 && added === null; i++) {
      await sleep(wait);
      added = await collect();
    }
    await reply(chatId, added === null ? 'Sent, but it has not arrived yet. Press Refresh balances in a minute.' : `Arrived: ${amount(added)}.`);
    await reply(chatId, await panel());
  });

  const withdraw = (chatId, nano) => alone(chatId, async () => {
    if (nano > balance()) return reply(chatId, `The test balance is only ${amount(balance())}.`);
    const key = await house();
    const held = await chain.balance(key);
    if (held < nano + FEES) return reply(chatId, `The bot's test wallet has ${ton(held)} test TON, which is not enough for this and the fees. Send this address to @testgiver_ton_bot for free test coins:\n${await chain.address(key)}`);
    await reply(chatId, `Sending ${ton(nano)} test TON to your test wallet…`);
    setBalance(balance() - nano); // taken off first, so a timeout or restart cannot let it go twice
    const taken = await chain.send(key, await chain.address(await mine()), nano);
    await reply(chatId, `${taken ? 'Sent. It should show in your test wallet within a minute.' : 'The order was sent, but the network has not confirmed it yet. Press Refresh balances before you try again.'}\nhttps://testnet.tonviewer.com/${await chain.address(await mine())}`);
    await reply(chatId, await panel());
  });

  // Not waited for: the bot must go on answering, a payment above all.
  const start = (work) => void work.catch((e) => log.error(`tontest: ${e.message}`));

  async function command(chatId, arg, extra) {
    if (arg === 'off') {
      store.setSetting('tontest', 'off');
      return reply(chatId, 'The TON test is off.');
    }
    if (arg === 'on') store.setSetting('tontest', 'on');
    if (!isOn()) return reply(chatId, 'The TON test is off. Send /tontest on to switch it on.');
    if (arg === 'withdraw') {
      const typed = String(extra ?? ton(out())).replace(',', '.').match(/^(\d{1,3})(?:\.(\d{1,9}))?$/);
      const nano = typed ? BigInt(typed[1]) * NANO + BigInt((typed[2] ?? '').padEnd(9, '0')) : 0n;
      if (nano <= 0n || nano > out()) return reply(chatId, `In the game you have ${amount(balance())}. Withdraw up to ${ton(MAX_OUT)} test TON at a time, like /tontest withdraw 0.1`);
      return reply(chatId, { text: amount(nano), buttons: [withdrawButton(nano)] });
    }
    start(panel().then((p) => reply(chatId, p))); // reads the test network, so not waited for either
  }

  async function update({ message: m, callback_query: pressed }) {
    if (pressed) {
      const found = pressed.data?.match(/^tontest:(check|stars|topup|withdraw:(\d{1,10}))$/);
      if (!found) return false;
      const nano = BigInt(found[2] ?? 0);
      await call('answerCallbackQuery', { callback_query_id: pressed.id }).catch(() => {});
      const chatId = pressed.message?.chat?.id;
      if (!isOwner(pressed.from?.id) || pressed.message?.chat?.type !== 'private') return true;
      if (!isOn()) await reply(chatId, 'The TON test is off.');
      else if (found[1] === 'stars') await convert(chatId);
      else if (found[1] === 'check') start(check(chatId));
      else if (found[1] === 'topup') start(topUp(chatId));
      else if (nano > 0n && nano <= MAX_OUT) start(withdraw(chatId, nano));
      return true;
    }
    if (m?.chat?.type !== 'private') return false;
    const [name, arg, extra] = (m.text ?? '').trim().split(/\s+/);
    if (name !== '/tontest') return false;
    if (!isOwner(m.from?.id)) return true;
    try {
      await command(m.chat.id, arg?.toLowerCase(), extra);
    } catch (e) {
      log.error(`tontest: ${e.message}`);
      await reply(m.chat.id, `That did not work: ${String(e.message).slice(0, 200)}`);
    }
    return true;
  }

  return { update };
}
