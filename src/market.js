// The Elo expectation shown on a waiting game.
// Never 0 or 100: any game can go either way.
export const chance = (mine, theirs) => Math.min(99, Math.max(1, Math.round(100 / (1 + 10 ** ((theirs - mine) / 400)))));
