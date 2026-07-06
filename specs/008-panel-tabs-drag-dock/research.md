# Phase 0 Research: Panel Tabs & Drag-to-Dock (Sprint 4)

**Feature**: `008-panel-tabs-drag-dock` | **Date**: 2026-06-23 | **Plan**: [plan.md](plan.md)

This sprint adds **no new dependency** (Dockview was adopted in S3) and **no NEEDS CLARIFICATION** remain
(six decisions resolved across two `/speckit-clarify` sessions, see spec `## Clarifications`). The
research below records the **design decisions** for enabling and bounding the two S4 interactions on the
**merged** S3 Dockview host, in the format Decision / Rationale / Alternatives.

> **Ground truth (current `apps/web` tree).** The S3 host is merged and wired: `WorkspaceShell` renders
> `<WorkspaceDock/>`; `WorkspaceDock.buildLayout` adds the editor first and `locked`, then builds each
> rail's 2nd+ panel as its **own stacked group** (`direction: 'below'`); `DockviewReact` is passed
> **`disableDnd`** and **`disableFloatingGroups`**; a `prefixHeaderActionsComponent` renders the collapse
> control. S4's deltas are scoped against exactly this code.

## R1 — Default arrangement: one tab group per region

- **Decision**: On dock build (`WorkspaceDock.buildLayout`), add each region's registered panels **into a
  single group** — change the rail 2nd+ panel position from today's `{ direction: 'below' }` (own group)
  to **`{ position: { referenceGroup, direction: 'within' } }`** — producing **one tabbed group per
  region** with the **first panel in `panelRegistry` order active** (left→folderTree, right→effects,
  bottom→mixer, center→editor). This is the S4 default a reload resets to (FR-001/FR-014). Derive the
  grouping from the existing `panelRegistry` order via a new `defaultGroupsByRegion()` helper — no
  per-region layout code elsewhere.
- **Rationale**: Realizes the originally-intended S2 "tab strip" (Q3) with the registry as the single
  source of the region map (consistent with S3). Supersedes S3's "each co-located panel = its own stacked
  group" build with a one-line position change; everything else (geometry FR-017, sizing/constraints
  FR-016) is inherited from the current `buildLayout`.
- **Alternatives**: *Keep S3 stacked-with-splitters as default, tabs only on user grouping* — rejected by
  Q3 (default should be tab groups). *Add a `group` field to every registry entry* — unnecessary; region
  and order already determine the default group, and the existing `group: 'inspector'` marker on the right
  rail is informational; `editor`'s group stays as-is.

## R2 — Enable drag-to-dock, bounded to the clarified surface

- **Decision**: **Remove the `disableDnd` prop** from `DockviewReact` (S3 set it to keep drag off) to turn
  on Dockview tab dragging, and **bound** it:
  - **Single-panel only** — allow dragging a panel by its **tab**; **disable group-header drag** so a
    whole group can't be moved at once (FR-004/FR-006/Q6).
  - **Float/popout off** — **keep `disableFloatingGroups`** (already passed); do not call
    `addPopoutGroup`/`addFloatingGroup` (S5 stays off, FR-015).
  - **One-level split** — guard drops with **`onWillDrop`/`onWillDrag`** (in `dockDrag.ts`) so an
    edge-drop can split a region into **two** groups but cannot create a deeper nested branch; reject (or
    coerce) drops that would exceed one level of splitting within a region (FR-005/FR-015).
  - **Edge-drop orientation = native** — Dockview's left/right/top/bottom drop zones already map to
    vertical/horizontal splits, satisfying Q5 (left/right→side-by-side, top/bottom→stacked) with its
    built-in **drop preview overlay** (token-themed in R6).
- **Rationale**: Reuses Dockview's drag/drop + overlay (reuse-before-build, §I) while keeping the
  delivered surface exactly the clarified bounded set so S4 stays independently testable (FR-015). Guards
  live in one typed module, unit-testable without the DOM.
