---

description: "Task list for feature 025 — Editor Tracks & Segment Selection"
---

# Tasks: Editor Tracks & Segment Selection

**Input**: Design documents from `specs/025-editor-tracks-selection/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (user stories), [research.md](research.md), [data-model.md](data-model.md), [contracts/edl-envelope-v3.md](contracts/edl-envelope-v3.md), [quickstart.md](quickstart.md)

**Tests**: Included — the constitution mandates **Test-First / TDD (Principle VIII)**. Every pure module and component behavior is written **red before green**.

**Organization**: Tasks are grouped by user story (P1–P5) so each story is an independently testable increment. **This is a front-end-only sprint** — all code under `apps/web/`; no `src/`, `infrastructure/`, `tests/` (back-end), `docs/api/`, or DB migration change (envelope v3 is client-owned and opaque to the server).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1–US5 (user-story phases only)
- Paths are repo-relative; `web/` = `apps/web/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare the branch and confirm the (unchanged) toolchain. No new dependencies this sprint.

- [X] T001 Create and switch to branch `feat/025-editor-tracks-selection` from the current editor branch
- [X] T002 Confirm the front-end test harness runs green as a baseline: `cd apps/web && pnpm test` (Sprint-15/16 editor suites pass before any change)
- [X] T003 Prepare a **≥8-track** sample fixture plan (standard PCM/BWF/MPEG-1 Layer II arranged across ≥8 lanes) for the multitrack, selection, lasso, and perf checks (quickstart Prerequisites)

**Checkpoint**: Baseline green; branch ready.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The **envelope v3 core** every story depends on — version bump, per-track level fields, the v1/v2→v3 upgrade, dB helpers, and the network-boundary schema. Nothing story-specific yet.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 [P] Write failing tests for envelope v3 core in `apps/web/tests/editor/edlModelV3.test.ts`: `EDL_VERSION === 3`; `parse` upgrades v1→v3 and v2→v3 (track levels default 0, v1 also defaults `polarityInverted`); `serialize`/`parse` v3 round-trip; unknown version rejected; `clampDb` clamps to [−60, 6]; `dbToGain(0) === 1`, `dbToGain(-6) ≈ 0.501`
- [X] T005 Extend `apps/web/src/features/editor/engine/edlModel.ts`: bump `EDL_VERSION` 2→3; add optional `Track.inputLevelDb`/`Track.outputLevelDb`; add `LEVEL_MIN_DB = -60`, `LEVEL_MAX_DB = 6`, `LEVEL_DEFAULT_DB = 0`, `clampDb`, `dbToGain`; add `upgradeV2ToV3` and chain `upgradeV1ToV2` → v3 in `parse` (accept versions 1|2|3); `newEdit` seeds default track levels; extend `validateEdl` for level range + contiguous indices
- [X] T006 Update `apps/web/src/features/editor/editorSchemas.ts`: `trackSchema` gains optional `inputLevelDb`/`outputLevelDb` numbers in the dB range; `edlDocumentSchema` version accepts `1 | 2 | 3`

**Checkpoint**: v3 model + schema parse/round-trip green; stored v1/v2 edits still load. User stories can now begin.

---

## Phase 3: User Story 1 — Add and delete tracks (Priority: P1) 🎯 MVP

**Goal**: Add empty tracks, place segments on a chosen lane, delete a track (with its segments) as one undoable op, and mix multiple lanes on playback.

**Independent Test**: Add two tracks → drag a file onto a lane → delete a populated track (undo restores it) → arrange time-overlapping segments on two lanes and play → both heard, playhead synced (SC-001, SC-007, FR-001–FR-004).

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T007 [US1] Add failing model tests in `apps/web/tests/editor/edlModelV3.test.ts` (shared file — not `[P]`): `addTrack` appends an empty lane at the next contiguous index with default levels; `removeTrack` drops the track + its segments and **re-indexes** remaining lanes; deleting the **last** track seeds a fresh empty track (never-zero)
- [X] T008 [P] [US1] Write failing component test `apps/web/tests/editor/tracks.test.tsx`: add track renders a new lane; bring-in lands on the chosen lane; delete removes the lane + segments and **undo** restores both; multitrack playback schedules all lanes (engine mocked) with the playhead synced

