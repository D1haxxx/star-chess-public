// TEMPORARY: the owner's test dollars, goes away with the payment tests (list in ownertest.js).
// Telegram Stars and test coins are converted into them, and they are cashed out as test coins. Apart from
// everything in the game. Kept in cents. The balance can go below zero: that is a Star refund for dollars
// that were already cashed out.

// What one Star is worth to a bot's developer when withdrawn: about $0.013 (checked December 2026).
export const STAR_USD = 0.013;
export const starCents = (stars) => Math.floor(stars * STAR_USD * 100 + 1e-9);
export const usd = (cents) => `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;

export function dollars(store) {
  const balance = () => Number(store.setting('test_dollars') || 0);
  const add = (cents) => store.setSetting('test_dollars', String(balance() + cents));
  // Diamonds from the version before this one become dollars, once, at the Star price (1 diamond was 1 Star).
  const diamonds = Number(store.setting('test_diamonds') || 0);
  if (diamonds) {
    store.setSetting('test_diamonds', '0');
    add(starCents(diamonds));
  }
  return { balance, add };
}
