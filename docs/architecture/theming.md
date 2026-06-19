# Theming Template (Tailwind CSS v4, multi-theme)

A reusable, **extensible** theme system for the front-end. It supports light + dark today and is
designed so additional themes (e.g., sepia, high-contrast, brand) are added by appending one CSS
block + one array entry — no component changes. This is the blueprint for the theme-switch feature.

Governing rules: [constitution-frontend.md](../../.specify/memory/constitution-frontend.md)
(Tailwind v4 §VIII, Zustand for UI state §III, accessibility §VI).

> ## Sprint 2 implementation status (authoritative — supersedes the blueprint below where they differ)
>
> Sprint 2 ([spec](../../specs/003-ui-foundation-theme/spec.md)) implemented this system in
> `apps/web/src/features/theme/` and `apps/web/src/index.css`. The blueprint snippets further down are
> kept as reference; the **shipped** design differs in these intentional ways:
>
> - **Two-state light/dark toggle — no selectable "follow system".** The persisted preference is
>   `'light' | 'dark' | undefined`. `undefined` (unset) means the effective theme follows the OS and
>   updates live; the first toggle records an explicit choice that thereafter overrides the OS. There
>   is **no** user-facing `system` option and **no** `sepia` theme — exactly two themes ship.
>   See `themeStore.ts`, `useApplyTheme.ts`, `ThemeToggle.tsx`.
> - **No flash on first paint (FR-005).** An inline `<head>` script in `apps/web/index.html` sets
>   `<html data-theme>` **before** the bundle runs, mirroring `resolveInitialTheme.ts` and reading the
>   same `audiomam-theme` localStorage key/shape. Keep the two in sync.
> - **Single blue accent + four status tokens.** `--primary`/`--ring` are a single blue accent;
>   `--success`/`--warning`/`--info`/`--destructive` (+ `-foreground`) are the four semantic status
>   tokens (used by toasts and form errors). All defined for both themes and exposed via `@theme inline`.
> - **Editor-ready tokens (§XV.a).** A dark surface/elevation scale, functional content palette
>   (`--track`/`--clip`/`--clip-selected`/`--marker`/`--automation`/`--state-*`) and waveform/meter
>   colors are defined now (both themes) for reuse by the audio editor (S18+); unused this sprint.
> - **Theme switching is non-animated.** No transition is applied to the theme change; component
>   transitions respect `prefers-reduced-motion` (FR-014).

## Principle: semantic tokens, not raw colors

Components use **semantic tokens** (`bg-background`, `text-foreground`, `bg-primary`) — never raw
palette values. Each theme redefines what those tokens resolve to via CSS variables, so switching
themes is a single attribute change on `<html>` and every component follows automatically.

## 1. Theme tokens (CSS-first, `apps/web/src/index.css`)

```css
@import "tailwindcss";

/* Make `dark:` follow the [data-theme="dark"] attribute (attribute strategy, not OS-only). */
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

/* Expose the semantic CSS variables to Tailwind so utilities like `bg-background` resolve
   to the active theme. `inline` means the values are read at use-site (per active theme). */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-muted: var(--muted);
  --color-border: var(--border);
  --radius: var(--radius);
}

/* ---- Light (default) ---- */
:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.15 0 0);
  --primary: oklch(0.55 0.2 260);
  --primary-foreground: oklch(0.98 0 0);
  --muted: oklch(0.96 0 0);
  --border: oklch(0.9 0 0);
  --radius: 0.5rem;
}

/* ---- Dark ---- */
[data-theme="dark"] {
  --background: oklch(0.15 0 0);
  --foreground: oklch(0.96 0 0);
  --primary: oklch(0.7 0.18 260);
  --primary-foreground: oklch(0.15 0 0);
  --muted: oklch(0.25 0 0);
  --border: oklch(0.3 0 0);
}

/* ---- Add a future theme by copying this block and changing values ---- */
[data-theme="sepia"] {
  --background: oklch(0.96 0.03 85);
  --foreground: oklch(0.25 0.04 60);
  --primary: oklch(0.5 0.12 50);
  --primary-foreground: oklch(0.98 0.02 85);
  --muted: oklch(0.9 0.03 85);
  --border: oklch(0.83 0.04 85);
}
```

> Use a perceptual color space (`oklch`) so themes keep consistent contrast. Verify each theme meets
> WCAG AA contrast (constitution §VI).

## 2. Theme store (Zustand, persisted — UI state only)

```ts
// apps/web/src/features/theme/themeStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// The single registry of themes — add new themes here.
export const THEMES = ['light', 'dark', 'sepia'] as const;
export type Theme = (typeof THEMES)[number];
export type ThemePreference = Theme | 'system';

interface ThemeState {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      preference: 'system',
      setPreference: (preference) => set({ preference }),
    }),
    { name: 'audiomam-theme' }, // persists only this UI preference, never server data
  ),
);
```

## 3. Apply the theme to `<html>`

```ts
// apps/web/src/features/theme/useApplyTheme.ts
import { useEffect } from 'react';
import { useThemeStore, type Theme } from './themeStore';

function resolve(pref: string): Theme {
  if (pref === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return pref as Theme;
}

/** Call once near the app root. Keeps <html data-theme> in sync, including live OS changes. */
export function useApplyTheme() {
  const preference = useThemeStore((s) => s.preference);
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolve(preference);
    };
    apply();
    if (preference !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [preference]);
}
```

## 4. Theme switcher (localized, accessible)

```tsx
// apps/web/src/features/theme/ThemeSwitcher.tsx
import { useTranslation } from 'react-i18next';
import { THEMES, useThemeStore, type ThemePreference } from './themeStore';

const OPTIONS: ThemePreference[] = ['system', ...THEMES];

export function ThemeSwitcher() {
  const { t } = useTranslation();
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);

  return (
    <label>
      {t('theme.label')}
      <select value={preference} onChange={(e) => setPreference(e.target.value as ThemePreference)}>
        {OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {t(`theme.${opt}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
```

Wire `useApplyTheme()` once at the app root (e.g., in `App.tsx`), and add the i18n keys
(`theme.label`, `theme.system`, `theme.light`, `theme.dark`, `theme.sepia`) to the en/vi catalogs.

## 5. Using tokens in components

```tsx
// Components reference semantic tokens — they "just work" under any theme.
<button className="bg-primary text-primary-foreground rounded-[--radius] px-4 py-2">
  {t('auth.signIn')}
</button>
<div className="bg-background text-foreground border-border border">…</div>
```

## How to add a new theme (checklist)

1. Add a `[data-theme="<name>"]` block in `index.css` with all token variables.
2. Add `'<name>'` to the `THEMES` array in `themeStore.ts`.
3. Add `theme.<name>` labels to the en/vi i18n catalogs.
4. Verify WCAG AA contrast for the new theme.

No component or switcher code changes are required — that is the point of the semantic-token design.

## Accessibility & UX notes

- Default `preference` is `system`; respect `prefers-color-scheme` and update live.
- Respect `prefers-reduced-motion` for any theme-transition animation.
- Persist only the preference (UI state); never store server data in the theme store (§III).
