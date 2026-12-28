// WebSocket link to the arena. Reconnects with backoff; the server resends the current game.
export class Net {
  constructor({ onMessage, onStatus, hello }) {
    Object.assign(this, { onMessage, onStatus, hello });
    this.available = location.protocol.startsWith('http');
    this.online = false;
    this.delay = 500;
    addEventListener('online', () => this.connect());
    document.addEventListener('visibilitychange', () => document.hidden || this.connect());
  }

  connect() {
    if (!this.available || this.replaced || this.blocked || (this.ws && this.ws.readyState < 2)) return;
    clearTimeout(this.timer);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', ...this.hello() }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'welcome') {
        this.online = true;
        this.delay = 500;
      }
      if (msg.type === 'replaced') this.replaced = true;
      this.onMessage(msg);
      if (msg.type === 'welcome') this.onStatus();
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.online = false;
      this.onStatus();
      if (this.replaced || this.blocked) return;
      this.timer = setTimeout(() => this.connect(), this.delay);
      this.delay = Math.min(this.delay * 2, 5000);
    };
  }

  send(msg) {
    if (!this.online) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }
}
