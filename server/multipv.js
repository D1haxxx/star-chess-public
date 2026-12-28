// A second Stockfish process, for the Elo tester, so tests never delay the live games' win percentage.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));

export class MultiPv {
  constructor({ depth = 10, lines = 8 } = {}) {
    Object.assign(this, { depth, lines, child: null, job: null, queue: [], closed: false });
  }

  // The best moves for the side to move, best first: [{uci, cp}]. Mate counts as 1000 centipawns.
  analyse(fen) {
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, resolve, reject, found: new Map() });
      this.next();
    });
  }

  finish(error) {
    const job = this.job;
    if (!job) return;
    clearTimeout(job.timer);
    this.job = null;
    const moves = [...job.found].sort((a, b) => a[0] - b[0]).map(([, m]) => m);
    if (error || !moves.length) job.reject(error ?? new Error('no moves from the engine'));
    else job.resolve(moves);
    this.next();
  }

  start() {
    const child = spawn(process.execPath, [BIN], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.child = child;
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const m = line.match(/ multipv (\d+) score (cp|mate) (-?\d+) (?!.*bound).* pv (\S+)/);
        if (m) this.job?.found.set(Number(m[1]), { uci: m[4], cp: m[2] === 'cp' ? Number(m[3]) : Number(m[3]) > 0 ? 1000 : -1000 });
        else if (line.startsWith('bestmove')) this.finish();
      }
    });
    const lost = () => {
      if (this.child !== child) return;
      this.child = null;
      this.finish(new Error('the engine stopped'));
    };
    child.on('error', lost);
    child.on('exit', lost);
    child.stdin.on('error', () => {});
    child.stdin.write(`uci\nsetoption name MultiPV value ${this.lines}\n`);
  }

  next() {
    if (this.job || this.closed || !this.queue.length) return;
    this.job = this.queue.shift();
    if (!this.child) this.start();
    this.job.timer = setTimeout(() => this.child?.kill(), 8000);
    this.child.stdin.write(`position fen ${this.job.fen}\ngo depth ${this.depth}\n`);
  }

  close() {
    this.closed = true;
    clearTimeout(this.job?.timer);
    this.child?.kill();
  }
}
