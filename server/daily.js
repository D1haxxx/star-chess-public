// The daily gift: a fixed, shown number of play stars once a day, growing over seven days in a row
// and then starting again. Nothing is random and nothing is paid. Days are UTC, as for the day streak.
import { MAX_CRYSTALS } from './arena.js';
import { usd } from '../shared/money.js';

export const DAILY = [5, 10, 15, 20, 25, 30, 50];
const DAY = 86_400_000;
export const validAmounts = (a) => Array.isArray(a) && a.length === 7 && a.every((n) => Number.isInteger(n) && n >= 1 && n <= 1000);

export class Daily {
  // closed: gifts are switched off for the whole game, whatever the owner had set.
  constructor(store, { closed = false } = {}) {
    this.closed = closed;
    this.store = store;
    this.db = store.db;
    this.db.exec('CREATE TABLE IF NOT EXISTS daily (player_id TEXT PRIMARY KEY, day INTEGER NOT NULL, run INTEGER NOT NULL)');
  }

  // What the owner has set.
  settings() {
    const saved = this.store.setting('daily_amounts');
    return { on: !this.closed && this.store.setting('daily') !== 'off', amounts: saved ? JSON.parse(saved) : DAILY };
  }

  set({ on, amounts }) {
    if (typeof on === 'boolean') this.store.setSetting('daily', on ? 'on' : 'off');
    if (validAmounts(amounts)) this.store.setSetting('daily_amounts', JSON.stringify(amounts));
  }

  // For one player. `day` (1 to 7) and `stars` are the gift waiting now or, once taken, today's.
  // `next` is when the following day starts. Null while the owner has it switched off.
  state(playerId, now) {
    const { on, amounts } = this.settings();
    if (!on) return null;
    const today = Math.floor(now / DAY);
    const last = this.db.prepare('SELECT day,run FROM daily WHERE player_id=?').get(playerId);
    const ready = !last || last.day < today;
    const run = !ready ? last.run : last?.day === today - 1 ? last.run + 1 : 1; // a missed day starts over
    const day = ((run - 1) % 7) + 1;
    return { ready, day, stars: amounts[day - 1], amounts, next: (today + 1) * DAY };
  }

  claim(playerId, now) {
    return this.store.tx(() => {
      const due = this.state(playerId, now);
      if (!due) return { error: 'The daily gift is switched off.' };
      if (!due.ready) return { error: 'You already have today’s gift.' };
      const room = MAX_CRYSTALS - this.store.player(playerId).crystals;
      if (room <= 0) return { error: 'Your balance is full. The gift stays until you have room.' };
      const today = Math.floor(now / DAY);
      const last = this.db.prepare('SELECT day,run FROM daily WHERE player_id=?').get(playerId);
      const run = last?.day === today - 1 ? last.run + 1 : 1;
      this.db.prepare('INSERT INTO daily (player_id,day,run) VALUES (?,?,?) ON CONFLICT(player_id) DO UPDATE SET day=excluded.day, run=excluded.run').run(playerId, today, run);
      const stars = Math.min(due.stars, room);
      this.store.addCrystals(playerId, stars);
      return { stars };
    });
  }

  // The owner's /daily command.
  command(text) {
    const args = text.split(/[\s,]+/).filter(Boolean);
    if (args[0] === 'on' || args[0] === 'off') this.set({ on: args[0] === 'on' });
    else if (args.length) {
      const amounts = args.map((v) => (/^\d+$/.test(v) ? Number(v) : NaN));
      if (!validAmounts(amounts)) return 'Give seven whole numbers from 1 to 1000, for example: /daily 5 10 15 20 25 30 50';
      this.set({ amounts });
    }
    const { on, amounts } = this.settings();
    return `The daily gift is ${on ? 'on' : 'off'}. Days 1 to 7: ${amounts.map(usd).join(', ')} play money.\nChange with /daily and seven numbers, or /daily off, /daily on.`;
  }
}
