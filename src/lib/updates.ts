import { registerSW } from 'virtual:pwa-register';

// Screens where you might be typing; never reload the app under you there.
const isEditing = () => /\/(new|edit|add)(\/|$)|\/expenses\/[^/]+$|\/import/.test(location.hash);

/**
 * Keeps both phones on the newest version without closing and reopening the app.
 * Home-screen apps only check for updates on a cold start, so we also check whenever
 * the app comes back on screen (and hourly while it's open).
 */
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || isEditing()) return;
      reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    setInterval(check, 60 * 60 * 1000);
  },
});
