# Manual UI Test Checklist: UI Foundation & Theme (Sprint 2)

**Purpose**: Validate the foundation in the real UI before sign-off (constitution Development
Workflow). Run in a desktop browser at ≥1024px, then re-check at ~768px.

**Setup**:

```bash
cd apps/web
VITE_FEATURE_UI_SHOWCASE=true pnpm dev   # demonstration surface (reference screen + gallery)
# (the theme toggle + tokens are always-on; the showcase tabs are flag-gated)
```

## Theme (US1)

- [ ] Toggle light → dark from the header → the entire UI (header, nav, cards, lists, dialogs,
      toasts) switches; nothing remains in the old theme.
- [ ] Reload after choosing dark → the app appears dark immediately, with **no white flash**.
- [ ] Clear `audiomam-theme` in DevTools, set OS to dark, reload → app opens dark (follows OS); set OS
      to light → app follows; then toggle once → app now ignores OS changes.
- [ ] The toggle is reachable by keyboard (Tab), shows a visible focus ring, and exposes pressed state.

## Components (US2)

- [ ] Open the gallery → each category renders (buttons, inputs, panels, lists, dialogs,
      notifications, tabs, menus, tooltips) and looks correct in **both** the light and dark columns.
- [ ] Trigger each toast variant (success / warning / error / info) → correct status color in both
      themes.
- [ ] Open a dialog → it is focus-trapped and closes on Escape; open a dropdown menu → arrow-key
      navigation works and focus returns to the trigger on close.
- [ ] Tab through buttons, inputs, tabs, menu, side-nav → all reachable/operable with a visible focus
      ring; a field error shows in the error color and is announced.

## Demonstration artifacts (US3)

- [ ] Reference screen: every visible element is a shared component (no one-off styling); toggle
      theme → the whole screen changes uniformly.
- [ ] Resize 1024 → 768 → layout (header + side nav + content) stays legible and usable.

## i18n & motion

- [ ] Switch language to Vietnamese → labels localize; diacritics render; no clipping/overflow.
- [ ] Enable the OS "reduce motion" setting → theme switching is non-animated and component
      transitions are minimized.

## Notes

- Automated coverage (Vitest + axe, 104 tests) backs these; this checklist validates real-render
  behavior (contrast, no-flash, layout) that jsdom cannot. The Playwright `@axe-core` audit
  (`apps/web/e2e/`) covers contrast in both themes once browsers are provisioned.
