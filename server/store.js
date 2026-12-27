import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { START_CRYSTALS } from '../shared/game.js';

const hash = (s) => createHash('sha256').update(s).digest('hex');

export class Store {
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY, token_hash TEXT UNIQUE, tg_id TEXT UNIQUE, name TEXT NOT NULL,
        rating INTEGER NOT NULL DEFAULT 1200, crystals INTEGER NOT NULL DEFAULT ${START_CRYSTALS},
        wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY, white TEXT NOT NULL, black TEXT NOT NULL, data TEXT NOT NULL,
        active INTEGER NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS photos (player_id TEXT PRIMARY KEY, url TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ratings (player_id TEXT NOT NULL, rating INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS fees (game_id TEXT PRIMARY KEY, amount INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS cashouts (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS consents (player_id TEXT PRIMARY KEY, at INTEGER NOT NULL); -- confirmed 18+ and terms
      CREATE TABLE IF NOT EXISTS unlimited (player_id TEXT PRIMARY KEY);
    `);
  }

  player(id) {
    return this.db.prepare(`SELECT id,name,rating,crystals,wins,losses,draws,
      EXISTS(SELECT 1 FROM unlimited WHERE player_id=players.id) AS unlimited,
      (SELECT COALESCE(SUM(amount),0) FROM cashouts WHERE player_id=players.id) AS cashed,
      EXISTS(SELECT 1 FROM consents WHERE player_id=players.id) AS adult,
      (SELECT url FROM photos WHERE player_id=players.id) AS photo FROM players WHERE id=?`).get(id);
  }

  knowsToken(token) {
    return typeof token === 'string' && token.length >= 32 && !!this.db.prepare('SELECT 1 FROM players WHERE token_hash=?').get(hash(token));
  }

  // Anonymous identity: the browser keeps a random token, only its hash is stored.
  byToken(token, name) {
    if (typeof token === 'string' && token.length >= 32) {
      const row = this.db.prepare('SELECT id FROM players WHERE token_hash=?').get(hash(token));
      if (row) return { player: this.player(row.id), token };
    }
    const fresh = randomBytes(32).toString('base64url');
    const id = randomUUID();
    this.db.prepare('INSERT INTO players (id,token_hash,name) VALUES (?,?,?)').run(id, hash(fresh), name);
    return { player: this.player(id), token: fresh };
  }

  byTelegram(tgId, name) {
    const row = this.db.prepare('SELECT id FROM players WHERE tg_id=?').get(String(tgId));
    if (row) return { player: this.player(row.id) };
    const id = randomUUID();
    this.db.prepare('INSERT INTO players (id,tg_id,name) VALUES (?,?,?)').run(id, String(tgId), name);
    return { player: this.player(id) };
  }

  rename(id, name) {
    this.db.prepare('UPDATE players SET name=? WHERE id=?').run(name, id);
  }

  addCrystals(id, delta) {
    this.db.prepare('UPDATE players SET crystals=crystals+? WHERE id=?').run(delta, id);
  }

  addResult(id, rating, column) {
    if (!['wins', 'losses', 'draws'].includes(column)) throw new Error('bad column');
    this.db.prepare(`UPDATE players SET rating=?, ${column}=${column}+1 WHERE id=?`).run(rating, id);
    this.db.prepare('INSERT INTO ratings (player_id,rating) VALUES (?,?)').run(id, rating);
  }

  saveGame(g, now) {
    this.db.prepare(`INSERT INTO games (id,white,black,data,active,updated) VALUES (?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET data=excluded.data, active=excluded.active, updated=excluded.updated`)
      .run(g.id, g.white, g.black, JSON.stringify(g), g.game.result ? 0 : 1, now);
  }

  game(id) {
    const row = this.db.prepare('SELECT data FROM games WHERE id=?').get(id);
    return row ? JSON.parse(row.data) : null;
  }

  activeGames() {
    return this.db.prepare('SELECT data FROM games WHERE active=1').all().map((r) => JSON.parse(r.data));
  }

  setUnlimited(playerId, on) {
    this.db.prepare(on ? 'INSERT OR IGNORE INTO unlimited (player_id) VALUES (?)' : 'DELETE FROM unlimited WHERE player_id=?').run(playerId);
  }

  clearUnlimited() {
    this.db.exec('DELETE FROM unlimited');
  }

  idByTelegram(tgId) {
    return this.db.prepare('SELECT id FROM players WHERE tg_id=?').get(String(tgId))?.id ?? null;
  }

  // Telegram gives a photo only when the player's privacy settings allow it.
  setPhoto(playerId, url) {
    if (typeof url === 'string' && url.startsWith('https://')) {
      this.db.prepare('INSERT INTO photos (player_id,url) VALUES (?,?) ON CONFLICT(player_id) DO UPDATE SET url=excluded.url').run(playerId, url);
    } else this.db.prepare('DELETE FROM photos WHERE player_id=?').run(playerId);
  }

  ratingHistory(playerId) {
    return this.db.prepare('SELECT rating FROM ratings WHERE player_id=? ORDER BY rowid DESC LIMIT 30').all(playerId).map((r) => r.rating).reverse();
  }

  // The simulated cut, kept for the owner card.
  takeFee(gameId, amount) {
    this.db.prepare('INSERT INTO fees (game_id,amount) VALUES (?,?)').run(gameId, amount);
  }

  ownerStats() {
    return this.db.prepare('SELECT COUNT(*) AS matches, COALESCE(SUM(amount),0) AS fees FROM fees').get();
  }

  // Demo cash out: play stars leave the balance and get a reference in the history. Nothing is paid.
  cashOut(playerId, amount, now) {
    return this.tx(() => {
      const id = this.db.prepare('INSERT INTO cashouts (player_id,amount,at) VALUES (?,?,?)').run(playerId, amount, now).lastInsertRowid;
      this.addCrystals(playerId, -amount);
      return { ref: `DEMO-${1000 + Number(id)}`, amount, at: now };
    });
  }

  cashouts(playerId) {
    return this.db.prepare("SELECT 'DEMO-' || (1000 + id) AS ref, amount, at FROM cashouts WHERE player_id=? ORDER BY id DESC LIMIT 20").all(playerId);
  }

  consent(playerId, now) {
    this.db.prepare('INSERT OR IGNORE INTO consents (player_id,at) VALUES (?,?)').run(playerId, now);
  }

  // Moves, crystals and ratings change together or not at all.
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  close() {
    this.db.close();
  }
}
