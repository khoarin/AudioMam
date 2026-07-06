# Research: Native Dockview Shell

Phase 0 decisions grounding the rewrite. Source: Dockview docs (https://dockview.dev/docs/core/overview and linked pages), `dockview-react@6.6.1` already vendored, and the current code under `apps/web/src/features/shell/`.

## R1 — Theme application in dockview-react 6.6.1

- **Decision**: Keep the **class-based** theming used today: host carries `dockview-theme-light` (the built-in base supplying the full `--dv-*` structural set) **plus** `dockview-theme-audiomam` (our override mapping every consumed colour var to a semantic token). Pass `colorScheme` from the theme store via the component `theme` prop so the engine adapts content heuristics. Keep `apps/web/src/styles/dockview-theme.css` essentially as-is.
- **Rationale**: Verified against 6.6.1 (existing code comment). The docs' "import `themeAbyss` object" form is a newer API surface; the className approach is correct for this version and already satisfies §VIII (no raw hex, tokens switch with `[data-theme]`). This is the minimal-risk path and is fully compliant.
- **Alternatives considered**: (a) Adopt a stock theme object as-is — rejected by spec clarification (violates §VIII no-hex). (b) Fork CSS — rejected by §VIII.

## R2 — Native drag-and-drop, splitting, tab reorder

- **Decision**: Enable Dockview's built-in DnD by simply **not** subscribing any `onWillDragPanel` / `onWillDragGroup` / `onWillShowOverlay` guards. Remove `dockDrag.ts` and the guard wiring. Splitting and tab reorder come for free.
- **Rationale**: "Drag and drop is built in with no required configuration" (overview). Today's guards are exactly what veto legal drops (the reported bugs). Removing them satisfies FR-002/SC-001.
- **Alternatives considered**: Keep guards but loosen them — rejected; FR-003 mandates removal and the goal is zero custom veto logic.

## R3 — Floating (and popout) groups

- **Decision**: Use native floating via the group/panel API and the default `floatingGroupDragHandle: 'titlebar'`. Expose float through Dockview's built-in right-header control (and the FR-012 keyboard menu). Popout is best-effort where the browser supports it.
- **Rationale**: Floating groups are a documented built-in (`addFloatingGroup`, `group.api.location`). Replaces the bespoke auto-hide rail/peek overlay (deleted, out of scope per clarification). Floating cannot be maximized (documented limitation) — acceptable.
- **Alternatives considered**: Re-create auto-hide on top of native — rejected (out of scope, against the cleanup goal).

## R4 — Default tabs + native header controls

- **Decision**: Drop `DockTabs` (custom tab) and rely on Dockview's `defaultTabComponent` (built-in). Use built-in header controls for maximize/float/close. The only header action component retained is a slim `rightHeaderActionsComponent` for the FR-012 a11y menu.
- **Rationale**: FR-005 requires default tabs + native controls; the custom underline-tab was part of the bespoke layer causing issues.
- **Alternatives considered**: Keep custom tabs for the minimal underline look — rejected; theming via `--dv-*` tokens already delivers the flat look (§XV) without a custom tab component.

## R5 — Accessibility layer (FR-012) sizing

- **Decision**: Build a **thin** keyboard/ARIA layer: (1) a `rightHeaderActionsComponent` menu (shadcn `DropdownMenu`, keyboard-operable) offering **Move to group / Float / Close** for the active panel, implemented with `panel.api.moveTo({ group, position })`, `group.api.location`, and `panel.api.close()`; (2) a slimmed `floatingA11y.ts` that tags floating-group DOM with `role="dialog"`/window role + an accessible name. Verify native splitter ARIA in Playwright; supplement only if it falls short.
- **Rationale**: Dockview exposes programmatic `moveTo` (panel & group API) — confirmed in docs — so keyboard parity for drag actions is achievable without re-introducing geometry/guards. §VI is non-negotiable and §I sanctions this layer.
- **Alternatives considered**: Native-only a11y — rejected (clarification chose to keep the layer; native keyboard docking is not documented as complete).

## R6 — View-menu show/hide via native add/remove (FR-009)

- **Decision**: `ViewMenu` keeps a session-only Zustand `visibility` map. On toggle: visible→hidden calls `api.getPanel(id)?.api.close()`; hidden→visible calls `api.addPanel(...)` at the panel's default placement. No custom "visibility engine" reconciliation beyond this add/remove.
- **Rationale**: Satisfies FR-009 and the "never permanently empty" guarantee (FR-013) using native panel lifecycle. Editor is in the View menu now (it is no longer always-on — FR-013), so `panelRegistry` `hideable` becomes `true` for all panels.
- **Alternatives considered**: Mirror full layout into Zustand — rejected (§III single source of truth: Dockview owns the live layout).

## R7 — Reset-to-default & in-memory-only layout (FR-007/FR-008)

- **Decision**: A "Reset layout" command (View menu) calls `api.clear()` then the default-arrangement builder. No `toJSON`/`fromJSON` persistence; a full reload naturally returns to default since nothing is stored.
- **Rationale**: Matches the clarified scope (persistence deferred). `clear()` + rebuild is the documented way to reset.
- **Alternatives considered**: Persist to localStorage now — rejected (constitution §I gate; deferred to Workspaces feature).

## R8 — Modules to delete vs keep

- **Decision**: DELETE `dockDrag.ts`, `DockTabs.tsx`, `PanelActionsMenu.tsx`, `PanelMoveMenu.tsx`, `RegionCollapseControl.tsx`, `AutoHideRail.tsx`, `PeekOverlay.tsx`, `autoHideStore.ts`, `floatPanel.ts`, `DockRegion.tsx`; SIMPLIFY `WorkspaceDock.tsx`, `panelRegistry.ts`, `panelLayoutStore.ts`, `types.ts`, `floatingA11y.ts`. KEEP all chrome (AppBar, Toolbar, StatusBar, SideNav, Customize*, commandRegistry, toolbar/icon stores) untouched (FR-010).
- **Rationale**: This is the concrete realization of FR-003 (dock-internal only) and the SC-002 net-code-reduction target.
- **Alternatives considered**: Incremental loosening — rejected; spec mandates removal, and a clean rebuild is lower-risk than half-removed guards.
