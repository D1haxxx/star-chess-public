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
      CREATE TABLE IF NOT EXISTS house_results (game_id TEXT PRIMARY KEY, net REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS fees (game_id TEXT PRIMARY KEY, amount INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS cashouts (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rated (pair TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS consents (player_id TEXT PRIMARY KEY, at INTEGER NOT NULL); -- confirmed 18+ and terms
      CREATE TABLE IF NOT EXISTS unlimited (player_id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      -- When players opened and closed the game, for the owner's page. Kept for 60 days.
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
      -- One welcome check per Telegram account. The primary key is what stops a second one.
      CREATE TABLE IF NOT EXISTS checks (tg_id TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE, amount INTEGER NOT NULL, at INTEGER NOT NULL, claimed_at INTEGER, sent INTEGER NOT NULL DEFAULT 0);
      -- Accounts made since the Elo test exists. Older players are never asked to take it.
      CREATE TABLE IF NOT EXISTS newcomers (player_id TEXT PRIMARY KEY);
    `);
    if (!this.db.prepare('PRAGMA table_info(players)').all().some((c) => c.name === 'start_rating')) this.db.exec('ALTER TABLE players ADD COLUMN start_rating INTEGER NOT NULL DEFAULT 1200');
    // Balance count in whole cents. Older balances could hold a fraction of one; it is rounded up, once.
    if (!this.db.prepare("SELECT 1 FROM settings WHERE key='usd'").get()) {
      this.tx(() => {
        this.db.exec('UPDATE players SET crystals=ROUND(crystals+0.049,1) WHERE ABS(crystals-ROUND(crystals,1))>0.001');
        this.db.prepare("INSERT INTO settings (key,value) VALUES ('usd','1')").run();
      });
    }
    // Cash outs made before there was a fee paid none.
    if (!this.db.prepare('PRAGMA table_info(cashouts)').all().some((c) => c.name === 'fee')) this.db.exec('ALTER TABLE cashouts ADD COLUMN fee REAL NOT NULL DEFAULT 0');
    if (!this.db.prepare('PRAGMA table_info(cashouts)').all().some((c) => c.name === 'way')) this.db.exec("ALTER TABLE cashouts ADD COLUMN way TEXT NOT NULL DEFAULT ''");
  }

  player(id) {
    return this.db.prepare(`SELECT id,name,rating,crystals,wins,losses,draws,
      EXISTS(SELECT 1 FROM unlimited WHERE player_id=players.id) AS unlimited,
      MAX(rating, COALESCE((SELECT MAX(rating) FROM ratings WHERE player_id=players.id), start_rating), start_rating) AS best,
      start_rating AS startRating,
      (SELECT ROUND(COALESCE(SUM(amount-fee),0),2) FROM cashouts WHERE player_id=players.id) AS cashed,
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
    this.db.prepare('INSERT INTO newcomers (player_id) VALUES (?)').run(id);
    return { player: this.player(id), token: fresh };
  }

  byTelegram(tgId, name) {
    const row = this.db.prepare('SELECT id FROM players WHERE tg_id=?').get(String(tgId));
    if (row) return { player: this.player(row.id) };
    const id = randomUUID();
    this.db.prepare('INSERT INTO players (id,tg_id,name) VALUES (?,?,?)').run(id, String(tgId), name);
    this.db.prepare('INSERT INTO newcomers (player_id) VALUES (?)').run(id);
    return { player: this.player(id) };
  }

  rename(id, name) {
    this.db.prepare('UPDATE players SET name=? WHERE id=?').run(name, id);
  }

  addCrystals(id, delta) {
    this.db.prepare('UPDATE players SET crystals=ROUND(crystals+?,2) WHERE id=?').run(delta, id);
  }

  addResult(id, rating, column) {
    if (!['wins', 'losses', 'draws'].includes(column)) throw new Error('bad column');
    this.db.prepare(`UPDATE players SET rating=?, ${column}=${column}+1 WHERE id=?`).run(rating, id);
    this.db.prepare('INSERT INTO ratings (player_id,rating) VALUES (?,?)').run(id, rating);
  }

  // Counted from the finished online games themselves, so games played before streaks existed count too.
  // Days are UTC days. Aborted games count for neither.
  streaks(id, now) {
    const games = this.db.prepare(`SELECT updated, json_extract(data,'$.game.result.winner') AS winner,
        CASE WHEN white=? THEN 'w' ELSE 'b' END AS color
      FROM games WHERE (white=? OR black=?) AND active=0 AND json_extract(data,'$.game.result.reason') IS NOT 'aborted'
      ORDER BY updated DESC, rowid DESC`).all(id, id, id);
    let wins = 0;
    while (wins < games.length && games[wins].winner === games[wins].color) wins++;
    const day = (t) => Math.floor(t / 86_400_000);
    const played = [...new Set(games.map((g) => day(g.updated)))];
    let days = 0;
    // Still alive today if the last game was today or yesterday.
    if (played.length && day(now) - played[0] <= 1) for (days = 1; played[days] === played[0] - days; days++);
    return { days, wins };
  }

  // kind: 'came', 'left', or 'left_game' for leaving in the middle of an online game.
  logEvent(playerId, kind, now) {
    this.db.prepare('INSERT INTO events (player_id,kind,at) VALUES (?,?,?)').run(playerId, kind, now);
    this.db.prepare('DELETE FROM events WHERE at < ?').run(now - 60 * 86_400_000);
  }

  // The newest comings, goings and finished games, by the players' names.
  activity(limit = 20) {
    const visits = this.db.prepare(`SELECT e.kind, e.at, p.name FROM events e JOIN players p ON p.id=e.player_id ORDER BY e.id DESC LIMIT ?`).all(limit);
    const games = this.db.prepare(`SELECT g.updated AS at, w.name AS white, b.name AS black,
        json_extract(g.data,'$.game.result.winner') AS winner, json_extract(g.data,'$.game.result.reason') AS reason,
        json_extract(g.data,'$.away') AS away
      FROM games g JOIN players w ON w.id=g.white JOIN players b ON b.id=g.black
      WHERE g.active=0 ORDER BY g.updated DESC, g.rowid DESC LIMIT ?`).all(limit)
      .map((g) => ({ ...g, away: g.away ? JSON.parse(g.away) : [] }));
    return { visits, games };
  }

  // The last seven UTC days, today included, for the owner's page.
  summary(now) {
    const DAY = 86_400_000;
    const since = (Math.floor(now / DAY) - 6) * DAY;
    const all = (sql) => this.db.prepare(sql).all(since);
    const seen = all(`SELECT DISTINCT player_id AS id, at / ${DAY} AS day FROM events WHERE kind='came' AND at >= ?`);
    const days = new Map();
    for (const { id, day } of seen) days.set(id, (days.get(id) ?? 0) + 1);
    const games = all(`SELECT updated / ${DAY} AS day, active, json_extract(data,'$.game.result.reason') AS reason,
        json_extract(data,'$.game.tc') AS tc, json_extract(data,'$.game.step') / 4.0 AS stars,
        json_array_length(data,'$.away') AS away
      FROM games WHERE updated >= ?`);
    const finished = games.filter((g) => !g.active && g.reason !== 'aborted');
    const counted = (list, key) => Object.entries(list.reduce((n, g) => ({ ...n, [g[key]]: (n[g[key]] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
    return {
      players: days.size,
      cameBack: [...days.values()].filter((n) => n > 1).length,
      leftDuring: all(`SELECT 1 FROM events WHERE kind='left_game' AND at >= ?`).length,
      started: games.length,
      finished: finished.length,
      aborted: games.filter((g) => g.reason === 'aborted').length,
      goneAtEnd: finished.filter((g) => g.away > 0).length,
      how: counted(finished, 'reason'),
      times: counted(games, 'tc'),
      stars: counted(games, 'stars'),
      days: Array.from({ length: 7 }, (_, i) => Math.floor(now / DAY) - i).map((day) => ({
        at: day * DAY, players: seen.filter((s) => s.day === day).length, games: games.filter((g) => g.day === day).length,
      })),
    };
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

  telegramId(playerId) {
    return this.db.prepare('SELECT tg_id FROM players WHERE id=?').get(playerId)?.tg_id ?? null;
  }

  idByTelegram(tgId) {
    return this.db.prepare('SELECT id FROM players WHERE tg_id=?').get(String(tgId))?.id ?? null;
  }

  setting(key) {
    return this.db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value ?? null;
  }

  setSetting(key, value) {
    this.db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
  }

  // Welcome checks are off until the owner switches them on. Kept across restarts.
  welcomeOn() {
    return this.db.prepare("SELECT value FROM settings WHERE key='welcome'").get()?.value === 'on';
  }

  setWelcome(on) {
    this.db.prepare("INSERT INTO settings (key,value) VALUES ('welcome',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(on ? 'on' : 'off');
  }

  checkCounts() {
    return this.db.prepare('SELECT COUNT(*) AS issued, COUNT(claimed_at) AS claimed FROM checks').get();
  }

  check(tgId) {
    return this.db.prepare('SELECT number,amount,at,claimed_at AS claimedAt,sent FROM checks WHERE tg_id=?').get(String(tgId)) ?? null;
  }

  // Gives this account the next check, if any are left. Asking again returns the same one.
  issueCheck(tgId, players, amount, now) {
    return this.tx(() => {
      const have = this.check(tgId);
      if (have) return have;
      const issued = this.db.prepare('SELECT COUNT(*) AS n FROM checks').get().n;
      if (issued >= players) return null;
      this.db.prepare('INSERT INTO checks (tg_id,number,amount,at) VALUES (?,?,?,?)').run(String(tgId), issued + 1, amount, now);
      return this.check(tgId);
    });
  }

  // Adds the stars once: only the first claim finds the check unclaimed.
  claimCheck(tgId, playerId, now) {
    return this.tx(() => {
      const done = this.db.prepare('UPDATE checks SET claimed_at=? WHERE tg_id=? AND claimed_at IS NULL').run(now, String(tgId)).changes === 1;
      if (done) this.addCrystals(playerId, this.check(tgId).amount);
      return done;
    });
  }

  // Marked before sending, so two requests at once cannot both send; unmarked if it did not arrive.
  takeSend(tgId) {
    return this.db.prepare('UPDATE checks SET sent=1 WHERE tg_id=? AND sent=0 AND claimed_at IS NULL').run(String(tgId)).changes === 1;
  }

  sendFailed(tgId) {
    this.db.prepare('UPDATE checks SET sent=0 WHERE tg_id=?').run(String(tgId));
  }

  // Telegram gives a photo only when the player's privacy settings allow it.
  setPhoto(playerId, url) {
    if (typeof url === 'string' && /^(https:\/\/|\/avatar\/)/.test(url)) {
      this.db.prepare('INSERT INTO photos (player_id,url) VALUES (?,?) ON CONFLICT(player_id) DO UPDATE SET url=excluded.url').run(playerId, url);
    } else this.db.prepare('DELETE FROM photos WHERE player_id=?').run(playerId);
  }

  ratingHistory(playerId) {
    return this.db.prepare('SELECT rating FROM ratings WHERE player_id=? ORDER BY rowid DESC LIMIT 30').all(playerId).map((r) => r.rating).reverse();
  }

  ratedSince(a, b, since) {
    return !!this.db.prepare('SELECT 1 FROM rated WHERE pair=? AND at>?').get([a, b].sort().join(' '), since);
  }

  markRated(a, b, now) {
    this.db.prepare('INSERT INTO rated (pair,at) VALUES (?,?)').run([a, b].sort().join(' '), now);
  }

  // The simulated cut, kept for the owner card.
  takeFee(gameId, amount) {
    this.db.prepare('INSERT INTO fees (game_id,amount) VALUES (?,?)').run(gameId, amount);
  }

  housePlayer(id, rating) {
    this.db.prepare('INSERT OR IGNORE INTO players (id,name,rating) VALUES (?,?,?)').run(id, 'Computer', rating);
    this.setUnlimited(id, true);
  }

  houseResult(gameId, net) {
    this.db.prepare('INSERT INTO house_results (game_id,net) VALUES (?,?)').run(gameId, net);
  }

  ownerStats() {
    const fees = this.db.prepare('SELECT COUNT(*) AS matches, ROUND(COALESCE(SUM(amount),0),2) AS fees FROM fees').get();
    const house = this.db.prepare(`SELECT COUNT(*) AS games, ROUND(COALESCE(SUM(net),0),2) AS net,
      ROUND(COALESCE(SUM(CASE WHEN net > 0 THEN net ELSE 0 END),0),2) AS gains,
      ROUND(COALESCE(SUM(CASE WHEN net < 0 THEN -net ELSE 0 END),0),2) AS losses FROM house_results`).get();
    return { ...fees, house };
  }

  // Demo cash out: play stars leave the balance and get a reference in the history. Nothing is paid.
  // Every star a player has gained by winning: the pot less the cut, less their own stake.
  // Counted from the saved games, so games played before this total existed count too.
  won(id) {
    return this.db.prepare(`SELECT ROUND(COALESCE(SUM(CASE
        WHEN white=?1 AND json_extract(data,'$.game.result.winner')='w' THEN json_extract(data,'$.pot.delta.w')
        WHEN black=?1 AND json_extract(data,'$.game.result.winner')='b' THEN json_extract(data,'$.pot.delta.b')
      END), 0), 2) AS n FROM games WHERE active=0 AND (white=?1 OR black=?1)`).get(id).n;
  }

  cashOut(playerId, amount, now, fee = 0, way = '') {
    return this.tx(() => {
      const id = this.db.prepare('INSERT INTO cashouts (player_id,amount,at,fee,way) VALUES (?,?,?,?,?)').run(playerId, amount, now, fee, way).lastInsertRowid;
      this.addCrystals(playerId, -amount);
      return { ref: `DEMO-${1000 + Number(id)}`, way, amount, fee, net: Math.round((amount - fee) * 100) / 100, at: now };
    });
  }

  cashouts(playerId) {
    return this.db.prepare("SELECT 'DEMO-' || (1000 + id) AS ref, way, amount, fee, ROUND(amount-fee,2) AS net, at FROM cashouts WHERE player_id=? ORDER BY id DESC LIMIT 20").all(playerId);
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
