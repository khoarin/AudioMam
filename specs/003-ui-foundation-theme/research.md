# Phase 0 Research: UI Foundation & Theme (Sprint 2)

All Technical-Context unknowns are resolved below. The spec carried **no** open `NEEDS
CLARIFICATION` markers (two clarify passes resolved theme control, demonstration artifacts, component
breadth, viewport range, accent color, status palette, and verification approach); this phase records
the **implementation decisions** that realize those clarified requirements against the existing
`apps/web` scaffold.

## D1 — No-flash theme application on first paint (FR-005 / SC-002)

- **Decision**: Add a tiny **inline, render-blocking script** in `apps/web/index.html` `<head>` that
  runs **before** the React bundle: read `audiomam-theme` from `localStorage`; if a stored
  light/dark preference exists use it, else use `window.matchMedia('(prefers-color-scheme: dark)')`;
  set `document.documentElement.dataset.theme` accordingly. React's `useApplyTheme` hook then keeps it
  in sync at runtime.
- **Rationale**: The documented `useApplyTheme` hook applies the theme in a `useEffect`, which runs
  **after** first paint — guaranteeing a visible flash of the default theme, which FR-005 forbids.
  Setting `data-theme` synchronously in `<head>` before any content paints is the standard,
  framework-agnostic FOUC fix and adds negligible cost.
- **Alternatives considered**: (a) SSR/streamed theme — rejected, the app is a Vite SPA with no SSR.
  (b) Hiding the body until hydration — rejected, adds a blank flash and harms perceived performance.
  (c) Relying only on the `useEffect` hook — rejected, violates FR-005.
- **Note**: The inline script must read the **same** storage key and JSON shape the Zustand `persist`
  middleware writes (`{ state: { preference }, version }` under key `audiomam-theme`), so the two stay
  consistent. The script defensively falls back to OS → light on any parse error (edge cases).

## D2 — Two-state light/dark toggle, adapting the theming.md blueprint (FR-003 / FR-004)

- **Decision**: Keep the [theming.md](../../docs/architecture/theming.md) **persisted Zustand store +
  apply-hook** architecture, but: (a) the persisted `preference` is **`'light' | 'dark'`** once the
  user toggles; before any explicit choice it is **unset** and the effective theme follows the OS;
  (b) the user-facing control is a **two-state toggle** (`ThemeToggle`), not a multi-option select —
  there is **no selectable "follow system"** entry. `useApplyTheme` still subscribes to OS changes
  **only while the preference is unset** (pre-first-toggle), matching the edge cases.
- **Rationale**: Directly implements the clarified FR-003/FR-004 and the minimal/flat philosophy
  (§XV — one obvious control). Reuses the constitution-blessed store/hook so we don't invent a parallel
  mechanism (§III).
- **Alternatives considered**: Three-state Light/Dark/System control — rejected by clarification
  (simpler toggle chosen). A bare `useState` (non-persisted) — rejected, violates persistence (FR-004)
  and §III (preference belongs in the persisted Zustand store).
- **Doc-sync**: `theming.md` is updated (Principle VII) to describe the toggle, the unset→OS default,
  and remove the implication that `system` is a user-selectable option.

## D3 — Accent + status + editor token model (FR-001/FR-002/FR-012; clarified palette)

