# Quickstart & Validation: Panel Tabs & Drag-to-Dock (Sprint 4)

**Feature**: `008-panel-tabs-drag-dock` | **Date**: 2026-06-23 | **Plan**: [plan.md](plan.md)

A validation/run guide proving S4 works end-to-end. It builds on the **merged Sprint 3 Dockview host**
(`WorkspaceShell` already renders `<WorkspaceDock/>`; `dockview-theme.css` + splitter a11y in place).
Behavior details live in [contracts/panel-tabs-dragdock-ui.md](contracts/panel-tabs-dragdock-ui.md) and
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
pnpm test                # Vitest + RTL (tabs, DockTabs ARIA, move menu, default grouping, store)
pnpm test:a11y           # vitest-axe — both themes, incl. tab + drop chrome
pnpm e2e                 # Playwright — drag-dock, edge-orientation, cancel, reload reset
pnpm lint && pnpm typecheck   # ESLint (hooks + jsx-a11y) + tsc strict, zero errors
```

> Test-first: write each test, see it red, then implement (Principle VIII). jsdom has no layout engine —
> **pixel-accurate drag/geometry is Playwright**; RTL asserts tab **state**, ARIA, and the move command.

## Validation scenarios (map to Success Criteria)

### V1 — Tab grouping & switching (SC-001)

1. On load, confirm each region is **one tab group**: left = Folders/Search/Clipbin (Folders active),
   right = Effects/Info/Segment (Effects active), bottom = Mixer, center = Editor.
2. Click each inactive tab → its panel comes forward; the region size does **not** change.
3. Confirm a region with a single panel **still shows its tab header**.
   ✅ All tab activations bring the correct panel forward; single-panel groups show a tab.

### V2 — Drag-to-dock between regions, with preview (SC-002)

1. Drag a right-rail panel by its tab toward the bottom region; confirm a **drop preview** highlights the
   target before release; drop it.
2. Confirm the panel now lives in the bottom region and the **right rail reflows** with no leftover gap.
3. Repeat into the left region and beside the center (see V3).
   ✅ Panel lands in the previewed location every time; source region reflows cleanly.

### V3 — Pinned center: drop beside the Editor (SC-005)

1. Drag a panel onto the **center**; confirm the preview shows a **split beside** the Editor (not a tab in
   the Editor's group).
2. Drop it → center shows **Editor + panel side-by-side**; the Editor stays visible.
3. Attempt to drag the Editor tab out / close it → **not possible** (pinned, locked group). Drag the
   docked panel back out → center returns to Editor-only.
   ✅ Editor never hidden behind a tab; center never without the Editor.

### V4 — Edge-drop orientation & reorder (SC-003)

1. Drop a panel on a region's **left/right** edge → two **side-by-side** groups with a vertical splitter.
2. Drop a panel on a region's **top/bottom** edge → two **stacked** groups with a horizontal splitter.
3. Resize the new splitter (S3 behavior: clamps at min/max, no zero-size).
4. Drag a tab among its siblings → **reorder**; the active tab is preserved.
   ✅ Split orientation follows the drop edge; one level only; splitter resizes; tabs reorder.

### V5 — Keyboard & assistive tech (SC-004)

1. Tab into a group's tab strip; use **Left/Right/Home/End** to move focus and **Enter/Space** to
   activate; confirm a screen reader announces the **selected** tab (tablist semantics).
2. Open a tab's **"Move to ▸ region"** command by keyboard, choose a target → panel relocates and the
   result is announced.
   ✅ Tabs are keyboard-operable; relocation has a keyboard path; states announced.

### V6 — Cancel a drag (SC-008)

1. Start dragging a panel, then release **outside any valid drop zone** (or press **Esc**, or drop on its
   own group). Confirm the panel returns to its origin, layout unchanged.
   ✅ No accidental moves.

### V7 — Theme & localization (SC-009)

1. Toggle dark/light mid-interaction (a tab active, a panel mid-relocate) → tab headers, drop previews,
   and splitters **restyle uniformly**; no unstyled areas.
2. Switch to **Vietnamese**; confirm tab labels, the move-to-region menu, and drop hints render diacritics
   intact, including **under tab overflow** (a group with many tabs stays usable).
   ✅ Uniform theming; Vietnamese + overflow intact.

### V8 — Session reset on reload (SC-006)

1. Rearrange the layout (group, drag, reorder), then **reload** the page.
2. Confirm the shell returns **exactly** to the S4 default (one tab group per region) — not the last
   arrangement, not the S3 stacked layout.
   ✅ No cross-session persistence; reload = S4 default.

### V9 — No S2/S3 regression (SC-007)

1. Re-run resize, show/hide via the **View menu**, and collapse/expand from S3 → all still work on the
   tab-grouped regions.
2. Confirm both header tiers, the status bar, `Editor`-flag gating, and the ≥/<1024px behavior are intact.
3. The existing S2 + S3 Vitest/Playwright suites stay green.
   ✅ Baseline preserved alongside the new interactions.

## Definition of Done (manual checklist)

- [ ] V1–V9 pass on a ≥1024px viewport; tab overflow + <1024px scroll checked.
- [ ] `pnpm test`, `pnpm test:a11y` (both themes), `pnpm e2e`, `pnpm lint`, `pnpm typecheck` all green.
- [ ] No new dependency; Dockview tab + drop chrome themed via token-mapping only (no raw hex).
- [ ] `disableDnd` removed (drag on); `disableFloatingGroups` kept; whole-group drag, deep nesting, and
      persistence confirmed **off** (FR-015).
- [ ] `docs/architecture/overview.md` updated (tabs + drag-dock; pinned center; session-only).