### Implementation for User Story 1

- [X] T009 [US1] Implement `addTrack(edl)` and `removeTrack(edl, trackIndex)` (re-index + never-zero) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T010 [US1] Add `ScheduleEntry.trackIndex` and include it in `buildSchedule` in `apps/web/src/features/editor/engine/playbackSchedule.ts` (all tracks already iterated — attach the lane index for mixing)
- [X] T011 [US1] Wire `addTrack`/`removeTrack` store actions through `commit()` (→ Sprint-16 history) in `apps/web/src/features/editor/editorStore.ts`; add `trackIndex` param to the bring-in/arrange path (drag → drop lane; non-drag "Open in editor" → active track); a new track becomes active and deleting the active track focuses the nearest remaining lane
- [X] T011a [US1] Add runtime `activeTrackIndex` (focused lane, FR-025) to `apps/web/src/features/editor/transportStore.ts`: setter, never-zero clamp, reset to 0 on `reset()`; NOT persisted, NOT on the undo stack
- [X] T012 [P] [US1] Create `apps/web/src/features/editor/AddTrackControl.tsx` (add-track affordance, theme tokens, accessible label)
- [X] T013 [P] [US1] Create `apps/web/src/features/editor/TrackHeader.tsx` (per-lane header: label + delete-track button; level faders added in US5)
- [X] T014 [US1] Update `apps/web/src/features/editor/EditTimeline.tsx` to render N lanes (one per track), host `TrackHeader` per lane and `AddTrackControl`, aligned to the shared ruler/playhead; clicking a lane or its header sets the **active track** (`transportStore.activeTrackIndex`, FR-025)
- [X] T015 [US1] Confirm `apps/web/src/features/editor/engine/playbackEngine.ts` mixes all scheduled lanes to the destination (multi-lane sources sound simultaneously; playhead synced) — extend if single-track assumptions remain
- [X] T016 [P] [US1] Add en+vi i18n keys for add track / delete track in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 fully functional — multitrack add/delete + mix, undoable. **MVP deliverable.**

---

## Phase 4: User Story 2 — Select and move segments (Priority: P2)

**Goal**: Click/multi-select segments (distinct selected color), clear, and move within a track and across tracks (snapping; rigid group).

**Independent Test**: Click a segment → selected color; modifier-click more; click empty → clears; drag onto an overlapping spot → snaps to nearest legal position; drag onto another lane → relocates; group-drag a multi-selection → moves rigidly; each move undoable, media unchanged (SC-002, SC-003, FR-005–FR-010).

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T017 [P] [US2] Write failing tests `apps/web/tests/editor/selection.test.ts`: selection set algebra — `selectOnly`, `toggle` (add/remove), `clear`, `selectAll(edl)` over all lanes
- [X] T018 [US2] Add failing model tests in `apps/web/tests/editor/edlModelV3.test.ts` (shared file — not `[P]`): `nearestFreePosition` snaps to the closest legal spot (butts a neighbor); `moveSegmentSnapped` (within-track snap); `moveSegmentToTrack` (cross-track snap, preserves source ref + in/out); `moveSelection` rigid-group uniform delta with whole-group snap (no member overlaps a stationary segment)
- [X] T019 [P] [US2] Write failing component test `apps/web/tests/editor/segmentSelection.test.tsx`: click selects (selected color) / modifier-click multi / empty clears; drag within-track snaps on overlap; drag cross-track relocates; group drag moves rigidly; undo restores exact prior state

### Implementation for User Story 2

