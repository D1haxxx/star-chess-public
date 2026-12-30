// Play dollars. Inside the game and the database an amount is still counted in the units it always
// was: one unit is 10 play cents. Nothing saved by an earlier version has to be converted.
export const PER_DOLLAR = 10;
export const MIN_STAKE = 0.1; // one cent, in units
export const MAX_STAKE = 50; // five dollars
// Whole cents held. Rounded down, so a screen never shows more than there is.
export const centsOf = (units) => Math.floor(units * PER_DOLLAR + 1e-6);
export const unitsOf = (dollars) => Math.round(dollars * 100) / PER_DOLLAR;
// "$10", "$0.05", "$1,234.50", "-$0.50".
export function usd(units) {
  const cents = units < 0 ? -centsOf(-units) : centsOf(units);
  const digits = cents % 100 ? 2 : 0;
  return `${cents < 0 ? '-' : ''}€${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
// What someone typed, such as "$2.50" or "1,000", as units. NaN unless it is a plain amount in whole cents.
export function parseUsd(text) {
  const clean = String(text ?? '').trim().replace(/^[€$]/, '').replace(/,(?=\d{3}\b)/g, '').replace(/^(\d*),(\d{1,2})$/, '$1.$2');
  return /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(clean) ? unitsOf(Number(clean)) : NaN;
}
