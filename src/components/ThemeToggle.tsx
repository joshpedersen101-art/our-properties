import { useTheme } from '../hooks/useTheme';

/** Round sun/moon button that flips between light and dark mode. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { isDark, setTheme } = useTheme();
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button className={`theme-toggle ${className}`} aria-label={label} title={label} onClick={() => setTheme(isDark ? 'light' : 'dark')}>
      <span aria-hidden>{isDark ? '☀️' : '🌙'}</span>
    </button>
  );
}
