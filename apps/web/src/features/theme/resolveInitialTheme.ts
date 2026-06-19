import { THEME_STORAGE_KEY, type Theme } from './themeStore';

/**
 * Resolve the theme to apply on first paint: a stored explicit light/dark preference wins; otherwise
 * follow the OS (`prefers-color-scheme`); otherwise light. Tolerant of a missing/invalid stored value.
 *
 * This logic is mirrored by the inline pre-paint script in index.html (which runs before React mounts
 * to avoid a flash, FR-005). Keep the two in sync.
 */
export function resolveInitialTheme(): Theme {
  const stored = readStoredPreference();
  if (stored) return stored;
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredPreference(): Theme | undefined {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return undefined;
    const pref = JSON.parse(raw)?.state?.preference;
    return pref === 'light' || pref === 'dark' ? pref : undefined;
  } catch {
    return undefined;
  }
}
