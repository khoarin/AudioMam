import { useThemeStore, type Theme } from './themeStore';

/**
 * The theme currently in effect: the explicit preference if set, otherwise the active `data-theme`
 * (kept current by `useApplyTheme`), otherwise the OS preference. For components that need to know
 * the resolved light/dark theme (e.g., the toast renderer, the toggle icon).
 */
export function useEffectiveTheme(): Theme {
  const preference = useThemeStore((s) => s.preference);
  if (preference) return preference;
  const active = document.documentElement.dataset.theme;
  if (active === 'dark' || active === 'light') return active;
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
