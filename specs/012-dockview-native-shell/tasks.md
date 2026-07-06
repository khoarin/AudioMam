---
description: "Task list for Native Dockview Shell (Remove Custom Dock Layer)"
---

# Tasks: Native Dockview Shell (Remove Custom Dock Layer)

**Input**: Design documents from `specs/012-dockview-native-shell/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/dock-shell.contract.md, quickstart.md

**Tests**: INCLUDED — the constitution makes test-first NON-NEGOTIABLE (§VIII/§IX). Per §IX, state/ARIA/view-menu/theme are tested in Vitest + RTL; drag/float/resize geometry in Playwright (jsdom has no layout engine).

**Organization**: Grouped by user story. US1 (native docking) is the MVP. All paths are under `apps/web/`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1 / US2 / US3 for story phases; Setup/Foundational/Accessibility/Polish carry no story label

## Path Conventions

- App code: `apps/web/src/features/shell/`, `apps/web/src/components/shell/`, `apps/web/src/styles/`
- Tests: `apps/web/tests/shell/`, `apps/web/tests/a11y/`, `apps/web/e2e/`
- i18n: `apps/web/src/i18n/locales/{en,vi}.json`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish a baseline and the strings the new dock needs.

- [x] T001 Capture a baseline by running `pnpm test` and `pnpm test:e2e` in `apps/web`; record which existing specs cover removed behavior (auto-hide, region collapse, drag-guard, custom tabs, move menu) for deletion in T007/T008.
- [x] T002 [P] Add i18n keys for the new dock actions — `shell.view.resetLayout`, `shell.dock.actions.{move,float,close}`, `shell.float.window` — in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` (Vietnamese diacritics intact, §VII).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Remove the bespoke layer and stand up a minimal native Dockview host. **No user story can begin until this is complete.**

**⚠️ CRITICAL**: Realizes FR-003 (delete dock-internal overrides) and the bare native scaffold all stories build on.

- [x] T003 Prune `apps/web/src/features/shell/types.ts`: remove `CollapsibleRegionId`, `COLLAPSIBLE_REGION_IDS`, `RegionLayoutState`, `SplitDirection`, `DropZone`, `MoveTarget`, `DragIntent`, `AutoHideEdge`, `PeekMode`, `PanelAction`, `AutoHideEntry`; keep `PanelId`, `PanelDefinition`, and all chrome types (per data-model.md).
- [x] T004 [P] Simplify `apps/web/src/features/shell/panelRegistry.ts`: keep the panel list and `panelsInRegion`/`defaultGroupsByRegion` (seed for the default arrangement); set `hideable: true` for **every** panel including `editor` (FR-013); delete `REGION_DEFAULTS`, `RegionSizing`, and `defaultPlacementOf` (float/auto-hide helpers).
- [x] T005 [P] Simplify `apps/web/src/features/shell/panelLayoutStore.ts` to a session-only `visibility: Record<PanelId, boolean>` store (all `true` by default, no `persist`, no region collapse/size state) per data-model.md.
- [x] T006 Delete the bespoke dock-internal modules (FR-003): `apps/web/src/features/shell/{dockDrag.ts,DockTabs.tsx,PanelActionsMenu.tsx,PanelMoveMenu.tsx,RegionCollapseControl.tsx,AutoHideRail.tsx,PeekOverlay.tsx,autoHideStore.ts,floatPanel.ts,DockRegion.tsx}`.
- [x] T007 Delete obsolete tests for removed behavior: `apps/web/tests/shell/{AutoHideRail.test.tsx,PeekOverlay.test.tsx,autoHideStore.test.ts,dockDrag.test.ts,DockTabs.test.tsx,DockRegion.test.tsx,floatPanel.test.ts,panelMoveMenu.test.tsx,panelActionsMenu.test.tsx,regionCollapse.test.tsx}` and `apps/web/e2e/{panel-autohide.spec.ts,panel-collapse.spec.ts,panel-drag-dock.spec.ts,panel-tabs.spec.ts}`. Also **delete `apps/web/e2e/panel-resize.spec.ts`** (region min/max-clamped resize is removed — native resize is covered by US1). `panel-float.spec.ts` is reworked in T015 and `panel-show-hide.spec.ts` in T019 — do **not** delete those here. Confirm the full set against the T001 catalog and remove any other spec asserting deleted state.
- [x] T008 Simplify `apps/web/src/features/shell/dockPanels.tsx`: keep `DOCK_COMPONENTS`, `DOCK_PANEL_COMPONENT`, typed `DockPanelParams`, and `DockPanelBody`; delete the `PanelBodyById` peek helper.
- [x] T009 Rewrite `apps/web/src/features/shell/WorkspaceDock.tsx` to a minimal native host: render `DockviewReact` with `components={DOCK_COMPONENTS}`, native `defaultTabComponent`, theme host classes (`dockview-theme-light dockview-theme-audiomam`) + `colorScheme` from the theme store, and an `onReady` that stores the `DockviewApi`. **No** `setConstraints`, `locked`, or `onWill*` guards. Dispose subscriptions on unmount (§IV).

