---
description: "Task list for Panel Tabs & Drag-to-Dock (Sprint 4)"
---

# Tasks: Panel Tabs & Drag-to-Dock (Sprint 4)

**Input**: Design documents from `specs/008-panel-tabs-drag-dock/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/panel-tabs-dragdock-ui.md](contracts/panel-tabs-dragdock-ui.md),
[quickstart.md](quickstart.md)

**Dependency on Sprint 3 — host is merged & wired**: S4 extends the merged S3 Dockview host.
In the current working tree `WorkspaceShell.tsx` already renders `<WorkspaceDock/>`; `WorkspaceDock.tsx`,
`dockPanels.tsx`, `panelRegistry.ts`, `panelLayoutStore.ts`, `ViewMenu.tsx`, `RegionCollapseControl.tsx`,
and `styles/dockview-theme.css` all exist and operate. In that host today drag is off (`disableDnd`),
floating is off (`disableFloatingGroups`), the editor group is `locked`, and co-located rail panels are
built as **separate stacked groups** (`direction:'below'`). S4 extends this host — it does **not** wait on
S3 (see T001).

**Tests**: REQUIRED — the constitution mandates **Test-First (Principle VIII, NON-NEGOTIABLE)**. Within
each story, tests are written and seen failing before implementation. jsdom has no layout engine, so
**geometry/drag/reload is verified in Playwright** and **tab state/ARIA/behavior in RTL** (research R8).

**Organization**: Grouped by the spec's user stories (US1 tab grouping/switching, US2 drag-to-dock, US3
reorder & edge-split, US4 a11y) so each is independently implementable and testable.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (omitted for Setup, Foundational, Polish)

## Path Conventions

Front-end only — all paths under `apps/web/`. No back-end (`src/`, `tests/`), no `docs/api/`, no DB. No
new dependency (`dockview-react@^6.6.1` already installed in S3).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the S3 host prerequisite and de-risk the tab a11y + bounded-drag approach before any
story work.

- [X] T001 Verify the merged **S3 Dockview host** baseline (already in tree): `apps/web/src/features/shell/WorkspaceDock.tsx` hosts `DockviewReact` with `disableDnd`+`disableFloatingGroups` and a `locked` editor group, `WorkspaceShell.tsx` renders `<WorkspaceDock/>`, rails build as separate stacked groups (`direction:'below'`), and `apps/web/src/styles/dockview-theme.css` exists; confirm `dockview-react@^6.6.1` is in `apps/web/package.json` (no new dependency). Capture the current S2+S3 test suite as green to baseline the no-regression gate (FR-016).
- [X] T002 Dockview tabs-a11y + bounded-drag spike (research R2/R3/R4) in a throwaway sandbox under `apps/web/src/features/shell/`: confirm (a) Dockview tab headers lack tablist semantics and are pointer-only → the `DockTabs` ARIA/keyboard layer (US4) is required; (b) `disableFloatingGroups: true` + `onWillDrop`/`onWillDrag` guards can bound drag to **single-panel + one-level split** (no float/popout/whole-group/deep-nest); (c) the **`locked` editor group rejects a tab-drop but accepts an adjacent split** (drop-beside, never a tab). Record outcomes; this fixes the scope of `dockDrag` (T008) and `DockTabs` (T030) — build any gap on Dockview, never switch engines (FR-012/015/018).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Extend types/registry/i18n/theme, build the bounded-drag guard module, and change the dock
build to **one tab group per region** with drag enabled — the base ALL stories build on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 [P] Extend shell types in `apps/web/src/features/shell/types.ts` — add `SplitDirection` (`left`/`right`/`top`/`bottom`), `DropZone` (`center` | `SplitDirection`), `MoveTarget` (`RegionId`), and a transient `DragIntent`; document `TabGroup`/`PanelPlacement` as **Dockview-owned** (not stored), per [data-model.md](data-model.md). Use discriminated unions (§II)
- [X] T004 [P] Add `defaultGroupsByRegion()` to `apps/web/src/features/shell/panelRegistry.ts` — derive **one group per region** in registry order with the **first panel active** (left→folderTree, right→effects, bottom→mixer, center→editor) per FR-001/Q3; no new per-panel field needed
- [X] T005 [P] Add i18n keys in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — `shell.tab.*` (tab accessible label, overflow affordance), `shell.move.*` (Move to ▸ Left/Right/Bottom/Center), and drop-hint labels; Vietnamese diacritics intact (FR-017)
- [X] T006 [P] Extend `apps/web/src/styles/dockview-theme.css` — map the Dockview **tab-header** variables (active vs. inactive background/foreground/border) and the **drop-target/preview overlay** `--dv-*` variables to S1 semantic tokens for **both** themes (scoped under `[data-theme]`); no raw palette values (FR-013, §VIII-permitted)
- [X] T007 Write FAILING unit test `apps/web/tests/shell/dockDrag.test.ts` — the bounded-drag guards: **single-panel only** (reject whole-group), **one-level split** (reject a drop that would nest deeper), region/edge→Dockview position mapping, and **center → split-beside** (reject `within` the locked editor group) per FR-004/005/010/015
- [X] T008 Implement `apps/web/src/features/shell/dockDrag.ts` to pass T007 — pure, typed guard + mapping logic (`onWillDrop`/`onWillDrag` predicates; `MoveTarget`/`DropZone` → referenceGroup + direction); no DOM dependency
- [X] T009 Update `apps/web/src/features/shell/WorkspaceDock.tsx` — build **one tab group per region** (first active) via `defaultGroupsByRegion()` by switching the rail 2nd+ panel from `direction:'below'` to `{ position: { referenceGroup, direction: 'within' } }`, **superseding S3's stacked groups**; keep the `editor` group `locked`; **enable single-panel tab drag by removing the `disableDnd` prop** while **keeping `disableFloatingGroups`**, do **not** wire popout, and route `onWillDrop`/`onWillDrag` through `dockDrag` (T008); dispose API subscriptions on unmount (§IV)
- [X] T010 Register a custom tab component `apps/web/src/features/shell/DockTabs.tsx` (render-only this phase) via Dockview's `defaultTabComponent`/`tabComponents` (exported from `apps/web/src/features/shell/dockPanels.tsx`, wired in `WorkspaceDock.tsx` alongside the existing `prefixHeaderActionsComponent`) — token-themed tab header, i18n title, **always-show single-panel tab** (Q4), click-to-switch, and a **non-draggable/non-closable Editor tab**; ARIA + keyboard are added in US4 (T030)

**Checkpoint**: The shell shows one tab group per region; tabs render and switch on click; drag is enabled
but bounded (float/popout/whole-group/deep-nest off); the center is pinned. No a11y/move command yet.

---

## Phase 3: User Story 1 — Group panels into tabs and switch (Priority: P1) 🎯 MVP

**Goal**: Co-located panels are one tabbed group per region; the user switches tabs and combines panels
into a tab group.

**Independent Test**: On load each region is one tab group (first panel active); clicking a tab switches
the panel without resizing the region; dropping one panel onto another group's center combines them.

### Tests for User Story 1 (write FIRST, must FAIL)

- [X] T011 [P] [US1] RTL test `apps/web/tests/shell/tabGrouping.test.tsx` — default = one group per region with the first registry panel active; **single-panel group still shows its tab**; clicking an inactive tab switches the active panel **without** changing the region size; active tab visually distinct (FR-001/002; SC-001)
- [X] T012 [P] [US1] Playwright test `apps/web/e2e/panel-tabs.spec.ts` — switch tabs across a group; **drop one panel onto another group's center → combined tab group** with the dropped panel active; tab overflow stays usable with many tabs (FR-003/017; SC-001)

### Implementation for User Story 1

- [X] T013 [US1] In `apps/web/src/features/shell/WorkspaceDock.tsx`, set the default active tab to the first registry panel per region and build group membership from `defaultGroupsByRegion()` (FR-001)
- [X] T014 [US1] In `apps/web/src/features/shell/DockTabs.tsx`, render active/inactive tab states (token-themed, §XV.a discoverable) and handle click-activate; keep the single-panel tab visible (FR-001/002/Q4)
- [X] T015 [US1] In `apps/web/src/features/shell/WorkspaceDock.tsx`, confirm the **drop-onto-group-center → add tab** path via `dockDrag` `within`-mapping (FR-003)

**Checkpoint**: Tab grouping + switching + combine-into-tabs work and pass T011–T012.

---

## Phase 4: User Story 2 — Drag a panel into another region (Priority: P1)

**Goal**: The user drags a single panel by its tab to another region with a live drop preview; the source
and target regions reflow; dropping on the center docks beside the pinned Editor.

**Independent Test**: Drag a right-rail panel to the bottom region (preview shown), release → it lives in
the bottom, the right rail reflows; drop a panel on the center → it splits beside the always-visible
Editor; cancelling a drag returns the panel to its origin.

### Tests for User Story 2 (write FIRST, must FAIL)

- [X] T016 [P] [US2] Playwright test `apps/web/e2e/panel-drag-dock.spec.ts` — drag a panel into **each of the other three regions** (e.g. a right-rail panel → bottom, → left, and → center-beside-Editor per T017) with a **drop preview** before release; each lands in the previewed region and the source region reflows with no gap (FR-004/006; SC-002 "each region")
- [X] T017 [P] [US2] Playwright test (in `apps/web/e2e/panel-drag-dock.spec.ts`) — drop a panel on the **center** → it splits **beside** the Editor (Editor still visible, not behind a tab); the Editor tab cannot be torn out, closed, or hidden; dragging the docked panel back out restores center-to-Editor-only (FR-010; SC-005)
- [X] T018 [P] [US2] Playwright test (in `apps/web/e2e/panel-drag-dock.spec.ts`) — **cancel a drag**: release outside any drop zone / press Esc / drop on its own group → the layout is unchanged (FR-007; SC-008)

### Implementation for User Story 2

- [X] T019 [US2] In `apps/web/src/features/shell/WorkspaceDock.tsx` + `dockDrag.ts`, map region/edge drops to Dockview positions and ensure the **source region reflows** on a completed move (FR-005/006)
- [X] T020 [US2] Verify pinned-center behavior in `apps/web/src/features/shell/WorkspaceDock.tsx`: the `locked` editor group **rejects `within` drops** and accepts an **adjacent split** (drop-beside); the Editor tab is non-draggable/non-closable (FR-010)
- [X] T021 [US2] Token-theme the Dockview **drop preview overlay** (consuming T006 mappings) and ensure a cancelled drag restores the origin in `apps/web/src/features/shell/WorkspaceDock.tsx` / `DockTabs.tsx` (FR-004/007)

**Checkpoint**: Drag-to-dock between regions + drop-beside-Editor + cancel work and pass T016–T018; US1
still green.

---

## Phase 5: User Story 3 — Reorder tabs and split a region by edge-drop (Priority: P2)

**Goal**: Reorder tabs within a group; split a region by edge-drop with the orientation following the
drop edge (one level), reusing S3 splitters.

**Independent Test**: Drag a tab to a new position (order changes, active preserved); drop a panel on a
region's left/right edge → side-by-side groups; on its top/bottom edge → stacked groups; the new splitter
resizes per S3.

### Tests for User Story 3 (write FIRST, must FAIL)

- [X] T022 [P] [US3] Playwright test (in `apps/web/e2e/panel-drag-dock.spec.ts`) — drop on **left/right** edge → two **side-by-side** groups with a vertical splitter; drop on **top/bottom** edge → two **stacked** groups with a horizontal splitter; **one level only** (no deeper nest offered); the splitter resizes/clamps per S3 (FR-005/011; SC-003)
- [X] T023 [P] [US3] Playwright test `apps/web/e2e/panel-tabs.spec.ts` — **reorder a tab** within its group (active tab preserved); **last tab out of a group** removes the empty group; **last panel out of a side region** collapses it to the S3 minimal state (FR-008/009; SC-003)

### Implementation for User Story 3

- [X] T024 [US3] In `apps/web/src/features/shell/dockDrag.ts` / `WorkspaceDock.tsx`, map the drop **edge → split orientation** (left/right → vertical divider, top/bottom → horizontal divider) and clamp to **one level** (reject deeper nesting) (FR-005/015)
- [X] T025 [US3] In `apps/web/src/features/shell/WorkspaceDock.tsx`, ensure tab **reorder** preserves the active tab, and **empty-group removal** + **region minimal-collapse** reflow reuse the S3 behavior (FR-008/009)
- [X] T026 [US3] Confirm edge-split splitters reuse the S3 resize (min/max clamp, no zero-size, no neighbor starvation) in `apps/web/src/features/shell/WorkspaceDock.tsx` (FR-011)

**Checkpoint**: Reorder + edge-orientation split + empty-group/region reflow work and pass T022–T023;
US1/US2 still green.

---

## Phase 6: User Story 4 — Keyboard & assistive-tech accessible (Priority: P3)

**Goal**: Tabs are a keyboard-operable tablist; a keyboard "Move to region" command mirrors drag; axe
passes in both themes.

**Independent Test**: With the keyboard, move focus across a group's tabs and activate one; invoke the
"Move to ▸ region" command and relocate a panel; assistive tech announces the selected tab and the move.

### Tests for User Story 4 (write FIRST, must FAIL)

- [X] T027 [P] [US4] RTL test `apps/web/tests/shell/DockTabs.test.tsx` — `role="tablist"`/`tab`/`tabpanel`; **roving `tabindex`**; Left/Right/Home/End move focus; Enter/Space activate; `aria-selected` reflects the active tab (FR-012/018; SC-004)
- [X] T028 [P] [US4] RTL test `apps/web/tests/shell/panelMoveMenu.test.tsx` — the **Move-to-region** command lists the four regions, relocating the panel and announcing the result; keyboard reachable (FR-012; SC-004)
- [X] T029 [P] [US4] Extend the axe audit `apps/web/tests/a11y/shell.a11y.test.tsx` — include the **tab headers and drop chrome**, in **both** themes (SC-009)

### Implementation for User Story 4

- [X] T030 [US4] Add the **tablist/tab ARIA + keyboard layer** (roving tabindex; Left/Right/Home/End; Enter/Space; `aria-selected`) to `apps/web/src/features/shell/DockTabs.tsx` — build the gap on Dockview (FR-012/018)
- [X] T031 [US4] Implement `apps/web/src/features/shell/PanelMoveMenu.tsx` — a keyboard-reachable "Move to ▸ region" command per tab (shadcn `DropdownMenu`) that relocates the panel via the Dockview API + `dockDrag` region mapping and announces the result; wire it into `DockTabs.tsx` (the accessible mirror of drag — FR-012)
- [X] T032 [US4] Close any axe findings on the tab + drop chrome in both themes (token-mapped focus/contrast) to pass T029, and honor `prefers-reduced-motion` across `DockTabs.tsx`/`WorkspaceDock.tsx` (FR-013/018)

**Checkpoint**: Keyboard tabs + move command + both-theme axe pass; US1–US3 still green.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, regression, and validation across all stories.

- [X] T033 [P] Doc-sync `docs/architecture/overview.md` — panels now group into tabs and re-dock by drag; center pinned/always-visible; bounded surface (no float/popout/whole-group/deep-nest/persistence); session-only (Principle VII)
- [X] T034 [P] Update `apps/web/e2e/theme-and-shell.spec.ts` — theme uniformity including tab + drop chrome; ≥1024px no-frame-scroll / <1024px scroll preserved (SC-009)
- [X] T035 Regression sweep: run the existing **S2 + S3** shell/a11y/e2e suites against the tab-grouped shell — resize, show/hide via the View menu, collapse/expand, the always-on center, and `Editor`-flag gating all still pass (FR-016; SC-007)
- [X] T036 [P] Verify i18n completeness (en + vi) for all new keys; Vietnamese diacritics and longer labels render intact at every permitted size and **under tab overflow** (SC-009)
- [X] T037 Run [quickstart.md](quickstart.md) V1–V9; confirm float/popout, whole-group drag, deep nesting, and persistence are **off** (FR-015), and that `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:a11y`, and `pnpm e2e` are all green
- [X] T038 Dedicated **reload→S4-default** Playwright test in `apps/web/e2e/panel-drag-dock.spec.ts` — rearrange the layout (group, drag a panel to another region, reorder a tab), then **reload** and assert the shell returns **exactly** to the S4 default (one tab group per region, first panel active) — not the last arrangement and not the S3 stacked layout; proves no cross-session persistence (FR-014; **SC-006**)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001 (verify the merged S3-host baseline + green S2/S3 suites) before T002 (spike).
  The S3 host is already merged & wired, so T001 is a baseline check, not a blocking dependency.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories**. Within it: T003/T004/T005/
  T006 are [P]; T007→T008 (test→impl); then T009→T010 (host build → tab component), both after T008.
- **User Stories (Phase 3–6)**: all depend on Foundational. US1 and US2 are both P1 and share the enabled
  drag; **US2/US3 add edge/region drop behavior, US1 uses the within/tab drop** — coordinate edits to the
  shared files. **US4 hardens the tabs/move from US1–US3**, so it lands last.
- **Polish (Phase 7)**: depends on the desired stories being complete.

### Within Each User Story

- The story's test task(s) are written and FAIL before its implementation tasks.
- US1: grouping/active-tab before the within-drop. US2: region/edge mapping before drop-preview/cancel.
  US3: edge-orientation before reorder/empty-group reflow. US4: ARIA/keyboard before closing axe.

### Parallel Opportunities

- **Setup**: T001 before T002 (sequential).
- **Foundational**: T003, T004, T005, T006 in parallel (different files); T007 before T008; T009 before
  T010.
- **Per story**: the `[P]` test tasks run together (different files). Across stories, US1/US2/US3 can be
  split among developers **if** edits to `WorkspaceDock.tsx`, `dockDrag.ts`, and `DockTabs.tsx` are
  coordinated (shared files).
- **Polish**: T033, T034, T036 in parallel.

---

## Parallel Example: User Story 2

```bash
# Write the failing Playwright tests together (all in panel-drag-dock.spec.ts → split by describe block):
Task: "Playwright drag region→region with preview + source reflow (T016)"
Task: "Playwright drop-beside-pinned-Editor (T017)"
Task: "Playwright drag-cancel returns to origin (T018)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup (incl. the tab-a11y/bounded-drag spike) → 2. Phase 2 Foundational (one tab group per
   region, drag enabled-but-bounded, center pinned) → 3. Phase 3 US1 (tab grouping + switching) → **STOP &
   VALIDATE** US1 independently → demo. Smallest viable slice: co-located panels are real tab groups the
   user can switch and combine.

