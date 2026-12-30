// Allow 10 Elo above each hundred before matching to the next bot.
export const botRating = (rating) => Math.max(100, Math.min(2000, Math.ceil(((Number.isFinite(rating) ? rating : 1200) - 10) / 100) * 100));
