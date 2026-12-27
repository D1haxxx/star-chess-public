// The Telegram bot: a Play button, the rules and the hidden command. It takes no payments of any kind.
import { terms, PLAY_MONEY } from '../shared/terms.js';

export function createBot({ botToken, publicUrl = '', onSecret = () => {}, cut, step, fetch = globalThis.fetch, log = console }) {
  const base = `https://api.telegram.org/bot${botToken}/`;
  const stopper = new AbortController();

  async function call(method, params, timeout = 8000) {
    const res = await fetch(base + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(timeout)]),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(`${method}: ${body.description ?? res.status}`);
    return body.result;
  }

  async function reply(chatId, text, extra = {}) {
    try {
      await call('sendMessage', { chat_id: chatId, text, ...extra });
    } catch (e) {
      log.error(e.message); // e.g. the user blocked the bot
    }
  }

  async function handle({ message: m }) {
    if (m?.chat?.type !== 'private') return;
    const command = m.text?.split(/[\s@]/)[0];
    if (command === '/unlimited') return onSecret(m.from?.id);
    if (command === '/terms') return reply(m.chat.id, `Star Chess rules\n\n${terms({ cut, step }).join('\n\n')}`);
    if (command === '/start') {
      const button = publicUrl.startsWith('https://') && { reply_markup: { inline_keyboard: [[{ text: 'Play', web_app: { url: publicUrl } }]] } };
      return reply(m.chat.id, `Star Chess. ${PLAY_MONEY} Send /terms for the rules.`, button || {});
    }
  }

  // Long polling: no public webhook is needed.
  async function poll() {
    let offset = 0;
    while (!stopper.signal.aborted) {
      try {
        for (const u of await call('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] }, 40_000)) {
          await handle(u);
          offset = u.update_id + 1; // only confirmed once it has been handled
        }
      } catch (e) {
        if (stopper.signal.aborted) return;
        log.error(`Telegram: ${e.message}`);
        await new Promise((r) => setTimeout(r, 3000).unref());
      }
    }
  }

  return { handle, start: () => void poll(), stop: () => stopper.abort() };
}
