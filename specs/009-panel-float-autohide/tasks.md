---
description: "Task list for Float & Auto-hide Panels (Sprint 5)"
---

# Tasks: Float & Auto-hide Panels (Sprint 5)

**Input**: Design documents from `specs/009-panel-float-autohide/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/panel-float-autohide-ui.md](contracts/panel-float-autohide-ui.md),
[quickstart.md](quickstart.md)

**Dependency on Sprint 4 — host is merged & wired**: S5 extends the merged S4 Dockview host. In the
current working tree `WorkspaceShell.tsx` renders `<WorkspaceDock/>`; `WorkspaceDock.tsx`, `dockPanels.tsx`,
`DockTabs.tsx`, `PanelMoveMenu.tsx`, `dockDrag.ts`, `panelRegistry.ts`, `panelLayoutStore.ts`,
`announce.ts`, and `styles/dockview-theme.css` all exist and operate. In that host today **floating is off**
(`disableFloatingGroups`), the Editor is pinned via drag guards (`onWillDragPanel`/`onWillShowOverlay`),
co-located panels are one tab group per region, and single-panel drag-to-dock is enabled and bounded. S5
extends this host — it does **not** wait on S4 (see T001).

**Tests**: REQUIRED — the constitution mandates **Test-First (Principle VIII, NON-NEGOTIABLE)**. Within each
story, tests are written and seen failing before implementation. jsdom has no layout engine, so **float
geometry/clamp and peek positioning are verified in Playwright** and **command/state/ARIA/transient-sticky
logic in RTL** (research R8).

**Organization**: Grouped by the spec's user stories (US1 float a panel, US2 move/resize/re-dock, US3
auto-hide/peek/pin, US4 a11y) so each is independently implementable and testable.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (omitted for Setup, Foundational, Polish)

## Path Conventions

Front-end only — all paths under `apps/web/`. No back-end (`src/`, `tests/`), no `docs/api/`, no DB. No new
dependency (`dockview-react@^6.6.1` already installed in S3).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the S4 host prerequisite and de-risk the floating + auto-hide approach before any story
work.

- [X] T001 Verify the merged **S4 Dockview host** baseline (already in tree): `apps/web/src/features/shell/WorkspaceDock.tsx` hosts `DockviewReact` with **`disableFloatingGroups`**, the Editor pinned via `onWillDragPanel`/`onWillShowOverlay` guards, one tab group per region, and `DockTabs`/`PanelMoveMenu`/`dockDrag.ts`/`announce.ts`/`styles/dockview-theme.css` present; confirm `dockview-react@^6.6.1` is in `apps/web/package.json` (no new dependency). Capture the current S2+S3+S4 test suite as green to baseline the no-regression gate (FR-017).
- [X] T002 Floating + auto-hide spike (research R1/R3/R5) in a throwaway sandbox under `apps/web/src/features/shell/`: confirm (a) **removing `disableFloatingGroups`** enables `api.addFloatingGroup(panel, …)` and floats are **clipped to the dock container** (header cannot leave the viewport — FR-002); (b) Dockview offers **no auto-hide** primitive → the bespoke `AutoHideRail`/`PeekOverlay`/`autoHideStore` layer is required (US3); (c) Dockview floating chrome has **no window/dialog role or labelled re-dock control** → the floating a11y wrapper is required (US4); (d) a panel **body component renders standalone** (no Dockview context) so `PeekOverlay` can reuse it; (e) any **native drag-to-float** overlay can be suppressed so float stays **command-only** (FR-016). Record outcomes — this fixes the scope of `floatPanel`/`dockDrag`/`AutoHideRail`/`PeekOverlay`; build any gap on Dockview, never switch engines (FR-013/016/018).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Extend types/registry/i18n/theme, build the pure `floatPanel` helpers, enable floating bounded
(remove `disableFloatingGroups`, suppress native drag-to-float, keep the Editor pinned), and scaffold the
`PanelActionsMenu` — the base ALL stories build on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 [P] Extend shell types in `apps/web/src/features/shell/types.ts` — add `AutoHideEdge` (`left`/`right`/`bottom`), `PeekMode` (`none`/`hover`/`sticky`), `PanelAction` (`'float'`/`'re-dock'`/`'auto-hide'`/`'pin'` | `MoveTarget`), and the `AutoHideEntry` interface (`panelId`/`edge`/`originRegion`/`peek`); document `FloatingPanel` as **Dockview-owned** (not stored), per [data-model.md](data-model.md). Discriminated unions, no `any` (§II)
- [X] T004 [P] Add `defaultPlacementOf(panelId)` to `apps/web/src/features/shell/panelRegistry.ts` — return `{ region, groupRef }` for a panel's S3/S4 **default** region/group; the re-dock (FR-006) and pin (FR-011) target. Region/order already present; no new per-panel field
- [X] T005 [P] Add i18n keys in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — `shell.float.*` (Float command, floating-window accessible name, close/re-dock control), `shell.redock.*`, `shell.autohide.*` (Auto-hide/Pin, strip label, peek hint), `shell.peek.*`; Vietnamese diacritics intact (SC-010)
- [X] T006 [P] Extend `apps/web/src/styles/dockview-theme.css` — map the Dockview **floating-group** `--dv-*` variables (floating window border, header background/foreground, resize handle, drop shadow) to S1 semantic tokens for **both** themes (scoped under `[data-theme]`); no raw palette values (FR-014, §VIII-permitted)
- [X] T007 Write FAILING unit test `apps/web/tests/shell/floatPanel.test.ts` — `floatPanel` helpers: float options (`addFloatingGroup` position/size), **re-dock-to-S3/S4-default** mapping (region+group via `defaultPlacementOf`), **single-panel only**, **Editor excluded**; plus the `dockDrag` **native-drag-to-float suppression** rule (FR-001/002/006/012/016)
- [X] T008 Implement `apps/web/src/features/shell/floatPanel.ts` (and extend `apps/web/src/features/shell/dockDrag.ts` to suppress a native drag-to-float overlay) to pass T007 — pure, typed, no DOM dependency
- [X] T009 Update `apps/web/src/features/shell/WorkspaceDock.tsx` — **remove the `disableFloatingGroups` prop** to enable the floating-group API; route the native-drag-to-float suppression through the existing `onWillShowOverlay` guard (float stays command-only, FR-016); keep the Editor pinned (no float/auto-hide path for `editor`, FR-012); dispose API subscriptions on unmount (§IV). No user-facing float/auto-hide yet
- [X] T010 Scaffold `apps/web/src/features/shell/PanelActionsMenu.tsx` — rename/extend the S4 `PanelMoveMenu` (retain the Move to ▸ region items + `announce`), rendered through the group header's **`rightHeaderActionsComponent`** (the existing `DockPanelActions` in `apps/web/src/features/shell/WorkspaceDock.tsx`, which already renders the menu for the group's **active** non-Editor panel) and on **floating-group** headers; the Float/Re-dock/Auto-hide/Pin items are added per story; not shown for the Editor (FR-012)

**Checkpoint**: Floating capability is enabled but bounded (command-only, viewport-clipped, Editor pinned);
the actions menu renders (move-to-region only). Nothing floats or auto-hides yet.

---

## Phase 3: User Story 1 — Float a panel out into a movable window (Priority: P1) 🎯 MVP

**Goal**: The user detaches a single docked panel into a floating window overlaying the dock; the former
group keeps its tabs and the region reflows.

**Independent Test**: Invoke **Float** on a non-Editor panel → it detaches into a floating window over the
main area showing its content; the former group keeps its other tabs; floating a second panel yields an
independent window and clicking one brings it to the front.

### Tests for User Story 1 (write FIRST, must FAIL)

- [X] T011 [P] [US1] RTL test `apps/web/tests/shell/panelActionsMenu.test.tsx` — the **Float** command is present on a non-Editor tab, invokes the float action (mocked Dockview `addFloatingGroup`) and announces; the **Editor tab shows no actions menu** (FR-001/012; SC-001)
- [X] T012 [P] [US1] Playwright test `apps/web/e2e/panel-float.spec.ts` — Float via command → a **floating window overlays the main area** with the panel's content; the **former group keeps its remaining tabs** (region reflows, no gap); a **second float is independent**; clicking a window brings it **to the front** (FR-001/003/008; SC-001)

### Implementation for User Story 1

- [X] T013 [US1] In `apps/web/src/features/shell/PanelActionsMenu.tsx`, add the **Float** item (shown when docked) that calls `floatPanel.float` via the Dockview API and announces the result (FR-001)
- [X] T014 [US1] In `apps/web/src/features/shell/WorkspaceDock.tsx`, wire float so the panel detaches into a floating group **above** the docked regions, the **former group keeps its tabs**, an emptied left/right/bottom region collapses to the S3/S4 minimal state, and **multiple floats stack** with the most-recent on top (FR-001/003/008)
- [X] T015 [US1] Confirm the Editor is **excluded** from Float (no command, cannot detach) in `apps/web/src/features/shell/WorkspaceDock.tsx`/`PanelActionsMenu.tsx` (FR-012; SC-005)

**Checkpoint**: Float-a-panel works and passes T011–T012; the former group is intact; the Editor cannot
float.

---

## Phase 4: User Story 2 — Move, resize, and re-dock a floating panel (Priority: P1)

**Goal**: The user moves/resizes a floating window (clamped to the shell) and re-docks it — by drag (S4
preview) or by command (to the S3/S4 default).

**Independent Test**: Drag the float header to move and an edge to resize (it stays clipped to the shell);
drag it over the right region → the S4 drop preview shows and it re-docks; or invoke **Re-dock** (no drag)
→ it returns to its default region/group; cancelling a re-dock drag leaves it floating.

### Tests for User Story 2 (write FIRST, must FAIL)

- [X] T016 [P] [US2] Playwright test `apps/web/e2e/panel-float.spec.ts` — **move** (drag header) and **resize** (drag edge/corner) a floating window, dragging toward each viewport edge → it stays **clipped to the shell main area** (header never becomes unreachable) (FR-002/004; SC-002)
- [X] T017 [P] [US2] Playwright test (in `apps/web/e2e/panel-float.spec.ts`) — **re-dock by drag**: drag the float over a region → the **S4 drop preview** appears and it docks (beside/as a tab), window removed; **re-dock by command**: invoke Re-dock (no drag) → the panel returns to its **S3/S4 default region/group** (FR-005/006; SC-003)
- [X] T018 [P] [US2] Playwright test (in `apps/web/e2e/panel-float.spec.ts`) — **cancel a re-dock drag**: release outside any valid drop zone / press Esc → the panel **stays floating** where it was, no accidental dock (FR-007; SC-007)
- [X] T019 [P] [US2] RTL test `apps/web/tests/shell/panelActionsMenu.test.tsx` — the **Re-dock** command is shown **when floating**, invokes `floatPanel.redock` to the default region/group and announces (FR-006)

### Implementation for User Story 2

- [X] T020 [US2] In `apps/web/src/features/shell/PanelActionsMenu.tsx`, add the **Re-dock** item (shown when the panel is floating) → `floatPanel.redock(defaultPlacementOf(panelId))` via the Dockview API; announce (FR-006)
- [X] T021 [US2] In `apps/web/src/features/shell/WorkspaceDock.tsx`, ensure floating **move/resize clamp to the container** (FR-002/004), **re-dock by drag reuses the S4 `dockDrag` preview + bounded rules** (FR-005), and a cancelled re-dock drag leaves the panel floating (FR-007)

**Checkpoint**: The full float → move → resize → re-dock (drag + command) round trip works and passes
T016–T019; US1 still green.

---

## Phase 5: User Story 3 — Auto-hide a docked panel to a thin edge strip (Priority: P3)

**Goal**: A single docked left/right/bottom panel collapses to its own edge strip; hover peeks transient,
click peeks sticky; pin restores it to its default group.

**Independent Test**: Auto-hide a left (vertical strip), right, and bottom (horizontal strip) panel — the
former group keeps its tabs (or the region collapses if it was the last panel); hover peeks transiently
(slides back on leave); click peeks sticky (stays; Esc/outside closes); pin restores it.

### Tests for User Story 3 (write FIRST, must FAIL)

- [X] T022 [P] [US3] RTL test `apps/web/tests/shell/autoHideStore.test.ts` — `autoHide` creates an entry with `edge`+`originRegion`; `peek('hover')`/`peek('sticky')` set the mode; `unpeek`; `pin` removes the entry; `reset` clears; **no `persist`** (FR-009/010/011/015)
- [X] T023 [P] [US3] RTL test `apps/web/tests/shell/AutoHideRail.test.tsx` — strips render the auto-hidden panels **per edge** (vertical left/right, horizontal bottom); buttons are keyboard-focusable and **Enter opens a sticky peek**; labels are i18n (FR-009/013)
- [X] T024 [P] [US3] RTL test `apps/web/tests/shell/PeekOverlay.test.tsx` — **hover → transient** (closes when the pointer leaves); **click → sticky** (stays; closes on Esc / click-outside / re-trigger; does **not** close on pointer-leave); renders the **panel body by id**; focus returns to the strip on Esc (FR-010/013)
- [X] T025 [P] [US3] RTL test `apps/web/tests/shell/panelActionsMenu.test.tsx` (extend) — the **Auto-hide** command (shown when docked, L/R/bottom) and the **Pin** command (shown when auto-hidden) are present, invoke the right action, and announce (FR-009/011)
- [X] T026 [P] [US3] Playwright test `apps/web/e2e/panel-autohide.spec.ts` — auto-hide a **left** (vertical strip), **right**, and **bottom** (horizontal strip) panel → strip appears, former group keeps its tabs / region collapses if it was the last panel; **hover peek transient**; **click peek sticky** (Esc/outside close); **pin** restores to the default group (FR-009/010/011/003; SC-004)

### Implementation for User Story 3

- [X] T027 [US3] Implement `apps/web/src/features/shell/autoHideStore.ts` to pass T022 — a session-only Zustand slice (`autoHide`/`peek`/`unpeek`/`pin`/`reset`), selectors, immutable updates, **no `persist`** (§III/FR-015)
- [X] T028 [US3] In `apps/web/src/features/shell/dockPanels.tsx`, export a **body-by-id renderer** the `PeekOverlay` reuses (the panel body has no Dockview-context dependency — research R4)
- [X] T029 [US3] Implement `apps/web/src/features/shell/AutoHideRail.tsx` to pass T023 — bespoke per-edge strips (vertical left/right, horizontal bottom) of token-styled, keyboard-operable labelled buttons; shell chrome **outside the engine** (§I); triggers peek (FR-009/013)
- [X] T030 [US3] Implement `apps/web/src/features/shell/PeekOverlay.tsx` to pass T024 — renders the auto-hidden panel body above the docked content; **hover transient / click sticky**; Esc / click-outside / re-trigger dismiss; focus trap + return; honors `prefers-reduced-motion` (FR-010/013)
- [X] T031 [US3] In `apps/web/src/features/shell/PanelActionsMenu.tsx` add **Auto-hide** + **Pin** items, and in `apps/web/src/features/shell/WorkspaceDock.tsx` wire **auto-hide** (remove the panel from its Dockview group → `autoHideStore`; emptied region collapses), **pin** (re-add to the panel's `defaultPlacementOf` group), and render `<AutoHideRail/>` per edge + `<PeekOverlay/>` (FR-009/011)

**Checkpoint**: Auto-hide on L/R/bottom + hover-transient/click-sticky peek + pin work and pass T022–T026;
US1/US2 still green.

---

## Phase 6: User Story 4 — Float / re-dock / auto-hide are keyboard- & AT-accessible (Priority: P3)

**Goal**: The float/auto-hide lifecycle is keyboard-operable; floating windows expose a window/dialog role
+ labelled close/re-dock control; every state change is announced; axe passes in both themes.

**Independent Test**: By keyboard, Float a focused panel (focus enters the window, role+name exposed),
Re-dock it; auto-hide, reveal (sticky), and pin a panel — each state announced; axe clean in both themes.

### Tests for User Story 4 (write FIRST, must FAIL)

- [X] T032 [P] [US4] RTL test `apps/web/tests/shell/floatA11y.test.tsx` — a floating window exposes a **window/dialog role** with the panel-title accessible name and a **labelled, focusable close/re-dock control**; the **Float/Re-dock/Auto-hide/Pin commands are keyboard reachable** and each state change is **announced** (floated/re-docked/auto-hidden/revealed/pinned) (FR-013/018; SC-006)
- [X] T033 [P] [US4] Extend the axe audit `apps/web/tests/a11y/shell.a11y.test.tsx` — include the **floating window chrome, the auto-hide strip, and the peek overlay**, in **both** themes (SC-006/SC-010)

### Implementation for User Story 4

- [X] T034 [US4] Implement the **floating-window a11y wrapper** (window/dialog role + panel-title accessible name + labelled close/re-dock control) on Dockview's floating header slot in `apps/web/src/features/shell/WorkspaceDock.tsx`/`dockPanels.tsx` — build the gap on top of Dockview, never defer (FR-013/018)
- [X] T035 [US4] Wire `announce()` for **floated / re-docked to {region} / auto-hidden / revealed / pinned** across `PanelActionsMenu.tsx`/`AutoHideRail.tsx`/`PeekOverlay.tsx`; ensure peek **focus return** on Esc; close any axe findings on float/strip/peek chrome in **both** themes (token-mapped focus/contrast); honor `prefers-reduced-motion` (FR-013/018; SC-006)

**Checkpoint**: Keyboard float/re-dock/auto-hide/pin + floating-window role/label + both-theme axe pass;
US1–US3 still green.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, regression, and validation across all stories.

- [X] T036 [P] Doc-sync `docs/architecture/overview.md` — panels can **float** (bounded, command-only) and **auto-hide** (build-on-top layer); center pinned/always-visible; session-only; the bounded surface (no beyond-viewport float, no drag-out-to-float, no persistence) (Principle VII)
- [X] T037 [P] Update `apps/web/e2e/theme-and-shell.spec.ts` — theme uniformity including **floating window + strip + peek** chrome; ≥1024px no-frame-scroll / <1024px scroll preserved (SC-009/SC-010)
- [X] T038 Regression sweep: run the existing **S2 + S3 + S4** shell/a11y/e2e suites against the float/auto-hide shell — resize, show/hide via the View menu, collapse/expand, tabs, drag-to-dock, the always-on center, and `Editor`-flag gating all still pass (FR-017; SC-009)
- [X] T039 [P] Verify i18n completeness (en + vi) for all new keys (`shell.float.*`/`shell.redock.*`/`shell.autohide.*`/`shell.peek.*`); Vietnamese diacritics and longer labels render intact at every permitted size (SC-010)
- [X] T040 Dedicated **reload→S4-default** Playwright test (in `apps/web/e2e/panel-float.spec.ts` + `apps/web/e2e/panel-autohide.spec.ts`) — float a panel and auto-hide another, then **reload** and assert the shell returns **exactly** to the S4 default (one tab group per region): no floating windows, no remembered float positions, no auto-hidden strips (`autoHideStore` cleared) — proves no cross-session persistence (FR-015; **SC-008**)
- [ ] T041 Run [quickstart.md](quickstart.md) V1–V9; confirm the disabled caps are **off** — drag-out-to-float, beyond-viewport/OS-window float, multiple detached browser windows, and persistence (FR-015/016), and the Editor cannot float or auto-hide (FR-012) — and that `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:a11y`, and `pnpm e2e` are all green

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001 (verify the merged S4-host baseline + green S2/S3/S4 suites) before T002 (spike).
  The S4 host is already merged & wired, so T001 is a baseline check, not a blocking dependency.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories**. Within it: T003/T004/T005/T006
  are [P]; T007→T008 (test→impl); then T009 (host enables floating) and T010 (actions-menu scaffold), both
  after T008.
- **User Stories (Phase 3–6)**: all depend on Foundational. **US1 and US2 are both P1** and form the usable
  float feature (US1 floats, US2 completes the round-trip). **US3 (auto-hide)** is independent of US1/US2 at
  the store level but shares `PanelActionsMenu`/`WorkspaceDock`. **US4 hardens the a11y** of US1–US3, so it
  lands last.
- **Polish (Phase 7)**: depends on the desired stories being complete.

### Within Each User Story

- The story's test task(s) are written and FAIL before its implementation tasks.
- US1: Float command before host wiring. US2: re-dock mapping (foundational `floatPanel`) before the command
  + clamp/cancel. US3: store/strip/overlay before the host wiring. US4: role/label/keyboard before closing
  axe.

### Parallel Opportunities

- **Setup**: T001 before T002 (sequential).
- **Foundational**: T003, T004, T005, T006 in parallel (different files); T007 before T008; T009 before T010.
- **Per story**: the `[P]` test tasks run together (different files). US3's `autoHideStore`/`AutoHideRail`/
  `PeekOverlay` are separate files and can be built in parallel after their tests.
- **Polish**: T036, T037, T039 in parallel.

---

## Parallel Example: User Story 3

```bash
# Write the failing tests together (different files):
Task: "RTL autoHideStore transitions (T022) — tests/shell/autoHideStore.test.ts"
Task: "RTL AutoHideRail per-edge + keyboard (T023) — tests/shell/AutoHideRail.test.tsx"
Task: "RTL PeekOverlay hover-transient/click-sticky (T024) — tests/shell/PeekOverlay.test.tsx"
Task: "RTL PanelActionsMenu Auto-hide/Pin (T025) — tests/shell/panelActionsMenu.test.tsx"
Task: "Playwright auto-hide L/R/bottom + peek + pin (T026) — e2e/panel-autohide.spec.ts"

