# Phase 1 Data Model: Compact Tabs & Floating-Panel Actions Fix

This feature introduces **no new data entities, no persistence, and no API**. It changes the **presentation**
of an existing element (panel tabs) and the **behavior** of an existing menu (the floating-panel actions
menu), reusing already-defined state. The "model" below documents the affected presentation states and the
reused runtime state so the implementation and tests share one vocabulary.

---

## Presentation state: Tab visual state *(existing — `DockTabs.tsx`)*

A panel tab's appearance is derived (not stored) from existing runtime values.

| Aspect | Source | Compact-tab treatment (new) |
|---|---|---|
| Active / inactive | the tab's **group active panel** (existing `active` state) | active → accent **underline** + `text-foreground` (+`font-medium`); inactive → `text-muted-foreground`, transparent underline |
| Size | static classes | compact: ~12px text (`text-xs`), reduced padding (~`px-2 py-1`) |
| Label | `PANEL_REGISTRY[id].titleKey` (i18n) | unchanged; `truncate` retained for long / Vietnamese labels |
| Focus | roving `tabindex` + `focus-visible` ring | unchanged (a11y preserved) |

- **No state shape change.** `active`, the roving tabindex, `role="tab"`, and keyboard handlers are exactly
  as Sprint 4; only the className/visual mapping changes.
- **Validation/invariants**: the active tab MUST remain visually distinguishable (accent underline +
  AA-contrast text) in both themes; long/vi labels MUST truncate within the compact tab without breaking the
  strip.

## Behavior: Floating-panel actions menu *(existing — `PanelActionsMenu.tsx`)*

The per-panel `...` menu's **contents depend on the panel's location** (docked vs floating). This feature
fixes its **visibility on a floating window** and **adds Auto-hide** to the floating branch.

| Panel location | Actions offered (after this feature) |
|---|---|
| Docked (non-Editor) | Float, Auto-hide, Move-to-region *(unchanged)* |
| **Floating** | **Re-dock, Auto-hide, Move-to-region** *(Auto-hide is new on floats; Float is omitted while floating)* |
| Editor (pinned center) | none — menu not offered *(unchanged, FR-012 carried)* |

**Action semantics (reusing existing helpers — no new state):**

| Action (floating) | Effect |
|---|---|
| Re-dock | `redockTarget(panelId)` → `moveTo` default region/group; floating window closes *(S5, unchanged)* |
| **Auto-hide** | **re-dock first** (`redockTarget` + `moveTo`), **then** `autoHideStore.autoHide(panelId)` → panel collapses to its edge strip |
| Move-to-region | `resolveMoveTarget` + `moveTo` to the chosen region *(S5, unchanged)* |

- **Open behavior (the defect fix)**: the trigger MUST open its menu when clicked/keyboard-activated on a
  floating header, with the **content rendered above the floating window** (not clipped/behind), dismissable
  (click-away / Escape), focus moved in, each item announced — all via the reused shadcn `DropdownMenu` +
  `announce.ts`.
- **Reused state**: `autoHideStore` (session-only Zustand) — **unchanged shape**; a panel is either in the
  Dockview engine (docked/floating) **or** in `autoHideStore` (auto-hidden), never both (single ownership,
  §III). Dockview owns the docked + floating layout at runtime.

## Reused (unchanged) state

- **`autoHideStore`** — session-only auto-hidden entries (`panelId`, `edge`, `originRegion`, `peek`). No
  field added.
- **Dockview runtime layout** — groups, floating position/size, active panel. Not mirrored into Zustand.
- **`floatPanel` helpers** — `isFloating`, `redockTarget`, `canAutoHide`, `canFloat`. Reused as-is.

No persistence, no DB, no server entity, no new type beyond a typed handler for auto-hide-from-float.
