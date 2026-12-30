// TEMPORARY: the owner's test dollars, goes away with the payment tests (list in ownertest.js).
// Telegram Stars and test coins are converted into them, and they are cashed out as test coins. Apart from
// everything in the game. Kept in cents. The balance can go below zero: that is a Star refund for dollars
// that were already cashed out.

import { starCents } from '../shared/stars.js';
export { starCents };
export const eur = (cents) => `${cents < 0 ? '−' : ''}€${(Math.abs(cents) / 100).toFixed(2)}`;

export function dollars(store) {
  const balance = () => Number(store.setting('test_euros') || 0);
  const add = (cents) => store.setSetting('test_euros', String(balance() + cents));
  return { balance, add };
}