# Then build the independent modules in parallel:
Task: "Implement autoHideStore.ts (T027)"
Task: "Implement AutoHideRail.tsx (T029)"
Task: "Implement PeekOverlay.tsx (T030)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup (incl. the floating + auto-hide spike) → 2. Phase 2 Foundational (floating enabled-but-
   bounded, command-only, Editor pinned; actions-menu scaffold) → 3. Phase 3 US1 (Float a panel) → **STOP &
   VALIDATE** US1 independently → demo. Smallest viable slice: a panel can be pulled out of the dock into a
   floating window.

### Incremental Delivery

Foundational → **US1 (float, MVP)** → **US2 (move/resize/re-dock — completes the round-trip; both P1)** →
**US3 (auto-hide/peek/pin)** → **US4 (a11y: keyboard + floating-window role + both-theme axe)** → Polish.
Each story is independently testable and adds value without breaking the prior ones; reload always returns
to the S4 default (FR-015). The natural first shippable increment is **US1 + US2** (the usable float
feature).

### Parallel Team Strategy

After Foundational: Developer A → US1 then US2 (the float round-trip, shared host), Developer B → US3 (the
self-contained auto-hide layer: `autoHideStore`/`AutoHideRail`/`PeekOverlay`), with **serialized edits** to
`PanelActionsMenu.tsx`/`WorkspaceDock.tsx`; US4 integrates last as the a11y-hardening pass.

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- **Shared-file caution**: `WorkspaceDock.tsx`, `PanelActionsMenu.tsx`, `dockPanels.tsx`, and `dockDrag.ts`
  are touched by Foundational and multiple stories — serialize those edits even though the stories are
  otherwise independent.
- **No new dependency** — Dockview was added in S3; S5 only enables + bounds its floating groups and builds
  the auto-hide layer on top.
- **Dockview owns the docked + floating layout** — do not mirror it into Zustand (§III). The **new
  `autoHideStore`** owns only panels that have *left* the engine (single ownership); **no `persist`** (that
  is S7). Reload rebuilds the S4 default + clears `autoHideStore` (FR-015).
- **Auto-hide is the build-on-top layer** (Dockview has none) and the **floating a11y wrapper** closes the
  engine's a11y gap — both built on Dockview, never deferred (FR-013/018).
- Verify each test fails before implementing (Principle VIII); keep refactors separate from behavior changes
  (§XI); commit after each task or logical group.
