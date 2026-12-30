// Amounts use the same units as balances. Round required gains up to a cent.
export function houseTargets(losses) {
  const up = (n) => Math.max(0, Math.ceil(n * 10 - 1e-8) / 10);
  return { minimum: up(losses * 1.1), goal: up(losses * 1.5) };
}
