import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Arena } from './arena.js';
import { Store } from './store.js';
import { verifyInitData } from './telegram.js';
import { createEvaluator } from './engine.js';
import { createBot } from './bot.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, 20) : '');

export function startServer({ port = 8787, host = '127.0.0.1', dbPath, botToken = process.env.BOT_TOKEN, now,
  unlimited = process.env.UNLIMITED,
  ownerId = process.env.OWNER_ID,
  newPerHour = process.env.NEW_ACCOUNTS_PER_HOUR || 20, trustProxy = process.env.TRUST_PROXY === '1', cutPercent = process.env.CUT_PERCENT || 5, starStep = process.env.STAR_STEP || 0.25,
  publicUrl = process.env.PUBLIC_URL, telegramFetch } = {}) {
  if (!dbPath) {
    const dir = process.env.DATA_DIR || join(root, 'data'); // on a host, point this at a persistent disk
    mkdirSync(dir, { recursive: true });
    dbPath = join(dir, 'star-chess.db');
  }
  const dist = join(root, 'dist');
  const http = createServer((req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return res.writeHead(400).end();
    }
    let file = normalize(join(dist, path === '/' ? 'index.html' : path));
    if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) {
      return res.writeHead(404).end('Not found. Run "npm run build" first.');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff' });
    createReadStream(file).pipe(res);
  });

  const store = new Store(dbPath);
  const sockets = new Map(); // playerId -> socket
  const send_ = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const send = (id, msg) => {
    const ws = sockets.get(id);
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  };
  // Who may use /unlimited: "off", "everyone", or Telegram user ids separated by commas.
  // Once a bot is connected the game is public, so only the owner gets it by default.
  unlimited ||= botToken ? ownerId || 'off' : 'everyone';
  const cut = Number(cutPercent);
  if (!(cut >= 0 && cut <= 100)) throw new Error('CUT_PERCENT must be a number from 0 to 100.');
  const step = Number(starStep) * 4;
  if (!Number.isInteger(step) || step < 1) throw new Error('STAR_STEP must be 0.25, 0.5, 0.75, 1 and so on.');
  const isOwner = (tgId) => !!ownerId && tgId != null && String(tgId) === String(ownerId).trim();
  const owners = unlimited.split(',').map((s) => s.trim());
  const mayUseUnlimited = (tgId) => unlimited === 'everyone' || (tgId != null && owners.includes(String(tgId)));
  if (unlimited === 'off') store.clearUnlimited();
  const evaluate = createEvaluator();
  const arena = new Arena(store, send, { evaluate, cutPercent: cut, step, isOnline: (id) => sockets.has(id), ...(now && { now }) });
  // The bot only greets players and explains the rules. It handles no payments.
  const bot = botToken
    ? createBot({
        botToken, publicUrl, cut, step: Number(starStep), ...(telegramFetch && { fetch: telegramFetch }),
        // The same hidden command in the bot chat.
        onSecret: (tgId) => {
          const id = store.idByTelegram(tgId);
          if (!id || !mayUseUnlimited(tgId)) return;
          store.setUnlimited(id, !store.player(id).unlimited);
          arena.pushProfile(id);
        },
      })
    : null;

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

  wss.on('connection', (ws, req) => {
    // Behind our own proxy the last forwarded address is the one the proxy saw.
    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress || '';
    let playerId = null;
    let tgId = null;
    let budget = 40;
    const refill = setInterval(() => (budget = Math.min(40, budget + 10)), 1000);
    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    ws.on('error', () => {});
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
          if (m.initData && botToken) {
            const user = verifyInitData(String(m.initData), botToken);
            if (!user) return ws.close(1008, 'bad telegram data');
            auth = store.byTelegram(user.id, cleanName(user.first_name) || 'Player');
            store.setPhoto(auth.player.id, user.photo_url);
            auth.player = store.player(auth.player.id);
            tgId = user.id;
          } else {
            if (!store.knowsToken(m.token) && !mayCreate(ip)) {
              send_(ws, { type: 'error', code: 'too_many_accounts' });
              return ws.close(1008, 'too many accounts');
            }
            auth = store.byToken(m.token, cleanName(m.name) || `Guest${Math.floor(1000 + Math.random() * 9000)}`);
          }
          playerId = auth.player.id;
          const old = sockets.get(playerId);
          if (old && old !== ws) {
            old.send(JSON.stringify({ type: 'replaced' }));
            old.close(4000, 'replaced');
          }
          sockets.set(playerId, ws);
          send(playerId, { type: 'welcome', player: arena.profile(playerId), token: auth.token, cut, step, owner: isOwner(tgId), telegramId: tgId });
          const g = arena.activeGame(playerId);
          if (g) send(playerId, { type: 'game', ...arena.snapshot(g, playerId) });
          if (m.lastGame && m.lastGame !== g?.id) arena.finished(playerId, m.lastGame);
          arena.presence(playerId, true);
          return;
        }
        if (!playerId || sockets.get(playerId) !== ws) return;
        // Online play needs the 18+ confirmation on record.
        if (m.type === 'queue' && !store.player(playerId).adult) return send(playerId, { type: 'error', code: 'not_confirmed' });
        switch (m.type) {
          case 'queue': return arena.join(playerId, m.tc);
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
            if (isOwner(tgId)) send(playerId, { type: 'owner', stats: store.ownerStats() });
            return;
          case 'topup': return arena.topup(playerId, m.amount);
          case 'cashout': return arena.cashout(playerId, m.amount);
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
        if (!closing) arena.presence(playerId, false);
      }
    });
  });

  let closing = false;
  const tick = setInterval(() => arena.tick(), 200);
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
      evaluate.close();
      clearInterval(tick);
      clearInterval(beat);
      for (const ws of wss.clients) ws.terminate();
      wss.close(() => http.close(() => { store.close(); done(); }));
      http.closeAllConnections();
    });

  return new Promise((ready, fail) => {
    wss.on('error', fail);
    http.listen(port, host, () => { bot?.start(); ready({ port: http.address().port, arena, store, close }); });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 8787;
  const host = process.env.HOST || '127.0.0.1';
  startServer({ port, host }).then(
    () => console.log(`Star Chess is running at http://localhost:${port}  (Ctrl+C to stop)`),
    (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Is Star Chess already running?` : e);
      process.exit(1);
    },
  );
}
