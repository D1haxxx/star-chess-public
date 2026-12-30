// Match to the closest available computer rating. Halfway values go up.
export const botRating = (rating) => Math.max(100, Math.min(3000, Math.round((Number.isFinite(rating) ? rating : 1200) / 100) * 100));
