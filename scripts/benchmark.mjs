// Local, reproducible self-play benchmark. Does not use accounts or balances.
import { Chess } from 'chess.js';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, appendFileSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const viewOnly = process.argv.includes('--view');
const compare = process.argv.includes('--compare');
const count = Math.min(10000, Math.max(1, Number(process.argv[2]) || 1000));
const cap = 100;
const bin = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));
const root = new URL('../data/benchmark/', import.meta.url);
mkdirSync(root, { recursive: true });
const out = new URL(compare ? 'full-vs-lite.jsonl' : 'games.jsonl', root);
if (!viewOnly && existsSync(out) && readFileSync(out).length) {
  throw new Error('Existing results found. Use --view, or move data/benchmark/games.jsonl before a new run.');
}
if (!viewOnly) writeFileSync(out, '');
function engine(skill, full = false) {
  const executable = full ? fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-single.js', import.meta.url)) : bin;
  const child = spawn(process.execPath, [executable], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '', pending = null;
  child.stdout.on('data', chunk => {
    buffer += chunk;
    const lines = buffer.split('\n'); buffer = lines.pop();
    for (const line of lines) if (line.startsWith('bestmove ') && pending) {
      const job = pending; pending = null; clearTimeout(job.timer); job.resolve(line.split(/\s+/)[1]);
    }
  });
  const fail = () => { if (pending) { clearTimeout(pending.timer); pending.reject(new Error('Engine stopped')); pending = null; } };
  child.on('error', fail); child.on('exit', fail); child.stdin.on('error', fail);
  child.stdin.write(`uci\nsetoption name Skill Level value ${skill}\n`);
  return {
    move(fen) {
      return new Promise((resolve, reject) => {
        if (pending) return reject(new Error('Engine busy'));
        const timer = setTimeout(() => { pending = null; child.kill(); reject(new Error('Engine timeout')); }, 10000);
        pending = { resolve, reject, timer };
        child.stdin.write(`position fen ${fen}\ngo depth 1\n`);
      });
    },
    close() { child.kill(); },
  };
}
let state = { compare, total: count, completed: 0, current: 0, fen: new Chess().fen(), moves: [], results: [], status: 'Starting' };
const clients = new Set();
let lastEmit = 0;
const emit = (force = true) => {
  if (!force && Date.now() - lastEmit < 100) return;
  lastEmit = Date.now();
  const msg = 'data: ' + JSON.stringify({ ...state, results: undefined, result: state.results.at(-1) }) + '\n\n';
  for (const c of clients) c.write(msg);
};
const page = () => readFileSync(new URL('./benchmark.html', import.meta.url));
const server = createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    clients.add(res); res.write('data: ' + JSON.stringify(state) + '\n\n');
    req.on('close', () => clients.delete(res)); return;
  }
  const positionMatch = /^\/positions\/(\d+)$/.exec(req.url ?? '');
  if (positionMatch) {
    const row = readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).find(g => g.game === Number(positionMatch[1]));
    if (!row) return res.writeHead(404).end();
    const chess = new Chess(), positions = [chess.fen()];
    for (const m of row.moves) { chess.move(m); positions.push(chess.fen()); }
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(positions));
  }
  if (req.url === '/games.jsonl') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(readFileSync(out)); }
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page()); }
  res.writeHead(404).end();
});
let seed = 12731;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
async function run() {
  const strong = engine(compare ? 20 : 12, compare), weak = engine(compare ? 20 : 0);
  try {
    for (let n = 1; n <= count; n++) {
      const chess = new Chess(), moves = [];
      state.current = n; state.fen = chess.fen(); state.moves = []; state.status = 'Playing'; emit();
      // Varied legal openings, fixed seed. Alternate which engine plays White.
      const strongWhite = n % 2 === 1;
      const opening = 4 + Math.floor(rand() * 5);
      while (!chess.isGameOver() && moves.length < cap) {
        let uci;
        if (moves.length < opening) {
          const legal = chess.moves({ verbose: true });
          const m = legal[Math.floor(rand() * legal.length)];
          uci = m.from + m.to + (m.promotion ?? '');
        } else uci = await ((chess.turn() === 'w') === strongWhite ? strong : weak).move(chess.fen());
        let m;
        try { m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }); }
        catch { throw new Error('Invalid engine move in game ' + n); }
        moves.push({ from: m.from, to: m.to, promotion: m.promotion, san: m.san });
        state.fen = chess.fen(); state.moves = moves.map(m => m.san);
        emit(false);
      }
      const reason = chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : chess.isInsufficientMaterial() ? 'material' : chess.isThreefoldRepetition() ? 'repetition' : chess.isDrawByFiftyMoves() ? 'fifty-move' : 'ply cap';
      const winner = chess.isCheckmate() ? (chess.turn() === 'w' ? 'b' : 'w') : null;
      const result = { game: n, strongWhite, winner, reason, moves };
      appendFileSync(out, JSON.stringify(result) + '\n');
      state.results.push({ game: n, strongWhite, winner, reason, plies: moves.length });
      state.completed = n; emit();
    }
    state.status = 'Complete'; emit();
  } catch (e) { state.status = 'Error: ' + e.message; emit(); console.error(e.message); }
  finally { strong.close(); weak.close(); }
}
if (viewOnly) {
  const games = readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  const last = games.at(-1), chess = new Chess();
  for (const m of last?.moves ?? []) chess.move(m);
  state = { compare, total: games.length, completed: games.length, current: last?.game ?? 0, fen: chess.fen(),
    moves: last?.moves.map(m => m.san) ?? [], status: 'Complete',
    results: games.map(({ game, strongWhite, winner, reason, moves }) => ({ game, strongWhite, winner, reason, plies: moves.length })) };
}
server.listen(8790, '127.0.0.1', () => { console.log('Benchmark: http://127.0.0.1:8790'); if (!viewOnly) void run(); });
process.on('SIGINT', () => { server.close(); process.exit(0); });
