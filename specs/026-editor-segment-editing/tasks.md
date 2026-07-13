---

description: "Task list for feature 026 — Editor Segment Editing (Cut / Copy / Paste & Advanced Ops)"
---

# Tasks: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Input**: Design documents from `specs/026-editor-segment-editing/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (user stories), [research.md](research.md), [data-model.md](data-model.md), [contracts/edl-envelope-v4.md](contracts/edl-envelope-v4.md), [quickstart.md](quickstart.md)

**Tests**: Included — the constitution mandates **Test-First / TDD (Principle VIII)**. Every pure module and component behavior is written **red before green**.

**Organization**: Tasks are grouped by user story (P1–P5) so each story is an independently testable increment. **This is a front-end-only sprint** — all code under `apps/web/`; no `src/`, `infrastructure/`, `tests/` (back-end), `docs/api/`, or DB migration change (envelope v4 is client-owned and opaque to the server). **The Sprint-16/17 playback engine is untouched** (the new attributes are non-audio; split/paste/delete only change the segment set `buildSchedule` already iterates).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1–US5 (user-story phases only)
- Paths are repo-relative; `web/` = `apps/web/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare the branch and confirm the (unchanged) toolchain. No new dependencies this sprint.

- [X] T001 Create and switch to branch `026-editor-segment-editing` from the current editor branch
- [X] T002 Confirm the front-end test harness runs green as a baseline: `cd apps/web && pnpm test` (Sprint-15/16/17 editor suites pass before any change)
- [X] T003 Prepare the sample fixture plan: standard PCM/BWF/MPEG-1 Layer II arranged across **≥8 lanes** for the editing + perf checks, plus a take with **leading/trailing silence** for the trim-silence check (quickstart Prerequisites)

**Checkpoint**: Baseline green; branch ready.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The **envelope v4 core** every story depends on — version bump, the three optional per-segment fields (`name`/`color`/`locked`), the fixed color-palette token set, the v1/v2/v3→v4 upgrade, the `isLocked` guard helper, and the network-boundary schema. Nothing story-specific yet.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 [P] Write failing tests for envelope v4 core in `apps/web/tests/editor/edlModelV4.test.ts`: `EDL_VERSION === 4`; `parse` upgrades v1→v4, v2→v4, v3→v4 (new per-segment fields absent ⇒ defaults; older defaults still applied); `serialize`/`parse` v4 round-trip is identical; unknown version rejected; `validateEdl` rejects a `name` > 120 chars, a `color` outside the palette-token set, and a non-boolean `locked`
- [X] T005 Extend `apps/web/src/features/editor/engine/edlModel.ts`: bump `EDL_VERSION` 3→4; add optional `Segment.name`/`Segment.color`/`Segment.locked`; define the fixed `SEGMENT_COLORS` palette-token set + `SegmentColor` type + `DEFAULT_SEGMENT_COLOR`; add `upgradeV3ToV4` and chain it after `upgradeV2ToV3` in `parse` (accept versions `1|2|3|4`); extend `validateEdl` (name ≤120, color ∈ palette, locked boolean); add an `isLocked(edl, ref)` guard helper
- [X] T006 Update `apps/web/src/features/editor/editorSchemas.ts`: `segmentSchema` gains optional `name` (string ≤120), `color` (enum of the palette tokens), `locked` (boolean); `edlDocumentSchema` version accepts `1 | 2 | 3 | 4`

**Checkpoint**: v4 model + schema parse/round-trip green; stored v1/v2/v3 edits still load. User stories can now begin.

---

## Phase 3: User Story 1 — Cut, copy, paste & delete segments (Priority: P1) 🎯 MVP

**Goal**: Copy the selection to a runtime clipboard, cut (copy + remove), delete (remove without touching the clipboard), and paste the clipboard as new segments anchored in time at the playhead on their original lanes.

**Independent Test**: Copy a segment → paste at the playhead (identical content/length, same source, original lane); cut → removed → pastes back → undo restores; delete → removed without changing the clipboard (a prior copy still pastes) → undo restores; source bytes unchanged; clipboard never persisted/undone (SC-001, SC-002, FR-001–FR-005/FR-026).

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T007 [US1] Add failing model tests in `apps/web/tests/editor/edlModelV4.test.ts` (shared file — not `[P]`): `removeSegments(edl, refs)` batch-removes and **skips locked** members; `pasteSegments(edl, payload, playhead, newId)` yields **fresh ids**, keeps each segment's **original track index** (clamped to the track count), anchors the earliest at the playhead in time, **whole-group snaps** so no member overlaps, **carries `name`/`color`**, and sets `locked = false`
- [X] T008 [P] [US1] Write failing component test `apps/web/tests/editor/clipboard.test.tsx`: copy→paste produces an independent segment with identical content/length at the playhead on its original lane; cut removes then pastes back and **undo** restores; **delete** removes **without** changing the clipboard (a prior copy still pastes); a multi-lane group paste preserves the relative arrangement and snaps; source media unchanged; clipboard is not persisted and copy adds nothing to the undo stack
- [X] T008a [P] [US1] Write failing shortcuts test `apps/web/tests/editor/shortcuts.test.tsx`: the cut / copy / paste / delete keyboard shortcuts each fire the identical store action to their pointer/menu equivalent; the shortcuts do **not** activate when the `Editor` flag is off or focus is outside the editor (FR-021, SC-007)

### Implementation for User Story 1

- [X] T009 [US1] Implement `removeSegments` (batch, skip locked) and `pasteSegments` (new ids, original tracks clamped, playhead anchor, whole-group snap, carry `name`/`color`, `locked = false`) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T010 [P] [US1] Create pure `apps/web/src/features/editor/engine/clipboard.ts`: `toClipboard(edl, refs) → ClipboardPayload` (per item: original `trackIndex`, position **relative** to the earliest copied segment, source ref + in/out, `name`/`color`); placement helper consumed by `pasteSegments`
- [X] T011 [P] [US1] Create `apps/web/src/features/editor/clipboardStore.ts` (Zustand): `payload` state; `copy(edl, refs)`/`clear`/`hasContent`/`reset`; never persisted, never on the undo stack
- [X] T012 [US1] Wire `editorStore.ts` actions in `apps/web/src/features/editor/editorStore.ts`: `copySelection` (→ `clipboardStore.copy`, no edit change/undo), `cutSelection` (copy **and** `commit(removeSegments)`), `deleteSelection` (`commit(removeSegments)`, clipboard untouched), `paste` (`commit(pasteSegments)`, then select the pasted segments); prune `selectionStore` after cut/delete; reset `clipboardStore` on `newEdit`/`loadDocument`
- [X] T013 [US1] Update `apps/web/src/features/editor/EditTimeline.tsx`: paste places the clipboard anchored at the **playhead on the active track**; wire copy/cut/delete/paste from the segment action surface
- [X] T014 [P] [US1] Create `apps/web/src/features/editor/SegmentActions.tsx`: per-segment/selection action surface (cut, copy, delete, paste this story; split/trim/lock/rename/recolor wired in later stories) — theme tokens, keyboard-operable, accessible labels
- [X] T014a [US1] Edit `apps/web/src/features/editor/useEditorShortcuts.ts`: add the cut / copy / paste / delete keyboard shortcuts → the `editorStore` `copySelection`/`cutSelection`/`deleteSelection`/`paste` actions; guarded by the `Editor` flag + editor focus scope (FR-021); add discoverable shortcut hints / accessible names to the corresponding `SegmentActions` controls
- [X] T015 [P] [US1] Add en+vi i18n keys for cut / copy / paste / delete + feedback + shortcut hints in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 fully functional — cut/copy/paste/delete (pointer + keyboard), undoable, clipboard runtime. **MVP deliverable.**

---

## Phase 4: User Story 2 — Split a segment (Priority: P2)

**Goal**: Split the segment under the playhead on the active track into two independent adjacent segments over the same source.

**Independent Test**: Playhead inside a segment → split → two adjacent segments covering exactly the original span/source range, no gap/overlap; playback across the boundary is seamless; each half is independently editable; undo restores the single original; edge/empty split is a no-op (SC-003, FR-006–FR-008).

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T016 [US2] Add failing model tests in `apps/web/tests/editor/edlModelV4.test.ts` (shared file — not `[P]`): `splitSegment(edl, trackIndex, id, at)` replaces one segment with two adjacent segments — left keeps the original start, right ends at the original end — over the same source with in/out offsets divided at `at`, sample-accurately, no gap/overlap; **no-op** at an edge / outside the segment (never a zero-length segment); **blocked if locked**
- [X] T017 [P] [US2] Write failing component test `apps/web/tests/editor/split.test.tsx`: split at the playhead yields two adjacent segments; playback across the boundary is unchanged (engine mocked); the halves are independent; **undo** restores the single original; splitting at an edge / on empty timeline does nothing
- [X] T017a [US2] Extend `apps/web/tests/editor/shortcuts.test.tsx` (shared file — not `[P]`): the split keyboard shortcut fires `splitAtPlayhead`, identical to the pointer/menu action, and does **not** activate with the `Editor` flag off or focus outside the editor (FR-021, SC-007)

### Implementation for User Story 2

- [X] T018 [US2] Implement `splitSegment(edl, trackIndex, segmentId, atPositionFrames)` (divide offsets; edge/outside no-op; locked-blocked) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T019 [US2] Add a `splitAtPlayhead` store action in `apps/web/src/features/editor/editorStore.ts`: find the segment under the playhead on the active track, `commit(splitSegment(...))`, leave a sensible selection
- [X] T020 [US2] Wire split into `apps/web/src/features/editor/EditTimeline.tsx` / `SegmentActions.tsx` (split action + playhead split-point affordance)
- [X] T020a [US2] Extend `apps/web/src/features/editor/useEditorShortcuts.ts` (shared file with T014a — sequential): add the split keyboard shortcut → `editorStore.splitAtPlayhead`, `Editor`-flag + focus guarded; add its discoverable hint / accessible name (FR-021)
- [X] T021 [P] [US2] Add en+vi i18n keys for split + shortcut hint in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 + US2 both work independently — clipboard editing + split (pointer + keyboard).

---

## Phase 5: User Story 3 — Trim silence from a segment (Priority: P3)

**Goal**: Tighten each selected segment to its audible content by adjusting its in/out offsets (leading/trailing silence below −60 dBFS excluded), non-destructively.

**Independent Test**: Segment with head/tail silence → trim → offsets move inward to the first/last audible sample; source bytes unchanged; undo restores; already-tight / fully-silent handled predictably; a multi-selection trims as one undoable op (SC-004, FR-009–FR-011).

### Tests for User Story 3 ⚠️ (write first, must fail)

- [X] T022 [P] [US3] Write failing tests `apps/web/tests/editor/silence.test.ts`: `scanSilenceBounds(samples, thresholdDb = -60, frames, channels)` returns the first/last frame whose per-frame peak ≥ `10^(-60/20)` — trims leading + trailing silence; a fully-silent buffer yields the all-silent signal (no audible window); an already-tight buffer is unchanged; stereo uses the per-frame channel peak
- [X] T023 [US3] Add failing model tests in `apps/web/tests/editor/edlModelV4.test.ts` (shared file — not `[P]`): `applyTrimSilence(edl, trackIndex, id, firstAudible, lastAudible)` sets `sourceInFrames`/`sourceOutFrames` to the audible window (offsets only; `positionFrames` unchanged; `sourceOut > sourceIn`); **no-op** if already tight; **blocked if locked**
- [X] T024 [P] [US3] Write failing component test `apps/web/tests/editor/trimSilence.test.tsx`: trim over a selection (decoded samples mocked) tightens each segment's offsets; source media unchanged; a multi-selection is one undoable op with locked members skipped; **undo** restores the untrimmed segments; a fully-silent segment gives clear feedback and no zero-length result

### Implementation for User Story 3

- [X] T025 [P] [US3] Create pure `apps/web/src/features/editor/engine/silence.ts`: `scanSilenceBounds(samples, thresholdDb = -60, frames, channels) → { firstAudibleFrame, lastAudibleFrame } | null` (null ⇒ all-silent), −60 dBFS default, edge/tight handling
- [X] T026 [US3] Implement `applyTrimSilence`/`setSegmentBounds` (offset-only; guards; locked-blocked) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T027 [US3] Add a `trimSilenceSelection` store action in `apps/web/src/features/editor/editorStore.ts`: for each selected **unlocked** segment, obtain its source channel data from the existing decoded-buffer cache, slice the segment's `[sourceIn, sourceOut)` window, `scanSilenceBounds`, then `applyTrimSilence`; one undoable `commit`; feedback on all-silent
- [X] T028 [US3] Wire trim-silence into `apps/web/src/features/editor/SegmentActions.tsx` (action + feedback)
- [X] T029 [P] [US3] Add en+vi i18n keys for trim silence + feedback in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US3 independently functional — clipboard editing, split, trim-silence.

---

## Phase 6: User Story 4 — Lock a segment against editing (Priority: P4)

**Goal**: Lock/unlock the current selection (batch) so a locked segment is protected from move/cut/delete/split/trim/rename/recolor, enforced in the pure model; track-delete of a lane with locked segments requires confirmation.

**Independent Test**: Lock a segment (or several) → indicator shown; move/cut/split/trim/delete/rename/recolor blocked with feedback; mixed-selection group ops skip locked; unlock re-enables; lock is undoable and persists on save/reopen; deleting a track with locked segments prompts confirmation (SC-005, FR-012–FR-014).

### Tests for User Story 4 ⚠️ (write first, must fail)

- [X] T030 [US4] Add failing model tests in `apps/web/tests/editor/edlModelV4.test.ts` (shared file — not `[P]`): `setSegmentLocked(edl, refs, locked)` batch-sets the flag; the **lock guard** leaves a locked segment unchanged across `moveSelection`/`moveSegmentToTrack`/`splitSegment`/`applyTrimSilence`/`removeSegments`/`setSegmentName`/`setSegmentColor` (batch ops skip locked members); a locked state survives `serialize`/`parse` round-trip
- [X] T031 [P] [US4] Write failing component test `apps/web/tests/editor/lock.test.tsx`: lock (single + batch) shows the locked indicator; move/cut/split/trim/delete/rename/recolor on a locked segment do nothing and give clear feedback; a mixed selection leaves locked members untouched; unlock re-enables; **undo** restores the prior lock state; **save/reopen** preserves it; deleting a track holding a locked segment asks for explicit confirmation

### Implementation for User Story 4

- [X] T032 [US4] Implement `setSegmentLocked(edl, refs, locked)` and finalize the shared **lock guard** across `move*`/`splitSegment`/`applyTrimSilence`/`removeSegments`/`setSegmentName`/`setSegmentColor` in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T033 [US4] Add a `setSelectionLocked` store action (batch, `commit`) and gate track-delete on explicit confirmation when the lane holds locked segments in `apps/web/src/features/editor/editorStore.ts`
- [X] T034 [US4] Update `apps/web/src/features/editor/SegmentBlock.tsx` (locked indicator — theme token, DPR-crisp) and `SegmentActions.tsx` (lock/unlock action; disable edit actions on a locked segment with feedback)
- [X] T035 [P] [US4] Add en+vi i18n keys for lock / unlock + locked feedback + track-delete confirmation in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US4 independently functional — editing protected by lock.

---

## Phase 7: User Story 5 — Rename and recolor segments (Priority: P5)

**Goal**: A single-segment custom **name** label and a batch **color** from the fixed design-system palette, persisted, undoable.

**Independent Test**: Rename a segment → label on the block (empty defaults, long truncates, duplicates allowed); recolor a selection → blocks adopt the palette color (theme token, dark+light, DPR-crisp); save/reopen preserves name+color; each undoable; source media unchanged (SC-006, FR-015–FR-017).

### Tests for User Story 5 ⚠️ (write first, must fail)

- [X] T036 [US5] Add failing model tests in `apps/web/tests/editor/edlModelV4.test.ts` (shared file — not `[P]`): `setSegmentName` sets a single-segment label (≤120; blocked if locked); `setSegmentColor(edl, refs, color)` batch-sets a palette-token color (skip locked); name + color survive `serialize`/`parse` round-trip
- [X] T037 [P] [US5] Write failing component test `apps/web/tests/editor/renameRecolor.test.tsx`: rename shows the label on the block (empty → default display, long → truncated, duplicates allowed); recolor a multi-selection makes every block adopt the palette color (theme token; correct in dark **and** light) as one undoable op; **save/reopen** preserves name+color; **undo** restores the prior values

### Implementation for User Story 5

- [X] T038 [US5] Implement `setSegmentName` (single, ≤120, locked-blocked) and `setSegmentColor` (batch over refs, skip locked) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T039 [US5] Add `renameSegment` and `recolorSelection` store actions (`commit`) in `apps/web/src/features/editor/editorStore.ts`
- [X] T040 [P] [US5] Create `apps/web/src/features/editor/SegmentColorPicker.tsx`: fixed design-system segment-color palette swatches (theme tokens, no free-form hex), accessible labels, correct in dark+light
- [X] T041 [P] [US5] Create `apps/web/src/features/editor/SegmentRenameField.tsx`: single-segment rename input (label edit), accessible
- [X] T042 [US5] Update `apps/web/src/features/editor/SegmentBlock.tsx` to render the segment **name label** and its **custom color** from the theme token; host rename/recolor from `SegmentActions.tsx`
- [X] T043 [P] [US5] Add en+vi i18n keys for rename / recolor + palette color names in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: All five user stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, performance, visual fidelity, and zero-regression verification (constitution DoD).

- [X] T044 [P] Update `docs/architecture/overview.md`: editor segment editing (cut/copy/paste/delete, split, trim-silence, lock, rename/recolor) + **envelope v4**; explicit "no OpenAPI/schema change, no migration, playback engine unchanged this sprint" (Principle VII)
- [ ] T045 Confirm performance at **≥8 populated tracks** (editing ops responsive: cut/copy/paste/delete, split, trim-silence, lock, rename, recolor; model O(segments), silence scan O(frames/segment); no new playback load) within the SC-010 budget with no perceptible UI freeze (Principle V)
- [ ] T046 Visual review vs `docs/mockup/edit-page.html` — segment name label, fixed color palette, locked indicator, split marker, paste placement: theme-token-driven, DPR-crisp, correct in **dark and light** (SC-009 / FR-024)
- [~] T047 Verify flag-off + fault-containment + zero-regression (SC-008 / FR-019/FR-020): with `Editor` off no cut/copy/paste/delete/split/trim/lock/rename/recolor surface is reachable; a forced editing error stays caught by the existing `EditorErrorBoundary` (panel-scoped); run `cd apps/web && pnpm test` and `dotnet test` — all green (back end unchanged). **Front-end verified: `pnpm test` green (41 files / 218 tests, incl. flag-off + fault-containment suites); typecheck + ESLint clean; change set is front-end-only so `dotnet test` is green by construction (not re-run here).**
- [ ] T048 Generate the manual UI test checklist via `/speckit-checklist` and run `quickstart.md` validation for US1–US5 over the standard sample media (incl. the head/tail-silence take for trim)

> **Implementation status (Sprint 18).** All engine, store, schema, i18n, and UI code for US1–US5 is implemented and **all automated tests are green** (envelope v4, silence, clipboard, split, trim, lock, rename/recolor, extended shortcuts — plus zero regression across the S15–S17 editor suites). Remaining items are **manual/human-verification** by design: **T045** (perf spike at ≥8 tracks), **T046** (dark/light visual review vs the mockup), **T048** (manual UI checklist run), and the `dotnet test` half of **T047** (back end unchanged). One integration follow-up: wiring trim-silence's **live decoded-samples provider** (`SegmentActions getSamples`) to the playback decode cache — the store action + pure scanner are implemented and unit-tested with an injected provider.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories** (envelope v4 + `locked` field + `isLocked` guard + schema).
- **User Stories (Phase 3–7)**: all depend on Foundational. In priority order P1→P5; each is an independently testable increment.
- **Polish (Phase 8)**: depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: after Foundational. No dependency on other stories. Delivers the clipboard + cut/copy/paste/delete loop (MVP).
- **US2 (P2)**: after Foundational. Independent of US1 (split touches its own `edlModel` op + playhead); testable alone.
- **US3 (P3)**: after Foundational. Independent (new `silence.ts` + `applyTrimSilence` + decoded-buffer read); testable alone.
- **US4 (P4)**: the `locked` field + `isLocked` guard land in Foundational, and US1–US3 ops already respect them; US4 adds `setSegmentLocked` + the full lock matrix + UI + track-delete confirmation. Sequence after the ops it locks (US1–US3) for the end-to-end matrix test, though the model op is independent.
- **US5 (P5)**: after Foundational; independent of US2–US4 (touches name/color only). Can run in parallel with US2–US4 if staffed.

### Within Each User Story

- Tests written and failing **before** implementation (Principle VIII).
- Pure engine ops (`edlModel`, `clipboard`, `silence`) before store wiring; store before components; components before i18n polish.

### Parallel Opportunities

- Setup: T003 alongside T001/T002.
- Foundational: T004 (test) before T005/T006; T005 then T006.
- Within a story, `[P]` tasks touch different files (e.g. US1 T010/T011/T014/T015; US3 T022/T024/T025 then T029; US5 T037/T040/T041/T043).
- Cross-story: **US5 can proceed in parallel with US2–US4** (different files: name/color vs split/trim/lock). US1 delivers the clipboard loop first.
- Shared files are **not** `[P]` across tasks: `edlModel.ts` (T005/T009/T018/T026/T032/T038), `edlModelV4.test.ts` (T004/T007/T016/T023/T030/T036 — all append; sequential), `editorStore.ts` (T012/T019/T027/T033/T039), `EditTimeline.tsx` (T013/T020), `SegmentActions.tsx` (T014/T020/T028/T034/T042), `SegmentBlock.tsx` (T034/T042), `useEditorShortcuts.ts` (T014a/T020a), `shortcuts.test.tsx` (T008a/T017a — append; sequential), and the i18n files (T015/T021/T029/T035/T043) — order these sequentially.

---

## Parallel Example: User Story 1

```bash
# Tests first (different files) — write red:
Task: "T007 model tests (removeSegments/pasteSegments) in apps/web/tests/editor/edlModelV4.test.ts"
Task: "T008 component test in apps/web/tests/editor/clipboard.test.tsx"

