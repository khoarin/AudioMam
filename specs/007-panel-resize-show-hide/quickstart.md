# Quickstart & Validation: Panel Resize & Show/Hide (Sprint 3)

**Feature**: `007-panel-resize-show-hide` | **Date**: 2026-06-22 | **Plan**: [plan.md](plan.md)

A run/validation guide proving Sprint 3 works end-to-end on the existing Sprint 2 shell. Implementation
details live in `tasks.md` (Phase 2) and the code; this is the **what-to-run / what-to-see** guide and
the manual UI checklist for the Definition of Done. Behaviors and ARIA come from
[contracts/panel-layout-ui.md](contracts/panel-layout-ui.md); state shapes from
[data-model.md](data-model.md).

## Prerequisites

- Repo bootstrapped; front-end deps installed in `apps/web` (`npm install`) — including the **new
  `dockview-react`** dependency added this sprint.
- Back-end running for the `GET /api/features` flag (or MSW providing it in tests). No DB/migration
  needed — Sprint 3 is front-end only.
- Signed in (auth from S0) so the post–sign-in **workspace shell** is the landing surface.

## Setup / run commands (from `apps/web`)

```bash
npm install            # picks up dockview-react
npm run dev            # run the web client
npm run test           # Vitest + RTL + MSW (unit/component) — includes vitest-axe
npm run test:e2e       # Playwright (drag/keyboard/reload journeys) — includes @axe-core/playwright
npm run lint           # ESLint (hooks + jsx-a11y) — zero errors
npm run typecheck      # tsc strict — zero errors
```

## Validation scenarios (manual UI checklist = DoD)

Run at a desktop width ≥ 1024px unless noted. Each maps to the contract and spec criteria.

### V1 — Resize regions (C1 · FR-001/002/016/017 · SC-001)

1. Drag the **left↔center** splitter → left rail widens/narrows, center reflows; release holds the size.
2. Drag the **center↔right** splitter → right rail resizes; center absorbs the change.
3. Drag the **columns-row↔bottom** splitter (full width) → the whole columns row and the bottom band
   resize against each other.
4. Drag any splitter to its limit → it **clamps** at min/max; no region collapses to zero or overlaps.
5. In a rail, drag the splitter **between two stacked panels** → their relative split changes; the
   rail's overall width is unchanged.
6. **Expected**: all boundaries resize smoothly and clamp; content stays legible (no overlap/clipping).

### V2 — Fixed rails, fluid center (C1 · FR-016)

1. Resize the browser window wider/narrower (staying ≥ 1024px).
2. **Expected**: left/right/bottom keep their sizes; the **center** grows/shrinks to absorb the change.
3. Narrow below 1024px → the shell **scrolls** (no reflow/re-dock), matching S2.

### V3 — Show / hide from the View menu (C2 · FR-004/005/006/008 · SC-002)

1. Open the app-bar **View** menu → every panel **except the center Editor** is listed with a checkmark.
2. Toggle a panel **off** → it disappears; its region **reflows** with no leftover gap.
3. Toggle it back **on** → it returns to its **default region/size** (not its last size).
4. Hide **all** panels in a rail → the region collapses to a minimal state without breaking the frame;
   show one → the region reappears.
5. **Expected**: center Editor is never listed and cannot be hidden.

### V4 — Collapse / expand a region (C3 · FR-007/008 · SC-003)

1. Collapse the **bottom** region → it shrinks to a **header-only strip**, keeping its slot; neighbors
   reflow.
2. Expand it → it returns to its **pre-collapse size** (the size it had before collapsing).
3. Repeat for **left** and **right**. **Expected**: the **center** region has **no** collapse control.

### V5 — Session-only, reset on reload (C4 · FR-009 · SC-006)

1. Resize, hide a panel, and collapse a region; then **reload** the page.
2. **Expected**: the shell returns **exactly** to the Sprint 2 default arrangement — no partial/stale
   layout (no persistence this sprint).

### V6 — Keyboard & assistive tech (C1/C2/C3 · FR-010/018 · SC-004)

1. **Tab** to a splitter → it is focusable with a visible focus ring; **arrow keys** resize it in steps
   that clamp at min/max.
2. Open the View menu and toggle a panel using **only the keyboard**; the toggle's state is announced.
3. Operate a region's collapse/expand control by keyboard; its expanded/collapsed state is announced.
4. **Expected**: splitters expose `role="separator"` + `aria-orientation`/`aria-valuenow`; the axe
   audit passes in **both** themes.

### V7 — Theme uniformity (C6 · FR-012 · SC-005)

1. With a panel hidden and a region collapsed, toggle **light ↔ dark**.
2. **Expected**: the layout state is preserved and **all** chrome (splitters, group headers, menus,
   collapsed strips) restyles uniformly — no unstyled or mismatched areas, no raw colors.

### V8 — Vietnamese & long labels (C7 · FR-010 · SC-008)

1. Switch language to **vi**; open the View menu and inspect panel titles / collapsed strips.
2. **Expected**: diacritics and longer Vietnamese labels render intact with no layout breakage or
   meaning-losing truncation, at every permitted size.

### V9 — No Sprint 2 regression (C8 · FR-013/019 · SC-007)

1. Confirm both header tiers, all four regions, the status bar, placeholder content, and the
   `Editor`-flag behavior are intact alongside the new interactions.
2. **Expected**: the existing `006` shell tests still pass; the app bar/toolbar/status bar remain
   bespoke (outside the engine).

## Automated coverage (where each scenario lives)

| Scenario | Test layer |
|---|---|
| V1 / V2 resize geometry, clamping, fixed-rails/fluid-center | Playwright (`panel-resize.spec.ts`) |
| V3 show/hide + reflow + reshow-to-default | RTL (`ViewMenu`, `panelVisibility`) + Playwright (`panel-show-hide.spec.ts`) |
| V4 collapse/expand + remembered size | RTL (`regionCollapse`, `panelLayoutStore`) + Playwright (`panel-collapse.spec.ts`) |
| V5 reload reset | Playwright (`panel-collapse.spec.ts`) |
| V6 keyboard + ARIA + axe | RTL (`keyboardSplitter`) + vitest-axe (`shell.a11y`) + Playwright axe |
| V7 theme uniformity | vitest-axe both themes + Playwright (`theme-and-shell.spec.ts`) |
| V8 vi / long labels | RTL (i18n) + Playwright |
| V9 no regression | existing `006` shell/a11y/e2e suites (kept green) |

> **First task is the Dockview spike** (research D6): verify sash keyboard/ARIA + token-mapping in both
> themes; if short, build the gap on top of Dockview (FR-018) before region work proceeds.
