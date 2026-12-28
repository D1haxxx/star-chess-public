// TEMPORARY: the owner's test withdrawal on TON's TEST network. The coins are worthless. To be removed after the test.
// Off until the owner sends /tontest on. The test balance is in test TON and kept apart from game balances:
// test TON paid in from the owner's testnet wallet, or pretend test stars converted at a made-up rate.
// Real Telegram Stars never go in (the payment test's Star stays fully refundable).
// The test wallet is made here; its 24 words stay in the server's own data and are never sent anywhere.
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
    // The destination, or null when it is not a test network address.
    async check(text) {
      const { Address } = await import('@ton/core');
      try {
        const { isTestOnly, address } = Address.parseFriendly(text);
        return isTestOnly ? address.toString({ testOnly: true, bounceable: false }) : null;
      } catch {
        return null;
      }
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

export function tonTest({ store, isOwner, call, reply, chain = testnet(), log = console }) {
  const isOn = () => store.setting('tontest') === 'on';
  const to = () => store.setting('tontest_to') || '';
  let busy = false;

  async function words() {
    if (!store.setting('tontest_words')) store.setSetting('tontest_words', await chain.newWords());
    return store.setting('tontest_words');
  }

  const balance = () => BigInt(store.setting('tontest_nano') || '0');
  const setBalance = (nano) => store.setSetting('tontest_nano', String(nano < 0n ? 0n : nano > MAX_BALANCE ? MAX_BALANCE : nano));
  // Test TON first, the stars it comes to next to it.
  const amount = (nano) => `${ton(nano)} test TON (${nano / PER_STAR} test stars)`;
  const RATE = `1 test star = ${ton(PER_STAR)} test TON (a made-up test rate; test coins are worth nothing).`;
  const out = () => (balance() < MAX_OUT ? balance() : MAX_OUT);

  const withdrawButton = (nano) => [`Withdraw ${ton(nano)} test TON`, `tontest:withdraw:${nano}`];
  const buttons = () => [['I sent test TON, check', 'tontest:check'], [`Convert ${PRETEND} pretend stars`, 'tontest:stars'], ...(balance() ? [withdrawButton(out())] : [])];

  const setUpText = async () => `The TON test is on. It uses TON's test network only.\n\n1. Get free test coins from @testgiver_ton_bot into your own testnet wallet, and also into the bot's test wallet, for fees:\n${await chain.address(await words())}\n\n2. Send me your testnet wallet address like this:\n/tontest YOUR_ADDRESS\n\n/tontest off switches it off.`;

  const panel = async () => ({
    text: `Test balance: ${amount(balance())}.\n${RATE}\n\nTo pay in, send test TON from your wallet to the bot's test wallet and press check:\n${await chain.address(await words())}\n\nOr convert pretend stars. No real Telegram Stars are used.`,
    buttons: buttons(),
  });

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
      await reply(chatId, `The test network did not answer as expected: ${String(e.message).slice(0, 200)}. Look at your wallet before you try again.`);
    } finally {
      busy = false;
    }
  }

  const check = (chatId) => alone(chatId, async () => {
    const found = await chain.incoming(await words(), to(), store.setting('tontest_lt') || '0');
    if (!found.length) return reply(chatId, { text: 'Nothing new from your wallet yet. It can take a minute.', buttons: buttons() });
    const nano = found.reduce((sum, t) => sum + t.nano, 0n);
    store.setSetting('tontest_lt', found.at(-1).lt);
    setBalance(balance() + nano);
    return reply(chatId, { text: `Arrived: ${amount(nano)}.\nTest balance: ${amount(balance())}.`, buttons: buttons() });
  });

  const withdraw = (chatId, nano) => alone(chatId, async () => {
    if (nano > balance()) return reply(chatId, `The test balance is only ${amount(balance())}.`);
    const key = await words();
    const held = await chain.balance(key);
    if (held < nano + FEES) return reply(chatId, `The bot's test wallet has ${ton(held)} test TON, which is not enough for this and the fees. Get free test coins from @testgiver_ton_bot for:\n${await chain.address(key)}`);
    await reply(chatId, `Sending ${ton(nano)} test TON to your test wallet…`);
    setBalance(balance() - nano); // taken off first, so a timeout or restart cannot let it go twice
    const taken = await chain.send(key, to(), nano);
    await reply(chatId, `${taken ? 'Sent. It should show in your test wallet within a minute.' : 'The order was sent, but the network has not confirmed it yet. Look at your wallet before you try again.'}\nTest balance: ${amount(balance())}.\nhttps://testnet.tonviewer.com/${to()}`);
  });

  // Not waited for: the bot must go on answering, a payment above all.
  const start = (work) => void work.catch((e) => log.error(`tontest: ${e.message}`));

  async function command(chatId, arg, extra) {
    if (arg === 'off') {
      store.setSetting('tontest', 'off');
      return reply(chatId, 'The TON test is off.');
    }
    if (arg === 'on') {
      store.setSetting('tontest', 'on');
      return reply(chatId, await setUpText());
    }
    if (!isOn()) return reply(chatId, 'The TON test is off. Send /tontest on to switch it on.');
    if (!arg) return reply(chatId, to() ? await panel() : await setUpText());
    if (arg === 'stars') return convert(chatId);
    if (arg === 'withdraw') {
      if (!to()) return reply(chatId, 'First send your testnet wallet address: /tontest YOUR_ADDRESS');
      const typed = String(extra ?? ton(out())).replace(',', '.').match(/^(\d{1,3})(?:\.(\d{1,9}))?$/);
      const nano = typed ? BigInt(typed[1]) * NANO + BigInt((typed[2] ?? '').padEnd(9, '0')) : 0n;
      if (nano <= 0n || nano > out()) return reply(chatId, `The test balance is ${amount(balance())}. Withdraw up to ${ton(MAX_OUT)} test TON at a time, like /tontest withdraw 0.1`);
      return reply(chatId, { text: `${amount(nano)}\nTo: ${to()}`, buttons: [withdrawButton(nano)] });
    }
    const address = await chain.check(arg);
    if (!address) return reply(chatId, 'That is not a testnet address. Switch your wallet to the test network and copy the address there (it starts with 0Q or kQ). A main network address is never used.');
    store.setSetting('tontest_to', address);
    return reply(chatId, await panel());
  }

  async function update({ message: m, callback_query: pressed }) {
    if (pressed) {
      const found = pressed.data?.match(/^tontest:(check|stars|withdraw:(\d{1,10}))$/);
      if (!found) return false;
      const nano = BigInt(found[2] ?? 0);
      await call('answerCallbackQuery', { callback_query_id: pressed.id }).catch(() => {});
      const chatId = pressed.message?.chat?.id;
      if (!isOwner(pressed.from?.id) || pressed.message?.chat?.type !== 'private') return true;
      if (!isOn()) await reply(chatId, 'The TON test is off.');
      else if (found[1] === 'stars') await convert(chatId);
      else if (!to()) await reply(chatId, 'First send your testnet wallet address: /tontest YOUR_ADDRESS');
      else if (found[1] === 'check') start(check(chatId));
      else if (nano > 0n && nano <= MAX_OUT) start(withdraw(chatId, nano));
      return true;
    }
    if (m?.chat?.type !== 'private') return false;
    const [name, arg, extra] = (m.text ?? '').trim().split(/\s+/);
    if (name !== '/tontest') return false;
    if (!isOwner(m.from?.id)) return true;
    try {
      // Addresses are case sensitive, so the argument is kept as typed.
      await command(m.chat.id, ['on', 'off', 'stars', 'withdraw'].includes(arg?.toLowerCase()) ? arg.toLowerCase() : arg, extra);
    } catch (e) {
      log.error(`tontest: ${e.message}`);
      await reply(m.chat.id, `That did not work: ${String(e.message).slice(0, 200)}`);
    }
    return true;
  }

  return { update };
}
