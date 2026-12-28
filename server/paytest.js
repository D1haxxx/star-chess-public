// TEMPORARY: the owner's one-Star test of real Telegram Stars payments. To be removed after the test.
// Off until the owner sends /paytest on. Gives nothing in the game: no play stars, prizes or cash out.
// To remove: delete this file and test/paytest.test.js, and the lines marked "paytest" in bot.js and index.js.
const PAYLOAD = 'paytest';
const STARS = 1;

export function payTest({ store, isOwner, call, reply, log = console }) {
  const isOn = () => store.setting('paytest') === 'on';
  const list = () => JSON.parse(store.setting('paytest_payments') || '[]');
  const save = (payments) => store.setSetting('paytest_payments', JSON.stringify(payments));
  const waiting = () => list().filter((p) => !p.refunded);

  const invoice = (chatId) => call('sendInvoice', {
    chat_id: chatId, title: 'Payment test', description: 'One real Telegram Star, to test payments. You can refund it right after.',
    payload: PAYLOAD, provider_token: '', currency: 'XTR', prices: [{ label: 'Test', amount: STARS }],
  });

  async function refundAll(chatId) {
    const payments = list();
    const open = payments.filter((p) => !p.refunded);
    if (!open.length) return reply(chatId, 'There is nothing to refund.');
    let done = 0;
    let error = null;
    for (const p of open) {
      try {
        await call('refundStarPayment', { user_id: p.user, telegram_payment_charge_id: p.charge });
      } catch (e) {
        if (!/ALREADY_REFUNDED/i.test(e.message)) {
          error = e.message.replace(/^refundStarPayment: /, '');
          log.error(`paytest refund: ${error}`);
          continue;
        }
      }
      p.refunded = true;
      done++;
    }
    save(payments);
    return reply(chatId, error ? `Telegram refused a refund: ${error}. Send /refund to try again.` : `Refunded ${done * STARS} Telegram Star${done * STARS === 1 ? '' : 's'}.`);
  }

  async function command(chatId, userId, name, arg) {
    if (name === '/refund') return refundAll(chatId);
    if (arg === 'off') {
      store.setSetting('paytest', 'off');
      return reply(chatId, `The payment test is off.${waiting().length ? ' A payment is not refunded yet: send /refund.' : ''}`);
    }
    if (arg === 'on') store.setSetting('paytest', 'on');
    if (!isOn()) return reply(chatId, 'The payment test is off. Send /paytest on to switch it on.');
    try {
      await invoice(chatId);
    } catch (e) {
      log.error(`paytest: ${e.message}`);
      await reply(chatId, `Telegram did not accept the payment request: ${e.message}`);
    }
  }

  // Resolves to true when the update was about the test and nothing else should look at it.
  async function update({ message: m, callback_query: pressed, pre_checkout_query: checkout }) {
    if (checkout) {
      const ok = isOn() && isOwner(checkout.from?.id) && checkout.invoice_payload === PAYLOAD && checkout.currency === 'XTR' && checkout.total_amount === STARS;
      // Telegram waits ten seconds for this answer and charges nothing without it.
      await call('answerPreCheckoutQuery', { pre_checkout_query_id: checkout.id, ok, ...(!ok && { error_message: 'This payment is switched off.' }) })
        .catch((e) => log.error(`paytest: ${e.message}`));
      return true;
    }
    if (pressed) {
      if (pressed.data !== 'paytest:refund') return false;
      await call('answerCallbackQuery', { callback_query_id: pressed.id }).catch(() => {});
      if (isOwner(pressed.from?.id) && pressed.message?.chat?.type === 'private') await refundAll(pressed.message.chat.id);
      return true;
    }
    if (m?.chat?.type !== 'private') return false;
    const paid = m.successful_payment;
    if (paid) {
      // Recorded even if the test was switched off meanwhile, so that it can always be refunded.
      const payments = list();
      if (paid.invoice_payload === PAYLOAD && !payments.some((p) => p.charge === paid.telegram_payment_charge_id)) {
        save([...payments, { user: m.from.id, charge: paid.telegram_payment_charge_id, at: Date.now(), refunded: false }]);
        await reply(m.chat.id, { text: `The payment worked: ${paid.total_amount} Telegram Star received. It adds nothing in the game.`, buttons: [['Refund it', 'paytest:refund']] });
      }
      return true;
    }
    const [name, arg] = (m.text ?? '').trim().split(/\s+/);
    if (name !== '/paytest' && name !== '/refund') return false;
    if (isOwner(m.from?.id)) await command(m.chat.id, m.from.id, name, arg?.toLowerCase());
    return true;
  }

  return { update };
}
