// Telegram Mini App integration. Does nothing in a normal browser.
let app = null;

export function initTelegram(onBack) {
  // Telegram passes its data in the address, and keeps a copy for reloads.
  const inTelegram = location.hash.includes('tgWebAppData') || window.TelegramWebviewProxy || sessionStorage.getItem('__telegram__initParams')?.includes('tgWebAppData');
  if (!inTelegram) return Promise.resolve();
  return new Promise((done) => {
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = () => {
      app = window.Telegram?.WebApp;
      if (app) {
        app.ready();
        app.expand();
        app.disableVerticalSwipes?.();
        app.setHeaderColor?.('#121317');
        app.setBackgroundColor?.('#121317');
        document.documentElement.classList.add('tg');
        app.BackButton.onClick(onBack);
      }
      done();
    };
    s.onerror = done;
    document.head.append(s);
  });
}

// Opens Telegram's list of chats with the prepared message. Older apps get the link instead.
export function shareToChat(prepared, url) {
  if (prepared && app?.isVersionAtLeast?.('8.0') && app.shareMessage) return app.shareMessage(prepared);
  if (app?.openTelegramLink) return app.openTelegramLink(url);
  window.open(url, '_blank', 'noopener');
}
export const initData = () => app?.initData || undefined;
export const backButton = (show) => (show ? app?.BackButton.show() : app?.BackButton.hide());
export const haptic = (kind = 'light') => app?.HapticFeedback?.impactOccurred(kind);
