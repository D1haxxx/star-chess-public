// The owner's isolated test balance, in US cents. Older euro balances stay separate.
import { starCents } from '../shared/stars.js';
export { starCents };
export const testUsd = (cents) => `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;

export function dollars(store) {
  const balance = () => Number(store.setting('test_usd_current') || 0);
  const add = (cents) => store.setSetting('test_usd_current', String(balance() + cents));
  return { balance, add };
}
