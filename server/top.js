// Most wins of the week. Play stars and a crown only: nothing to pay, nothing worth money.
// A point is a win, but only one a day against the same player, so two friends cannot run it up.
import { MAX_CRYSTALS } from './arena.js';
import { usd, parseUsd } from '../shared/money.js';

export const PRIZES = [300, 200, 150, 50, 50, 50, 50, 50, 50, 50]; // places 1 to 10
export const NEEDED = 3; // a place takes this many wins, against this many different players
export const MIN_MOVES = 10; // half-moves; a win after fewer does not count
const DAY = 86_400_000; // days are UTC days
const WEEK = 7 * DAY;
const MONDAY = 4 * DAY; // 1 January 1970 was a Thursday
export const qualifies = (p) => p.points >= NEEDED && p.opponents >= NEEDED;
export const weekOf = (now) => Math.floor((now - MONDAY) / WEEK);
export const weekStart = (week) => week * WEEK + MONDAY;
export const validPrizes = (a) => Array.isArray(a) && a.length === 10 && a.every((n) => Number.isInteger(n) && n >= 0 && n <= 10_000);

export class Top {
  constructor(store, now = Date.now()) {
    this.store = store;
    this.db = store.db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS weeks (week INTEGER PRIMARY KEY, paid_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS winners (week INTEGER NOT NULL, place INTEGER NOT NULL, player_id TEXT NOT NULL, points INTEGER NOT NULL, prize INTEGER NOT NULL, PRIMARY KEY (week, place));
    `);
    // Weeks before this feature existed are never paid.
    if (this.store.setting('top_from') == null) this.store.setSetting('top_from', String(weekOf(now)));
  }

  settings() {
    const saved = this.store.setting('top_prizes');
    return { on: this.store.setting('top') !== 'off', prizes: saved ? JSON.parse(saved) : PRIZES };
  }

  set({ on, prizes }) {
    if (typeof on === 'boolean') this.store.setSetting('top', on ? 'on' : 'off');
    if (validPrizes(prizes)) this.store.setSetting('top_prizes', JSON.stringify(prizes));
  }

  // Best first. Equal points: whoever got there first.
  standings(week) {
    const games = this.db.prepare(`SELECT white, black, updated, json_extract(data,'$.game.result.winner') AS winner
      FROM games WHERE active=0 AND updated >= ? AND updated < ? AND json_array_length(data,'$.game.moves') >= ?
      ORDER BY updated, rowid`).all(weekStart(week), weekStart(week + 1), MIN_MOVES);
    const players = new Map();
    const counted = new Set(); // winner, loser and day
    for (const g of games) {
      if (!g.winner) continue;
      const [won, lost] = g.winner === 'w' ? [g.white, g.black] : [g.black, g.white];
      if (won.startsWith('house:')) continue;
      const today = `${won} ${lost} ${Math.floor(g.updated / DAY)}`;
      if (counted.has(today)) continue;
      counted.add(today);
      const p = players.get(won) ?? { id: won, points: 0, beaten: new Set(), at: 0 };
      p.points++;
      p.beaten.add(lost);
      p.at = g.updated;
      players.set(won, p);
    }
    return [...players.values()].map((p) => ({ id: p.id, points: p.points, opponents: p.beaten.size, at: p.at })).sort((a, b) => b.points - a.points || a.at - b.at || a.id.localeCompare(b.id));
  }

  // Pays every finished week that has not been paid. The record and the stars are written together,
  // so a restart at any moment pays once. Returns the number of weeks paid.
  payDue(now) {
    let paid = 0;
    for (let week = Number(this.store.setting('top_from')); week < weekOf(now); week++) {
      if (this.db.prepare('SELECT 1 FROM weeks WHERE week=?').get(week)) continue;
      this.store.tx(() => {
        const { on, prizes } = this.settings();
        this.standings(week).filter(qualifies).slice(0, 10).forEach((p, i) => {
          const room = MAX_CRYSTALS - this.store.player(p.id).crystals;
          const prize = on ? Math.max(0, Math.min(prizes[i], Math.floor(room))) : 0;
          if (prize) this.store.addCrystals(p.id, prize);
          this.db.prepare('INSERT INTO winners (week,place,player_id,points,prize) VALUES (?,?,?,?,?)').run(week, i + 1, p.id, p.points, prize);
        });
        this.db.prepare('INSERT INTO weeks (week,paid_at) VALUES (?,?)').run(week, now);
      });
      paid++;
    }
    return paid;
  }

  // Number 1 of last week wears the crown until the next week ends.
  crown(playerId, now) {
    return !!this.db.prepare('SELECT 1 FROM winners WHERE week=? AND place=1 AND player_id=?').get(weekOf(now) - 1, playerId);
  }

  // This player's place in last week's top 10, for the "you won" notice.
  lastPrize(playerId, now) {
    const week = weekOf(now) - 1;
    const row = this.db.prepare('SELECT place, prize FROM winners WHERE week=? AND player_id=?').get(week, playerId);
    return row ? { week, place: row.place, stars: row.prize } : null;
  }

  // What the Top players screen shows. No account ids leave the server.
  view(playerId, now) {
    const week = weekOf(now);
    const { on, prizes } = this.settings();
    const all = this.standings(week);
    const person = (id) => {
      const p = this.store.player(id);
      return { name: p.name, photo: p.photo, rating: p.rating, crown: this.crown(id, now), you: id === playerId };
    };
    // Those who qualify take the places; the others are listed after them without one.
    const ranked = [...all.filter(qualifies), ...all.filter((p) => !qualifies(p))];
    const row = (p, i) => ({ place: qualifies(p) ? i + 1 : null, points: p.points, opponents: p.opponents, prize: on && qualifies(p) ? prizes[i] ?? 0 : 0, ...person(p.id) });
    const mine = ranked.findIndex((p) => p.id === playerId);
    return {
      start: weekStart(week),
      ends: weekStart(week + 1),
      need: NEEDED,
      minMoves: MIN_MOVES,
      prizes: on ? prizes : null,
      rows: ranked.slice(0, 20).map(row),
      you: mine < 0 ? { place: null, points: 0, opponents: 0 } : { place: row(ranked[mine], mine).place, points: ranked[mine].points, opponents: ranked[mine].opponents },
      last: this.db.prepare('SELECT place, points, prize, player_id AS id FROM winners WHERE week=? ORDER BY place').all(week - 1)
        .map(({ id, ...w }) => ({ ...w, ...person(id) })),
    };
  }

  // The owner's /prizes command.
  command(text) {
    const args = text.split(/[\s,]+/).filter(Boolean);
    if (args[0] === 'on' || args[0] === 'off') this.set({ on: args[0] === 'on' });
    else if (args.length) {
      const prizes = args.map(parseUsd);
      if (!validPrizes(prizes)) return 'Give ten amounts from $0 to $1,000 in steps of 10 cents, for places 1 to 10, for example: /prizes 30 20 15 5 5 5 5 5 5 5';
      this.set({ prizes });
    }
    const { on, prizes } = this.settings();
    return `Weekly prizes are ${on ? 'on' : 'off'}. Places 1 to 10: ${prizes.map(usd).join(', ')} dollars. A place needs ${NEEDED} wins against ${NEEDED} different players; one win a day counts against the same player.\nChange with /prizes and ten amounts, or /prizes off, /prizes on.`;
  }
}
