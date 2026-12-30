// 100 Telegram Stars credit €1.00. Balances are stored in euro cents.
export const STARS_PER_RATE = 100;
export const CENTS_PER_RATE = 100;
export const starCents = (stars) => Math.floor(stars * CENTS_PER_RATE / STARS_PER_RATE);
export const starsForCents = (cents) => Math.ceil(cents * STARS_PER_RATE / CENTS_PER_RATE);
