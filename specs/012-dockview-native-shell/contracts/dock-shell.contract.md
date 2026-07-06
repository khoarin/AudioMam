# UI/Behavioral Contract: Native Dockview Shell

The dock is a UI surface; its "contract" is observable behavior + accessibility, verified by RTL (state/ARIA) and Playwright (geometry/drag/float). Each clause maps to spec requirements and is independently testable.

## C1 — Native arrangement (FR-001, FR-002 · US1)
- On load, the dock shows the default arrangement: Editor (center), folderTree/search/clipbin (left tabs), effects/info/segment (right tabs), mixer (bottom). First tab in each group is active.
- Dragging a panel tab over another group shows **Dockview's native drop overlay** and docks on drop. No drop is vetoed.
- Dragging a tab to an edge splits the grid (native). Dragging within a tab strip reorders tabs.
- **Test**: Playwright — drag between groups, split to side, reorder; assert resulting group/tab structure. No custom guard intercepts.

## C2 — Floating groups (FR-004 · US2)
- A docked group can be floated via the native control; the floating group can be moved, resized, and re-docked.
- `group.api.location` reflects `floating` while floated and `grid` after re-dock.
- **Test**: Playwright — float, move/resize, re-dock; assert location transitions.

## C3 — Default tabs + native controls (FR-005)
- Group headers render Dockview's **default** tabs; header exposes native maximize/float/close.
- No bespoke tab component is present in the DOM (no `DockTabs`).
- **Test**: RTL/Playwright — header controls present and operable; custom tab markup absent.

## C4 — Theme follows app light/dark (FR-006 · US3)
- The dock host carries `dockview-theme-light dockview-theme-audiomam`; every consumed `--dv-*` colour resolves to a semantic token (`var(--background)`, etc.). Switching `[data-theme]` on `<html>` re-themes the dock with no flash of unthemed dock.
- No raw hex / forked Dockview CSS is introduced.
- **Test**: RTL — assert `--dv-*` map to `var(--…)` tokens; Playwright — toggle theme, assert dock colours change; SC-004 first-paint check.

## C5 — Recoverable layout (FR-007, FR-008, FR-009, FR-013 · US3, Edge Cases)
- View menu lists **all** panels (including Editor) as toggles; toggling off closes the native panel, toggling on re-adds it at its default placement.
- A **Reset layout** command restores the default arrangement (`api.clear()` + rebuild).
- Closing every panel is allowed (no pinning); the View menu can always re-add any panel, so the dock is never permanently empty.
- A full reload returns to the default arrangement (no persistence).
- **Test**: RTL — toggle each panel off/on, reset; assert presence. Playwright — close all, re-add via View menu.

## C6 — Accessibility layer (FR-012, §VI · SC-006)
- Every drag action has a keyboard-reachable equivalent via the right-header actions menu: **Move to group**, **Float**, **Close** (operable by keyboard, accessible names, focus managed).
- Floating windows expose a window/dialog role and an accessible name (e.g., "<Panel> window").
- Splitters are keyboard-operable / expose ARIA (native verified; supplemented if short).
- `prefers-reduced-motion` is respected in dock chrome.
- **Test**: RTL + axe (no violations) for the header menu and floating-window naming; Playwright keyboard-only move/float/close.

## C7 — Removal of the bespoke layer (FR-003, FR-011 · SC-002)
- The modules listed in `plan.md` (DELETE set) are removed; no `onWill*` drag guards, no region min/max constraints, no auto-hide rail/peek, no collapse-to-strip, no custom move menu, no custom tabs remain.
- Remaining dock code maps directly to documented Dockview APIs (+ the C6 a11y layer).
- **Test**: repo check / unit — deleted files absent; `WorkspaceDock` contains no `setConstraints`/`onWillShowOverlay`/`locked` usage.
