// Gift checks and news: messages with a picture and one button, sent only when the owner says so.
// A gift check also has a link (by a code that cannot be guessed) that the owner can share anywhere.
// A gift check hands play stars to the first players who press it. Nothing is paid or bought.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Resvg } from '@resvg/resvg-js';

const font = fileURLToPath(new URL('./receipt/nunito-800.ttf', import.meta.url));

// A picture saved as server/banners/<kind>.png (or .jpg) replaces the drawn one.
export function banner(kind) {
  for (const ext of ['png', 'jpg']) {
    const file = fileURLToPath(new URL(`./banners/${kind}.${ext}`, import.meta.url));
    if (existsSync(file)) return { bytes: readFileSync(file), type: ext === 'png' ? 'image/png' : 'image/jpeg', name: `${kind}.${ext}` };
  }
  const star = (x, y, s, r) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0-92l28 56 62 9-45 44 11 62-56-30-56 30 11-62-45-44 62-9z" fill="#ffc22e" stroke="#c77a0a" stroke-width="7" stroke-linejoin="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" font-family="Nunito" font-weight="800">
    <rect width="1280" height="720" fill="#5a2c12"/>
    ${star(1050, 250, 1.7, 14)}${star(1150, 520, 0.8, -18)}${star(900, 570, 0.6, 9)}
    <text x="90" y="130" font-size="44" fill="#ffd75a" letter-spacing="6">STAR CHESS</text>
    <text x="86" y="400" font-size="132" fill="#ffe9c4">NEWS</text>
    <text x="90" y="640" font-size="38" fill="#e8c79a">School project. Play money only.</text>
  </svg>`;
  return { bytes: new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'Nunito' } }).render().asPng(), type: 'image/png', name: `${kind}.png` };
}

const until = (at) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;
export const giftText = (g) => `🎁 Check for ${g.stars} ⭐ for ${g.people} players\n\nTotal ${(g.stars * g.people).toLocaleString('en-US')} ⭐\nActive until ${until(g.ends)}\n\nPlay stars only. They are not money.`;

export class Gifts {
  constructor(store, now) {
    this.store = store;
    this.db = store.db;
    this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, stars INTEGER NOT NULL, people INTEGER NOT NULL, ends INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, code TEXT, posted INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS gift_claims (gift_id INTEGER NOT NULL, tg_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (gift_id, tg_id));
      CREATE TABLE IF NOT EXISTS chats (tg_id TEXT PRIMARY KEY); -- pressed Start, so the bot may write to them
    `);
    // A table made by the version before links has neither column.
    const has = new Set(this.db.prepare('PRAGMA table_info(gifts)').all().map((c) => c.name));
    if (!has.has('code')) this.db.exec('ALTER TABLE gifts ADD COLUMN code TEXT');
    if (!has.has('file')) this.db.exec('ALTER TABLE gifts ADD COLUMN file TEXT'); // Telegram's id for its picture
    if (!has.has('posted')) this.db.exec('ALTER TABLE gifts ADD COLUMN posted INTEGER NOT NULL DEFAULT 0');
  }

  remember(tgId) {
    this.db.prepare('INSERT OR IGNORE INTO chats (tg_id) VALUES (?)').run(String(tgId));
  }

  // Everyone the bot may be able to reach.
  audience() {
    return this.db.prepare('SELECT tg_id AS id FROM chats UNION SELECT tg_id FROM players WHERE tg_id IS NOT NULL').all().map((r) => r.id);
  }

  // posted: also offered to every player who opens the game, not only to people with the link.
  create({ stars, people, hours, posted = false }) {
    const ends = this.now() + hours * 3_600_000;
    const { lastInsertRowid } = this.db.prepare('INSERT INTO gifts (stars,people,ends,code,posted) VALUES (?,?,?,?,?)').run(stars, people, ends, randomBytes(9).toString('base64url'), posted ? 1 : 0);
    return this.get(Number(lastInsertRowid));
  }

  get(id) {
    return this.db.prepare('SELECT id,stars,people,ends,active,code,posted,file,(SELECT COUNT(*) FROM gift_claims WHERE gift_id=gifts.id) AS claimed FROM gifts WHERE id=?').get(id) ?? null;
  }

  byId(id) {
    return Number.isSafeInteger(id) ? this.get(id) : null;
  }

  setFile(id, file) {
    this.db.prepare('UPDATE gifts SET file=? WHERE id=?').run(file, id);
  }

  byCode(code) {
    const row = typeof code === 'string' && code ? this.db.prepare('SELECT id FROM gifts WHERE code=?').get(code) : null;
    return row ? this.get(row.id) : null;
  }

  list() {
    return this.db.prepare('SELECT id FROM gifts ORDER BY id DESC LIMIT 5').all().map((r) => this.get(r.id));
  }

  stopOne(id) {
    this.db.prepare('UPDATE gifts SET active=0 WHERE id=?').run(id);
  }

  stop() {
    return this.db.prepare('UPDATE gifts SET active=0 WHERE active=1').run().changes;
  }

  open(g) {
    return !!g && !!g.active && this.now() < g.ends && g.claimed < g.people;
  }

  taken(id, tgId) {
    return !!this.db.prepare('SELECT 1 FROM gift_claims WHERE gift_id=? AND tg_id=?').get(id, String(tgId));
  }

  // The newest gift this account can still take, for players the bot cannot write to.
  waiting(tgId) {
    return this.list().find((g) => g.posted && this.open(g) && !this.taken(g.id, tgId)) ?? null;
  }

  // Adds the stars once per account, to the first `people` who ask.
  claim(code, tgId, playerId) {
    return this.store.tx(() => {
      const g = this.byCode(code);
      if (!g) return { error: 'That check does not exist.' };
      const { id } = g;
      if (this.taken(id, tgId)) return { error: 'You already have this check.' };
      if (!this.open(g)) return { error: g.claimed >= g.people ? 'All of this check has been taken.' : 'That check has ended.' };
      this.db.prepare('INSERT INTO gift_claims (gift_id,tg_id,at) VALUES (?,?,?)').run(id, String(tgId), this.now());
      this.store.addCrystals(playerId, g.stars);
      return { stars: g.stars };
    });
  }
}