- **Decision**: Extend the existing CSS-first token set in `apps/web/src/index.css`:
  - **Blue accent**: set the semantic **`--primary`** (and a blue-derived **`--ring`** for focus) to a
    single restrained **blue** (`oklch` hue ~255–265) in both themes; keep all other surfaces
    neutral/monochrome (the scaffold's current grayscale). This makes "primary action + focus" the one
    chromatic accent (§XV).
  - **Four status tokens**: add `--success`, `--warning`, `--info` (each with a `-foreground` pairing)
    alongside the existing `--destructive` (= error); define light **and** dark values; register them in
    the `@theme inline` block as `--color-success/-warning/-info` so utilities (`bg-success`, …) resolve
    per theme.
  - **Editor-ready token group (§XV.a)**: add a documented, namespaced group — a **dark
    surface/elevation scale** (`--editor-surface-1..3` / elevation tones), a **functional content
    palette** (`--track`, `--clip`, `--clip-selected`, `--marker`, `--automation`, and arm/solo/mute/
    record state colors), and **waveform/meter** colors (`--waveform`, `--meter-low/-mid/-high`,
    `--playhead`). Defined now; **not consumed** by any Sprint 2 UI.
- **Rationale**: `oklch` (already used) keeps perceptual contrast stable across themes; defining all
  status and editor tokens now prevents per-screen drift and lets S18 reuse them (SC-010/SC-011).
- **Alternatives considered**: A separate brand `--accent` token distinct from `--primary` — rejected;
  shadcn's `--accent` is a muted hover surface, so overloading it as the brand accent would fight the
  library. Using `--primary` (the action color) as the single blue accent matches both shadcn and §XV.
  Deferring status/editor tokens — rejected by clarification (define now).
- **Open (plan-bounded, for tasks/design, not blocking)**: exact hue/lightness values per token are a
  visual-tuning detail chosen during implementation within these constraints and verified by axe.

## D4 — Component sourcing: reuse shadcn, build only the gaps (FR-006; §I)

- **Decision**: Add the missing primitives via **shadcn** (vendored under `@/components/ui`): `card`
  (panel), `dialog`, `sonner`/`toast` (notifications), `tabs`, `dropdown-menu`, `tooltip`, a list
  pattern, and a `sidebar`/navigation + header to form the **app shell**. `button`, `input`, `label`,
  `Field` already exist. Custom code only where no primitive fits (e.g., the `AppShell` composition),
  recorded per §I.
- **Rationale**: §I mandates reuse of the adopted library (shadcn/ui + lucide) over hand-building;
  shadcn components are accessible (Radix) and already theme-token-driven, satisfying FR-006/FR-007 by
  construction.
- **Alternatives considered**: Hand-authoring primitives — rejected (violates §I, loses a11y). A
  different library (MUI/Chakra) — rejected (shadcn is the adopted standard).

## D5 — Automated accessibility/contrast verification (FR-008/SC-004/SC-001; clarified)

- **Decision**: Add **axe** assertions to the existing Vitest+RTL suite (`vitest-axe`/`jest-axe`)
  rendering each component **in both themes** to catch contrast/role/label violations; add an
  automated **theme-toggle uniformity** assertion (toggle → assert no element resolves to the previous
  theme's tokens). Add **`@axe-core/playwright`** to the E2E to audit the reference screen in both
  themes. **Visual-regression snapshots are out of scope** (deferred to hardening).
- **Rationale**: Makes SC-001/SC-004 machine-verifiable and CI-gated (Definition of Done), per the
  clarification; aligns with §IX (RTL, user-centric) and §VI (axe / jsx-a11y already enabled).
- **Alternatives considered**: Manual-only audit — rejected by clarification. Visual-regression now —
  deferred by clarification (flaky/heavy for a token sprint).

## D6 — New dependencies & feature-gating

- **Decision**: Add **`zustand`** (theme store, §III) and the **axe** test deps; pull shadcn
  components into the repo (vendored, no runtime dep beyond Radix already present). Gate the
  in-progress **demonstration screens** (ReferenceScreen/ComponentGallery) behind a simple front-end
  flag/route (env-driven) so the Sprint 0 sign-in/sample flow keeps working until the foundation is
  ready (Principle III); the **tokens and theme toggle are foundational** (always-on, not a hideable
  feature).
- **Rationale**: Minimal additions; keeps the existing app green (zero regression). The FE has no
  server-side FeatureManagement (that is back-end); an env/route gate is the front-end equivalent.
- **Alternatives considered**: A heavyweight FE feature-flag service — rejected as overkill for one
  demonstration surface.

## Summary of decisions

| ID | Decision |
| --- | --- |
| D1 | Inline pre-paint script in `index.html` sets `data-theme` before mount → no flash (FR-005). |
| D2 | Reuse Zustand store + apply-hook; **two-state toggle**, preference `light\|dark`, OS-follow only while unset. |
| D3 | Blue `--primary`/`--ring` accent; add success/warning/info status tokens; add §XV.a editor token group. |
| D4 | Add missing components via **shadcn** (card, dialog, toast, tabs, dropdown-menu, tooltip, sidebar/header); custom only for `AppShell`. |
| D5 | **axe** contrast/a11y + theme-toggle assertion in Vitest+RTL and Playwright; visual-regression deferred. |
| D6 | Add `zustand` + axe deps; gate demonstration screens behind an env/route flag; tokens/toggle always-on. |

No unresolved unknowns remain. Proceed to Phase 1.
