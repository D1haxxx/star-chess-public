// Placement: a new player's first games move Elo faster, and then a rank name follows the Elo.
export const PLACEMENT_GAMES = 5;
export const PLACEMENT_K = 64;
export const K = 32;
// Chessbuck titles are awarded by in-game rating.
export const RANKS = [[2500, 'Grandmaster'], [2400, 'International Master'], [2300, 'FIDE Master'], [2200, 'Candidate Master'], [1800, 'King'], [1600, 'Queen'], [1400, 'Rook'], [1250, 'Bishop'], [1100, 'Knight'], [0, 'Pawn']];

export const rankName = (rating) => RANKS.find(([from]) => rating >= from)[1];
export const isPlacing = (games) => games < PLACEMENT_GAMES;
// The label beside a player's name: "Qualification 2/5" until placed, then the rank.
export const standing = (rating, games) => (isPlacing(games) ? `Qualification ${games}/${PLACEMENT_GAMES}` : rankName(rating));
export const gamesPlayed = (p) => p.wins + p.losses + p.draws;
