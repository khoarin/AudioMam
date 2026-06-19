import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'light' | 'dark';

/** localStorage key holding the persisted UI theme preference (UI state only — §III). */
export const THEME_STORAGE_KEY = 'audiomam-theme';

interface ThemeState {
  /** Explicit user choice. `undefined` = unset → the effective theme follows the OS (FR-004). */
  preference: Theme | undefined;
  setPreference: (preference: Theme) => void;
  toggle: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      preference: undefined,
      setPreference: (preference) => set({ preference }),
      // From an unset state, the first toggle flips away from the currently-effective theme.
      toggle: () => {
        const current = get().preference ?? resolveEffective();
        set({ preference: current === 'dark' ? 'light' : 'dark' });
      },
    }),
    { name: THEME_STORAGE_KEY },
  ),
);

function resolveEffective(): Theme {
  const active = document.documentElement.dataset.theme;
  if (active === 'dark' || active === 'light') return active;
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