### Incremental Delivery

Foundational → **US1 (tabs, MVP)** → **US2 (drag-to-dock + pinned center)** → **US3 (reorder &
edge-split)** → **US4 (a11y: keyboard tabs + move command)** → Polish. Each story is independently
testable and adds value without breaking the prior ones; reload always returns to the S4 default (FR-014).

### Parallel Team Strategy

After Foundational: Developer A → US1, Developer B → US2, Developer C → US3, with **serialized edits** to
`WorkspaceDock.tsx`/`dockDrag.ts`/`DockTabs.tsx`; US4 integrates last as the a11y-hardening pass.

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- **Shared-file caution**: `WorkspaceDock.tsx`, `dockDrag.ts`, and `DockTabs.tsx` are touched by
  Foundational and multiple stories — serialize those edits even though the stories are otherwise
  independent.
- **No new dependency** — Dockview was added in S3; S4 only enables + bounds its tabs/drag.
- **Dockview owns the live layout** — do not mirror placement/tab state into Zustand (§III); no `toJSON`/
  `persist` (that is S7). Reload rebuilds the S4 default (FR-014).
- The spike (T002) confirms the bounded-drag config and that the `DockTabs` a11y layer is needed; a11y is
  non-negotiable either way (FR-012/018).
- Verify each test fails before implementing (Principle VIII); keep refactors separate from behavior
  changes (§XI); commit after each task or logical group.
