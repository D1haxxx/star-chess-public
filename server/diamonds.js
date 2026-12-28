// TEMPORARY: the owner's test diamonds, goes away with the payment tests (list in ownertest.js).
// Bought with Telegram Stars or test coins, cashed out as test coins. Apart from everything in the game.
// The balance can go below zero: that is a Star refund for diamonds that were already cashed out.
export function diamonds(store) {
  const balance = () => Number(store.setting('test_diamonds') || 0);
  return { balance, add: (n) => store.setSetting('test_diamonds', String(balance() + n)) };
}
