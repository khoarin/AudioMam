# Quickstart & Validation: Float & Auto-hide Panels (Sprint 5)

**Feature**: `009-panel-float-autohide` | **Date**: 2026-06-24 | **Plan**: [plan.md](plan.md)

A validation/run guide proving S5 works end-to-end. It builds on the **merged Sprint 4 Dockview host**
(`WorkspaceShell` already renders `<WorkspaceDock/>`; tabs, drag-dock, `DockTabs`, `PanelMoveMenu`,
`dockview-theme.css` in place). Behavior details live in
[contracts/panel-float-autohide-ui.md](contracts/panel-float-autohide-ui.md) and
[data-model.md](data-model.md) — this file references them rather than restating.

## Prerequisites

- Repo bootstrapped; from `apps/web`: `pnpm install` (no new dependency — `dockview-react@^6.6.1` already
  present from S3).
- Signed in with the `Editor` flag **on** (so the center renders the editor mock); the workspace shell is
  the post–sign-in index route.
- Desktop viewport **≥ 1024px** for the primary checks.

## Run / test commands (from `apps/web`)

```bash
pnpm dev                 # run the app; open the workspace shell after sign-in
pnpm test                # Vitest + RTL (actions menu, autoHideStore, AutoHideRail, PeekOverlay, floatPanel)
pnpm test:a11y           # vitest-axe — both themes, incl. floating chrome + strip + peek
pnpm e2e                 # Playwright — float move/resize/redock, auto-hide/peek/pin, reload reset
pnpm lint && pnpm typecheck   # ESLint (hooks + jsx-a11y) + tsc strict, zero errors
```

> Test-first: write each test, see it red, then implement (Principle VIII). jsdom has no layout engine —
> **float geometry/clamp and peek positioning are Playwright**; RTL asserts command behavior, store
> transitions, ARIA, and the transient/sticky logic.

## Validation scenarios (map to Success Criteria)

### V1 — Float a panel (SC-001)

1. On a non-Editor panel (e.g. **Effects**), open its tab actions menu and choose **Float**.
2. Confirm the panel detaches into a **floating window overlaying the main area**, showing its content,
   and its former group keeps its other tabs (the region reflows; no empty gap).
3. Float a second panel → confirm two **independent** windows; click one → it comes to the **front**.
   ✅ Panels float on command; former group intact; multiple floats stack with most-recent on top.

### V2 — Move, resize, re-dock (SC-002, SC-003)

1. **Drag the floating header** to move the window; drag it toward each viewport edge → confirm it stays
   **clipped to the shell** (header never leaves the viewport).
2. **Drag an edge/corner** to resize → content reflows within min/max, still clamped.
3. **Re-dock by drag**: drag the float over the **right** region → the **S4 drop preview** appears; drop →
   it docks (beside / as a tab) and the window is removed.
4. **Re-dock by command**: float again, choose **Re-dock** (no drag) → the panel returns to its **S3/S4
   default region/group**.
   ✅ Move/resize clamped to shell; both re-dock paths work; the window is removed on re-dock.

### V3 — Pinned center (SC-005)

1. On the **Editor** tab, confirm there is **no actions menu** — no Float or Auto-hide command.
2. Attempt to drag the Editor tab out / tab-drop another panel onto it → **not possible** (S4 guards).
   ✅ The Editor can never be floated or auto-hidden; center never without the Editor.

### V4 — Auto-hide, peek, pin (SC-004)

1. Auto-hide a **left** rail panel → it collapses to a **vertical** labelled strip; its former group keeps
   its tabs (or the region collapses if it was the last panel).
2. Auto-hide the **bottom** region's panel → a **horizontal** strip on the bottom edge.
3. **Hover** a strip button → the panel **peeks** (transient); move the pointer away → it **slides back**.
4. **Click** the strip button → the panel **peeks sticky**; move the pointer away → it **stays**; press
   **Esc** (or click outside) → it closes.
5. **Pin** the panel (actions menu) → it returns to a normal docked panel in its **default group**.
   ✅ Auto-hide on L/R/bottom; hover transient vs click sticky; pin restores.

### V5 — Keyboard & assistive tech (SC-006)

1. By keyboard, open a panel's actions menu and invoke **Float**; confirm focus moves into the floating
   window, it exposes a **window/dialog role + accessible name**, and a **labelled close/re-dock** control
   is reachable; invoke **Re-dock** → relocation announced.
2. Tab to an **auto-hide strip** button; press **Enter** → a **sticky** peek opens and focus moves in;
   press **Esc** → it closes and focus returns to the strip; **Pin** by keyboard → announced.
   ✅ Float/re-dock/auto-hide/pin are keyboard-operable; window role/label present; states announced.

### V6 — Cancel a re-dock drag (SC-007)

1. Start dragging a floating window over the dock, then release **outside any valid drop zone** (or press
   **Esc**). Confirm the panel **stays floating** where it was, no accidental dock.
   ✅ No accidental re-docks.

### V7 — Theme & localization (SC-010)

1. Toggle dark/light while a panel is floating and another is peeked → floating window chrome, the strip,
   and the peek overlay **restyle uniformly**; no unstyled areas.
2. Switch to **Vietnamese**; confirm the Float/Re-dock/Auto-hide/Pin labels, the floating-window name,
   strip labels, and peek hints render diacritics intact.
   ✅ Uniform theming; Vietnamese intact.

### V8 — Session reset on reload (SC-008)

1. Float a panel, auto-hide another, then **reload** the page.
2. Confirm the shell returns **exactly** to the S4 default (one tab group per region) — no floating
   windows, no remembered float positions, no auto-hidden strips.
   ✅ No cross-session persistence; reload = S4 default.

### V9 — No S2/S3/S4 regression (SC-009)

1. Re-run resize, show/hide via the **View menu**, collapse/expand, **tab switching**, and **drag-to-dock**
   from S2–S4 → all still work alongside float + auto-hide.
2. Confirm both header tiers, the status bar, `Editor`-flag gating, and the ≥/<1024px behavior are intact.
3. The existing S2 + S3 + S4 Vitest/Playwright suites stay green.
   ✅ Baseline preserved alongside the new interactions.

## Definition of Done (manual checklist)

- [ ] V1–V9 pass on a ≥1024px viewport; <1024px scroll checked.
- [ ] `pnpm test`, `pnpm test:a11y` (both themes), `pnpm e2e`, `pnpm lint`, `pnpm typecheck` all green.
- [ ] No new dependency; Dockview floating chrome themed via token-mapping only (no raw hex); strip/peek
      use semantic tokens.
- [ ] `disableFloatingGroups` removed (float on); drag-out-to-float, beyond-viewport float, and persistence
      confirmed **off** (FR-016/FR-015); the Editor cannot float or auto-hide (FR-012).
- [ ] `docs/architecture/overview.md` updated (float + auto-hide; pinned center; build-on-top auto-hide;
      session-only).