- **Alternatives**: *Accept Dockview's full free-nesting* — rejected (Q2 bounded; would expose deep nests
  and break the "one level" acceptance tests). *Hand-build drag/drop* — rejected (reinvents Dockview).
  *Disable group-drag by removing the group header* — rejected (the header carries the tabs and the
  always-show tab affordance, Q4); instead suppress the group **drag source** while keeping tab drag.

## R3 — Pinned center: drop **beside** the Editor, never as a tab

- **Decision**: Keep the **editor group `locked: true`** (already set in S3 — `editorPanel.group.locked =
  true` — for no-hide/no-collapse). In S4 `locked` additionally makes the center group **reject
  tab-drops**, so a panel dropped on the center **docks beside the Editor** as a new adjacent group (a
  one-level split, orientation following the drop edge) — the Editor is never placed behind a tab
  (FR-010/SC-005). The Editor's own tab is rendered **non-draggable and non-closable**.
- **Rationale**: Achieves "center always-visible" (Q1) through engine configuration rather than custom
  geometry — a locked Dockview group is exactly "can't add tabs here, can't tear this out." Verified in
  the spike that a locked group still accepts an adjacent edge-drop.
- **Alternatives**: *Allow tab-grouping with the Editor* — rejected (Q1; hides the Editor behind a tab).
  *Make the center not a drop target at all* — rejected (plan.md lists center as a target; drop-beside is
  the right middle ground). *Custom drop-zone math to force a split* — rejected (the `locked` flag already
  yields the behavior; no bespoke geometry needed).

## R4 — Tab accessibility: build the ARIA/keyboard layer (verify-not-assume)

- **Decision**: Dockview tab headers are plain `div`s with **no tablist semantics** and **pointer-only**
  navigation. Supply a **custom tab component** (`DockTabs.tsx`) via Dockview's tab-component slot
  (`defaultTabComponent` / `tabComponents` on `DockviewReact`, alongside the existing
  `prefixHeaderActionsComponent`) that renders the group's tabs as a proper **`role="tablist"`** with
  `role="tab"` headers and `role="tabpanel"` bodies, **roving `tabindex`**, **Left/Right/Home/End** to
  move focus, **Enter/Space** to activate, and announced **`aria-selected`**. A **Playwright + axe spike
  is the first task** to confirm the gap and that the custom layer closes it; any shortfall is **built on
  top of Dockview**, never deferred (FR-012/FR-018).
- **Rationale**: a11y is NON-NEGOTIABLE (§VI) and the constitution's Dockview rule explicitly says to
  "verify the engine's … keyboard/ARIA and build a layer on top if it falls short." Mirrors S3's
  splitter a11y gap-layer pattern for sashes.
- **Alternatives**: *Trust Dockview's default tabs* — rejected (not keyboard-operable, no tablist roles).
  *Swap engines for a more accessible tab lib* — rejected (single-engine strategy; would break docking).

## R5 — Keyboard relocation: the "Move panel to region" command

