# Phase 1 Data Model: Float & Auto-hide Panels (Sprint 5)

**Feature**: `009-panel-float-autohide` | **Date**: 2026-06-24 | **Plan**: [plan.md](plan.md)

This sprint is **front-end only** with **no persistence** (FR-015) and **no server entity** — no database,
migration, or API shape. The "data model" is the set of **front-end UI/engine-state types** that drive
float and auto-hide. The **docked + floating layout tree (groups, tab order, splits, float position/size)
is owned by Dockview** as in-memory runtime state and is **NOT mirrored into Zustand** (§III). The one
**new** piece of state is the session-only **`autoHideStore`**, which owns exactly the panels that have
**left** the engine (single ownership — never duplicated). The reused S4 `panelLayoutStore`
(visibility/collapse/size) is unchanged. Types extend the existing shell types
(`apps/web/src/features/shell/types.ts`) — additive, no breaking change.

## Ownership map (who holds what)

| State | Owner | Persisted? |
|---|---|---|
| Group membership, tab order, active tab, split tree | **Dockview runtime** (rebuilt from registry on build) | No — rebuilt to S4 default on reload (FR-015) |
| Floating window (which panel, position, size, stacking) | **Dockview runtime** (floating group) | No — gone on reload (FR-015) |
| Auto-hidden panels (edge, origin region/group, peek mode) | **`autoHideStore`** (new, session) | No (session) |
| Panel visibility (shown/hidden) | `panelLayoutStore` (S3/S4, reused) | No (session) |
| Region collapse + remembered/current size | `panelLayoutStore` (S3/S4, reused) | No (session) |
| Default placement (region + group, reset/pin target) | `panelRegistry` (static config) | n/a (static) |
| Transient drag/re-dock preview | Dockview overlay + S4 `DragIntent` | No (exists only during a drag) |

## Entities (front-end UI/engine state & config)

### 1. FloatingPanel (Dockview-owned runtime — derived, not stored)

A single panel detached into a floating group overlaying the dock. **Not a stored object** — it is a
Dockview floating group, read from the engine and themed by the token-mapped CSS.

| Concept | Shape / source | Notes |
|---|---|---|
| `panelId` | `PanelId` | The single floated panel (per-panel float — FR-001). |
| `position` / `size` | Dockview floating bounds | Movable + resizable, **clipped to the shell main area** (FR-002/FR-004). |
| `stacking` | Dockview z-order | Multiple floats independent; most-recent on top (FR-008). |

> Created by `api.addFloatingGroup(panel, …)` from the **Float** command only (no drag-out-to-float —
> FR-016). Re-dock by drag reuses the S4 drop preview; re-dock by command returns to the **registry
> default** group (FR-005/FR-006). The Editor can never be floated (FR-012).

### 2. AutoHideEntry (new — `autoHideStore`, session only)

One auto-hidden panel that has **left its Dockview group** and is represented by an edge strip. This is the
sprint's one genuinely new stored shape (single ownership — the panel is in the store **xor** the engine).

| Field | Type | Notes |
|---|---|---|
| `panelId` | `PanelId` | The auto-hidden panel (single panel — FR-009). |
| `edge` | `AutoHideEdge` (`'left' \| 'right' \| 'bottom'`) | Follows the panel's region; left/right → vertical strip, bottom → horizontal strip. |
| `originRegion` | `CollapsibleRegionId` | The region/group to **pin back** into (FR-011). |
| `peek` | `PeekMode` (`'none' \| 'hover' \| 'sticky'`) | Current reveal state of this panel's overlay (FR-010). |

> The Editor is excluded (`hideable:false`, pinned — FR-012). Pinning removes the entry and re-adds the
> panel to its registry-default group. A reload clears the store (FR-015).

### 3. PeekOverlay state (transient — derived from `AutoHideEntry.peek`)

The reveal of an auto-hidden panel as an overlay; behavior keyed by how it was opened.

| Mode | Opened by | Closes when | Notes |
|---|---|---|---|
| `hover` | pointer over the strip button | pointer leaves the overlay/strip | **transient** (FR-010). |
| `sticky` | click / Enter on the strip button | click-outside / Escape / re-trigger | **does not** close on pointer-leave; focus moves in, returns on Escape (FR-010/FR-013). |

> Renders the auto-hidden panel's **body by id** (reuses the `dockPanels` body component) above the docked
> content without permanently reflowing the layout.

### 4. PanelAction (new type — the bounded command vocabulary)

