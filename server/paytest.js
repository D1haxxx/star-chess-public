// TEMPORARY: the owner's test of real Telegram Stars payments. To be removed after the test.
// Only the owner can pay, from the app's Stars page. A payment gives nothing in the game: no play stars or
// prizes. It is converted into test dollars (dollars.js), and can be refunded, in the app or with
// /refund in the bot, which takes the dollars back.
// To remove (refund everything first): see the list in server/ownertest.js.
import { dollars, starCents, testUsd } from './dollars.js';

const PAYLOAD = 'paytestusd';
const ours = (payload) => /^(paytestusd|paytesteur|paytest)(:\d+)?$/.test(payload ?? '');
// The dollars a payment gives: what was asked for, never more than its Stars are worth.
const centsFor = (payload, stars) => Math.min(Number(payload.split(':')[1]) || starCents(stars), starCents(stars));
export const MAX_STARS = 1000;

export function payTest({ store, isOwner, call, reply, log = console }) {
  const list = () => JSON.parse(store.setting('paytest_payments') || '[]');
  const save = (payments) => store.setSetting('paytest_payments', JSON.stringify(payments));
  const amountOf = (p) => p.stars ?? 1;
  const wallet = dollars(store);
  const many = (n) => `${n} Telegram Star${n === 1 ? '' : 's'}`;

  // What the app shows. Telegram's charge ids stay here; the app names a payment by its number.
  const payments = () => list().map((p, id) => ({ id, stars: amountOf(p), currency: p.currency ?? 'USD', cents: p.cents ?? Math.floor((p.diamonds ?? 0) * 1.3 + 1e-9), at: p.at, refunded: p.refunded }));

  // A link that opens Telegram's payment window inside the app.
  // "asked" is the dollar amount chosen, in cents. Whole Stars can be worth a cent more; the payment gives what was asked.
  async function invoice(stars, asked) {
    if (!Number.isInteger(stars) || stars < 1 || stars > MAX_STARS) return { note: `Choose 1 to ${MAX_STARS} Telegram Stars.` };
    const cents = Number.isInteger(asked) && asked > 0 && asked <= starCents(stars) ? asked : starCents(stars);
    try {
      const link = await call('createInvoiceLink', {
        title: 'Test top up', description: `${many(stars)} converted to ${testUsd(cents)} of test balance, to try payments. Refundable.`,
        payload: `${PAYLOAD}:${cents}`, provider_token: '', currency: 'XTR', prices: [{ label: 'Test', amount: stars }],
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
    // Only what this payment gave (the version before this one counted diamonds, one a Star). Balance already
    // cashed out leave the balance below zero; the refund goes through.
    const cents = p.cents ?? Math.floor((p.diamonds ?? 0) * 1.3 + 1e-9);
    if (!cents) return `Refunded ${many(amountOf(p))}.`;
    if (p.walletVersion === 2) wallet.add(-cents);
    else if (p.currency === 'EUR') store.setSetting('test_euros', String(Number(store.setting('test_euros') || 0) - cents));
    else store.setSetting('test_dollars', String(Number(store.setting('test_dollars') || 0) - cents));
    const left = wallet.balance();
    return `Refunded ${many(amountOf(p))} and took back ${testUsd(cents)}.${left < 0 ? ` You had already cashed some out, so the balance is ${testUsd(left)}. The next top up covers it first.` : ''}`;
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
      const ok = isOwner(checkout.from?.id) && ours(checkout.invoice_payload) && checkout.currency === 'XTR'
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
      if (ours(paid.invoice_payload) && !all.some((p) => p.charge === paid.telegram_payment_charge_id)) {
        const legacy = paid.invoice_payload.startsWith('paytest:') || paid.invoice_payload === 'paytest';
        const cents = legacy ? Math.min(Number(paid.invoice_payload.split(':')[1]) || Infinity, Math.floor(paid.total_amount * 1.3 + 1e-9)) : centsFor(paid.invoice_payload, paid.total_amount);
        save([...all, { user: m.from.id, charge: paid.telegram_payment_charge_id, stars: paid.total_amount, currency: paid.invoice_payload.startsWith('paytesteur') ? 'EUR' : 'USD', walletVersion: paid.invoice_payload.startsWith('paytestusd') ? 2 : 1, cents, at: Date.now(), refunded: false }]);
        if (paid.invoice_payload.startsWith('paytesteur')) store.setSetting('test_euros', String(Number(store.setting('test_euros') || 0) + cents));
        else if (legacy) store.setSetting('test_dollars', String(Number(store.setting('test_dollars') || 0) + cents));
        else wallet.add(cents);
        const credited = paid.invoice_payload.startsWith('paytesteur') ? `€${(cents / 100).toFixed(2)}` : testUsd(cents);
        await reply(m.chat.id, { text: `The payment worked: ${many(paid.total_amount)} received, ${credited} added to your test balance.`, buttons: [['Refund', 'paytest:refund']] });
      }
      return true;
    }
    if (m.text?.trim() !== '/refund') return false;
    if (isOwner(m.from?.id)) await reply(m.chat.id, await refundAll());
    return true;
  }

  return { update, payments, invoice, refund };
}
