// Shown in the game before first play and by the bot's /terms.
export const PLAY_MONEY = 'Play stars are not real money: they cannot be bought, sold or exchanged for anything.';

export const terms = ({ cut = 5, minCut = 5, step = 0.25, cashFee = 5 } = {}) => [
  PLAY_MONEY,
  'You must be 18 or older.',
  `Whoever creates a game chooses how many stars a move adds. Every half-move puts stars into the pot, that much more than the one before. The winner takes the pot, so you can lose your play stars. From a game with a winner the game keeps ${cut}% of the pot or ${minCut} stars, whichever is more, but never more than the loser put in. In a draw you get your own stars back less ${cut}%. An aborted game returns everything.`,
  'If you cannot cover your next move you have up to one minute to top up for free, or you lose. Your game clock keeps running.',
  'Only your first game each day against the same player changes ratings.',
  `Cash out is a demo: it moves play stars into a demo wallet, keeps a ${cashFee}% fee, and pays nothing.`,
  'Crypto Chess keeps your name, Telegram ID, games and results, and when you open and close the game. The owner can see names, results and when players came and left.',
];