**Checkpoint**: App builds; the dock mounts natively with the theme applied (no arrangement logic yet).

---

## Phase 3: User Story 1 — Arrange panels with native docking (Priority: P1) 🎯 MVP

**Goal**: Default arrangement renders and panels dock/split/reorder via Dockview's native drag-and-drop with no custom veto.

**Independent Test**: Load the workspace; drag panels between/within groups and split the grid — panels dock wherever the native overlay allows; tabs reorder; nothing is blocked.

### Tests for User Story 1 ⚠️ (write first, must fail)

- [x] T010 [P] [US1] RTL test of the default arrangement (groups + tabs + first-active) **and FR-005/contract C3** (native default tabs render, native maximize/float/close header controls present and operable, no bespoke `DockTabs` markup in the DOM) in `apps/web/tests/shell/WorkspaceDock.arrangement.test.tsx`.
- [x] T011 [P] [US1] Playwright test of native docking — drag a tab into another group, split to an edge, reorder tabs — in `apps/web/e2e/dock-native-dnd.spec.ts`.
- [x] T012 [P] [US1] Unit/repo test asserting no bespoke layer remains (no `setConstraints`/`onWill*`/`locked` in `WorkspaceDock.tsx`; deleted modules absent) in `apps/web/tests/shell/dock-native.test.ts` (contract C7).

### Implementation for User Story 1

- [x] T013 [US1] Implement the default-arrangement builder in `apps/web/src/features/shell/WorkspaceDock.tsx`: add `editor` (anchor), then `folderTree/search/clipbin` `direction:'left'` (rest `within`), `effects/info/segment` `direction:'right'` (rest `within`), `mixer` `direction:'below'`; first panel active per group (per plan.md "Default Arrangement"). Native `addPanel` only — no constraints/guards/locking. **Placement is derived from the `panelRegistry` region seed (`panelsInRegion`/`defaultGroupsByRegion`), which is also the single source the View-menu re-add (T022) and reset rebuild (T023) reuse** (replaces the deleted `defaultPlacementOf`, per analysis U1).
- [x] T014 [US1] Verify native drag-and-drop works end-to-end (no guards intercept); make T010–T012 green.

**Checkpoint**: US1 is independently functional — the native dock is usable as an MVP.

---

## Phase 4: User Story 2 — Float (and pop out) groups natively (Priority: P2)

**Goal**: Groups float over the dock via the native feature, can be moved/resized/re-docked; popout best-effort.

**Independent Test**: Float a group via the native control, move/resize it, re-dock it; `group.api.location` transitions `grid`→`floating`→`grid`.

### Tests for User Story 2 ⚠️ (write first, must fail)

- [x] T015 [P] [US2] Playwright test of native float → move/resize → re-dock and location transitions in `apps/web/e2e/dock-native-float.spec.ts` (**replaces the old `apps/web/e2e/panel-float.spec.ts` — delete it as part of this task** since it asserts the removed custom float/auto-hide behavior).

### Implementation for User Story 2

