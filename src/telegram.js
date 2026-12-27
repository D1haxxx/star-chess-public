// Telegram Mini App integration. Does nothing in a normal browser.
let app = null;

export function initTelegram(onBack) {
  if (!location.hash.includes('tgWebAppData')) return Promise.resolve();
  return new Promise((done) => {
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = () => {
      app = window.Telegram?.WebApp;
      if (app) {
        app.ready();
        app.expand();
        app.disableVerticalSwipes?.();
        app.setHeaderColor?.('#17181b');
        app.setBackgroundColor?.('#17181b');
        app.BackButton.onClick(onBack);
      }
      done();
    };
    s.onerror = done;
    document.head.append(s);
  });
}

export const initData = () => app?.initData || undefined;
export const backButton = (show) => (show ? app?.BackButton.show() : app?.BackButton.hide());
export const haptic = (kind = 'light') => app?.HapticFeedback?.impactOccurred(kind);
