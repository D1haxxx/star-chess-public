// Gift checks and news: messages with a picture and one button, sent only when the owner says so.
// A gift check also has a link (by a code that cannot be guessed) that the owner can share anywhere.
// A gift check hands play stars to the first players who press it. Nothing is paid or bought.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Resvg } from '@resvg/resvg-js';
import { usd, parseUsd } from '../shared/money.js';

const font = fileURLToPath(new URL('./receipt/nunito-800.ttf', import.meta.url));

// A picture saved as server/banners/<kind>.png (or .jpg) is used. A kind with no picture of its own
// borrows the "go play" one; news is drawn if it has none.
export function banner(kind) {
  for (const ext of ['png', 'jpg']) {
    const file = fileURLToPath(new URL(`./banners/${kind}.${ext}`, import.meta.url));
    if (existsSync(file)) return { bytes: readFileSync(file), type: ext === 'png' ? 'image/png' : 'image/jpeg', name: `${kind}.${ext}` };
  }
  if (kind !== 'news' && kind !== 'play') return banner('play');
  const star = (x, y, s, r) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0-92l28 56 62 9-45 44 11 62-56-30-56 30 11-62-45-44 62-9z" fill="#ffc22e" stroke="#c77a0a" stroke-width="7" stroke-linejoin="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" font-family="Nunito" font-weight="800">
    <rect width="1280" height="720" fill="#5a2c12"/>
    ${star(1050, 250, 1.7, 14)}${star(1150, 520, 0.8, -18)}${star(900, 570, 0.6, 9)}
    <text x="90" y="130" font-size="44" fill="#ffd75a" letter-spacing="6">CRYPTO CHESS</text>
    <text x="86" y="400" font-size="132" fill="#ffe9c4">NEWS</text>
  </svg>`;
  return { bytes: new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'Nunito' } }).render().asPng(), type: 'image/png', name: `${kind}.png` };
}

const until = (at) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;
export const giftText = (g) => `🎁 Check for ${usd(g.stars)} play money for ${g.people} players\n\nTotal ${usd(g.stars * g.people)}\nActive until ${until(g.ends)}`;

export class Gifts {
  constructor(store, now) {
    this.store = store;
    this.db = store.db;
    this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, stars INTEGER NOT NULL, people INTEGER NOT NULL, ends INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, code TEXT, posted INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS gift_claims (gift_id INTEGER NOT NULL, tg_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (gift_id, tg_id));
      CREATE TABLE IF NOT EXISTS chats (tg_id TEXT PRIMARY KEY); -- pressed Start, so the bot may write to them
      CREATE TABLE IF NOT EXISTS muted (tg_id TEXT PRIMARY KEY); -- sent /stop: no promo messages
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

  mute(tgId, on) {
    this.db.prepare(on ? 'INSERT OR IGNORE INTO muted (tg_id) VALUES (?)' : 'DELETE FROM muted WHERE tg_id=?').run(String(tgId));
  }

  muted(tgId) {
    return !!this.db.prepare('SELECT 1 FROM muted WHERE tg_id=?').get(String(tgId));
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

  // Offers a link-only check to every player who opens the game, when it is sent out after all.
  post(id) {
    this.db.prepare('UPDATE gifts SET posted=1 WHERE id=?').run(id);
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

export const INVITE = 'Go play! ♟\n\nOpen games are waiting. Pick your time and your stake, from $0.01 to $5 a move.';

// What the owner is told once a message has gone out: how many got it, and why the others did not.
export const NOBODY = 'Nobody got it: there are no players to send to yet. A player has to press Start in the bot first. Your own account is not counted.';
export function sendReport({ sent, total, never = 0, blocked = 0, other = 0, error = null }, gift = false, muted = 0) {
  const lines = [`Sent to ${sent} of ${total} players.`];
  if (muted) lines.push(`${muted} turned these messages off with /stop, so they were left out.`);
  if (never) lines.push(`${never} never pressed Start in the bot, so Telegram does not let it write to them.`);
  if (blocked) lines.push(`${blocked} blocked the bot or deleted their account.`);
  if (other) lines.push(`${other} failed. Telegram said: ${error}`);
  if (gift && sent < total) lines.push('Players who open the game still find the check there.');
  return lines.join('\n');
}

// The owner's /gift, /announce and /invite commands. Under each preview are two buttons, "Send to all
// players" and "Only give me the link"; typing the command again with "send" (or "/gift link") does
// the same. Nothing goes to players until one of those.
export function ownerMessages({ gifts, send, share, copy = async () => {}, count = () => gifts.audience().length, posts = () => [], preview = async () => {}, auto = null }) {
  let draft = null;
  const whole = (v, max) => (/^\d+$/.test(v ?? '') && Number(v) >= 1 && Number(v) <= max ? Number(v) : null);
  const status = () => gifts.list().map((g) => `${usd(g.stars)} for ${g.people}: ${g.claimed} taken, ${gifts.open(g) ? `open until ${until(g.ends)}` : 'closed'}`).join('\n') || 'No gift checks yet.';
  const players = () => `${count()} player${count() === 1 ? '' : 's'}`;
  const sendButton = (data) => ['Send to all players', data];
  const choices = () => [sendButton(`send:${draft.id}`), ['Only give me the link', `link:${draft.id}`]];
  const newDraft = (fields) => (draft = { ...fields, id: randomBytes(4).toString('hex') });
  const announce = (message) => {
    send(message);
    return count() ? `Sending to ${players()}. I will tell you who got it.` : null; // send() explains an empty list
  };
  const postGift = (gift) => {
    gifts.post(gift.id);
    return announce({ kind: 'gift', gift, text: giftText(gift), button: 'Activate', query: `gift=${gift.code}` });
  };

  async function deliver() {
    const d = draft;
    draft = null;
    if (d.kind === 'gift') {
      const gift = gifts.create({ ...d, posted: true });
      await share(gift);
      return postGift(gift);
    }
    return announce({ kind: d.kind, text: d.text, button: d.button ?? 'Play', query: d.query ?? '' });
  }

  async function linkOnly() {
    if (draft.kind !== 'gift') {
      await copy({ kind: draft.kind, text: draft.text, query: draft.query });
      return { text: 'Forward that message, or copy its link, to anyone you like.', buttons: [sendButton(`send:${draft.id}`)] };
    }
    const gift = gifts.create(draft);
    draft = null;
    await share(gift);
    return { text: 'Forward that message, or copy its link, to anyone you like.', buttons: [sendButton(`post:${gift.id}`)] };
  }

  // One of the ready messages, shown to the owner as players would get it.
  async function pick(kind) {
    const post = posts().find((p) => p.kind === kind);
    if (!post) return 'There is nothing to send for that right now.';
    newDraft({ kind: post.kind, text: post.text, button: post.button, query: post.query, ready: true });
    // A gift check is already made: sending it also offers it inside the game.
    if (kind === 'gift') draft.gift = gifts.byCode(post.query.slice(5))?.id;
    await preview(post, `Nothing is sent yet. It goes to ${players()}, with one button: ${post.button}.`, choices());
    return '';
  }

  const command = async (name, text) => {
    const args = text.split(/\s+/).filter(Boolean);
    if (name === '/send') {
      const ready = posts();
      return { text: `Pick a message. You see it first; nothing is sent until you say so.\nFor your own words: /announce. For a new gift check: /gift.`, buttons: [...ready.map((p) => [p.title, `pick:${p.kind}`]), ...(auto ? [['Automatic sending', 'auto:menu']] : [])] };
    }
    if (name === '/gift') {
      if (args[0] === 'off') return gifts.stop() ? 'Stopped. Nobody else can take it.' : 'No gift check is open.';
      if (args[0] === 'link') {
        if (draft?.kind === 'gift') return linkOnly();
        const gift = gifts.list().find((g) => gifts.open(g));
        if (!gift) return 'First say what the check is, for example: /gift 0.50 100 24';
        await share(gift);
        return { text: 'Forward that message, or copy its link, to anyone you like.', buttons: gift.posted ? [] : [sendButton(`post:${gift.id}`)] };
      }
      if (args[0] === 'send') {
        if (draft?.kind === 'gift') return deliver();
        const waiting = gifts.list().find((g) => gifts.open(g) && !g.posted); // made with "link", not sent yet
        return waiting ? postGift(waiting) : 'First say what to send, for example: /gift 0.50 100 24';
      }
      const amount = parseUsd(args[0]);
      const [stars, people, hours] = [Number.isInteger(amount) && amount >= 1 && amount <= 1000 ? amount : null, whole(args[1], 100_000), whole(args[2] ?? '24', 720)];
      if (!stars || !people || !hours) return `${status()}\n\nTo make one: /gift amount players hours\nExample: /gift 0.50 100 24\nThen press a button under the preview.\nTo stop it: /gift off`;
      newDraft({ kind: 'gift', stars, people, hours });
      return { text: `Preview:\n\n${giftText({ stars, people, ends: Date.now() + hours * 3_600_000 })}\n\nNothing is sent yet. There are ${players()} to send it to.`, buttons: choices() };
    }
    if (name === '/invite') {
      if (text === 'send') return draft?.kind === 'play' ? deliver() : 'First look at it: send /invite';
      newDraft({ kind: 'play', text: text ? text.slice(0, 900) : INVITE });
      return { text: `Preview:\n\n${draft.text}\n\nNothing is sent yet. It goes with a picture and a Play button to ${players()}.`, buttons: choices() };
    }
    if (text === 'send' && draft?.kind === 'news') return deliver();
    if (!text || text === 'send') return 'Write the message after the command, for example:\n/announce Open games are here. Pick your stake and time.';
    newDraft({ kind: 'news', text: text.slice(0, 900) });
    return { text: `Preview:\n\n${draft.text}\n\nNothing is sent yet. It goes to ${players()}.`, buttons: choices() };
  };

  // A button under one of those previews.
  command.pick = pick;
  // From the owner's page: the same as picking and pressing.
  command.sendReady = async (kind, linkOnlyToo) => {
    const answer = await pick(kind);
    if (answer) return answer;
    return command.press(`${linkOnlyToo ? 'link' : 'send'}:${draft.id}`);
  };
  command.press = async (data) => {
    const [what, id] = data.split(':');
    if (what === 'pick') return pick(id);
    if (what === 'auto' && auto) return auto.press(id, data.split(':')[2]);
    if (what === 'post') {
      const gift = gifts.byId(Number(id));
      if (!gift || !gifts.open(gift)) return 'That check is closed.';
      return gift.posted ? 'That check was already sent to players.' : postGift(gift);
    }
    if ((what !== 'send' && what !== 'link') || draft?.id !== id) return 'That preview is old. Send the command again.';
    if (draft.ready && draft.kind === 'gift') { // the check exists already
      const gift = gifts.byId(draft.gift);
      draft = null;
      if (!gift || !gifts.open(gift)) return 'That check is closed.';
      await share(gift);
      return what === 'send' ? postGift(gift) : { text: 'Forward that message, or copy its link, to anyone you like.', buttons: gift.posted ? [] : [sendButton(`post:${gift.id}`)] };
    }
    return what === 'send' ? deliver() : linkOnly();
  };
  return command;
}
