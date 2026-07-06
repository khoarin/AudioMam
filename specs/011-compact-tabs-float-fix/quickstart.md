# Quickstart & Validation: Compact Tabs & Floating-Panel Actions Fix

How to run and **validate** the two refinements end-to-end. This is a validation/run guide — implementation
lives in `tasks.md` and the code. It edits the delivered tabs (`008`) and float/auto-hide (`009`) shell
layers; no back-end and no new dependency.

## Prerequisites

- Node + pnpm; from `apps/web`: `pnpm install` (no new dependency).
- The floating-panel and tab behavior are always-on (no flag). The Playwright journeys sign in against the
  API (port 5080) + PostgreSQL behind the Vite proxy, as the other shell e2e do.

## Run

```bash
cd apps/web
pnpm dev          # run the app; sign in; the editor shell loads
pnpm test         # Vitest + RTL (actions-menu logic, tab structure) + vitest-axe (both themes)
pnpm e2e          # Playwright — floating-menu visibility, float journeys, compact-tab appearance
pnpm lint         # ESLint + type-check (strict TS)
```

## Automated validation (what the suites prove)

- **`tests/shell/panelActionsMenu.test.tsx`** — the floating branch offers **Re-dock + Auto-hide + Move**
  (Float hidden while floating); **Auto-hide-from-float re-docks then auto-hides** (asserts the
  `autoHideStore` entry and that the panel left the float); the trigger **stops `pointerdown`** so the float
  drag can't eat the click.
- **`tests/shell/DockTabs.test.tsx`** — the active tab carries the **underline-active** indicator and
  inactive tabs are subdued; compact size; `role="tab"`, roving tabindex, keyboard, and `truncate` unchanged.
- **`tests/a11y/shell.a11y.test.tsx`** — both-theme axe stays clean with the compact tabs.
- **`e2e/panel-float.spec.ts`**, **`e2e/theme-and-shell.spec.ts`** — the real floating-menu visibility,
  float→re-dock/auto-hide, and compact-tab appearance journeys below.

## Manual UI test checklist (Principle I / Development Workflow)

Sign in and load the editor shell, then validate each (`action → expected`):

1. **Float a panel** → open a panel's `...` menu → **Float** → the panel detaches into a floating window.
   *(S5 baseline)*
2. **Floating "…" menu opens (the fix)** → on the floating window, click the **`...`** affordance → the
   actions menu **appears, fully visible above the window** (not blank, not behind the window). *(US1,
   FR-001, SC-001)*
3. **Full action set** → the open floating menu lists **Re-dock**, **Auto-hide**, and the **Move-to-region**
   targets. *(US1, FR-002)*
4. **Re-dock from float** → choose **Re-dock** → the panel returns to the dock and the floating window
   closes. *(US1, SC-002)*
5. **Auto-hide from float** → float again, open `...`, choose **Auto-hide** → the panel **re-docks then
   collapses to its edge strip**; hovering/clicking the strip peeks it. *(US1, FR-002, SC-002)*
6. **Dismiss** → open the floating `...` menu and press Escape / click away → the menu closes, the window
   stays. *(US1, FR-003)*
7. **Keyboard** → reach the floating `...` affordance and open it by keyboard; navigate items and invoke
   Re-dock — each state announced. *(US1, FR-003, SC-001)*
8. **Compact tabs** → compare a tab strip to `docs/mockup/edit-page.html`: tabs are **small (~12px), tight**,
   the **active** tab shows the **accent underline**, inactive tabs are subdued. *(US2, FR-004/005,
   SC-003/004)*
9. **Tab behavior intact** → select tabs, navigate by keyboard, drag a tab to dock, overflow when many tabs
   — all still work at the smaller size. *(US2, FR-006, SC-005)*
10. **Long / Vietnamese labels** → switch to `vi` / use a long title → the label **truncates** within the
    compact tab without breaking the strip. *(US2, FR-006, SC-006)*
11. **Theme uniformity** → toggle theme → compact tabs and the floating menu restyle uniformly; the active
    underline stays visible and AA-contrast in both themes. *(FR-007, SC-004)*
12. **No regression** → exercise S2–S6: resize, show/hide, collapse, tabs/drag-dock, float/auto-hide/re-dock,
    the always-on center Editor, the menu bar / customizable toolbar, theme — all still work. *(FR-008,
    SC-005)*

## Done when

- All automated suites green (incl. both-theme axe), the manual checklist passes, the S2–S6 regression suite
  stays green, and `docs/architecture/overview.md` is updated (doc-sync, Principle VII).

See [contracts/tabs-float-actions-ui.md](contracts/tabs-float-actions-ui.md), [data-model.md](data-model.md),
and [research.md](research.md) for the detailed behavior and decisions.
