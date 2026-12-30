import { randomBytes } from 'node:crypto';

const token = () => randomBytes(32).toString('base64url');
const LIMIT = 4096;

// One-use links are issued only through the private owner bot. Sessions expire on restart.
export function ownerAccess({ publicUrl, now = Date.now }) {
  const links = new Map(), sessions = new Map();
  const origin = (() => { try { return new URL(publicUrl).origin; } catch { return ''; } })();
  const secure = origin.startsWith('https://');
  const prune = () => {
    for (const map of [links, sessions]) for (const [key, until] of map) if (until <= now()) map.delete(key);
  };
  const cookie = (value, age) => `owner_session=${value}; HttpOnly; SameSite=Strict; Path=/owner; Max-Age=${age}${secure ? '; Secure' : ''}`;
  function issue() {
    if (!origin || (!secure && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) return null;
    prune();
    const key = token();
    links.set(key, now() + 5 * 60_000);
    return `${origin}/owner#${key}`;
  }
  async function handle(req, res, path, data, command) {
    if (!path.startsWith('/owner/api/')) return false;
    const reply = (code, body, extra = {}) => {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
      res.end(JSON.stringify(body));
      return true;
    };
    prune();
    const key = /(?:^|;\s*)owner_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
    if (req.method === 'POST' && (!origin || req.headers.origin !== origin || !String(req.headers['content-type'] ?? '').startsWith('application/json'))) return reply(403, { error: 'Invalid origin.' });
    if (req.method === 'GET' && path === '/owner/api/data') {
      if (!sessions.has(key)) return reply(401, { error: 'Sign in using your owner bot.' });
      return reply(200, data());
    }
    if (req.method !== 'POST') return reply(405, { error: 'Method not allowed.' });
    let body;
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > LIMIT) return reply(413, { error: 'Request too large.' });
      }
      body = JSON.parse(raw);
    } catch { return reply(400, { error: 'Invalid request.' }); }
    if (path === '/owner/api/session') {
      if (typeof body.token !== 'string' || !links.has(body.token)) return reply(401, { error: 'Link expired. Request a new one.' });
      links.delete(body.token);
      const session = token();
      sessions.set(session, now() + 8 * 3600_000);
      return reply(200, { ok: true }, { 'set-cookie': cookie(session, 8 * 3600) });
    }
    if (!sessions.has(key)) return reply(401, { error: 'Sign in using your owner bot.' });
    if (path === '/owner/api/logout') {
      sessions.delete(key);
      return reply(200, { ok: true }, { 'set-cookie': cookie('', 0) });
    }
    if (path === '/owner/api/command') {
      if (typeof body.command !== 'string' || body.command.length > 1000) return reply(400, { error: 'Invalid command.' });
      try { return reply(200, { answer: await command(body.command) }); }
      catch { return reply(400, { error: 'Command could not be completed.' }); }
    }
    return reply(404, { error: 'Not found.' });
  }
  return { issue, handle };
}