- [X] T020 [P] [US2] Create pure `apps/web/src/features/editor/engine/selection.ts`: `SegmentRef` type + set algebra (`add`/`toggle`/`replace`/`clear`/`selectAll`)
- [X] T021 [US2] Add `nearestFreePosition`, `moveSegmentSnapped`, `moveSegmentToTrack`, and rigid-group `moveSelection` to `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T022 [P] [US2] Create `apps/web/src/features/editor/selectionStore.ts` (Zustand): `selected: SegmentRef[]`, `selectOnly`/`toggle`/`selectAll`/`clear`, `isSelected`, `reset`; prune stale refs on edit mutation
- [X] T023 [US2] Reset `selectionStore` on `newEdit`/`loadDocument` (alongside `transportStore.reset`) and switch drag/move store actions to the snapping model ops in `apps/web/src/features/editor/editorStore.ts` (add `moveSegmentToTrack`, `moveSelection`; single move snaps instead of rejecting)
- [X] T024 [US2] Update `apps/web/src/features/editor/SegmentBlock.tsx`: selected color from a theme token when selected; click/modifier-click selection (a click also sets the active track to the segment's lane, FR-025); draggable within + across lanes (snapping); keep DPR-crisp
- [X] T025 [P] [US2] Add en+vi i18n keys for select / clear selection in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 + US2 both work independently — multitrack arrange + direct select/move.

---

## Phase 5: User Story 3 — Lasso-select across tracks (Priority: P3)

**Goal**: Drag a rubber-band rectangle spanning lanes to select exactly the intersected segments.

**Independent Test**: Lasso across two+ lanes → exactly the intersected segments selected (selected color), none else; lasso over empty → selects nothing and clears prior selection; edit unchanged (SC-004, FR-011/FR-012).

### Tests for User Story 3 ⚠️ (write first, must fail)

- [X] T026 [P] [US3] Add failing tests in `apps/web/tests/editor/selection.test.ts`: lasso rectangle ∩ segment geometry selects intersected segments across **every spanned track**; empty-area lasso selects none; zero-size lasso behaves like a click
- [X] T027 [P] [US3] Write failing component test `apps/web/tests/editor/lasso.test.tsx`: dragging a lasso across lanes selects the intersected segments; releasing over empty clears; the edit is unchanged (not on undo stack)

### Implementation for User Story 3

- [X] T028 [US3] Add lasso hit-testing to `apps/web/src/features/editor/engine/selection.ts`: given lane/segment geometry (position→px via `pxPerSecond`, lane heights) and a lasso rect → intersected `SegmentRef[]` across spanned tracks
- [X] T029 [US3] Extend `apps/web/src/features/editor/selectionStore.ts` with `lasso` rect state + `setLasso`/`commitLasso(edl, pxPerSecond, laneGeometry)`
- [X] T030 [P] [US3] Create `apps/web/src/features/editor/LassoOverlay.tsx` (DPR-crisp rubber-band rectangle overlay, theme tokens)
- [X] T031 [US3] Wire the lasso pointer gesture in `apps/web/src/features/editor/EditTimeline.tsx` (drag on empty timeline draws + commits the lasso; hosts `LassoOverlay`)
- [X] T032 [P] [US3] Add en+vi i18n keys for lasso/selection hints in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US3 independently functional — full mouse selection incl. lasso.

---

## Phase 6: User Story 4 — Operate selection and tracks from the keyboard (Priority: P4)

**Goal**: Documented shortcuts for add/delete track, select-all, clear, and move/nudge (fine ≈10 ms / coarse ≈1 s), keyboard-operable and screen-reader labeled, flag/focus-guarded.

**Independent Test**: Each shortcut performs the identical action to its pointer equivalent; nudge moves by the fixed increment (sample-accurate, snapping, undoable); shortcuts don't fire with the flag off or focus outside the editor; controls have accessible names (SC-005, FR-013/FR-014).

### Tests for User Story 4 ⚠️ (write first, must fail)

- [X] T033 [P] [US4] Write failing component test `apps/web/tests/editor/shortcuts.test.tsx`: add-track / delete-track / select-all / clear shortcuts fire their store actions; nudge fine (≈10 ms) and coarse (modifier ≈1 s) move the selection via `moveSelection` (frames from sample rate), snapping + undoable; **no** activation with the `Editor` flag off or focus outside the editor; accessible names present

### Implementation for User Story 4

- [X] T034 [US4] Create `apps/web/src/features/editor/useEditorShortcuts.ts`: keyboard map → store actions (add track, delete the **active track** per FR-025, select-all, clear, nudge); nudge computes `round(0.010 × sampleRate)` fine / `round(1.0 × sampleRate)` coarse and calls `moveSelection`; guarded by the `Editor` flag + editor focus scope
- [X] T035 [US4] Wire `useEditorShortcuts` into `apps/web/src/features/editor/EditTimeline.tsx` (or the editor root) and add accessible names / discoverable shortcut hints to the track/selection controls
- [X] T036 [P] [US4] Add en+vi i18n keys for shortcut hints / aria labels in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US4 independently functional — full keyboard operation.

---

## Phase 7: User Story 5 — Set per-track input and output levels (Priority: P5)

**Goal**: Per-track default output (playback) and input (record) levels in dB, persisted; output audible on playback now, input stored for S19.

**Independent Test**: Set a lane's output level → it plays quieter/louder relative to others; set input level → stored as default; save + reopen → both preserved; extremes clamped; undo restores; media unchanged (SC-006, FR-015–FR-017).

### Tests for User Story 5 ⚠️ (write first, must fail)

- [X] T037 [US5] Add failing model tests in `apps/web/tests/editor/edlModelV3.test.ts` (shared file — not `[P]`): `setTrackInputLevel`/`setTrackOutputLevel` store the value clamped to [−60, 6]; levels survive `serialize`/`parse` round-trip
- [X] T038 [P] [US5] Write failing component test `apps/web/tests/editor/trackLevels.test.tsx`: setting output level changes that lane's playback gain (engine mocked — assert per-track gain); input level stored + shown; save/reopen preserves both; undo restores the prior level; source media unchanged

### Implementation for User Story 5

- [X] T039 [US5] Add `setTrackInputLevel`/`setTrackOutputLevel` (clamped) to `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T040 [US5] Add `trackOutputGains(edl)` (`trackIndex → dbToGain(outputLevelDb ?? 0)`) to `apps/web/src/features/editor/engine/playbackSchedule.ts`
- [X] T041 [US5] Build one `GainNode` per track from `trackOutputGains` and route each lane's segment sources through it in `apps/web/src/features/editor/engine/playbackEngine.ts`
- [X] T042 [US5] Wire `setTrackInputLevel`/`setTrackOutputLevel` store actions through `commit()` (→ history) in `apps/web/src/features/editor/editorStore.ts`
- [X] T043 [US5] Add input/output dB level faders to `apps/web/src/features/editor/TrackHeader.tsx` (theme tokens, keyboard-operable, accessible labels, 0 dB default, clamp −60…+6)
- [X] T044 [P] [US5] Add en+vi i18n keys for input level / output level (dB) in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: All five user stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, performance gate, visual fidelity, and zero-regression verification (constitution DoD).

