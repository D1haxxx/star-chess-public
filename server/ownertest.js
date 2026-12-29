// TEMPORARY: the owner's two payment tests on the app's Stars page. The caller has already checked it is the owner.
//   Telegram Stars, refundable (paytest.js), and test coins through Crypto Pay's test network (tontest.js).
//   Both are converted into test dollars (dollars.js), which can be cashed out as test coins.
// To remove, after refunding every Star payment:
//   delete server/paytest.js, server/tontest.js, server/dollars.js, this file, src/ownertest.js, src/ownertest.css,
//   test/paytest.test.js and test/tontest.test.js;
//   delete the lines marked "paytest" in bot.js and index.js, and "ownertest" in index.js and src/main.js;
//   delete CRYPTO_PAY_TOKEN from docker-compose.yaml and from Coolify.
import { dollars } from './dollars.js';
import { tonTest } from './tontest.js';

export function ownerTest({ store, bot, ton = tonTest({ store }) }) {
  // Asking Crypto Bot takes a moment, so the Stars answers leave it out.
  const stars = (note = '', link) => ({ type: 'test', note, link, payments: bot?.pay?.payments() ?? [], cents: dollars(store).balance() });
  const reply = async ({ note = '', link } = {}) => ({ ...stars(note, link), ton: await ton.state() });

  return async (m, userId) => {
    switch (m.type) {
      case 'test_state': return reply();
      case 'test_stars_buy': {
        const made = bot?.pay ? await bot.pay.invoice(m.stars, m.cents) : { note: 'The bot is not connected.' };
        return stars(made.note, made.link);
      }
      case 'test_stars_refund': return stars(bot?.pay ? await bot.pay.refund(Number(m.id)) : 'The bot is not connected.');
      case 'test_ton_topup': return reply(await ton.topUp(m.amount, m.coin, m.price));
      case 'test_ton_withdraw': return reply(await ton.withdraw(m.amount, m.coin, userId, m.price));
      case 'test_ton_check': return reply(await ton.check());
      default: return null;
    }
  };
}
