# Quickstart & Validation: UI Foundation & Theme (Sprint 2)

How to run and **validate** the Sprint 2 foundation end-to-end. This is a validation/run guide —
implementation lives in `tasks.md` and the code. References:
[spec.md](spec.md) · [plan.md](plan.md) · [contracts/design-tokens.md](contracts/design-tokens.md) ·
[contracts/component-library.md](contracts/component-library.md).

## Prerequisites

- Node + pnpm; from `apps/web`: `pnpm install` (installs new deps: `zustand`, axe test tooling).
- No back-end required (Web-client-only sprint). The existing Sprint 0 sign-in/sample flow must keep
  working (zero regression, Principle III).

## Run / build / test commands (from `apps/web`)

| Goal | Command |
| --- | --- |
| Dev server | `pnpm dev` |
| Type-check + build | `pnpm build` |
| Lint (eslint + a11y + hooks) | `pnpm lint` |
| Unit/component tests (Vitest + RTL + **axe**) | `pnpm test` |
| E2E (Playwright + `@axe-core/playwright`) | `pnpm e2e` |

## Automated validation (CI / Definition of Done)

1. **Theme toggles uniformly (SC-001)** — a test toggles the theme and asserts **no element** resolves
   to the previous theme's tokens; the Playwright journey toggles on the reference screen and asserts
   `<html data-theme>` flips and the screen updates.
2. **No flash on load (FR-005/SC-002)** — with a stored `dark` preference, the page paints dark on
   first frame (inline pre-paint script); reload keeps the chosen theme.
3. **WCAG AA contrast in both themes (FR-008/SC-004)** — axe contrast audit passes for every component
   and the reference screen in **light and dark**.
4. **Keyboard + focus (FR-007/SC-005)** — each interactive component is reachable/operable by keyboard
   with a visible focus ring (axe + RTL user-event).
5. **Category coverage (SC-006)** — the component gallery renders one of every committed category
   (buttons, inputs/forms, panels, lists, dialogs, toasts, icons + app shell/header, side nav, tabs,
   dropdown menu, tooltip).
6. **Token presence (SC-010/SC-011)** — a token test asserts the blue accent, the four status tokens,
   and the editor-ready token group are defined in both themes.
7. **Vietnamese rendering (FR-013)** — components render `vi` diacritic + long labels without breakage.

## Manual UI test checklist (per constitution Development Workflow)

> `sample action → expected result`. Run in a desktop browser at ≥1024px (then re-check at ~768px).

1. **Toggle light→dark** → entire UI (header, nav, cards, lists, dialogs, toasts) switches; nothing
   stays in the old theme.
2. **Reload after choosing dark** → app appears dark immediately, **no white flash**.
3. **Fresh profile (clear `audiomam-theme`), OS set to dark** → app opens dark (follows OS); set OS to
   light with no explicit choice → app follows; then toggle → app now ignores OS changes.
4. **Open a dialog, trigger each toast variant** (success/warning/error/info) → correct status color in
   both themes; dialog is focus-trapped and ESC-dismissable.
5. **Keyboard-only pass** → Tab through buttons, inputs, tabs, menu, nav, toggle → all reachable,
   visible focus ring, operable; Esc closes menu/dialog.
6. **Switch language to Vietnamese** → labels localized; diacritics render; no clipping/overflow.
7. **Reference screen review** → every element is a shared component/token (no one-off styling);
   resize 1024→768 → layout stays legible/usable.
8. **Reduced motion** (OS setting) → theme/transition animations are minimized.

## Independent test (sprint deliverable)

- **Toggle dark/light applies uniformly across all components** → verified by SC-001 test + manual #1.
- **Build a sample screen using only shared components** → the reference screen (#7) + gallery prove a
  real screen composes solely from the library (FR-010/SC-007/SC-008).

## Done (Definition of Done references)

Test-first (Principle VIII), runs on staging (Principle I), ≥1 automated test + this manual checklist,
regression suite green (Principle III), docs synced — `docs/architecture/theming.md` updated and the
component gallery published as living documentation (Principle VII), reviewed and merged.
