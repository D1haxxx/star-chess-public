// Messages the bot sends by itself. Every one is off until the owner switches it on: the daily gift,
// Monday's most wins, and tournaments. Never at night in the owner's time zone, at most one of these a
// day to a player (a tournament reminder to someone who joined is not counted), never to someone who
// sent /stop, and never twice: each job is written down before it is sent.
import { weekOf, weekStart, qualifies } from './top.js';
import { usd } from '../shared/money.js';

export const DAY_STARTS = 9; // local hours between which messages may go
export const DAY_ENDS = 21;
export const REMIND_MS = 10 * 60_000; // how long before a tournament the joined players are told
const NAMES = { daily: 'Daily gift', wins: 'Most wins on Monday', tour: 'Tournaments' };

// "+3", "-5:30" or a name such as "Europe/London". Returns the form that is stored, or null.
export function cleanZone(text) {
  const offset = /^([+-])(\d{1,2})(?::([0-5]\d))?$/.exec(String(text).trim());
  if (offset) {
    const minutes = Number(offset[2]) * 60 + Number(offset[3] ?? 0);
    return minutes <= 14 * 60 ? `${offset[1]}${String(offset[2]).padStart(2, '0')}:${offset[3] ?? '00'}` : null;
  }
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: String(text).trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function localTime(now, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
    .formatToParts(now).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export class Auto {
  // deliver(ids, post) sends and resolves to broadcast's result; report(text) tells the owner.
  constructor(store, { now = Date.now, players = () => [], muted = () => false, taken = () => false, daily, top, tours = null, posts = () => [], deliver, report = () => {} }) {
    Object.assign(this, { store, db: store.db, now, players, muted, taken, daily, top, tours, posts, deliver, report });
    // Enable the requested weekly message once. Keep later owner changes intact.
    if (!store.setting('weekly_message_setup')) {
      if (!store.setting('auto_zone')) store.setSetting('auto_zone', 'UTC');
      store.setSetting('auto_wins', 'on');
      store.setSetting('weekly_message_setup', 'done');
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS auto_jobs (job TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS auto_sent (tg_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (tg_id, day));
    `);
  }

  settings() {
    const get = (k) => this.store.setting(`auto_${k}`);
    return { daily: get('daily') === 'on', dailyHour: Number(get('hour') ?? 17), wins: get('wins') === 'on', tour: get('tour') === 'on', zone: get('zone') ?? null };
  }

  // Returns a sentence if something could not be done.
  set({ daily, dailyHour, wins, tour, zone }) {
    let problem = null;
    if (zone != null) {
      const clean = cleanZone(zone);
      if (clean) this.store.setSetting('auto_zone', clean);
      else problem = 'That time zone is not known. Use for example /auto timezone +3 or /auto timezone Europe/London.';
    }
    if (dailyHour != null) {
      if (Number.isInteger(dailyHour) && dailyHour >= DAY_STARTS && dailyHour < DAY_ENDS) this.store.setSetting('auto_hour', String(dailyHour));
      else problem = `Pick an hour from ${DAY_STARTS} to ${DAY_ENDS - 1}.`;
    }
    for (const [key, value] of Object.entries({ daily, wins, tour })) {
      if (typeof value !== 'boolean') continue;
      if (value && !this.settings().zone) return 'First set your time zone, so nothing is sent at night: /auto timezone +3 (or a name such as Europe/London).';
      // Switched on in the middle of a week, the Monday message waits for the next Monday.
      if (key === 'wins' && value && !this.settings().wins) this.done(`wins ${weekOf(this.now())}`);
      this.store.setSetting(`auto_${key}`, value ? 'on' : 'off');
    }
    return problem;
  }

  // True the first time only.
  done(job) {
    return this.db.prepare('INSERT OR IGNORE INTO auto_jobs (job,at) VALUES (?,?)').run(job, this.now()).changes === 1;
  }

  did(job) {
    return !!this.db.prepare('SELECT 1 FROM auto_jobs WHERE job=?').get(job);
  }

  async tick() {
    const s = this.settings();
    if (!s.zone) return;
    const now = this.now();
    const { day, hour } = localTime(now, s.zone);
    if (hour < DAY_STARTS || hour >= DAY_ENDS) return;
    const tour = s.tour && this.tours?.current();
    if (tour && now < tour.starts) {
      const joined = this.tours.players(tour.id);
      const post = this.posts().find((p) => p.kind === 'tournament');
      if (post && now >= tour.starts - REMIND_MS && joined.length && this.done(`remind ${tour.id}`)) {
        await this.send('Tournament reminder', { ...post, text: `♟ The tournament starts soon.\n\nYou joined, so be there when it begins.` }, joined.map((id) => this.store.telegramId(id)).filter(Boolean), null);
      }
      if (post && this.done(`tour ${tour.id}`)) await this.send('New tournament', post, this.players(), day);
    }
    const week = weekOf(now);
    // Monday, or Tuesday if the server was off; at the daily gift's hour when that is on, so this goes first.
    if (s.wins && now < weekStart(week) + 2 * 86_400_000 && hour >= (s.daily && !this.daily.closed ? s.dailyHour : 10) && this.done(`wins ${week}`)) {
      const post = this.winsPost(now);
      if (post) await this.send('Most wins', post, this.players(), day);
    }
    if (s.daily && !this.daily.closed && hour >= s.dailyHour && this.done(`daily ${day}`)) {
      const post = this.posts().find((p) => p.kind === 'daily');
      if (post) await this.send('Daily gift', post, this.players(), day, (id) => this.taken(id));
    }
  }

  winsPost(now) {
    this.top.payDue(now);
    const view = this.top.view(null, now);
    if (!view.prizes) return null;
    const last = view.last.slice(0, 5).map((r) => `${r.place}. ${r.name}, ${r.points} wins${r.prize ? `: ${usd(r.prize)}` : ''}`).join('\n');
    const prizes = view.prizes.slice(0, 5).map((prize, i) => `${i + 1}. ${usd(prize)}`).join('\n');
    return { kind: 'top', button: 'See the table', query: 'go=top', text: `🏆 Weekly chess results\n\n${last ? `Last week:\n${last}\n\n` : ''}Prizes this week:\n${prizes}` };
  }

  // day: the local day this counts against, or null for a reminder, which is not counted.
  async send(name, post, ids, day, skip = () => false) {
    let stopped = 0;
    let had = 0;
    let done = 0;
    const to = [];
    this.store.tx(() => {
      for (const id of ids) {
        if (this.muted(id)) stopped++;
        else if (skip(id)) done++;
        else if (day && this.db.prepare('INSERT OR IGNORE INTO auto_sent (tg_id,day) VALUES (?,?)').run(String(id), day).changes !== 1) had++;
        else to.push(id);
      }
    });
    const result = to.length ? await this.deliver(to, post) : { sent: 0, total: 0 };
    const lines = [`Sent automatically: ${name}. It reached ${result.sent} of ${result.total} players.`];
    if (done) lines.push(`${done} had already taken the gift.`);
    if (had) lines.push(`${had} already had one automatic message today.`);
    if (stopped) lines.push(`${stopped} turned messages off with /stop.`);
    const failed = result.total - result.sent;
    if (failed) lines.push(`${failed} could not be reached (not started, blocked, or an error).`);
    await this.report(lines.join('\n'));
  }

  // The switches as a menu under /send.
  menu(note = '') {
    const s = this.settings();
    const button = (key, on) => [`${NAMES[key]}: ${on ? 'ON, switch off' : 'off, switch on'}`, `auto:${key}:${on ? 'off' : 'on'}`];
    const keys = [...(this.daily.closed ? [] : ['daily']), 'wins', ...(this.tours ? ['tour'] : [])];
    return {
      text: `${note ? `${note}\n\n` : ''}Automatic sending\nTime zone: ${s.zone ?? 'not set'}. ${this.daily.closed ? '' : `Daily gift at ${s.dailyHour}:00. `}Nothing goes between ${DAY_ENDS}:00 and ${DAY_STARTS}:00.\nChange with /auto timezone +3${this.daily.closed ? '' : ' or /auto daily 18'}.`,
      buttons: keys.map((k) => button(k, s[k])),
    };
  }

  press(key, value) {
    if (!Object.hasOwn(NAMES, key)) return this.menu();
    return this.menu(this.set({ [key]: value === 'on' }) ?? '');
  }

  // The owner's /auto command.
  command(text) {
    const [first = '', second = ''] = text.trim().split(/\s+/);
    const what = first.toLowerCase() === 'tournament' ? 'tour' : first.toLowerCase();
    let problem = null;
    if (what === 'timezone') problem = this.set({ zone: second });
    else if (what === 'daily' && /^\d+$/.test(second)) problem = this.set({ dailyHour: Number(second) });
    else if (Object.hasOwn(NAMES, what) && (second === 'on' || second === 'off')) problem = this.set({ [what]: second === 'on' });
    return this.menu(problem ?? '');
  }
}
