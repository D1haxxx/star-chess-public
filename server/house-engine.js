import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const bin = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));

// Run a bounded search. Only legal moves are returned to the game server.
export function houseMove(fen, rating) {
  return new Promise((resolve) => {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    const fallback = () => legal[Math.floor(Math.random() * legal.length)] ?? null;
    if (!legal.length) return resolve(null);
    const child = spawn(process.execPath, [bin], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buffer = '', done = false;
    const finish = (uci) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill();
      resolve(legal.find((m) => m.from + m.to + (m.promotion ?? '') === uci) ?? fallback());
    };
    const timer = setTimeout(() => finish(null), 3000);
    child.on('error', () => finish(null));
    child.on('exit', () => finish(null));
    child.stdin.on('error', () => finish(null));
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) if (line.startsWith('bestmove ')) finish(line.split(/\s+/)[1]);
    });
    const skill = Math.max(0, Math.min(20, Math.round((rating - 100) / 95)));
    child.stdin.write(`uci\nsetoption name Skill Level value ${skill}\nposition fen ${fen}\ngo movetime 350\n`);
  });
}
