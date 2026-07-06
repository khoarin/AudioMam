# Quickstart & Validation: Toolbar & Menu Customization (Sprint 6)

How to run and **validate** the S6 menu bar + customizable toolbar end-to-end. This is a validation/run
guide — implementation lives in `tasks.md` and the code. It builds on the merged **S2 shell header**
(`AppBar`, `Toolbar`, `ViewMenu`, `InertControl`) and reuses the **`themeStore` persistence pattern**; no
back-end and no new dependency.

## Prerequisites

- Node + pnpm; from `apps/web`: `pnpm install` (no new dependency added in S6).
- No back-end required (front-end-only sprint). The existing S0 sign-in flow and the S2–S5 shell must keep
  working unchanged.
- The S6 surfaces are gated by a `GET /features` flag (same mechanism as the `Editor` flag); enable it for
  validation (MSW serves the flag in tests; see the run config for local dev).

## Run

```bash
cd apps/web
pnpm dev          # run the app; sign in; the editor shell loads
pnpm test         # Vitest + RTL unit/integration (incl. toolbarStore persist/rehydrate) + vitest-axe
pnpm e2e          # Playwright E2E (customize/reload/menu journeys)
pnpm lint         # ESLint + type-check (strict TS)
```

## Automated validation (what the suites prove)

- **`tests/shell/toolbarStore.test.ts`** — add / hide / reorder / setIcon / resetToDefault transitions;
  default seeded from `commandRegistry`; **persist → rehydrate** from `localStorage` restores the config.
- **`tests/shell/Toolbar.test.tsx`** — renders shown buttons in order with override icons; placeholders are
  disabled (`InertControl`); the customize affordance is present and keyboard-reachable.
- **`tests/shell/CustomizeToolbar.test.tsx`** — add moves a command available→shown; hide reverses it;
  keyboard move up/down reorders; reset restores default (with confirm); changes are announced.
- **`tests/shell/IconPicker.test.tsx`** — lists the built-in icon set; keyboard navigation; selecting sets
  the override.
- **`tests/shell/MenuBar.test.tsx`** — top-level menus render grouped commands; placeholders disabled; the
  View fold-in toggles a panel (no S3 regression); the Customize command opens the dialog.
- **`tests/a11y/shell.a11y.test.tsx`** — axe audit incl. menu bar + toolbar + customize dialog + icon
  picker, in **both themes**.
- **`e2e/toolbar-customize.spec.ts`**, **`e2e/menu-bar.spec.ts`**, **`e2e/theme-and-shell.spec.ts`** — the
  reload-persistence, menu, and theme-uniformity journeys below.

## Manual UI test checklist (Principle I / Development Workflow)

Sign in and load the editor shell (S6 flag on), then validate each (`action → expected`):

1. **Menu bar opens** → click each top-level menu label → a dropdown of grouped commands opens; moving to
   an adjacent label opens its menu; Escape / click-away closes. *(US2, FR-008)*
2. **View fold-in works** → open the **View** menu in the menu bar → toggle a panel → the panel shows/hides
   exactly as before (S3 behavior). *(US2, FR-009, SC-004)*
3. **Placeholder is disabled** → open a menu / look at the toolbar → a transport/tool placeholder (e.g.
   Play) appears dimmed and cannot be clicked or keyboard-activated; no error. *(FR-010, SC-005)*
4. **Add a button** → open "Customize toolbar" → add an available command → it appears on the toolbar in the
   chosen position. *(US1, FR-002, SC-001)*
5. **Hide a button** → hide a shown button → it disappears and returns to the available list. *(US1, FR-003)*
6. **Reorder** → move a button up/down (keyboard) → the toolbar order updates immediately. *(US1, FR-004,
   FR-005, FR-012)*
7. **Replace an icon** → change a button's icon → pick a different icon from the built-in set → the button
   shows the new icon immediately; **no upload option is offered**. *(US3, FR-006, SC-003)*
8. **Persists across reload** → after steps 4–7, reload the page → the customized set, order, and icons are
   **restored** (not reset). *(US1/US3, FR-007, SC-002)*
9. **Reset to default** → choose reset → confirm → the toolbar returns to the shipped default set, order,
   and icons. *(FR-014, SC-007)*
10. **Empty toolbar** → hide every button → the toolbar row stays present and the customize affordance is
    still reachable (no broken gap); add a button back to recover. *(FR-014, edge case)*
11. **Keyboard-only** → operate the menu bar, invoke a View toggle, and add/hide/reorder/change-icon a
    button using only the keyboard; each change is announced by assistive tech. *(US4, FR-012, SC-006)*
12. **Theme uniformity** → toggle theme while a menu / the customize dialog is open → menu bar, toolbar,
    dialog, and icon picker restyle uniformly with customization intact. *(FR-011, SC-009)*
13. **Vietnamese** → switch language to `vi` → menu labels, command labels, customize-UI strings, and
    icon-picker labels render with diacritics and longer strings without breakage. *(FR-016, SC-009)*
14. **No regression** → exercise S2–S5: dock resize, show/hide, tabs, drag-dock, float, auto-hide, the
    always-on center Editor, and theme toggle all still work alongside the new menu/toolbar. *(FR-013,
    SC-008)*

## Done when

- All automated suites green (incl. both-theme axe), the manual checklist passes, S2–S5 regression suite
  stays green, and `docs/architecture/overview.md` is updated (doc-sync, Principle VII).

See [contracts/toolbar-menu-ui.md](contracts/toolbar-menu-ui.md), [data-model.md](data-model.md), and
[research.md](research.md) for the detailed behavior, state shapes, and decisions.
