// Separate Telegram polling client. It never trusts a username for owner access.
export function privateOwnerBot({ token, ownerId, issue, data, command, fetch = globalThis.fetch, log = console }) {
  const stop = new AbortController();
  const call = async (method, body, timeout = 10000) => {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(timeout)]),
    });
    const result = await response.json();
    if (!result.ok) throw new Error('Telegram owner bot request failed');
    return result.result;
  };
  let offset = 0;
  async function run() {
    while (!stop.signal.aborted) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, 32000);
        for (const update of updates) {
          offset = update.update_id + 1;
          const m = update.message;
          if (!m || m.chat?.type !== 'private' || !ownerId() || String(m.from?.id) !== String(ownerId()) || String(m.chat.id) !== String(ownerId())) continue;
          const input = String(m.text ?? '').trim();
          if (!input.startsWith('/')) continue;
          const cmd = input.split(/[\s@]/)[0];
          let answer;
          if (cmd === '/dashboard' || cmd === '/start') {
            const link = issue();
            answer = link ? `Private owner dashboard\n${link}` : 'Set a secure PUBLIC_URL first.';
          }
          else if (cmd === '/owner' || cmd === '/stats') {
            const h = data().stats.house;
            answer = `House games: ${h.games}\nGains: ${h.gains / 10}\nLosses: ${h.losses / 10}\nNet: ${h.net / 10}\nOpen /dashboard for details.`;
          } else answer = await command(input);
          if (answer) await call('sendMessage', { chat_id: m.chat.id, text: typeof answer === 'string' ? answer : answer.text ?? 'Done.' });
        }
      } catch {
        if (stop.signal.aborted) break;
        log.error('Owner bot connection failed; retrying.');
        await new Promise((resolve) => { const timer = setTimeout(resolve, 5000); timer.unref(); });
      }
    }
  }
  return { start: () => { void run(); }, stop: () => stop.abort() };
}