- [X] T045 [P] Update `docs/architecture/overview.md`: editor multitrack + segment selection/lasso + per-track levels + **envelope v3**; explicit "no OpenAPI/schema change, no migration this sprint" (Principle VII)
- [ ] T046 Run the **performance spike** at **≥8 populated tracks** (selection/lasso responsiveness, move + group move latency, multitrack playback time-to-first-audio + playhead sync + live per-track gain, scroll/zoom); record numbers and **set the SC-010 latency threshold** (Principle V) in the PR / architecture note
- [ ] T047 Visual review vs `docs/mockup/edit-page.html` — lanes, selected color, lasso overlay, per-track level controls: theme-token-driven, DPR-crisp, correct in **dark and light** (SC-009 / FR-023)
- [X] T048 Verify flag-off + fault-containment + zero-regression (SC-008 / FR-019/FR-020): with `Editor` off no track/selection/lasso/shortcut/level surface is reachable; a forced track/selection error stays caught by the existing `EditorErrorBoundary` (panel-scoped, no new boundary needed); run `cd apps/web && pnpm test` and `dotnet test` — all green (back end unchanged)
- [ ] T049 Generate the manual UI test checklist via `/speckit-checklist` and run `quickstart.md` validation for US1–US5 over the standard sample media

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories** (envelope v3 + schema).
- **User Stories (Phase 3–7)**: all depend on Foundational. In priority order P1→P5; each is an independently testable increment.
- **Polish (Phase 8)**: depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: after Foundational. No dependency on other stories. Provides the multitrack lanes the others manipulate.
- **US2 (P2)**: after Foundational. Selection/move is most demoable with US1's multiple lanes but the snapping model ops + `selectionStore` are testable alone.
- **US3 (P3)**: builds on US2's `selectionStore`/`engine/selection.ts` (extends them) — sequence US3 after US2.
- **US4 (P4)**: reuses US1–US3 store actions (`addTrack`/`removeTrack`/`selectAll`/`clear`/`moveSelection`) — sequence after US2 (US1 add/delete + US2 move) at minimum.
- **US5 (P5)**: after Foundational; independent of US2–US4 (touches levels + playback). Can run in parallel with US2–US4 if staffed.

