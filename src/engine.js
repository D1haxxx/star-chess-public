// Stockfish in a worker, for local games and review. Searches run one at a time.
export class Engine {
  constructor() {
    this.queue = [];
    this.job = null;
  }

  start() {
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish.js`);
    this.worker.onmessage = ({ data }) => {
      const line = String(data);
      const job = this.job;
      if (!job) return;
      const m = line.match(/ depth (\d+) .*score (cp|mate) (-?\d+)(?!.*bound).* pv (\S+)/);
      if (m) {
        job.info = { depth: Number(m[1]), type: m[2], value: Number(m[3]), best: m[4] };
        job.progress?.(job.info);
      }
      if (line.startsWith('bestmove')) {
        this.job = null;
        job.done(job.info ?? null);
        this.run();
      }
    };
    this.worker.onerror = () => {
      this.job?.done(null);
      for (const job of this.queue) job.done(null);
      this.queue = [];
      this.job = this.worker = null;
    };
    this.worker.postMessage('uci');
  }

  run() {
    if (this.job || !this.queue.length) return;
    this.job = this.queue.shift();
    const elo = this.job.elo;
    this.worker.postMessage(`setoption name UCI_LimitStrength value ${elo >= 1400 ? 'true' : 'false'}`);
    if (elo >= 1400) this.worker.postMessage(`setoption name UCI_Elo value ${elo}`);
    this.worker.postMessage(`position fen ${this.job.fen}`);
    this.worker.postMessage(`go depth ${this.job.depth}`);
  }

  // `replace` drops whatever is waiting, for analysis that follows the board.
  search(fen, { depth = 12, progress, replace = false, elo = null } = {}) {
    return new Promise((done) => {
      if (!this.worker) this.start();
      if (replace) {
        for (const job of this.queue) job.done(null);
        this.queue = [];
        if (this.job) this.worker.postMessage('stop');
      }
      this.queue.push({ fen, depth, progress, done, elo });
      this.run();
    });
  }
}
