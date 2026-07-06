# Phase 1 Data Model: Panel Resize & Show/Hide (Sprint 3)

**Feature**: `007-panel-resize-show-hide` | **Date**: 2026-06-22 | **Plan**: [plan.md](plan.md)

This sprint is **front-end only** with **no persistence** (FR-009) and **no server entity** — there is
no database, migration, or API shape. The "data model" is the set of **front-end view-model / UI-state
types** that drive panel resize, show/hide, and collapse. All of it is **session-scoped in-memory**
(Zustand, no `persist`); a reload reconstructs defaults from the static registry. Types extend the
existing S2 shell types (`apps/web/src/features/shell/types.ts`) — additive, no breaking change.

## Entities (front-end UI state & config)

### 1. PanelDefinition (extended from S2 — static config)

The S2 registry entry, extended with the sizing/visibility metadata S3 needs. Still the **single source
of the region map** (SC-007). Order within a region follows the mockup.

| Field | Type | Notes |
|---|---|---|
| `id` | `PanelId` | Existing. Stable identity (folderTree, search, clipbin, editor, effects, info, segment, mixer). |
| `titleKey` | `string` | Existing. i18n key `shell.panel.*`. |
| `region` | `RegionId` | Existing. Default region (`left`/`center`/`right`/`bottom`). |
| `flag?` | `string` | Existing. Only `editor` uses `'Editor'`. |
| `group?` | `string` | Existing. (Right-inspector grouping; informational in S3.) |
| `hideable` | `boolean` | **New.** `false` only for `editor` (center always-on, FR-004). All others `true`. |
| `defaultSize` | `number` | **New.** Default extent (px) of the panel's region branch (e.g., left 240, right 288, bottom 160 — matching S2's `w-60`/`w-72`/`h-40`). |
| `minSize` | `number` | **New.** Region minimum (FR-002); keeps splitter grabbable/content legible. |
| `maxSize?` | `number` | **New.** Optional region maximum (FR-002); prevents starving neighbors. |
| `growPriority` | `boolean` | **New.** `true` only for `editor`/center — absorbs window-resize slack (FR-016). |

> Validation/derivation rules: every panel except `editor` has `hideable: true`; exactly one panel
> (`editor`) has `growPriority: true`; `minSize ≤ defaultSize ≤ maxSize` where `maxSize` is set; the
> registry remains the canonical region map (no per-panel layout code elsewhere).

### 2. RegionLayoutState (session — per region)

Runtime state for each of the **left / right / bottom** regions (the center is always-on and excluded).

| Field | Type | Notes |
|---|---|---|
| `region` | `'left' \| 'right' \| 'bottom'` | Collapsible/hideable regions only. |
| `collapsed` | `boolean` | Collapsed to a header-only strip, slot preserved (FR-007). |
| `preCollapseSize` | `number \| null` | Size just before collapsing, restored on expand (FR-008). `null` when never collapsed. |
| `currentSize` | `number` | Current region extent (px) after user resizes (FR-001); session-only. |

State transitions (within session):

```text
expanded ──collapse──▶ collapsed     (record preCollapseSize = currentSize; shrink to strip)
collapsed ──expand───▶ expanded      (currentSize = preCollapseSize; clear/keep remembered)
expanded ──drag──────▶ expanded      (currentSize clamped to [minSize, maxSize])
any ──reload─────────▶ default       (state discarded; rebuilt from registry — FR-009)
```

### 3. PanelVisibilityState (session — per hideable panel)

| Field | Type | Notes |
|---|---|---|
| `panelId` | `PanelId` | Any panel with `hideable: true` (all except `editor`). |
| `visible` | `boolean` | Shown/hidden, toggled from the View menu (FR-004/FR-005). Defaults to `true`. |

State transitions (within session):

```text
visible ──hide (View menu)──▶ hidden    (removePanel; region reflows — FR-005/FR-006)
hidden  ──show (View menu)──▶ visible   (addPanel at registry default region/order/size — FR-005/FR-008)
any     ──reload────────────▶ visible   (default; rebuilt from registry — FR-009)
```

> Note the asymmetry (FR-008): **re-show** returns to the **registry default** size; **expand** returns
> to the **remembered pre-collapse** size. These are deliberately different and modeled separately
> (PanelVisibilityState vs. RegionLayoutState).

### 4. PanelLayoutStore (Zustand — session, NOT persisted)

The single client/UI store the View menu, splitters, and collapse controls read/write. **No `persist`
middleware, no server data** (§III). Components subscribe via **selectors**.

| Slice | Shape | Notes |
|---|---|---|
| `visibility` | `Record<PanelId, boolean>` | Per-panel shown/hidden; `editor` always `true`. |
| `regions` | `Record<'left'\|'right'\|'bottom', RegionLayoutState>` | Collapse + size state. |
| `setVisible(panelId, visible)` | action | Toggles a panel; immutable update; syncs to Dockview. |
| `collapseRegion(region)` | action | Records `preCollapseSize`, sets `collapsed: true`. |
| `expandRegion(region)` | action | Restores `preCollapseSize`, sets `collapsed: false`. |
| `setRegionSize(region, size)` | action | Persists a drag result (clamped) for the session. |
| `resetToDefault()` | action | Rebuilds from the registry (used on mount; equals reload state). |

> All updates immutable (spread/Immer); no derived state stored — derive (e.g., "is region empty",
> "menu checkmark") in selectors/at render (§III). The store is plain state + actions, importable
> without React, and unit-testable (no persistence side effects).

### 5. Dockview grid mapping (derived, not stored)

How the registry + store project onto the Dockview layout (D2/D4). This is computed at build/`onReady`,
not a stored entity:

| Concept | Dockview expression |
|---|---|
| Region geometry (FR-017) | Top branch `left \| center \| right` over full-width `bottom` branch |
| Stacked rail panels (FR-003) | Each co-located panel = its own group, stacked vertically (splitter between) |
| Center always-on (FR-004/FR-007) | `editor` group `locked: true`; not in View menu; no collapse control |
| Sizing (FR-016/FR-002) | center `growPriority`; rails/bottom fixed; `minimum/maximumWidth/Height` |
| Disabled S4–S7 (FR-014) | drag-dock/float/popout/tab-add off; no `toJSON` persistence (FR-009) |

## Out of scope (not modeled here)

- **No persisted layout / workspace entity** — S7 (FR-009).
- **No tab-group, floating-window, or dock-target state** — S4/S5 (FR-014).
- **No server/API entity, no DB, no migration** — front-end only this sprint.
