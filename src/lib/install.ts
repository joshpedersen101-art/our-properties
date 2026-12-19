/**
 * Add-to-home-screen helpers.
 * Android/Chrome fires "beforeinstallprompt" once, often before React has drawn anything,
 * so we catch it here (imported first thing in main.tsx) and keep it for later.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  listeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  localStorage.setItem('installed', '1');
  listeners.forEach((fn) => fn());
});

export const canPromptInstall = () => !!deferred;
export const onInstallChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Shows Android's real install dialog. Returns true if the person installed. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === 'accepted';
}

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export const isIOSDevice = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** In-app browsers (Instagram, Facebook, Messenger, TikTok…) can't add to the home screen. */
export const isInAppBrowser = () => /FBAN|FBAV|Instagram|Messenger|Line\/|TikTok|Snapchat|GSA\//i.test(navigator.userAgent);
