// One Stockfish process for the live win percentage. Only the percentage ever leaves the server.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fromScore, fromMaterial } from '../shared/odds.js';

const BIN = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));

export function createEvaluator({ depth = 12 } = {}) {
  let child = null;
  let job = null;
  const queue = [];
  let closed = false;

  const finish = (value) => {
    if (!job) return;
    clearTimeout(job.timer);
    job.resolve(value ?? fromMaterial(job.fen));
    job = null;
    next();
  };

  function start() {
    child = spawn(process.execPath, [BIN], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!job) continue;
        const m = line.match(/score (cp|mate) (-?\d+)(?!.*bound)/);
        if (m) job.score = { type: m[1], value: Number(m[2]) };
        if (line.startsWith('bestmove')) finish(fromScore(job.score, job.fen.split(' ')[1]));
      }
    });
    const lost = () => {
      child = null;
      finish(null);
    };
    child.on('error', lost);
    child.on('exit', lost);
    child.stdin.on('error', () => {});
    child.stdin.write('uci\n');
  }

  function next() {
    if (job || closed || !queue.length) return;
    job = queue.shift();
    if (!child) start();
    job.timer = setTimeout(() => {
      child?.kill();
    }, 8000);
    child.stdin.write(`ucinewgame\nposition fen ${job.fen}\ngo depth ${depth}\n`);
  }

  const evaluate = (fen) =>
    new Promise((resolve) => {
      queue.push({ fen, resolve });
      next();
    });
  evaluate.close = () => {
    closed = true;
    clearTimeout(job?.timer);
    child?.kill();
  };
  return evaluate;
}
