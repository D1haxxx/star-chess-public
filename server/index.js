import { TIME_CONTROLS } from '../shared/game.js';
import { usd, unitsOf } from '../shared/money.js';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, statSync, readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { Arena, MAX_CRYSTALS } from './arena.js';
import { Store } from './store.js';
import { verifyInitData } from './telegram.js';
import { createEvaluator } from './engine.js';
import { createBot } from './bot.js';
import { ownerAccess } from './owner-access.js';
import { privateOwnerBot } from './private-owner-bot.js';
import { statusPage } from './status.js';
import { Daily } from './daily.js';
import { Top } from './top.js';
import { Referrals } from './referrals.js';
import { Tournaments } from './tour.js';
import { readyPosts } from './posts.js';
import { Auto } from './auto.js';
import { EloTest } from './elotest.js';
import { payTest } from './paytest.js'; // paytest
import { ownerTest } from './ownertest.js'; // ownertest
import { Gifts, ownerMessages, banner, giftText, validCheck, sendReport, NOBODY } from './gifts.js';
import { giftPng, promoPng } from './receipt.js';
import { Promos, promoCommand, cleanCode, describe } from './promos.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

const HELLO_MS = 10_000;
const GIFTS_OFF = 'Gifts are switched off for now.';
const MAX_UNSIGNED = 200;
const MAX_PER_ADDRESS = 40;
const PACKERS = {
  br: (data) => promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: (data) => promisify(gzip)(data),
};
const packed = new Map(); // "encoding file" -> compressed bytes, made once

const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, 20) : '');

const licenses = readFileSync(new URL('./licenses.txt', import.meta.url));

