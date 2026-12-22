// Light / dark theme. The choice is stored per browser; the first visit follows the OS setting.
// index.html applies the stored theme before first paint so there is no flash of the wrong theme.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'bjas.theme';

export function currentTheme() {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* storage unavailable – theme still applies for this visit */ }
  window.dispatchEvent(new CustomEvent('bjas:theme', { detail: theme }));
}

export function useTheme() {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const onChange = (e) => setTheme(e.detail);
    window.addEventListener('bjas:theme', onChange);
    return () => window.removeEventListener('bjas:theme', onChange);
  }, []);
  const toggle = useCallback(() => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'), []);
  return { theme, toggle };
}