- [x] T016 [US2] Enable native floating in `apps/web/src/features/shell/WorkspaceDock.tsx` (default `floatingGroupDragHandle: 'titlebar'`; rely on Dockview's built-in float/header control — no custom rail/overlay). Confirm `dockview-theme.css` floating vars (`--dv-floating-*`) map to tokens.
- [x] T017 [US2] Verify re-dock returns the group to the grid and popout is best-effort where supported; make T015 green.

**Checkpoint**: US1 + US2 both work independently.

---

## Phase 5: User Story 3 — Consistent native look & recoverable layout (Priority: P3)

**Goal**: Dock theme follows app light/dark via token-mapped `--dv-*`; user can show/hide panels, reset to default, and a reload returns to default (in-memory only).

**Independent Test**: Toggle app theme → dock re-themes; toggle panels in the View menu; run Reset layout → default returns; reload → default returns.

### Tests for User Story 3 ⚠️ (write first, must fail)

- [x] T018 [P] [US3] RTL test that consumed `--dv-*` resolve to semantic tokens (`var(--…)`, no raw hex) in `apps/web/tests/shell/dock-theme-tokens.test.tsx` (rework existing `theme-uniform.test.tsx`).
- [x] T019 [P] [US3] RTL test of View-menu add/remove (all panels incl. editor) + Reset layout in `apps/web/tests/shell/ViewMenu.test.tsx`, and **rework `apps/web/e2e/panel-show-hide.spec.ts`** to assert native add/remove (drop any region-geometry assertions).
- [x] T020 [P] [US3] Playwright test: theme toggle re-themes the dock with no FOUC, and reload returns to the default arrangement, in `apps/web/e2e/dock-theme-recover.spec.ts`.

### Implementation for User Story 3

- [x] T021 [US3] Keep/trim `apps/web/src/styles/dockview-theme.css` to the `--dv-*` → semantic-token mapping; pass `colorScheme` via the `theme` prop in `apps/web/src/features/shell/WorkspaceDock.tsx` (SC-004 no flash of unthemed dock).
- [x] T022 [US3] Update `apps/web/src/features/shell/ViewMenu.tsx` to list **all** panels (editor included) and wire toggles to native add/remove: in `WorkspaceDock.tsx` subscribe to the visibility store and call `api.addPanel(...)` at the panel's default placement / `api.getPanel(id)?.api.close()` (FR-009/FR-013). **Reuse the T013 registry-seed placement resolver** so a re-added panel returns to its default region/group (analysis U1).
- [x] T023 [US3] Add a "Reset layout" command to the View menu that calls `api.clear()` then the T013 builder (FR-008) in `apps/web/src/features/shell/{ViewMenu.tsx,WorkspaceDock.tsx}`.

**Checkpoint**: All three user stories are independently functional.

---

## Phase 6: Accessibility Layer (Cross-Cutting — FR-012, §VI NON-NEGOTIABLE)

**Purpose**: The one sanctioned exception to FR-003 — keyboard parity + accessible floating windows. Depends on US1 (move) and US2 (float).

### Tests ⚠️ (write first, must fail)

- [x] T024 [P] a11y/RTL test: right-header actions menu offers keyboard-operable Move/Float/Close with accessible names and zero axe violations, in `apps/web/tests/a11y/dock-actions.a11y.test.tsx`.
- [x] T025 [P] RTL test: floating windows expose a window/dialog role + accessible name, in `apps/web/tests/shell/floatA11y.test.tsx` (rework existing).

### Implementation

- [x] T026 Create `apps/web/src/features/shell/DockPanelActions.tsx` — a `rightHeaderActionsComponent` (shadcn `DropdownMenu`) with keyboard-reachable **Move to group / Float / Close** for the active panel, using `panel.api.moveTo({ group, position })`, `group.api.location`, and `panel.api.close()`; wire it in `WorkspaceDock.tsx`.
- [x] T027 Slim `apps/web/src/features/shell/floatingA11y.ts` to role/accessible-name decoration only and invoke it from a `onDidLayoutChange` subscription in `WorkspaceDock.tsx` (disposed on unmount).
- [x] T028 Verify native splitter keyboard/ARIA in `apps/web/e2e/dock-a11y-keyboard.spec.ts` (keyboard-only move/float/close); add a thin supplement only if native falls short (§I/§VI).

**Checkpoint**: SC-006 met — every drag action has a keyboard equivalent; floating windows are named.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T029 [P] Update `docs/architecture/overview.md` to describe the native Dockview dock (remove references to region geometry/auto-hide/collapse/custom tabs).
- [x] T030 [P] Remove now-dead i18n keys (auto-hide, collapse, move-to-region, peek) from `apps/web/src/i18n/locales/{en,vi}.json`.
- [x] T031 Run `pnpm lint` (eslint incl. `jsx-a11y`) and `pnpm format` in `apps/web`; resolve to zero errors (§X).
- [x] T032 Run the `specs/012-dockview-native-shell/quickstart.md` validation (contract clauses C1–C7); fix any gaps; confirm SC-005 (reported UI issues no longer reproduce).
- [x] T033 [P] Grep the repo for references to deleted modules/types and remove any stragglers (imports, barrel exports, mocks under `apps/web/tests/mocks/`).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: after Setup — **blocks all user stories**.
- **User Stories (Phases 3–5)**: after Foundational. US1 → US2 → US3 in priority order; US2/US3 build on the US1 native dock but are independently testable.
- **Accessibility (Phase 6)**: after US1 (move) and US2 (float).
- **Polish (Phase 7)**: after all desired stories + a11y.

### Within Each Story

- Tests written first and failing, then implementation (§VIII).
- Type/registry/store simplification (Foundational) before any dock build.

### Parallel Opportunities

- T002 alongside T001.
- T004 / T005 in parallel (different files); T008 in parallel with them.
- Each story's `[P]` test tasks run together (T010–T012; T018–T020; T024–T025).
- Polish T029 / T030 / T033 in parallel.

---

## Parallel Example: User Story 1

```bash
# Write US1 tests together (must fail first):
Task: "RTL default-arrangement test in apps/web/tests/shell/WorkspaceDock.arrangement.test.tsx"
Task: "Playwright native-DnD test in apps/web/e2e/dock-native-dnd.spec.ts"
Task: "Guard-absence/contract-C7 test in apps/web/tests/shell/dock-native.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup → 2. Phase 2 Foundational (delete bespoke layer + native scaffold) → 3. Phase 3 US1 (default arrangement + native DnD) → **STOP & validate** the native dock as MVP.

### Incremental Delivery

- US1 (native docking) → demo. + US2 (float) → demo. + US3 (theme/recoverable) → demo. + Phase 6 a11y (required to ship per §VI) → Polish.

### Notes

- `[P]` = different files, no incomplete-task dependency.
- Verify each test fails before implementing.
- Commit after each task or logical group.
- Keep app chrome (AppBar/Toolbar/StatusBar/SideNav/Customize\*) untouched (FR-010).
- Accessibility (Phase 6) is required before shipping — it is the only sanctioned exception to "remove all customizations".
