// Verifies Telegram Mini App init data: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyInitData(initData, botToken, now = Date.now(), maxAgeSec = 86_400) {
  const params = new URLSearchParams(initData);
  const given = params.get('hash');
  if (!given || !/^[0-9a-f]{64}$/.test(given)) return null;
  params.delete('hash');
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(given, 'hex'))) return null;
  if (now / 1000 - Number(params.get('auth_date')) > maxAgeSec) return null;
  try {
    const user = JSON.parse(params.get('user'));
    return user?.id ? user : null;
  } catch {
    return null;
  }
}