- **Decision**: Because pointer drag is not keyboard-operable, add a **`PanelMoveMenu`** — a
  keyboard-reachable command on each tab (a shadcn `DropdownMenu` action in the tab) listing **Move to ▸
  Left / Right / Bottom / Center**. Selecting a target relocates the panel via the **Dockview API** (move
  the panel to the target region's group, mapped in `dockDrag.ts`), announcing the result. This is the
  accessible mirror of drag-to-dock (FR-012).
- **Rationale**: Drag-and-drop has no robust keyboard equivalent; an explicit command is the standard
  accessible pattern and is fully testable in RTL (no geometry). Reuses the shadcn menu already used by
  the View menu.
- **Alternatives**: *Keyboard-simulated drag* (grab/move/drop via keys) — rejected (fragile, hard to
  announce, poor AT support). *No keyboard relocation* — rejected (violates §VI; FR-012 requires it).

## R6 — Theming the tab + drop chrome via token-mapping

- **Decision**: **Extend the S3 `dockview-theme.css`** (the host already carries the
  `dockview-theme-light dockview-theme-audiomam` classes) to map the Dockview **tab** variables (active
  vs. inactive tab background/foreground/border) and the **drop-target/preview overlay** variables
  (`--dv-*`) to the S1 semantic tokens, in **both** themes — the §VIII-permitted "set a CSS variable,
  utilities read it" pattern for theming a third-party widget. No raw palette/hex; tabs and drop previews
  are visually indistinguishable from native chrome and restyle uniformly on theme toggle (FR-013/SC-009).
- **Rationale**: Continues the exact mechanism S3 established for sashes/headers; the only new surface is
  the tab + drop-overlay variables. Keeps §XV calm/flat while leaving the active-tab and drop affordances
  visibly discoverable (§XV.a).
- **Alternatives**: *Fork Dockview CSS / raw hex overrides* — rejected (§VIII blocker). *Inline styles per
  tab* — rejected (not token-bound; review blocker).

## R7 — No persistence: rebuild the S4 default on reload

- **Decision**: **Dockview owns the live layout** (groups, tab order, active tab, splits) as in-memory
  runtime state; it is **not** serialized (`toJSON`) and **not** mirrored into Zustand (§III
  single-source-of-truth). On mount/reload, `WorkspaceDock` **rebuilds the S4 default** (R1) from the
  registry via the existing `handleReady` → `rebuild` path; the reused `panelLayoutStore` supplies session
  visibility/collapse/size only. Reload therefore returns to the S4 default, not the user's last
  arrangement (FR-014/SC-006).
- **Rationale**: Persistence is Workspaces (S7); duplicating Dockview's tree into Zustand would violate
  the single-cache rule and create drift. Matches S3's session-only posture (the store already has no
  `persist`).
- **Alternatives**: *Persist `toJSON` to storage* — rejected (that is S7). *Mirror placement into Zustand*
  — rejected (§III; two sources of truth).

## R8 — Testing strategy (test-first, split by capability)

- **Decision**:
  - **RTL (jsdom)** — `DockTabs` tablist ARIA + roving-tabindex keyboard switching; default
    one-group-per-region build with the first tab active; `PanelMoveMenu` relocation + announcement;
    ViewMenu interplay (hiding one tab keeps the group); `dockDrag` guard logic as a pure unit.
  - **vitest-axe** — both-theme audit including tab headers and the drop overlay.
  - **Playwright** — drag a panel region→region with the drop preview; edge-orientation (L/R→side-by-side,
    T/B→stacked); drop **beside** the pinned Editor (split, not tab); tab reorder; **drag-cancel returns to
    origin**; **reload→reset-to-S4-default**; tab overflow remains usable; ≥/<1024px preserved.
  - **Regression** — all S2 + S3 shell/e2e suites stay green (FR-016).
- **Rationale**: jsdom has no layout engine, so geometry/drag must be Playwright; tab **state**, ARIA, and
  the move command are deterministic in RTL — the constitution's explicit split for Dockview work (§IX).
- **Alternatives**: *Assert pixel sizes in jsdom* — rejected (unsupported, flaky). *E2E-only* — rejected
  (slower, weaker on ARIA/state assertions).

## Resolved unknowns

| Unknown (from Technical Context) | Resolution |
|---|---|
| How to make co-located panels a tab group by default | R1 — switch rail 2nd+ panel from `direction:'below'` to `within`; first registry panel active |
| How to enable drag yet stay bounded (no float/deep-nest/whole-group) | R2 — remove `disableDnd`; keep `disableFloatingGroups`; `onWillDrop`/`onWillDrag` guards; suppress group-drag |
| Keep the center always-visible as a drop target | R3 — editor group already `locked` rejects tab-drops, accepts adjacent split (drop-beside) |
| Tab keyboard/ARIA sufficiency | R4 — insufficient; build `DockTabs` tablist layer via `defaultTabComponent` (verify-not-assume, FR-018) |
| Keyboard equivalent of drag | R5 — `PanelMoveMenu` "Move to region" command via Dockview API |
| Theming tab + drop chrome | R6 — extend S3 token-mapping CSS to tab + drop-overlay `--dv-*` variables |
| Persistence of placement/tab state | R7 — none; Dockview-owned, rebuilt to S4 default on reload (FR-014) |
| Test split for tabs vs drag | R8 — RTL/axe for state+ARIA, Playwright for geometry/drag/reload |