### Within Each User Story

- Tests written and failing **before** implementation (Principle VIII).
- Pure model/selection ops before store wiring; store before components; components before i18n polish.

### Parallel Opportunities

- Setup: T003 alongside T001/T002.
- Foundational: T004 (test) before T005/T006; T005 then T006.
- Within a story, `[P]` tasks touch different files (e.g. US1 T012/T013/T016; US2 T017/T018/T019 tests, then T020/T022/T025).
- Cross-story: **US5 can proceed in parallel with US2–US4** (different files: levels/playback vs selection). US1 must land first (lanes).
- Shared files are **not** `[P]` across tasks: `edlModel.ts` (T005/T009/T021/T039), `edlModelV3.test.ts` (T004/T007/T018/T037 — all append; sequential), `editorStore.ts` (T011/T023/T042), `transportStore.ts` (T011a/T023), `EditTimeline.tsx` (T014/T031/T035), `selectionStore.ts` (T022/T029), `engine/selection.ts` (T020/T028), `playbackSchedule.ts` (T010/T040), `playbackEngine.ts` (T015/T041), `TrackHeader.tsx` (T013/T043), and the i18n files — order these sequentially.

---

## Parallel Example: User Story 1

```bash
# Tests first (different files) — write red:
Task: "T007 model tests (addTrack/removeTrack) in apps/web/tests/editor/edlModelV3.test.ts"
Task: "T008 component test in apps/web/tests/editor/tracks.test.tsx"

# Then independent new components + i18n in parallel:
Task: "T012 AddTrackControl.tsx"
Task: "T013 TrackHeader.tsx"
Task: "T016 add/delete-track i18n (en.json + vi.json)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → Phase 2 Foundational (envelope v3) → Phase 3 US1.
2. **STOP and VALIDATE**: add/delete tracks + multitrack playback mix + undo, end-to-end in the panel.
3. Demo the MVP.

### Incremental Delivery

1. Setup + Foundational → v3 model ready.
2. US1 (multitrack) → test → demo (MVP).
3. US2 (select/move) → test → demo.
4. US3 (lasso) → US4 (keyboard) → US5 (levels), each tested independently.
5. Polish: perf spike (≥8 tracks), visual review, zero-regression, docs, manual checklist.

### Parallel Team Strategy

After Foundational: one developer takes US1→US2→US3→US4 (shared timeline/selection files), another takes **US5** (levels + playback) in parallel; converge in Polish.

---

## Notes

- `[P]` = different files, no dependency on incomplete tasks.
- Every EDL-mutating store action routes through `commit()` → Sprint-16 `history.ts` (undoable; Principle IV). Selection/lasso stay in `selectionStore` — never persisted, never on the undo stack.
- Front-end-only: no `src/`, `infrastructure/`, back-end `tests/`, `docs/api/`, or migration change. Verify tests fail before implementing; commit after each task or logical group.
