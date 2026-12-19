import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';
const KEY = 'theme';
const media = () => matchMedia('(prefers-color-scheme: dark)');

function apply(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#14191c' : '#f4f6f5');
}

/** Light / dark mode. Follows the phone's setting until you pick one. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme) || 'system');
  useEffect(() => {
    apply(theme);
    if (theme !== 'system') return;
    const m = media();
    const fn = () => apply('system');
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [theme]);
  const setTheme = (t: Theme) => {
    localStorage.setItem(KEY, t);
    setThemeState(t);
  };
  const isDark = theme === 'dark' || (theme === 'system' && media().matches);
  return { theme, setTheme, isDark };
}

// Apply before React draws, so there is no white flash in dark mode.
apply((localStorage.getItem(KEY) as Theme) || 'system');
// Follow the phone switching light/dark (e.g. at sunset) on every screen, not just where the toggle shows.
media().addEventListener('change', () => {
  if (((localStorage.getItem(KEY) as Theme) || 'system') === 'system') apply('system');
});