The `PanelActionsMenu` (extends S4 `PanelMoveMenu`) commands on each non-Editor tab.

```text
PanelAction =
  | 'float'        # detach into a floating window (FR-001)            — shown when docked
  | 're-dock'      # return a float to its S3/S4 default group (FR-006) — shown when floating
  | 'auto-hide'    # collapse the panel to its edge strip (FR-009)     — shown when docked (L/R/bottom)
  | 'pin'          # restore an auto-hidden panel to its group (FR-011) — shown when auto-hidden
  | MoveTarget     # 'left'|'right'|'bottom'|'center' move-to-region (S4 FR-012, retained)
```

> The Editor's tab shows **no** actions menu (pinned — FR-012). Drag re-dock (S4 preview) is separate from
> the `'re-dock'` command (which always targets the default).

### 5. New vocabulary types (added to `types.ts`)

Added alongside the existing `RegionId` / `PanelId` / S4 `DropZone`/`MoveTarget`:

```text
AutoHideEdge = 'left' | 'right' | 'bottom'                 (new — strip edge; bottom = horizontal)
PeekMode     = 'none' | 'hover' | 'sticky'                 (new — peek reveal state, FR-010)
PanelAction  = 'float' | 're-dock' | 'auto-hide' | 'pin' | MoveTarget   (new — command vocabulary)
AutoHideEntry = { panelId; edge; originRegion; peek }      (new — autoHideStore record)
```

> `floatPanel.ts` maps the **Float** / **Re-dock** commands to concrete Dockview calls
> (`addFloatingGroup` / `moveTo` the registry-default group). `defaultPlacementOf(panelId)` in
> `panelRegistry.ts` returns `{ region, groupRef }` for re-dock and pin targets.

### 6. PanelLayoutStore (Zustand — S3/S4, REUSED unchanged)

The session store keeps **visibility / collapse / size only** (see `007/data-model.md`). S5 adds **no new
slice here** — auto-hide is the **separate `autoHideStore`**, float is Dockview-owned. Show/hide continues
to work: hiding a floating or auto-hidden panel removes it; re-showing returns it to its **registry default
region/group** (S3 FR-005). No `persist`.

## State transitions (within session)

```text
# Float
panel P (docked) ──Float command──▶ P in a floating group, former group keeps its tabs   (FR-001/FR-003)
floating P ──drag header / edge──▶ moved / resized, clamped to the shell main area        (FR-002/FR-004)
floating P ──drag over dock (S4 preview)──▶ re-docked beside/as-tab at the drop target     (FR-005)
floating P ──Re-dock command──▶ docked at P's S3/S4 default region/group                   (FR-006)
floating P ──re-dock drag off-zone / Esc──▶ stays floating                                 (FR-007)
many floats ──interact with one──▶ that float to the front (most-recent on top)            (FR-008)

# Auto-hide
panel P (docked, L/R/bottom) ──Auto-hide command──▶ P leaves its group → autoHideStore entry + edge strip;
                                                    former group keeps its tabs; emptied region collapses  (FR-009/FR-003)
strip(P) ──hover──▶ peek:'hover' (transient overlay)                                        (FR-010)
peek:'hover' ──pointer leaves──▶ peek:'none' (slides back)                                  (FR-010)
strip(P) ──click / Enter──▶ peek:'sticky' (overlay stays; focus moves in)                   (FR-010/FR-013)
peek:'sticky' ──click-outside / Esc / re-trigger──▶ peek:'none' (focus returns on Esc)      (FR-010/FR-013)
auto-hidden P ──Pin command──▶ P re-added to its S3/S4 default group; entry removed          (FR-011)

# Pinned center
editor ──Float / Auto-hide──▶ not offered (no actions menu); never floats or auto-hides     (FR-012)

# Reset
any ──reload──▶ S4 default (one group/region, first active); floats gone; autoHideStore cleared  (FR-015)
```

## Out of scope (not modeled here)

- **No persisted layout / workspace entity** — S7 (FR-015); no `toJSON`, no browser storage.
- **No beyond-viewport / OS-window float, no multiple detached browser windows** — deferred; S43 (FR-016).
- **No drag-out-to-float gesture** — float is command-only (FR-016).
- **No toolbar/menu customization** — S6 (FR-016).
- **No whole-group float / auto-hide** — single panel only (FR-001/FR-009).
- **No server/API entity, no DB, no migration** — front-end only this sprint.