// MIN_CUT_CENTS replaced MIN_CUT, which counted stars. GIFTS=on brings back gifts and checks.
export function startServer({ port = 8787, host = '127.0.0.1', dbPath, botToken = process.env.BOT_TOKEN, now,
  unlimited = process.env.UNLIMITED,
  ownerId = process.env.OWNER_ID,
  ownerName = process.env.OWNER_USERNAME || 'D1haxxx',
  newPerHour = process.env.NEW_ACCOUNTS_PER_HOUR || 20, trustProxy = process.env.TRUST_PROXY === '1', cutPercent = process.env.CUT_PERCENT || 5, minimumCut = unitsOf(Number(process.env.MIN_CUT_CENTS || 5)) / 100,
  giftsOn = process.env.GIFTS === 'on',
  starStep = process.env.STAR_STEP || 0.25, cashFeePercent = process.env.CASH_FEE_PERCENT || 5,
  publicUrl = process.env.PUBLIC_URL, privateGame = process.env.PRIVATE, allowedIds = process.env.ALLOWED_IDS,
  welcomePlayers = process.env.WELCOME_PLAYERS, welcomeStars = process.env.WELCOME_STARS, telegramFetch, eloTest = process.env.ELO_TEST !== 'off', tournaments = process.env.TOURNAMENTS !== 'off' } = {}) {
  // Pasted values often carry spaces, a line break or quotes.
  const unquote = (v) => String(v ?? '').trim().replace(/^["']|["']$/g, '').trim();
  botToken = unquote(botToken);
  publicUrl = unquote(publicUrl);
  if (!dbPath) {
    const dir = process.env.DATA_DIR || join(root, 'data'); // on a host, point this at a persistent disk
    mkdirSync(dir, { recursive: true });
    dbPath = join(dir, 'star-chess.db');
  }
  const dist = join(root, 'dist');
  const http = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return res.writeHead(400).end();
    }
    if (path.startsWith('/owner/api/')) {
      try { await access.handle(req, res, path, ownerData, dashboardCommand); }
      catch { if (!res.headersSent) res.writeHead(500).end(); }
      return;
    }
    if (path === '/licenses') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : licenses);
    }
    if (path === '/status' || path === '/status.json') {
      const state = bot ? bot.status() : { state: 'none', username: null };
      const json = path === '/status.json';
      res.writeHead(200, { 'content-type': json ? 'application/json' : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(json ? JSON.stringify({ bot: state.state, username: state.username, signIn, private: isPrivate, ownerSet: !!ownerNow() }) : statusPage({ bot: state, gameUrl: publicUrl, signIn, isPrivate, ownerSet: !!ownerNow() }));
    }
    if (path.startsWith('/avatar/')) return avatar(path.slice(8), res);
    let file = normalize(join(dist, path === '/' ? 'index.html' : path === '/owner' ? 'owner.html' : path));
    if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) {
      return res.writeHead(404).end('Not found. Run "npm run build" first.');
    }
    const headers = {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      // Built files carry a hash of their content in the name, so they never go stale.
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path.startsWith('/engine/') ? 'public, max-age=86400' : 'no-cache',
      vary: 'accept-encoding',
    };
    const accepts = String(req.headers['accept-encoding'] ?? '');
    const encoding = extname(file) !== '.png' && extname(file) !== '.woff2' ? ['br', 'gzip'].find((e) => accepts.includes(e)) : null;
    try {
      let body;
      if (encoding) {
        const key = `${encoding} ${file}`;
        if (!packed.has(key)) packed.set(key, readFile(file).then(PACKERS[encoding]));
        body = await packed.get(key);
        headers['content-encoding'] = encoding;
      } else body = await readFile(file);
      res.writeHead(200, { ...headers, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) {
      console.error(e.message);
      res.writeHead(500).end();
    }
  });

  const store = new Store(dbPath);
  let signIn = 'none'; // how the last Telegram sign in went, for the status page
  const avatars = new Map(); // player id -> the picture the bot fetched, or null
  async function avatar(playerId, res) {
    const tg = bot && store.telegramId(playerId);
    if (tg && !avatars.has(playerId)) avatars.set(playerId, bot.photo(tg));
    const image = tg ? await avatars.get(playerId) : null;
    if (!image) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-length': image.length });
    res.end(image);
  }
  const sockets = new Map(); // playerId -> socket
  const send_ = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const send = (id, msg) => {
    const ws = sockets.get(id);
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  };
  // Who may use /unlimited: "off", "everyone", or Telegram user ids separated by commas.
  // Once a bot is connected the game is public, so only the owner gets it by default.
  unlimited ||= botToken ? 'owner' : 'everyone';
  const cut = Number(cutPercent);
  if (!(cut >= 0 && cut <= 100)) throw new Error('CUT_PERCENT must be a number from 0 to 100.');
  const cashFee = Number(cashFeePercent);
  if (!(cashFee >= 0 && cashFee <= 100)) throw new Error('CASH_FEE_PERCENT must be a number from 0 to 100.');
  const minCut = Number(minimumCut);
  if (!(minCut >= 0 && minCut <= 1000)) throw new Error('MIN_CUT_CENTS must be a number of cents from 0 to 10000.');
  const step = 2; // $0.05 per turn in new games
  // The owner is one Telegram account. OWNER_ID names it outright. Otherwise the first account that
  // Telegram says has the owner's username is remembered by its number, which nobody else can take over.
  const adminName = unquote(ownerName).replace(/^@/, '').toLowerCase();
  const ownerNow = () => unquote(ownerId) || store.setting('owner_id') || '';
  const claimOwner = (user) => {
    if (!ownerNow() && adminName && user?.username?.toLowerCase() === adminName) store.setSetting('owner_id', String(user.id));
  };
  const isOwner = (tgId) => tgId != null && String(tgId) === ownerNow();
  const owners = unlimited.split(',').map((s) => s.trim());
  const mayUseUnlimited = (tgId) => unlimited === 'everyone' || (unlimited === 'owner' ? isOwner(tgId) : tgId != null && owners.includes(String(tgId)));
  if (unlimited === 'off') store.clearUnlimited();
  // Private mode: only the owner and the listed Telegram ids get in, judged by the signed sign in.
  const isPrivate = /^(1|true|on|yes)$/i.test(unquote(privateGame));
  const allowed = unquote(allowedIds).split(/[\s,;]+/).filter(Boolean);
  const mayPlay = (tgId) => !isPrivate || isOwner(tgId) || allowed.includes(String(tgId));
  // Welcome checks: play stars for the first Telegram players. The owner is not counted, so
  // none are given until the owner is known.
  const count = (v, fallback) => {
    const n = unquote(v) === '' ? fallback : Number(unquote(v));
    if (!Number.isInteger(n) || n < 0) throw new Error('WELCOME_PLAYERS and WELCOME_STARS must be whole numbers.');
    return n;
  };
  const gifts = { players: count(welcomePlayers, 5), stars: count(welcomeStars, 5) };
  const welcomeCheck = (tgId) => {
    if (!giftsOn) return null;
    if (!ownerNow() || isOwner(tgId) || !mayPlay(tgId) || !gifts.stars || !store.welcomeOn()) return store.check(tgId);
    return store.issueCheck(tgId, gifts.players, gifts.stars, (now ?? Date.now)());
  };
  const welcomeState = () => ({ on: store.welcomeOn(), ...gifts, ...store.checkCounts() });
  // The owner's /welcome command. Anyone else gets no answer.
  const welcomeCommand = (tgId, arg) => {
    if (!isOwner(tgId)) return null;
    if (!giftsOn) return GIFTS_OFF;
    if (arg === 'on' || arg === 'off') store.setWelcome(arg === 'on');
    const w = welcomeState();
    return `Welcome checks are ${w.on ? 'on' : 'off'}. ${w.issued} of ${w.players} given, ${w.claimed} claimed, ${usd(w.stars)} play each.\nSend /welcome on or /welcome off.`;
  };
  // The bot can only write to someone who has pressed Start; the check also waits in the game.
  async function sendCheck(tgId, name) {
    const check = welcomeCheck(tgId);
    if (!bot || !check || !store.takeSend(tgId)) return;
    if (!(await bot.welcome(tgId, { ...check, name, players: gifts.players }))) store.sendFailed(tgId);
  }
  const promos = new Promos(store.db, now ?? Date.now);
  // Codes are tied to the Telegram account where there is one.
  const who = (playerId) => store.telegramId(playerId) ?? playerId;
  const misses = new Map(); // account -> times of wrong codes in the last hour
  const tryCode = (key, code) => {
    const recent = (misses.get(key) ?? []).filter((t) => t > Date.now() - 3_600_000);
    if (recent.length >= 10) return { promo: null, error: 'Too many wrong codes. Try again in an hour.' };
    const result = promos.apply(key, code);
    if (result.error) misses.set(key, [...recent, Date.now()]);
    return result;
  };
  const claimInstantPromo = (id) => store.tx(() => {
    const key = who(id);
    if (promos.waiting(key)?.requireTopup !== 0) return null;
    const room = Math.max(0, MAX_CRYSTALS - store.player(id).crystals);
    const reward = promos.redeem(key, 0, room, false);
    if (reward) store.addCrystals(id, reward.bonus);
    return reward;
  });
  const promoLink = (code) => {
    const name = bot?.status().username;
    return name ? `https://t.me/${name}?start=promo_${code}` : `${publicUrl}?promo=${code}`;
  };
  const drops = new Gifts(store, now ?? Date.now);
  const everyone = () => drops.audience().filter((id) => !isOwner(id) && mayPlay(id));
  const reach = () => everyone().filter((id) => !drops.muted(id)); // /stop leaves them out
  const giftState = () => {
    const name = bot?.status().username;
    return { players: reach().length, list: drops.list().map((g) => ({ ...g, open: drops.open(g), link: name ? `https://t.me/${name}?start=gift_${g.code}` : null })) };
  };
  const ownerData = () => ({ type: 'owner', stats: store.ownerStats(), welcome: giftsOn ? welcomeState() : null, gifts: giftsOn ? giftState() : null, promos: promos.list().map((p) => ({ ...p, link: promoLink(p.code) })), daily: daily.settings(), top: top.settings(), referral: referrals.settings(), tour: tournaments ? tours.current() : null, auto: { ...auto.settings(), noDaily: !giftsOn }, activity: store.activity(), summary: store.summary((now ?? Date.now)()) });
  const shareCheck = async (check) => {
    const file = await bot?.gift(ownerNow(), check, giftText(check));
    if (file) drops.setFile(check.id, file);
    return file;
  };
  const sendOut = ({ kind, gift: check, ...message }) => {
    if (!bot) return;
    const chats = reach();
    const picture = check ? { bytes: giftPng(check), type: 'image/png', name: 'gift-check.png' } : pictureFor(kind, message.query);
    // The owner gets a copy of news and invites too, but is not counted. A gift check they already have.
    const own = () => (check || !ownerNow() ? null : bot.broadcast([ownerNow()], { ...message, picture }));
    (async () => {
      await own();
      if (!chats.length) return bot.say(ownerNow(), everyone().length ? 'Nobody got it: every player has turned these messages off with /stop.' : NOBODY);
      const result = await bot.broadcast(chats, { ...message, text: `${message.text}\n\nSend /stop to stop these messages.`, picture });
      return bot.say(ownerNow(), sendReport(result, !!check, everyone().length - chats.length));
    })().catch((e) => console.error(e.message));
  };
  const pictureFor = (kind, query) => {
    const promo = kind === 'promo' && query?.startsWith('promo=') && promos.get(query.slice(6));
    return promo ? { bytes: promoPng(promo), type: 'image/png', name: 'promo-check.png' } : banner(kind);
  };
  // Send the owner a copy to forward.
  const copyToOwner = ({ kind, text, query }) => {
    if (!bot?.status().username || !ownerNow()) return;
    const start = query?.startsWith('promo=') ? `?start=promo_${query.slice(6)}` : '';
    const link = `https://t.me/${bot.status().username}${start}`;
    return bot.broadcast([ownerNow()], { picture: pictureFor(kind, query), text: `${text}\n\n${link}`, button: start ? 'Use promo code' : 'Play', query: null, link });
  };
  // TOURNAMENTS=off switches them off: nothing about them shows or runs.
  const posts = () => readyPosts({ giftsOn, gifts: drops, promos, daily, top, referrals, tours: tournaments ? tours : null, store, now: clock() });
  const preview = (post, note, buttons) => bot?.preview(ownerNow(), post.kind === 'gift' ? { bytes: giftPng(drops.byCode(post.query.slice(5))), type: 'image/png', name: 'gift-check.png' } : pictureFor(post.kind, post.query), `${post.text}\n\n—\n${note}`, buttons);
  const messages = ownerMessages({ gifts: drops, share: shareCheck, send: sendOut, copy: copyToOwner, count: () => reach().length, posts, preview,
    auto: { press: (...a) => auto.press(...a) } });
  const daily = new Daily(store, { closed: !giftsOn });
  const clock = now ?? Date.now;
  const top = new Top(store, clock());
  top.payDue(clock()); // a week that ended while the server was off
  const referrals = new Referrals(store, clock);
  const elotest = new EloTest(store, { now: clock, send: (id, message) => send(id, message),
    busy: (id) => !!arena.activeGame(id), applied: (id) => arena.pushProfile(id) });
  const tourState = (playerId) => ({ type: 'tour', ...tours.view(playerId, (id) => top.crown(id, clock())) });
  const tours = new Tournaments(store, {
    now: clock,
    ready: (id) => sockets.has(id) && !arena.activeGame(id),
    busy: (id, tour) => arena.activeGame(id)?.tour === tour,
    pair: (a, b, tc, tour) => arena.start(a, b, tc, 0, null, { tour }),
    changed: (ids) => { for (const id of ids) send(id, tourState(id)); },
    note: (id, kind) => send(id, { type: 'tour_note', kind }),
    over: (winners, ids) => {
      for (const id of ids) {
        const won = winners.find((w) => w.playerId === id);
        arena.pushProfile(id);
        send(id, { type: 'tour_over', place: won?.place ?? null, stars: won?.stars ?? 0 });
        send(id, tourState(id));
      }
    },
  });
  const auto = new Auto(store, {
    now: clock,
    players: everyone,
    muted: (tgId) => drops.muted(tgId),
    taken: (tgId) => {
      const id = store.idByTelegram(tgId);
      return !!id && daily.state(id, clock())?.ready === false;
    },
    daily, top, tours: tournaments ? tours : null, posts: () => posts(),
    deliver: (ids, post) => bot.broadcast(ids, { picture: pictureFor(post.kind, post.query), text: `${post.text}\n\nSend /stop to stop these messages.`, button: post.button, query: post.query }),
    report: (text) => (ownerNow() ? bot.say(ownerNow(), text) : null),
  });
  let sending = false; // one automatic round at a time
  const autoRound = () => {
    if (!bot || sending) return;
    sending = true;
    auto.tick().catch((e) => console.error(e.message)).finally(() => { sending = false; });
  };
  const referralState = (playerId) => {
    const { code, ...view } = referrals.view(playerId);
    const name = bot?.status().username;
    const link = name ? `https://t.me/${name}?start=ref_${code}` : null;
    const gift = view.on ? ` We each get ${usd(view.stars)} after your first game.` : '';
    const text = `Play chess with me at Chessbuck.${gift}`;
    return { ...view, link, share: link && `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` };
  };
  const friendLink = (code) => {
    const name = bot?.status().username;
    return name ? `https://t.me/${name}?start=game_${code}` : publicUrl ? `${publicUrl}?game=${code}` : null;
  };
  // The creator's own link, with a ready Telegram share link for it.
  const inviteState = (invite) => {
    if (!invite) return null;
    const link = friendLink(invite.code);
    const text = `Play me at Chessbuck: ${usd(invite.stars)} a move.`;
    return { code: invite.code, tc: invite.tc, stars: invite.stars, expires: invite.expires, link,
      share: link && `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`, waiting: !!invite.guest };
  };
  const evaluate = createEvaluator();
  const arena = new Arena(store, send, { evaluate, cutPercent: cut, minCut, cashFee, step, isOnline: (id) => sockets.has(id), ...(now && { now }),
    bonus: (id, added, room) => promos.redeem(who(id), added, room),
    daily: (id, at) => daily.state(id, at),
    crown: (id) => top.crown(id, clock()),
    onSettled: (g) => { tours.settled(g); return referrals.settled(g); },
    onTopup: (id, added) => referrals.toppedUp(id, added),
    eloDue: (id) => eloTest && elotest.due(id),
    prize: (id) => top.lastPrize(id, clock()),
    onFriendWaiting: (id, name) => {
      const tg = store.telegramId(id);
      send(id, { type: 'friend_waiting', name });
      if (bot && tg) bot.friendWaiting(tg, name);
    },
    onLobby: () => {
      for (const id of sockets.keys()) send(id, { type: 'lobby', games: arena.lobby(id) });
    },
    // The receipt goes to the player who cashed out, and nobody else. The cash out stands even if it fails.
    onCashout: (id, entry) => {
      const tg = store.telegramId(id);
      if (!bot || !tg) return;
      bot.receipt(tg, { ...entry, name: store.player(id).name }).then((sent) => send(id, { type: 'receipt', sent, ref: entry.ref }));
    } });
  const access = ownerAccess({ publicUrl, now: now ?? Date.now });
  // Shared command handler for the private bot and the browser console.
  async function dashboardCommand(input) {
    const [raw, ...parts] = input.trim().split(/\s+/);
    const command = raw.toLowerCase();
    const text = parts.join(' ');
    if (command === '/help') return 'Commands: /stats, /promo, /gift, /announce, /send, /daily, /welcome, /referral, /prizes, /tournament, /auto, /invite. Use /help in the player bot for examples.';
    if (command === '/stats' || command === '/owner') return JSON.stringify(store.ownerStats());
    if (command === '/promo') return promoCommand(promos, parts, promoLink);
    if (command === '/welcome') return welcomeCommand(ownerNow(), parts[0]?.toLowerCase());
    if (!['/gift', '/announce', '/send', '/daily', '/referral', '/prizes', '/tournament', '/auto', '/invite'].includes(command)) return 'Unknown command. Use /help.';
    if ((command === '/daily' || command === '/gift') && !giftsOn) return GIFTS_OFF;
    return command === '/daily' ? daily.command(text) : command === '/prizes' ? top.command(text)
      : command === '/referral' ? referrals.command(text) : command === '/auto' ? auto.command(text)
      : command === '/tournament' ? (tournaments ? tours.command(text) : 'Tournaments are switched off.') : messages(command, text);
  }
  const ownerToken = unquote(process.env.OWNER_BOT_TOKEN);
  const privateOwnerId = /^\d+$/.test(unquote(ownerId)) ? unquote(ownerId) : '';
  const adminBot = ownerToken && ownerToken !== botToken && privateOwnerId
    ? privateOwnerBot({ token: ownerToken, ownerId: () => privateOwnerId, issue: access.issue, data: ownerData, command: dashboardCommand, ...(telegramFetch && { fetch: telegramFetch }) })
    : null;
  if (ownerToken && ownerToken === botToken) console.error('OWNER_BOT_TOKEN must differ from BOT_TOKEN.');
  if (ownerToken && !privateOwnerId) console.error('Set numeric OWNER_ID to enable the private owner bot.');

  // The bot greets players and explains the rules. The only payment is the owner's temporary test.
  const bot = botToken
    ? createBot({
        botToken, publicUrl, cut, minCut, cashFee, step: Number(starStep), mayPlay,
        onSeen: claimOwner,
        onMute: (tgId, on) => drops.mute(tgId, on),
        payTest: (io) => payTest({ ...io, store, isOwner }), // paytest
        onButton: async (tgId, data) => (isOwner(tgId) ? messages.press(data) : undefined),
        onReferral: (tgId, code) => referrals.arrived(tgId, referrals.owner(code)),
        onFriend: (tgId, code) => {
          const [host, invite] = arena.findInvite(code);
          if (invite) referrals.arrived(tgId, host); // a new player through a friend game counts as invited
          if (!invite) return { text: 'That game link is no longer open.' };
          if (store.idByTelegram(tgId) === host) return { text: 'This is your own game link. Send it to a friend.' };
          const p = store.player(host);
          return { open: true, text: `${p.name} (Elo ${p.rating}) invites you: ${TIME_CONTROLS[invite.tc].label}, ${usd(invite.stars)} a move.` };
        },
        onWelcome: welcomeCommand,
        onMessageCommand: (tgId, command, text) => (!isOwner(tgId) ? null : ['/owner', '/help'].includes(command)
          ? 'Chessbuck owner commands\n\n/promo — create or list promo codes\n/gift — create a gift check\n/announce — write a message\n/send — preview messages to send\n/daily — daily gifts\n/welcome — welcome checks\n/referral — invite rewards\n/prizes — weekly prizes\n/tournament — tournaments\n/auto — automatic messages\n/invite — preview an invitation'
          : (command === '/daily' || command === '/gift') && !giftsOn ? GIFTS_OFF : command === '/daily' ? daily.command(text) : command === '/prizes' ? top.command(text) : command === '/referral' ? referrals.command(text) : command === '/auto' ? auto.command(text) : command === '/tournament' ? (tournaments ? tours.command(text) : 'Tournaments are switched off.') : messages(command, text)),
        onChat: (tgId) => drops.remember(tgId),
        onGift: (tgId, code) => {
          if (!giftsOn) return { text: GIFTS_OFF };
          const check = drops.byCode(code);
          if (!check) return { text: 'That check does not exist.' };
          if (isOwner(tgId)) return { text: 'This is your own check. Forward it to your players.' };
          if (drops.taken(check.id, tgId)) return { text: 'You already have this check.' };
          if (!drops.open(check)) return { text: 'This check is over.' };
          return { open: true, stars: check.stars, text: `A gift check for ${usd(check.stars)}.` };
        },
        onPromo: (tgId, args) => (isOwner(tgId) ? promoCommand(promos, args, promoLink) : null),
        // A promo link: t.me/<bot>?start=promo_CODE. The code is kept for their next top up.
        onCode: (from, code) => (mayPlay(from.id) ? { code: cleanCode(code), ...tryCode(String(from.id), code) } : null),
        onStart: (from) => sendCheck(from.id, cleanName(from.first_name) || 'Player'), ...(telegramFetch && { fetch: telegramFetch }),
        // The same hidden command in the bot chat.
        onSecret: (tgId) => {
          const id = store.idByTelegram(tgId);
          if (!id || !mayUseUnlimited(tgId)) return;
          store.setUnlimited(id, !store.player(id).unlimited);
          arena.pushProfile(id);
        },
      })
    : null;
  const ownerTests = ownerTest({ store, bot }); // ownertest

  const wss = new WebSocketServer({
    server: http,
    path: '/ws',
    maxPayload: 8 * 1024,
    // Browsers must connect from the same host that served the page.
    verifyClient: ({ origin, req }) => {
      if (!origin) return true;
      try {
        return new URL(origin).hostname === new URL(`http://${req.headers.host}`).hostname;
      } catch {
        return false;
      }
    },
  });

  const created = new Map(); // address -> times of new guest accounts in the last hour
  const mayCreate = (ip) => {
    if (/^(::1|127\.|::ffff:127\.)/.test(ip)) return true; // your own machine
    const recent = (created.get(ip) ?? []).filter((t) => t > Date.now() - 3_600_000);
    if (recent.length >= Number(newPerHour)) return false;
    created.set(ip, [...recent, Date.now()]);
    return true;
  };

  const unsigned = new Set(); // connected but not signed in yet
  const open = new Map(); // address -> open connections

  wss.on('connection', (ws, req) => {
    // Behind our own proxy the last forwarded address is the one the proxy saw.
    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress || '';
    ws.on('error', () => {});
    const local = /^(::1|127\.|::ffff:127\.)/.test(ip);
    if (unsigned.size >= MAX_UNSIGNED || (!local && open.get(ip) >= MAX_PER_ADDRESS)) return ws.close(1013, 'busy');
    unsigned.add(ws);
    open.set(ip, (open.get(ip) ?? 0) + 1);
    const hello = setTimeout(() => unsigned.has(ws) && ws.terminate(), HELLO_MS);
    ws.on('close', () => {
      clearTimeout(hello);
      unsigned.delete(ws);
      if (open.get(ip) > 1) open.set(ip, open.get(ip) - 1);
      else open.delete(ip);
    });
    let playerId = null;
    let ownerSocket = false; // the owner's own comings and goings are not logged
    let tgId = null;
    let budget = 40;
    const refill = setInterval(() => (budget = Math.min(40, budget + 10)), 1000);
    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    ws.on('message', (raw) => {
      if (--budget < 0) return ws.close(1008, 'rate limit');
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      try {
        if (m.type === 'hello') {
          if (playerId) return;
          let auth;
          if (isPrivate && !botToken) {
            send_(ws, { type: 'error', code: 'private' }); // nobody can be told apart without a bot
            return ws.close(1008, 'private');
          }
          if (botToken && (m.initData || isPrivate)) {
            // Telegram sessions and private games require a signed Telegram identity.
            const user = typeof m.initData === 'string' && m.initData ? verifyInitData(m.initData, botToken) : null;
            if (!user) {
              // A good signature that is merely old, or one made with another bot's token.
              if (m.initData) signIn = typeof m.initData === 'string' && verifyInitData(m.initData, botToken, 0) ? 'expired' : 'wrong_bot';
              const code = !m.initData ? 'telegram_only' : signIn === 'expired' ? 'session_expired' : 'sign_in_failed';
              send_(ws, { type: 'error', code });
              return ws.close(1008, code);
            }
            signIn = 'ok';
            claimOwner(user);
            if (!mayPlay(user.id)) {
              send_(ws, { type: 'error', code: 'private', telegramId: user.id });
              return ws.close(1008, 'private');
            }
            auth = store.byTelegram(user.id, cleanName(user.first_name) || 'Player');
            // Without a picture from the app, ask the bot for it.
            avatars.delete(auth.player.id);
            store.setPhoto(auth.player.id, user.photo_url || `/avatar/${auth.player.id}`);
            auth.player = store.player(auth.player.id);
            tgId = user.id;
          } else {
            if (!store.knowsToken(m.token) && !mayCreate(ip)) {
              send_(ws, { type: 'error', code: 'too_many_accounts' });
              return ws.close(1008, 'too many accounts');
            }
            // Public browser players receive their own guest identity. They cannot claim Telegram privileges.
            auth = store.byToken(m.token, cleanName(m.name) || `Guest${Math.floor(1000 + Math.random() * 9000)}`);
          }
          playerId = auth.player.id;
          const old = sockets.get(playerId);
          if (old && old !== ws) {
            arena.leaveQueue(playerId);
            old.send(JSON.stringify({ type: 'replaced' }));
            old.close(4000, 'replaced');
          }
          sockets.set(playerId, ws);
          if (!old && !isOwner(tgId)) store.logEvent(playerId, 'came', (now ?? Date.now)());
          ownerSocket = isOwner(tgId);
          unsigned.delete(ws);
          send(playerId, { type: 'welcome', player: arena.profile(playerId), token: auth.token, cut, minCut, step, owner: isOwner(tgId), telegramId: tgId, check: tgId == null ? null : welcomeCheck(tgId), promo: promos.waiting(who(playerId)), gift: !giftsOn || tgId == null || isOwner(tgId) ? null : drops.waiting(tgId), giftsOn, invite: inviteState(arena.invite(playerId)) });
          if (tgId != null) sendCheck(tgId, auth.player.name).catch((e) => console.error(e.message));
          send(playerId, { type: 'lobby', games: arena.lobby(playerId) });
          const g = arena.activeGame(playerId);
          if (g) send(playerId, { type: 'game', ...arena.snapshot(g, playerId) });
          if (m.lastGame && m.lastGame !== g?.id) arena.finished(playerId, m.lastGame);
          arena.presence(playerId, true);
          return;
        }
        if (!playerId || sockets.get(playerId) !== ws) return;
        if (!tournaments && String(m.type).startsWith('tour')) return;
        // Online play needs the 18+ confirmation on record.
        if (['queue', 'open', 'take', 'invite_new', 'invite_accept', 'rematch', 'rematch_accept', 'tour_join'].includes(m.type) && !store.player(playerId).adult) return send(playerId, { type: 'error', code: 'not_confirmed' });
        if (String(m.type).startsWith('test_')) { if (isOwner(tgId)) ownerTests(m, tgId).then((out) => out && send(playerId, out)).catch((e) => console.error(e.message)); return; } // ownertest
        switch (m.type) {
          case 'queue': return arena.join(playerId, m.tc);
          case 'open': return arena.open(playerId, m.tc, m.stars);
          case 'take': return arena.take(playerId, m.id);
          case 'cancel': arena.leaveQueue(playerId); return send(playerId, { type: 'cancelled' });
          case 'move': return arena.move(playerId, m);
          case 'resign': return arena.resign(playerId, m.gameId);
          case 'draw': return arena.draw(playerId, m.gameId, m.accept === true);
          case 'consent':
            if (m.adult === true) store.consent(playerId, (now ?? Date.now)());
            return arena.pushProfile(playerId);
          case 'unlimited':
            if (mayUseUnlimited(tgId)) store.setUnlimited(playerId, m.on === true);
            return arena.pushProfile(playerId);
          case 'owner':
            if (isOwner(tgId)) send(playerId, ownerData());
            return;
          case 'topup': return arena.topup(playerId, m.amount);
          case 'cashout': return arena.cashout(playerId, m.amount, m.way);
          case 'welcome_switch':
            if (!giftsOn || !isOwner(tgId)) return;
            store.setWelcome(m.on === true);
            return send(playerId, ownerData());
          case 'promo_new': {
            if (!isOwner(tgId)) return;
            const error = promos.create({ code: m.code, bonus: m.bonus, min: m.min, uses: m.uses, ends: typeof m.ends === 'string' ? m.ends : '', firstOnly: m.firstOnly === true, requireTopup: m.requireTopup !== false });
            if (error) return send(playerId, { type: 'promo_error', error });
            const promo = promos.get(cleanCode(m.code));
            copyToOwner({ kind: 'promo', text: `🏷 Code ${promo.code}: ${describe(promo)}.`, query: `promo=${promo.code}` })?.catch((e) => console.error(e.message));
            return send(playerId, { ...ownerData(), made: cleanCode(m.code) });
          }
          case 'promo_switch':
            if (!isOwner(tgId)) return;
            promos.setActive(m.code, m.on === true);
            return send(playerId, ownerData());
          // The owner's page: make a check, share its link, and post it if asked.
          case 'gift_new': {
            if (!giftsOn || !isOwner(tgId)) return;
            const wanted = { stars: m.stars, people: m.people, hours: m.hours, posted: m.post === true };
            if (!validCheck(wanted)) return send(playerId, { type: 'promo_error', error: 'Use up to $100, 100,000 players and 720 hours.' });
            const check = drops.create(wanted);
            shareCheck(check);
            if (wanted.posted) sendOut({ kind: 'gift', gift: check, text: giftText(check), button: 'Activate', query: `gift=${check.code}` });
            return send(playerId, { ...ownerData(), madeCheck: check.id });
          }
          case 'gift_off':
            if (!isOwner(tgId)) return;
            drops.stopOne(Number(m.id) || 0);
            return send(playerId, ownerData());
          // A prepared message lets Telegram show the owner their list of chats, picture and all.
          case 'gift_share': {
            if (!giftsOn || !isOwner(tgId) || !bot) return;
            const check = drops.byId(m.id);
            if (!check || !drops.open(check)) return send(playerId, { type: 'promo_error', error: 'That check is closed.' });
            (async () => {
              const link = `https://t.me/${bot.status().username}?start=gift_${check.code}`;
              const file = check.file ?? (await shareCheck(check));
              const prepared = file ? await bot.prepare(ownerNow(), check, file, `${giftText(check)}\n\n${link}`, link) : null;
              send(playerId, { type: 'gift_share', prepared, url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(giftText(check))}` });
            })().catch((e) => console.error(e.message));
            return;
          }
          case 'daily': {
            // One a day for each account; the server decides when it is due.
            const result = daily.claim(playerId, (now ?? Date.now)());
            arena.pushProfile(playerId);
            return send(playerId, { type: 'daily', ...result });
          }
          case 'daily_set':
            if (!isOwner(tgId)) return;
            daily.set({ on: m.on, amounts: m.amounts });
            return send(playerId, ownerData());
          case 'rematch': return arena.rematch(playerId, m.gameId);
          case 'rematch_accept': return arena.rematchAccept(playerId, m.gameId);
          case 'rematch_decline': return arena.rematchDecline(playerId, m.gameId);
          case 'invite_new': {
            const invite = arena.createInvite(playerId, m.tc, m.stars);
            if (invite?.code) send(playerId, { type: 'invited', invite: inviteState(invite) });
            return;
          }
          case 'invite_cancel':
            arena.cancelInvite(playerId);
            return send(playerId, { type: 'invited', invite: null });
          case 'invite_view': return arena.inviteView(playerId, m.code);
          case 'invite_accept': return arena.accept(playerId, m.code);
          case 'referral': return send(playerId, { type: 'referral', ...referralState(playerId) });
          case 'referral_set':
            if (!isOwner(tgId)) return;
            referrals.set({ on: m.on, stars: m.stars, percentOn: m.percentOn });
            return send(playerId, ownerData());
          // The Elo tester: free, so no adult consent or stars are involved.
          // ELO_TEST=off switches it off: the client hides it when told so.
          case 'elo': return eloTest ? elotest.push(playerId) : send(playerId, { type: 'elo', off: true, offer: false, test: null, result: null });
          case 'elo_start': return eloTest && void elotest.start(playerId).then((error) => error && arena.error(playerId, error));
          case 'elo_move': return void elotest.move(playerId, m).then((error) => error && arena.error(playerId, error));
          case 'elo_skip': return eloTest && elotest.skip(playerId);
          case 'tour': return send(playerId, tourState(playerId));
          case 'tour_join': {
            const error = tours.join(playerId);
            return error && arena.error(playerId, error);
          }
          case 'tour_leave': return tours.leave(playerId);
          case 'tour_new': {
            if (!isOwner(tgId)) return;
            const made = tours.create({ inMinutes: m.inMinutes, minutes: m.minutes, tc: m.tc, ...(m.prizes && { prizes: m.prizes }) });
            if (made.error) return send(playerId, { type: 'promo_error', error: made.error });
            return send(playerId, ownerData());
          }
          case 'tour_cancel':
            if (!isOwner(tgId)) return;
            tours.cancel();
            return send(playerId, ownerData());
          // The ready messages, on the owner's page.
          case 'auto_set': {
            if (!isOwner(tgId)) return;
            const problem = auto.set({ zone: m.zone, dailyHour: m.dailyHour, daily: m.daily, wins: m.wins, tour: m.tour });
            if (problem) send(playerId, { type: 'promo_error', error: problem });
            return send(playerId, ownerData());
          }
          case 'post_list':
            if (isOwner(tgId)) send(playerId, { type: 'posts', players: reach().length, items: posts().map(({ kind, title, text, button }) => ({ kind, title, text, button })) });
            return;
          case 'post_send':
            if (!isOwner(tgId) || !bot || typeof m.kind !== 'string') return;
            return void messages.sendReady(m.kind, m.linkOnly === true).then((answer) => answer && bot.say(ownerNow(), answer)).catch((e) => console.error(e.message));
          case 'top': return send(playerId, { type: 'top', ...top.view(playerId, clock()) });
          case 'top_set':
            if (!isOwner(tgId)) return;
            top.set({ on: m.on, prizes: m.prizes });
            return send(playerId, ownerData());
          case 'gift': {
            if (!giftsOn) return;
            if (tgId == null || isOwner(tgId) || typeof m.code !== 'string') return;
            const result = drops.claim(m.code, tgId, playerId);
            if (!result.error) arena.pushProfile(playerId);
            return send(playerId, { type: 'gift', ...result });
          }
          case 'promo': {
            const result = tryCode(who(playerId), m.code);
            const reward = result.error ? null : claimInstantPromo(playerId);
            send(playerId, { type: 'promo', ...result });
            if (reward) { send(playerId, { type: 'bonus', ...reward }); arena.pushProfile(playerId); }
            return;
          }
          // Only ever the signed-in account's own check: nothing in the message says which.
          case 'claim':
            if (!giftsOn) return;
            if (tgId == null || !store.claimCheck(tgId, playerId, (now ?? Date.now)())) return;
            arena.pushProfile(playerId);
            return send(playerId, { type: 'claimed', check: store.check(tgId) });
          case 'name':
            if (cleanName(m.name)) store.rename(playerId, cleanName(m.name));
            return arena.pushProfile(playerId);
        }
      } catch (e) {
        console.error(e);
        send(playerId, { type: 'error', code: 'server' });
      }
    });
    ws.on('close', () => {
      clearInterval(refill);
      if (playerId && sockets.get(playerId) === ws) {
        sockets.delete(playerId);
        arena.leaveQueue(playerId);
        if (closing) return; // the server stopping is not the player leaving
        if (!ownerSocket) store.logEvent(playerId, arena.byPlayer.has(playerId) ? 'left_game' : 'left', (now ?? Date.now)());
        arena.presence(playerId, false);
      }
    });
  });

  let closing = false;
  const tick = setInterval(() => {
    arena.tick();
    try {
      if (tournaments) tours.tick();
    } catch (e) {
      console.error(e.message);
    }
  }, 200);
  const sender = setInterval(autoRound, 30_000);
  const weekly = setInterval(() => {
    try {
      if (top.payDue(clock())) for (const id of sockets.keys()) arena.pushProfile(id);
    } catch (e) {
      console.error(e.message);
    }
  }, 60_000);
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive = false; ws.ping(); }
    }
  }, 10_000);

  const close = () =>
    new Promise((done) => {
      closing = true;
      bot?.stop();
      adminBot?.stop();
      evaluate.close();
      elotest.close();
      clearInterval(tick);
      clearInterval(weekly);
      clearInterval(sender);
      clearInterval(beat);
      arena.heartbeat();
      for (const ws of wss.clients) ws.terminate();
      wss.close(() => http.close(() => { store.close(); done(); }));
      http.closeAllConnections();
    });

  return new Promise((ready, fail) => {
    wss.on('error', fail);
    http.listen(port, host, () => { bot?.start(); adminBot?.start(); ready({ port: http.address().port, arena, store, close }); });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 8787;
  const host = process.env.HOST || '127.0.0.1';
  startServer({ port, host }).then(
    ({ close }) => {
      console.log(`Chessbuck is running at http://localhost:${port}  (Ctrl+C to stop)`);
      // Stop cleanly when the container is stopped or redeployed.
      for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => close().then(() => process.exit(0)));
    },
    (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Is Chessbuck already running?` : e);
      process.exit(1);
    },
  );
}
