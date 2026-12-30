import { usd, parseUsd } from '../shared/money.js';
// Promo codes: extra play stars on a top up. Only the owner makes them. No money is involved.
export const CODE = /^[A-Z0-9_-]{3,24}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const cleanCode = (v) => String(v ?? '').trim().toUpperCase();

export class Promos {
  constructor(db, now) {
    this.db = db;
    this.now = now;
    db.exec(`
      CREATE TABLE IF NOT EXISTS promos (code TEXT PRIMARY KEY, bonus INTEGER NOT NULL, min INTEGER NOT NULL, uses INTEGER NOT NULL, ends INTEGER, first_only INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS promo_applied (who TEXT PRIMARY KEY, code TEXT NOT NULL); -- waiting for a top up
      CREATE TABLE IF NOT EXISTS promo_used (code TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (code, who));
      CREATE TABLE IF NOT EXISTS topped (who TEXT PRIMARY KEY); -- has topped up before
    `);
    const columns = this.db.prepare('PRAGMA table_info(promos)').all();
    if (!columns.some((c) => c.name === 'require_topup')) this.db.exec('ALTER TABLE promos ADD COLUMN require_topup INTEGER NOT NULL DEFAULT 1');
  }

  // Returns an error message, or null once the code exists.
  create({ code, bonus, min = 0, uses, ends = '', firstOnly = false, requireTopup = true }) {
    if (!requireTopup) { min = 0; firstOnly = false; }
    code = cleanCode(code);
    const whole = (v, from, to) => Number.isInteger(v) && v >= from && v <= to;
    if (!CODE.test(code)) return 'A code is 3 to 24 letters, numbers, - or _.';
    if (!whole(bonus, 1, 100_000)) return 'The bonus is from €0.10 to €10,000, in steps of 10 cents.';
    if (!whole(min, 0, 100_000)) return 'The smallest top up is from €0 to €10,000, in steps of 10 cents.';
    if (!whole(uses, 1, 1_000_000)) return 'The number of people is a whole number, 1 or more.';
    let until = null;
    if (ends) {
      until = DAY.test(ends) ? Date.parse(`${ends}T23:59:59.999Z`) : NaN;
      if (!(until > this.now())) return 'The end date is a day from today on, written like 2027-01-31.';
    }
    if (this.get(code)) return 'That code already exists. Choose another.';
    this.db.prepare('INSERT INTO promos (code,bonus,min,uses,ends,first_only,created,require_topup) VALUES (?,?,?,?,?,?,?,?)').run(code, bonus, min, uses, until, firstOnly ? 1 : 0, this.now(), requireTopup ? 1 : 0);
    return null;
  }

  get(code) {
    return this.db.prepare(`SELECT code,bonus,min,uses,ends,first_only AS firstOnly,require_topup AS requireTopup,active,
      (SELECT COUNT(*) FROM promo_used WHERE promo_used.code=promos.code) AS used FROM promos WHERE code=?`).get(cleanCode(code)) ?? null;
  }

  list() {
    return this.db.prepare('SELECT code FROM promos ORDER BY created DESC, rowid DESC LIMIT 50').all().map((r) => this.get(r.code));
  }

  setActive(code, on) {
    return this.db.prepare('UPDATE promos SET active=? WHERE code=?').run(on ? 1 : 0, cleanCode(code)).changes === 1;
  }

  // Why this account cannot use the code, or null if it can.
  refusal(promo, who) {
    if (!promo) return 'That code does not exist.';
    if (this.db.prepare('SELECT 1 FROM promo_used WHERE code=? AND who=?').get(promo.code, who)) return 'You have already used that code.';
    if (!promo.active) return 'That code is switched off.';
    if (promo.ends && this.now() > promo.ends) return 'That code has ended.';
    if (promo.used >= promo.uses) return 'That code has been used up.';
    if (promo.firstOnly && this.db.prepare('SELECT 1 FROM topped WHERE who=?').get(who)) return 'That code is only for a first top up.';
    return null;
  }

  apply(who, code) {
    const promo = this.get(code);
    const error = this.refusal(promo, who);
    if (!error) this.db.prepare('INSERT INTO promo_applied (who,code) VALUES (?,?) ON CONFLICT(who) DO UPDATE SET code=excluded.code').run(who, promo.code);
    return { promo: error ? null : promo, error };
  }

  // The code waiting for this account's next top up, while it can still be used.
  waiting(who) {
    const row = this.db.prepare('SELECT code FROM promo_applied WHERE who=?').get(who);
    const promo = row && this.get(row.code);
    return promo && !this.refusal(promo, who) ? promo : null;
  }

  // Called for every top up that added stars. Returns the bonus to add, at most `room`.
  // Run inside a transaction with the stars themselves.
  redeem(who, added, room, topup = true) {
    const promo = this.waiting(who);
    if (!topup && (!promo || promo.requireTopup)) return null;
    // A first-top-up code waits through top ups too small for it, so they do not use up the "first".
    if (topup && !(promo?.firstOnly && added < promo.min)) this.db.prepare('INSERT OR IGNORE INTO topped (who) VALUES (?)').run(who);
    if (!promo || (promo.requireTopup && added < promo.min) || room <= 0) return null;
    this.db.prepare('INSERT INTO promo_used (code,who,at) VALUES (?,?,?)').run(promo.code, who, this.now());
    this.db.prepare('DELETE FROM promo_applied WHERE who=?').run(who);
    return { code: promo.code, bonus: Math.min(promo.bonus, room) };
  }
}

export const describe = (p) =>
  `+${usd(p.bonus)}${!p.requireTopup ? ' when claimed' : p.min ? ` on a top up of ${usd(p.min)} or more` : ' on a top up'}${p.firstOnly ? ', first top up only' : ''}`;

// The owner's /promo command. `link` turns a code into its Telegram link.
export function promoCommand(promos, args, link) {
  const line = (p) => `${p.code}: ${describe(p)}. Used by ${p.used} of ${p.uses}.${p.ends ? ` Ends ${new Date(p.ends).toISOString().slice(0, 10)}.` : ''}${p.active ? '' : ' OFF.'}\n${link(p.code)}`;
  const help = 'To make a code:\n/promo CODE bonus smallest-top-up people [end date] [first]\nExample (a €20 bonus on a top up of €100 or more): /promo WELCOME 20 100 50 2027-01-31 first\nTo stop or restart one: /promo off CODE or /promo on CODE';
  if (!args.length) return [...promos.list().slice(0, 15).map(line), help].join('\n\n');
  const [first, ...rest] = args;
  if (['on', 'off'].includes(first.toLowerCase()) && rest.length === 1) {
    return promos.setActive(rest[0], first.toLowerCase() === 'on') ? line(promos.get(rest[0])) : 'That code does not exist.';
  }
  const [bonus, min, uses, ...extra] = rest;
  if (uses === undefined) return help;
  const firstOnly = extra.some((e) => e.toLowerCase() === 'first');
  const ends = extra.find((e) => e.toLowerCase() !== 'first') ?? '';
  const error = promos.create({ code: first, bonus: parseUsd(bonus), min: parseUsd(min), uses: Number(uses), ends, firstOnly });
  return error ?? line(promos.get(first));
}
