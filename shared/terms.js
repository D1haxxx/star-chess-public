// Shown in the game before first play and by the bot's /terms.
export const PLAY_MONEY = 'School project. Play money only: stars cannot be bought, sold or exchanged for anything.';

export const terms = ({ cut = 5, step = 0.25 } = {}) => [
  PLAY_MONEY,
  'You must be 18 or older.',
  `Every half-move puts stars into the pot, ${step} more than the one before. The winner takes the pot, so you can lose your play stars. The game keeps ${cut}% of the pot in whole stars. In a draw you get your own stars back less ${cut}%. An aborted game returns everything.`,
  'If you cannot cover your next move you have one minute to top up for free, or you lose. Your clock stops for that minute, up to 3 times a game.',
  'Cash out is a demo: it moves play stars into a demo wallet and pays nothing.',
];
