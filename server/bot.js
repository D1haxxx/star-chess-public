// The Telegram bot. It sets itself up from the token alone: Play button, commands, description.
// It takes no payments, apart from the owner's temporary test in paytest.js.
import { terms } from '../shared/terms.js';
import { readFileSync } from 'node:fs';
import { describe } from './promos.js';
import { usd } from '../shared/money.js';
import { caption, receiptPng, checkCaption, checkPng, giftPng } from './receipt.js';

const DESCRIPTION = 'Play chess with play dollars. They are not real money.';
const introImage = readFileSync(new URL('./banners/intro.png', import.meta.url));

export function createBot({ botToken, publicUrl = '', mayPlay = () => true, minCut = 0.5, cashFee = 5, onStart = async () => {}, onWelcome = () => null, onPromo = () => null, onCode = () => null, onMessageCommand = async () => null, onChat = () => {}, onGift = () => null, onFriend = () => null, onReferral = () => false, onSeen = () => {}, onSecret = () => {}, onButton = async () => null, onMute = () => {}, payTest = null, /* paytest */ cut, step, fetch = globalThis.fetch, log = console, retryMs = 5000 }) {
  const base = `https://api.telegram.org/bot${botToken}/`;
  const stopper = new AbortController();
  const hasGame = publicUrl.startsWith('https://');
  // What the status page shows. Never holds the token.
  const status = { state: 'starting', username: null, detail: null };
  const safe = (text) => String(text).replaceAll(botToken, '***');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms).unref());

  async function call(method, params = {}, timeout = 8000) {
    const form = params instanceof FormData;
    const res = await fetch(base + method, {
      method: 'POST',
      ...(form ? { body: params } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) }),
      signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(timeout)]),
    });
    const body = await res.json();
    if (!body.ok) throw Object.assign(new Error(`${method}: ${body.description ?? res.status}`), { code: body.error_code ?? res.status, retryAfter: body.parameters?.retry_after });
    return body.result;
  }

  // Which of the four things is wrong, in the words the status page uses.
  function note(e) {
    status.state = e.code === 401 || e.code === 404 ? 'bad_token' : e.code === 409 ? 'conflict' : e.code ? 'error' : 'unreachable';
    status.detail = safe(e.message);
    log.error(`Telegram: ${status.detail}`);
  }

  // An answer is text, or { text, buttons: [[label, data], ...] } with one button to a row.
  async function reply(chatId, answer, extra = {}) {
    const { text, buttons } = typeof answer === 'string' ? { text: answer } : answer;
    if (buttons?.length) extra = { ...extra, reply_markup: { inline_keyboard: buttons.map(([label, data]) => [{ text: label, callback_data: data }]) } };
    try {
      await call('sendMessage', { chat_id: chatId, text, ...extra });
    } catch (e) {
      log.error(safe(e.message)); // e.g. the user blocked the bot
    }
  }

  // A button under one of the owner's previews was pressed.
  async function press({ id, from, data, message }) {
    const quietly = (method, params) => call(method, params).catch((e) => log.error(safe(e.message)));
    await quietly('answerCallbackQuery', { callback_query_id: id }); // stops the button spinning
    if (message?.chat?.type !== 'private') return;
    const answer = await onButton(from?.id, String(data ?? ''));
    if (answer === undefined) return; // not the owner
    // Used buttons go away, so a second press cannot send everything twice.
    await quietly('editMessageReplyMarkup', { chat_id: message.chat.id, message_id: message.message_id, reply_markup: { inline_keyboard: [] } });
    if (answer) return reply(message.chat.id, answer);
  }

  const testing = payTest?.({ call, reply }); // paytest

  async function handle(update) {
    if (await testing?.update(update)) return; // paytest
    const { message: m, callback_query: pressed } = update;
    if (pressed) return press(pressed);
    if (m?.chat?.type !== 'private') return;
    onSeen(m.from);
    const command = m.text?.split(/[\s@]/)[0];
    if (command === '/owner' || command === '/help') {
      const answer = await onMessageCommand(m.from?.id, command, '');
      return reply(m.chat.id, answer || 'Use /start to play, /browser to open the website, or /terms for the rules.');
    }
    if (command === '/id') return reply(m.chat.id, `Your Telegram ID is ${m.from?.id}.`);
    if (command === '/browser') {
      if (!mayPlay(m.from?.id)) return reply(m.chat.id, `This game is private. Your Telegram ID is ${m.from?.id}.`);
      return reply(m.chat.id, hasGame ? `Open Chessbuck in your browser:\n${publicUrl}` : 'The browser address is not configured.');
    }
    if (command === '/welcome') {
      const answer = onWelcome(m.from?.id, m.text.trim().split(/\s+/)[1]?.toLowerCase());
      return answer ? reply(m.chat.id, answer) : undefined;
    }
    if (command === '/promo') {
      const answer = onPromo(m.from?.id, m.text.trim().split(/\s+/).slice(1));
      return answer ? reply(m.chat.id, answer) : undefined;
    }
    if (command === '/gift' || command === '/announce' || command === '/invite' || command === '/daily' || command === '/prizes' || command === '/referral' || command === '/send' || command === '/tournament' || command === '/auto') {
      const answer = await onMessageCommand(m.from?.id, command, m.text.slice(m.text.split(/\s/)[0].length).trim());
      return answer ? reply(m.chat.id, answer) : undefined;
    }
    if (command === '/stop') {
      onMute(m.from.id, true);
      return reply(m.chat.id, 'You will not get news or gift messages any more. Send /news to get them again.');
    }
    if (command === '/news') {
      onMute(m.from.id, false);
      return reply(m.chat.id, 'You will get news and gift messages again. Send /stop to turn them off.');
    }
    if (command === '/start') onChat(m.from.id);
    if (!mayPlay(m.from?.id)) return reply(m.chat.id, `This game is private. Your Telegram ID is ${m.from?.id}.`);
    if (command === '/unlimited') return onSecret(m.from?.id);
    if (command === '/terms') return reply(m.chat.id, `Chessbuck rules\n\n${terms({ cut, minCut, step, cashFee }).join('\n\n')}${hasGame ? `\n\nLicenses: ${new URL('/licenses', publicUrl).href}` : ''}`);
    if (command === '/start') {
      const gift = m.text.match(/^\/start(?:@\w+)? gift_([A-Za-z0-9_-]{8,24})$/)?.[1];
      const answer = gift && onGift(m.from?.id, gift);
      if (answer) {
        const open = new URL(hasGame ? publicUrl : 'https://invalid');
        open.searchParams.set('gift', gift);
        await reply(m.chat.id, answer.text, answer.open && hasGame ? { reply_markup: { inline_keyboard: [[{ text: `Get ${usd(answer.stars)} play money`, style: 'success', web_app: { url: open.href } }]] } } : {});
        return;
      }
      const friend = m.text.match(/^\/start(?:@\w+)? game_([a-f0-9]{16})$/)?.[1];
      const invite = friend && onFriend(m.from?.id, friend);
      if (invite) {
        const open = new URL(hasGame ? publicUrl : 'https://invalid');
        open.searchParams.set('game', friend);
        await reply(m.chat.id, invite.text, invite.open && hasGame ? { reply_markup: { inline_keyboard: [[{ text: 'See the game', style: 'success', web_app: { url: open.href } }]] } } : {});
        return;
      }
      // An invite link: noted, then the usual welcome.
      const ref = m.text.match(/^\/start(?:@\w+)? ref_([a-f0-9]{12})$/)?.[1];
      if (ref) onReferral(m.from?.id, ref);
      const code = m.text.match(/^\/start(?:@\w+)? promo_([A-Za-z0-9_-]{3,24})$/)?.[1];
      const used = code && onCode(m.from, code);
      if (used) {
        const open = new URL(hasGame ? publicUrl : 'https://invalid');
        open.searchParams.set('promo', used.code);
        const text = used.error ?? `Code ${used.code} applied: ${describe(used.promo)}. ${used.promo.requireTopup ? 'Top up in Chessbuck to get the bonus.' : 'Open Chessbuck to claim.'}`;
        await reply(m.chat.id, text, hasGame ? { reply_markup: { inline_keyboard: [[{ text: 'Play', style: 'success', web_app: { url: open.href } }]] } } : {});
        return onStart(m.from);
      }
      const caption = 'Welcome to Chessbuck! Play chess with play dollars. Send /terms for the rules.';
      try {
        const form = new FormData();
        form.set('chat_id', String(m.chat.id));
        form.set('caption', caption);
        form.set('photo', new Blob([introImage], { type: 'image/png' }), 'chessbuck-intro.png');
        if (hasGame) form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: 'Play', web_app: { url: publicUrl } }], [{ text: 'Open in browser', url: publicUrl }]] }));
        await call('sendPhoto', form, 20_000);
      } catch (e) {
        log.error(safe(e.message));
        await reply(m.chat.id, caption, hasGame ? { reply_markup: { inline_keyboard: [[{ text: 'Play', web_app: { url: publicUrl } }]] } } : {});
      }
      return onStart(m.from);
    }
  }

  // Everything BotFather would otherwise have to be told by hand.
  async function setUp() {
    status.username = (await call('getMe')).username;
    // A webhook left by an older app would stop this server from receiving messages.
    await call('deleteWebhook', {});
    const extras = [
      hasGame && ['setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url: publicUrl } } }],
      ['setMyCommands', { commands: [{ command: 'start', description: 'Play Chessbuck' }, { command: 'browser', description: 'Open Chessbuck in a browser' }, { command: 'terms', description: 'Read the rules' }, { command: 'stop', description: 'Stop news messages' }] }],
      ['setMyShortDescription', { short_description: DESCRIPTION }],
      ['setMyDescription', { description: `Chessbuck. ${DESCRIPTION}` }], // the text on an empty chat
    ];
    for (const [method, params] of extras.filter(Boolean)) {
      try {
        await call(method, params);
      } catch (e) {
        log.error(safe(e.message)); // not worth stopping the game for
      }
    }
  }

  // Long polling: no public webhook is needed.
  async function run() {
    let offset = 0;
    let ready = false;
    let wait = 0; // the first request returns at once, so the status is known quickly
    while (!stopper.signal.aborted) {
      try {
        if (!ready) {
          await setUp();
          ready = true;
        }
        const updates = await call('getUpdates', { offset, timeout: wait, allowed_updates: ['message', 'callback_query', 'pre_checkout_query' /* paytest */] }, 40_000);
        Object.assign(status, { state: 'connected', detail: null });
        wait = 30;
        for (const u of updates) {
          await handle(u);
          offset = u.update_id + 1; // only confirmed once it has been handled
        }
      } catch (e) {
        if (stopper.signal.aborted) return;
        note(e);
        wait = 0;
        // A webhook set again, or a changed token: go through the set up once more.
        if (e.code === 401 || e.code === 404 || /webhook/i.test(e.message)) ready = false;
        await pause(status.state === 'bad_token' ? retryMs * 6 : retryMs);
      }
    }
  }

  // Sends one player their cash out receipt. Resolves to whether it arrived.
  async function receipt(chatId, entry) {
    try {
      const form = new FormData();
      form.set('chat_id', String(chatId));
      form.set('caption', caption(entry));
      form.set('photo', new Blob([receiptPng(entry)], { type: 'image/png' }), `${entry.ref}.png`);
      await call('sendPhoto', form, 20_000);
      return true;
    } catch (e) {
      log.error(safe(e.message));
      try {
        await call('sendMessage', { chat_id: chatId, text: caption(entry) });
        return true;
      } catch (again) {
        log.error(safe(again.message));
        return false;
      }
    }
  }

  // A welcome check, with a button that opens the game and adds the stars. Resolves to whether it arrived.
  async function welcome(chatId, check) {
    try {
      const form = new FormData();
      form.set('chat_id', String(chatId));
      form.set('caption', checkCaption(check));
      form.set('photo', new Blob([checkPng(check)], { type: 'image/png' }), 'welcome-check.png');
      if (hasGame) {
        const url = new URL(publicUrl);
        url.searchParams.set('check', '1');
        form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: `Get ${usd(check.amount)} play money`, style: 'success', web_app: { url: url.href } }]] }));
      }
      await call('sendPhoto', form, 20_000);
      return true;
    } catch (e) {
      log.error(safe(e.message));
      return false;
    }
  }

  // The owner's copy of a gift check: the picture, its link, and a button that survives forwarding.
  async function gift(chatId, check, text) {
    if (!status.username) return reply(chatId, 'The bot is not connected yet. Send /gift link again in a minute.');
    const link = `https://t.me/${status.username}?start=gift_${check.code}`;
    try {
      const form = new FormData();
      form.set('chat_id', String(chatId));
      form.set('caption', `${text}\n\n${link}`);
      form.set('photo', new Blob([giftPng(check)], { type: 'image/png' }), 'gift-check.png');
      form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: `Get ${usd(check.stars)} play money`, style: 'success', url: link }]] }));
      const message = await call('sendPhoto', form, 20_000);
      return message?.photo?.at(-1)?.file_id ?? null;
    } catch (e) {
      log.error(safe(e.message));
      await reply(chatId, `${text}\n\n${link}`);
      return null;
    }
  }

  // Readies the check so the owner can pick a chat for it inside Telegram. Null if Telegram refuses.
  async function prepare(userId, check, file, caption, link) {
    try {
      const { id } = await call('savePreparedInlineMessage', {
        user_id: Number(userId),
        result: { type: 'photo', id: `gift${check.id}`, photo_file_id: file, caption, reply_markup: { inline_keyboard: [[{ text: `Get ${usd(check.stars)} play money`, style: 'success', url: link }]] } },
        allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true,
      });
      return id ?? null;
    } catch (e) {
      log.error(safe(e.message));
      return null;
    }
  }

  // Shows the owner a message as it would look, with buttons to decide what happens to it.
  async function preview(chatId, picture, text, buttons) {
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set('caption', text);
    form.set('photo', new Blob([picture.bytes], { type: picture.type }), picture.name);
    form.set('reply_markup', JSON.stringify({ inline_keyboard: buttons.map(([label, data]) => [{ text: label, callback_data: data }]) }));
    try {
      await call('sendPhoto', form, 20_000);
    } catch (e) {
      log.error(safe(e.message));
      await reply(chatId, { text: `${text}\n\n(The picture could not be sent: ${safe(e.message)})`, buttons });
    }
  }

  // One message with a banner and one button, to everyone who can be reached. Resolves to how many got it, and why the others did not.
  async function broadcast(chats, { picture, text, button, query, link }) {
    let file = null; // Telegram's id for the picture, once it has been uploaded
    const result = { sent: 0, total: chats.length, never: 0, blocked: 0, other: 0, error: null };
    for (const chatId of chats) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const form = new FormData();
        form.set('chat_id', String(chatId));
        form.set('caption', text);
        form.set('photo', file ?? new Blob([picture.bytes], { type: picture.type }), ...(file ? [] : [picture.name]));
        if (link) {
          form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: button, url: link }]] }));
        } else if (hasGame && query !== null) {
          const url = new URL(publicUrl);
          url.search = query;
          form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: button, style: 'success', web_app: { url: url.href } }]] }));
        }
        try {
          const message = await call('sendPhoto', form, 20_000);
          file ??= message?.photo?.at(-1)?.file_id ?? null;
          result.sent++;
          break;
        } catch (e) {
          if (stopper.signal.aborted) return result;
          if (e.code === 429 && !attempt) {
            await pause((e.retryAfter ?? 1) * 1000);
            continue;
          }
          if (/blocked|deactivated/i.test(e.message)) result.blocked++;
          else if (/initiate|chat not found/i.test(e.message)) result.never++;
          else {
            result.other++;
            result.error = safe(e.message);
            log.error(result.error);
          }
          break;
        }
      }
      await pause(50); // Telegram allows about thirty messages a second
    }
    return result;
  }

  // Tells a creator that their friend is ready, so they can come back.
  const friendWaiting = (chatId, name) => reply(chatId, `${name} is ready to play your game. Open Chessbuck to start it.`,
    hasGame ? { reply_markup: { inline_keyboard: [[{ text: 'Play now', style: 'success', web_app: { url: publicUrl } }]] } } : {});

  // The profile picture, for players whose app did not hand one over. Null when it is private.
  async function photo(userId) {
    try {
      const { photos } = await call('getUserProfilePhotos', { user_id: Number(userId), limit: 1 });
      const size = photos?.[0]?.[Math.min(1, photos[0].length - 1)];
      if (!size) return null;
      const { file_path } = await call('getFile', { file_id: size.file_id });
      const res = await fetch(`https://api.telegram.org/file/bot${botToken}/${file_path}`, { signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(8000)]) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    } catch (e) {
      log.error(safe(e.message));
      return null;
    }
  }

  return { pay: testing /* paytest */, handle, preview, friendWaiting, receipt, welcome, gift, prepare, broadcast, say: reply, photo, status: () => ({ ...status }), start: () => void run(), stop: () => stopper.abort() };
}
