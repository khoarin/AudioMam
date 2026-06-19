import { useEffect } from 'react';
import { useThemeStore, type Theme } from './themeStore';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Keep `<html data-theme>` in sync with the user's preference. While the preference is unset, the
 * effective theme follows the OS and updates live; once an explicit choice exists, the OS is ignored
 * (FR-003/FR-004). Call once near the app root.
 */
export function useApplyTheme(): void {
  const preference = useThemeStore((s) => s.preference);

  useEffect(() => {
    const apply = (theme: Theme) => {
      document.documentElement.dataset.theme = theme;
    };

    if (preference) {
      apply(preference);
      return;
    }

    const mql = globalThis.matchMedia(DARK_QUERY);
    apply(mql.matches ? 'dark' : 'light');
    const onChange = (e: Pick<MediaQueryListEvent, 'matches'>) => apply(e.matches ? 'dark' : 'light');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [preference]);
}
