// Invite a friend: each player has a link for people who never used the game. Two rewards, each with
// its own switch, both in play stars only:
// - both get the same number of stars after the new player's first real game, once;
// - the inviter also gets a percentage of the stars the friend tops up (off until the user says so).
//   It is added by the game, not taken from the friend, and the inviter only sees the stars, no names.
import { randomBytes } from 'node:crypto';
import { MAX_CRYSTALS } from './arena.js';
import { MIN_MOVES } from './top.js';
import { usd, parseUsd } from '../shared/money.js';

export const REWARD = 10;
export const PERCENT = 5;
export const validReward = (n) => Number.isInteger(n) && n >= 1 && n <= 1000;

export class Referrals {
  constructor(store, now = Date.now) {
    this.store = store;
    this.db = store.db;
    this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS invite_codes (player_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS referred (tg_id TEXT PRIMARY KEY, inviter TEXT NOT NULL, at INTEGER NOT NULL, paid_at INTEGER);
      CREATE TABLE IF NOT EXISTS referral_bonus (inviter TEXT NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL);
    `);
  }

  settings() {
    const saved = Number(this.store.setting('referral_stars'));
    return { on: this.store.setting('referral') !== 'off', stars: validReward(saved) ? saved : REWARD,
      percentOn: this.store.setting('referral_percent') === 'on', percent: PERCENT };
  }

  set({ on, stars, percentOn }) {
    if (typeof on === 'boolean') this.store.setSetting('referral', on ? 'on' : 'off');
    if (validReward(stars)) this.store.setSetting('referral_stars', String(stars));
    if (typeof percentOn === 'boolean') this.store.setSetting('referral_percent', percentOn ? 'on' : 'off');
  }

  code(playerId) {
    const have = this.db.prepare('SELECT code FROM invite_codes WHERE player_id=?').get(playerId)?.code;
    if (have) return have;
    const code = randomBytes(6).toString('hex');
    this.db.prepare('INSERT INTO invite_codes (player_id,code) VALUES (?,?)').run(playerId, code);
    return code;
  }

  owner(code) {
    return this.db.prepare('SELECT player_id FROM invite_codes WHERE code=?').get(code)?.player_id ?? null;
  }

  // Remembers who brought a Telegram account that has never used the game. The first link counts.
  arrived(tgId, inviter) {
    if (!inviter || tgId == null || !(this.settings().on || this.settings().percentOn) || this.store.idByTelegram(tgId)) return false;
    return this.db.prepare('INSERT OR IGNORE INTO referred (tg_id,inviter,at) VALUES (?,?,?)').run(String(tgId), inviter, this.now()).changes === 1;
  }

  // Called inside the transaction that settles a game. Returns who was given stars, to tell them.
  settled(g) {
    const { on, stars } = this.settings();
    const { result, moves } = g.game;
    if (!on || result.reason === 'aborted' || moves.length < MIN_MOVES) return [];
    const told = [];
    for (const id of [g.white, g.black]) {
      const tg = this.store.telegramId(id);
      const row = tg && this.db.prepare('SELECT inviter FROM referred WHERE tg_id=? AND paid_at IS NULL').get(tg);
      if (!row || row.inviter === id) continue;
      this.db.prepare('UPDATE referred SET paid_at=? WHERE tg_id=?').run(this.now(), tg);
      told.push({ playerId: id, role: 'new', name: this.store.player(row.inviter).name, stars: this.give(id, stars) });
      told.push({ playerId: row.inviter, role: 'inviter', name: this.store.player(id).name, stars: this.give(row.inviter, stars) });
    }
    return told;
  }

  give(playerId, stars) {
    const n = Math.max(0, Math.min(stars, Math.floor(MAX_CRYSTALS - this.store.player(playerId).crystals)));
    if (n) this.store.addCrystals(playerId, n);
    return n;
  }

  // Called inside the top up's transaction with the stars bought (promo bonuses, gifts and prizes are
  // not top ups). Returns what the inviter was given, to tell them.
  toppedUp(playerId, added) {
    const { percentOn, percent } = this.settings();
    const tg = percentOn && this.store.telegramId(playerId);
    const row = tg && this.db.prepare('SELECT inviter FROM referred WHERE tg_id=?').get(tg);
    if (!row || row.inviter === playerId) return null;
    const stars = this.give(row.inviter, Math.floor((added * percent) / 100));
    if (!stars) return null;
    this.db.prepare('INSERT INTO referral_bonus (inviter,stars,at) VALUES (?,?,?)').run(row.inviter, stars, this.now());
    return { playerId: row.inviter, stars };
  }

  // What a player's invite screen shows.
  view(playerId) {
    const count = (where) => this.db.prepare(`SELECT COUNT(*) AS n FROM referred WHERE inviter=? ${where}`).get(playerId).n;
    return { ...this.settings(), code: this.code(playerId), minMoves: MIN_MOVES,
      joined: count(''), rewarded: count('AND paid_at IS NOT NULL'),
      earned: this.db.prepare('SELECT COALESCE(SUM(stars),0) AS n FROM referral_bonus WHERE inviter=?').get(playerId).n,
      history: this.db.prepare('SELECT stars, at FROM referral_bonus WHERE inviter=? ORDER BY rowid DESC LIMIT 20').all(playerId) };
  }

  // The owner's /referral command.
  command(text) {
    const [first = '', second = ''] = text.trim().toLowerCase().split(/\s+/);
    if (first === 'on' || first === 'off') this.set({ on: first === 'on' });
    else if (first === 'percent' && (second === 'on' || second === 'off')) this.set({ percentOn: second === 'on' });
    else if (first) {
      const stars = parseUsd(first);
      if (!validReward(stars)) return 'Give an amount from $0.10 to $100 in steps of 10 cents, for example: /referral 1';
      this.set({ stars });
    }
    const { on, stars, percentOn, percent } = this.settings();
    return `Demo balance for a new friend: ${on ? 'on' : 'off'}, ${usd(stars)} each after their first real game.\n${percent}% of a friend's top ups: ${percentOn ? 'on' : 'off'}.\nChange with /referral 1, /referral on or off, /referral percent on or off.`;
  }
}
