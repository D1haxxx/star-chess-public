// TEMPORARY: the owner's test of real Telegram Stars payments. To be removed after the test.
// Only the owner can pay, from the app's Stars page. A payment gives nothing in the game: no play stars,
// prizes or cash out. All it can do is be refunded, in the app or with /refund in the bot.
// To remove (refund everything first): see the list in server/ownertest.js.
const PAYLOAD = 'paytest';
export const MAX_STARS = 1000;

export function payTest({ store, isOwner, call, reply, log = console }) {
  const list = () => JSON.parse(store.setting('paytest_payments') || '[]');
  const save = (payments) => store.setSetting('paytest_payments', JSON.stringify(payments));
  const amountOf = (p) => p.stars ?? 1;
  const many = (n) => `${n} Telegram Star${n === 1 ? '' : 's'}`;

  // What the app shows. Telegram's charge ids stay here; the app names a payment by its number.
  const payments = () => list().map((p, id) => ({ id, stars: amountOf(p), at: p.at, refunded: p.refunded }));

  // A link that opens Telegram's payment window inside the app.
  async function invoice(stars) {
    if (!Number.isInteger(stars) || stars < 1 || stars > MAX_STARS) return { note: `Choose 1 to ${MAX_STARS} Telegram Stars.` };
    try {
      const link = await call('createInvoiceLink', {
        title: 'Payment test', description: `${many(stars)}, real, to test payments. You can refund them right after.`,
        payload: PAYLOAD, provider_token: '', currency: 'XTR', prices: [{ label: 'Test', amount: stars }],
      });
      return { link };
    } catch (e) {
      log.error(`paytest: ${e.message}`);
      return { note: 'Telegram did not accept the payment request. Try again in a moment.' };
    }
  }

  // Telegram refunds a whole payment, never a part of one. Resolves to what happened, in words.
  const running = new Set();
  async function refund(id) {
    const p = list()[id];
    if (!p || p.refunded) return 'There is nothing to refund there.';
    if (running.has(p.charge)) return 'That refund is already on its way.';
    running.add(p.charge);
    try {
      await call('refundStarPayment', { user_id: p.user, telegram_payment_charge_id: p.charge });
    } catch (e) {
      if (!/ALREADY_REFUNDED/i.test(e.message)) {
        log.error(`paytest refund: ${e.message}`);
        return `Telegram refused the refund: ${e.message.replace(/^refundStarPayment: /, '')}. Try again.`;
      }
    } finally {
      running.delete(p.charge);
    }
    save(list().map((q) => (q.charge === p.charge ? { ...q, refunded: true } : q)));
    return `Refunded ${many(amountOf(p))}.`;
  }

  async function refundAll() {
    const open = payments().filter((p) => !p.refunded);
    if (!open.length) return 'There is nothing to refund.';
    const notes = [];
    for (const p of open) notes.push(await refund(p.id));
    return notes.join('\n');
  }

  // Resolves to true when the update was about the test and nothing else should look at it.
  async function update({ message: m, callback_query: pressed, pre_checkout_query: checkout }) {
    if (checkout) {
      const ok = isOwner(checkout.from?.id) && checkout.invoice_payload === PAYLOAD && checkout.currency === 'XTR'
        && checkout.total_amount >= 1 && checkout.total_amount <= MAX_STARS;
      // Telegram waits ten seconds for this answer and charges nothing without it.
      await call('answerPreCheckoutQuery', { pre_checkout_query_id: checkout.id, ok, ...(!ok && { error_message: 'This payment is not available.' }) })
        .catch((e) => log.error(`paytest: ${e.message}`));
      return true;
    }
    if (pressed) {
      if (pressed.data !== 'paytest:refund') return false;
      await call('answerCallbackQuery', { callback_query_id: pressed.id }).catch(() => {});
      if (isOwner(pressed.from?.id) && pressed.message?.chat?.type === 'private') await reply(pressed.message.chat.id, await refundAll());
      return true;
    }
    if (m?.chat?.type !== 'private') return false;
    const paid = m.successful_payment;
    if (paid) {
      // Always recorded, so that it can always be refunded.
      const all = list();
      if (paid.invoice_payload === PAYLOAD && !all.some((p) => p.charge === paid.telegram_payment_charge_id)) {
        save([...all, { user: m.from.id, charge: paid.telegram_payment_charge_id, stars: paid.total_amount, at: Date.now(), refunded: false }]);
        await reply(m.chat.id, { text: `The payment worked: ${many(paid.total_amount)} received. It adds nothing in the game.`, buttons: [['Refund', 'paytest:refund']] });
      }
      return true;
    }
    if (m.text?.trim() !== '/refund') return false;
    if (isOwner(m.from?.id)) await reply(m.chat.id, await refundAll());
    return true;
  }

  return { update, payments, invoice, refund };
}