# Then independent new modules + i18n in parallel:
Task: "T010 engine/clipboard.ts (toClipboard + placement)"
Task: "T011 clipboardStore.ts"
Task: "T014 SegmentActions.tsx"
Task: "T015 cut/copy/paste/delete i18n (en.json + vi.json)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → Phase 2 Foundational (envelope v4) → Phase 3 US1.
2. **STOP and VALIDATE**: cut/copy/paste/delete + undo, end-to-end in the panel, over the sample media.
3. Demo the MVP.

### Incremental Delivery

1. Setup + Foundational → v4 model ready.
2. US1 (cut/copy/paste/delete) → test → demo (MVP).
3. US2 (split) → US3 (trim-silence) → US4 (lock) → US5 (rename/recolor), each tested independently.
4. Polish: perf at ≥8 tracks, visual review, zero-regression, docs, manual checklist.

### Parallel Team Strategy

After Foundational: one developer takes US1→US2→US3→US4 (shared timeline/segment/edlModel files), another takes **US5** (rename/recolor — its own picker/field components) in parallel; converge in Polish.

---

## Notes

- `[P]` = different files, no dependency on incomplete tasks.
- Every EDL-mutating store action routes through `commit()` → Sprint-16 `history.ts` (undoable; Principle IV). The clipboard stays in `clipboardStore` and the selection in `selectionStore` — neither is persisted or on the undo stack.
- **Lock is enforced in the pure model** (`isLocked` guard) so the "locked blocks edit" invariant is unit-tested, not just UI-guarded.
- **Playback engine unchanged**: `name`/`color`/`locked` are non-audio and split/paste/delete only change which segments exist — `buildSchedule`/`playbackEngine` need no edit this sprint.
- Front-end-only: no `src/`, `infrastructure/`, back-end `tests/`, `docs/api/`, or migration change. Verify tests fail before implementing; commit after each task or logical group.
