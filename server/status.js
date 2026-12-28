// A small public page that says, in plain words, whether the Telegram side works. It never shows the token.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const BOT = {
  none: ['No bot token is set', 'Add BOT_TOKEN in Coolify under Environment Variables, then press Redeploy.'],
  starting: ['Connecting to Telegram', 'Reload this page in a few seconds.'],
  connected: ['Bot connected', ''],
  bad_token: ['The token is wrong', 'Telegram does not accept BOT_TOKEN. Copy it again from @BotFather into Coolify, with no spaces or quotes, then press Redeploy.'],
  conflict: ['Another program is using this bot', 'Something else is reading messages for this bot, such as an older copy of the game. Stop it, or make a new token in @BotFather and put that one in Coolify.'],
  unreachable: ['Can’t reach Telegram', 'The server could not connect to api.telegram.org. It keeps trying.'],
  error: ['Telegram refused a request', 'The server log in Coolify has the reason.'],
};

const SIGN_IN = {
  ok: 'The last sign in from Telegram worked.',
  wrong_bot: 'The last sign in from Telegram was refused: the game was opened from a different bot than the one whose token is in Coolify.',
  expired: 'The last sign in from Telegram was refused because it was old. Close the game and open it again from the bot.',
  none: 'Nobody has opened the game from Telegram since the server started.',
};

export function statusPage({ bot, gameUrl, signIn, isPrivate, ownerSet }) {
  const [title, help] = BOT[bot.state];
  const name = bot.username ? `@${bot.username}` : '';
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Crypto Chess status</title>
<style>body{margin:0;padding:24px;background:#3a1d0b;color:#ffe9c4;font:700 16px/1.45 system-ui,sans-serif}main{max-width:520px;margin:0 auto}h1{font-size:20px}section{background:#1d0c04;border-radius:14px;padding:14px 16px;margin:12px 0}b{font-size:20px;display:block;color:${bot.state === 'connected' ? '#8fd66b' : '#ffd75a'}}a{color:#ffd75a}</style>
<main><h1>Crypto Chess status</h1>
<section><b>${esc(title)}${bot.state === 'connected' ? ` as ${esc(name)}` : ''}</b>${esc(help)}${bot.state === 'connected' ? `<a href="https://t.me/${esc(bot.username)}">Open ${esc(name)} in Telegram</a> and press Play.` : ''}</section>
<section>${gameUrl.startsWith('https://') ? `The bot’s Play button opens <a href="${esc(gameUrl)}">${esc(gameUrl)}</a>.` : 'PUBLIC_URL is not an https address, so the bot has no Play button.'}</section>
<section>${esc(SIGN_IN[signIn])}</section>
<section>${!isPrivate ? 'The game is open to every Telegram user. Set PRIVATE to on in Coolify to limit it.' : ownerSet ? 'Private mode is on: only the owner and the IDs in ALLOWED_IDS can get in.' : 'Private mode is on but the owner is not known yet. Press Start in the bot from the owner account.'}</section></main>`;
}