// The limits on a check, whether typed as a command or set on the owner's page.
export const validCheck = ({ stars, people, hours }) =>
  [[stars, 1000], [people, 100_000], [hours, 720]].every(([n, max]) => Number.isInteger(n) && n >= 1 && n <= max);

export const INVITE = 'Go play! ♟\n\nOpen games are waiting. Pick your time and your stars a move.\n\nPlay stars only. They are not money.';

// The owner's /gift, /announce and /invite commands. Nothing goes out to players until the command is repeated with "send".
// "/gift link" posts nothing: the owner alone gets the picture and link, to share by hand.
export function ownerMessages({ gifts, send, share }) {
  let draft = null;
  const whole = (v, max) => (/^\d+$/.test(v ?? '') && Number(v) >= 1 && Number(v) <= max ? Number(v) : null);
  const status = () => gifts.list().map((g) => `${g.stars} ⭐ for ${g.people}: ${g.claimed} taken, ${gifts.open(g) ? `open until ${until(g.ends)}` : 'closed'}`).join('\n') || 'No gift checks yet.';
  const count = () => `${gifts.audience().length} players`;
  return async (command, text) => {
    const args = text.split(/\s+/).filter(Boolean);
    if (command === '/gift') {
      if (args[0] === 'off') return gifts.stop() ? 'Stopped. Nobody else can take it.' : 'No gift check is open.';
      if (args[0] === 'link') {
        const gift = draft?.kind === 'gift' ? gifts.create(draft) : gifts.list().find((g) => gifts.open(g));
        if (!gift) return 'First say what the check is, for example: /gift 5 100 24';
        draft = null;
        await share(gift);
        return 'Forward that message, or copy its link, to anyone you like.';
      }
      if (args[0] === 'send') {
        if (draft?.kind !== 'gift') return 'First say what to send, for example: /gift 5 100 24';
        const gift = gifts.create({ ...draft, posted: true });
        draft = null;
        await share(gift);
        send({ kind: 'gift', gift, text: giftText(gift), button: 'Activate', query: `gift=${gift.code}` });
        return `Sending to ${count()}. I will tell you when it is done.`;
      }
      const [stars, people, hours] = [whole(args[0], 1000), whole(args[1], 100_000), whole(args[2] ?? '24', 720)];
      if (!stars || !people || !hours) return `${status()}\n\nTo make one: /gift stars players hours\nExample: /gift 5 100 24\nThen /gift link or /gift send.\nTo stop it: /gift off`;
      draft = { kind: 'gift', stars, people, hours };
      return `Preview:\n\n${giftText({ stars, people, ends: Date.now() + hours * 3_600_000 })}\n\nSend /gift link to get the picture and link to share yourself.\nSend /gift send to also post it to ${count()}.`;
    }
    if (command === '/invite') {
      if (text === 'send') {
        if (draft?.kind !== 'play') return 'First look at it: send /invite';
        send({ kind: 'play', text: draft.text, button: 'Play', query: '' });
        draft = null;
        return `Sending to ${count()}. I will tell you when it is done.`;
      }
      draft = { kind: 'play', text: text ? text.slice(0, 900) : INVITE };
      return `Preview:\n\n${draft.text}\n\nSend /invite send to post it with the picture and a Play button to ${count()}.`;
    }
    if (text === 'send' && draft?.kind === 'news') {
      send({ kind: 'news', text: draft.text, button: 'Play', query: '' });
      draft = null;
      return `Sending to ${count()}. I will tell you when it is done.`;
    }
    if (!text || text === 'send') return 'Write the message after the command, for example:\n/announce Open games are here. Pick your stars and time.';
    draft = { kind: 'news', text: text.slice(0, 900) };
    return `Preview:\n\n${draft.text}\n\nSend /announce send to post it to ${count()}.`;
  };
}
