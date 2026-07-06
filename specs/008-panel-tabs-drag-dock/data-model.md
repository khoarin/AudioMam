# Phase 1 Data Model: Panel Tabs & Drag-to-Dock (Sprint 4)

**Feature**: `008-panel-tabs-drag-dock` | **Date**: 2026-06-23 | **Plan**: [plan.md](plan.md)

This sprint is **front-end only** with **no persistence** (FR-014) and **no server entity** — no database,
migration, or API shape. The "data model" is the set of **front-end UI/engine-state types** that drive tab
grouping and drag-to-dock. Crucially, the **live layout tree (groups, tab order, active tab, splits) is
owned by Dockview** as in-memory runtime state and is **NOT mirrored into Zustand** (§III
single-source-of-truth). The reused S3 `panelLayoutStore` (visibility/collapse/size) is unchanged. Types
extend the existing shell types (`apps/web/src/features/shell/types.ts`) — additive, no breaking change.

## Ownership map (who holds what)

| State | Owner | Persisted? |
|---|---|---|
| Group membership, tab order, active tab, split tree | **Dockview runtime** (derived from registry on build) | No — rebuilt to S4 default on reload (FR-014) |
| Panel visibility (shown/hidden) | `panelLayoutStore` (S3, reused) | No (session) |
| Region collapse + remembered pre-collapse size + current size | `panelLayoutStore` (S3, reused) | No (session) |
| Default grouping (one group/region, first active) | `panelRegistry` (static config) | n/a (static) |
| Transient drag preview / move intent | Dockview overlay + transient `DragIntent` | No (exists only during a drag) |

## Entities (front-end UI/engine state & config)

### 1. TabGroup (Dockview-owned runtime — derived, not stored)

One region's set of co-located panels rendered as tabs. **Not a stored object** — it is read from the
Dockview model and rendered by the custom `DockTabs` component.

| Concept | Shape / source | Notes |
|---|---|---|
| `panels` | ordered `PanelId[]` | Tab order; from registry on build, mutable by drag-reorder (FR-008). |
| `activeTab` | `PanelId` | Exactly one active per group; first registry panel by default (FR-002/Q3). |
| `tabHeaderVisible` | always `true` | Rendered even for a single-panel group (Q4/FR-001) — the drag handle. |

> Derivation: the default groups come from `defaultGroupsByRegion()` (one group per region, registry
> order). After drags, Dockview is the source of truth; `DockTabs` reflects the engine's current group.
> This supersedes the current S3 build, which puts each co-located rail panel in its **own** stacked group.

### 2. PanelPlacement (Dockview-owned runtime — derived, not stored)

Where each panel currently lives, as changed by drag-to-dock / move command.

| Field | Source | Notes |
|---|---|---|
| `panelId` | `PanelId` | The panel. |
| `region` | `RegionId` | Current region (may differ from registry default after a move). |
| `groupId` | Dockview group ref | Which group within the region. |
| `tabIndex` | `number` | Order within the group. |

> Not mirrored into Zustand (§III). The **registry default** is the reset target (FR-014); a re-shown
> hidden panel returns to its **registry default region/group** (S3 FR-005 carried forward), not wherever
> it was last dragged.

### 3. DragIntent (transient — exists only during a drag)

The in-flight drag state used to render the drop preview and resolve the move on release.

| Field | Type | Notes |
|---|---|---|
| `panelId` | `PanelId` | The single panel being dragged (whole-group drag not supported — FR-004/FR-015). |
| `target` | `{ region: RegionId; zone: DropZone }` \| `null` | Current previewed drop location; `null` outside any valid zone. |
| `direction` | `SplitDirection \| 'within'` | `within` = add as a tab; `left/right/top/bottom` = one-level split (orientation = drop edge, FR-005). |

> Resolves on release: `within` → add tab; edge → one-level split (guarded by `dockDrag`). Release outside
> a valid zone, Esc, or drop on own group → no-op (FR-007/SC-008). The center group rejects `within`
> (locked) → coerced to an adjacent split beside the Editor (FR-010).

### 4. MoveTarget / SplitDirection / DropZone (new types — the bounded vocabulary)

Added to `apps/web/src/features/shell/types.ts`, alongside the existing `RegionId` / `PanelId`:

```text
RegionId         = 'left' | 'center' | 'right' | 'bottom'      (existing)
SplitDirection   = 'left' | 'right' | 'top' | 'bottom'         (new — edge → orientation, FR-005)
DropZone         = 'center' | SplitDirection                   (new — group-center = tab; edge = split)
MoveTarget       = RegionId                                    (new — PanelMoveMenu options, FR-012)
```

> `dockDrag.ts` maps a `MoveTarget`/`DropZone` to a concrete **Dockview position** (referenceGroup +
> direction). The center as a `MoveTarget`/drop resolves to "beside the Editor" (split), never `within`
> the locked editor group (FR-010).

### 5. Registry default grouping (static config — extended)

`panelRegistry.ts` gains a derivation helper; **no new per-panel field is required** because region +
order already determine the default group (the existing `group?: string` field — `'inspector'` on the
right rail — stays informational).

| Helper | Returns | Notes |
|---|---|---|
| `defaultGroupsByRegion()` | `Record<RegionId, PanelId[]>` | Panels per region in registry order; first = default active tab (FR-001/Q3). |

> The `editor` group is built **locked** (always-on, pinned — FR-010; already `group.locked = true` in
> S3), excluded from the View menu (S3 — `hideable: false`), and its tab is non-draggable/non-closable.

### 6. PanelLayoutStore (Zustand — S3, REUSED unchanged)

The session store keeps **visibility / collapse / size only** (see `007/data-model.md`). S4 adds **no new
slice** — placement/tab state is Dockview-owned (§III). Show/hide continues to work against tab groups
(hiding one tab removes that tab via a rebuild; the group keeps its others; an all-hidden region collapses
per S3 FR-006). No `persist`.

## State transitions (within session)

```text
# Tabs
group(active=A) ──click/keyboard tab B──▶ group(active=B)        (FR-002; region size unchanged)
panel P ──drop on group G's center──▶ G gains tab P (active)     (FR-003; not for locked center)
group ──drag tab to new index──▶ reordered tabs (active kept)    (FR-008)

# Drag-to-dock (single panel, one level)
panel P ──drop on region R edge e──▶ R splits into two groups    (orientation = e; FR-005)
panel P ──drop on center──▶ center splits: Editor | P            (beside, never a tab; FR-010)
panel P ──drag, release off-zone / Esc / own group──▶ no-op      (FR-007/SC-008)
last tab leaves group G ──▶ G removed; siblings/region reflow    (FR-009)
last panel leaves region R ──▶ R collapses to S3 minimal state   (FR-009)

# Keyboard relocation (accessible mirror)
panel P ──Move to ▸ region R (PanelMoveMenu)──▶ P relocated to R  (announced; FR-012)

# Reset
any ──reload──▶ S4 default (one group/region, first active)      (FR-014; Dockview rebuilt from registry)
```

## Out of scope (not modeled here)

- **No persisted layout / workspace entity** — S7 (FR-014); no `toJSON`.
- **No floating-window / popout / auto-hide state** — S5 (FR-015).
- **No whole-group placement object** — single-panel moves only (FR-004/FR-015).
- **No arbitrarily-nested split tree** — one level per region, guarded (FR-005/FR-015).
- **No server/API entity, no DB, no migration** — front-end only this sprint.
