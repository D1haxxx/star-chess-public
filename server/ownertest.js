// TEMPORARY: the owner's two payment tests on the app's Stars page. The caller has already checked it is the owner.
//   Real Telegram Stars, which can only be refunded (paytest.js), and test coins through Crypto Pay's test network (tontest.js).
// To remove, after refunding every Star payment:
//   delete server/paytest.js, server/tontest.js, this file, src/ownertest.js, src/ownertest.css,
//   test/paytest.test.js and test/tontest.test.js;
//   delete the lines marked "paytest" in bot.js and index.js, and "ownertest" in index.js and src/main.js;
//   delete CRYPTO_PAY_TOKEN from docker-compose.yaml and from Coolify.
import { tonTest } from './tontest.js';

export function ownerTest({ store, bot, ton = tonTest({ store }) }) {
  // Asking Crypto Bot takes a moment, so the Stars answers leave it out.
  const stars = (note = '', link) => ({ type: 'test', note, link, payments: bot?.pay?.payments() ?? [] });
  const reply = async ({ note = '', link } = {}) => ({ ...stars(note, link), ton: await ton.state() });

  return async (m, userId) => {
    switch (m.type) {
      case 'test_state': return reply();
      case 'test_stars_buy': {
        const made = bot?.pay ? await bot.pay.invoice(m.stars) : { note: 'The bot is not connected.' };
        return stars(made.note, made.link);
      }
      case 'test_stars_refund': return stars(bot?.pay ? await bot.pay.refund(Number(m.id)) : 'The bot is not connected.');
      case 'test_ton_topup': return reply(await ton.topUp(m.amount, m.coin));
      case 'test_ton_withdraw': return reply(await ton.withdraw(m.amount, m.coin, userId));
      case 'test_ton_convert': return reply(ton.convert(m.stars));
      case 'test_ton_check': return reply(await ton.check());
      default: return null;
    }
  };
}
