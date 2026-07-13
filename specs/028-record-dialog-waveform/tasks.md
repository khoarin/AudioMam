---
description: "Task list for feature 028 — Record Dialog & Live Capture Waveform"
---

# Tasks: Record Dialog & Live Capture Waveform

**Input**: Design documents from `/specs/028-record-dialog-waveform/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/record-dialog.md](contracts/record-dialog.md), [quickstart.md](quickstart.md)

**Tests**: INCLUDED — the project is test-first (Constitution Principle VIII / front-end §IX). Each pure module and component is written red before implementation.

**Scope note**: Front-end only. **No back-end, no migration, no new endpoint, no EDL envelope change** — persistence reuses Sprint-19's `POST /api/files/{id}/media` and import endpoints unchanged; existing back-end suites must stay green (do not touch `src/`).

**Organization**: Grouped by user story (US1 P1 → US4 P4) for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US4; Setup/Foundational/Polish carry no story label
- All paths are under `apps/web/` unless noted

## Path Conventions

- Feature code: `apps/web/src/features/editor/`
- Pure engine: `apps/web/src/features/editor/engine/`
- Shared components: `apps/web/src/components/editor/`, `apps/web/src/components/ui/`
- Tests: `apps/web/tests/editor/`
- i18n: `apps/web/src/i18n/locales/{en,vi}.json`

---

## Phase 1: Setup (Shared)

**Purpose**: Shared strings the dialog needs; no structural init required (feature established).

- [X] T001 Add English + Vietnamese i18n keys for the record dialog under `editor.recording.*` in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — dialog title, destination `new`/`empty`, choose-empty-file + none-available, input device (reuse existing `device`/`deviceDefault`), target track + default-track, start/stop, keep/discard/review (reuse existing), messages for silence (recording/monitoring state), mic-denied/no-device (reuse existing error keys), and a **distinct empty-file conflict message** (e.g. `errorConflict` — separate from the generic `errorSaveFailed`, FR-011). Do NOT delete the old inline-control keys yet (pruned in T017).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Pure helpers + engine tap + store simplification that US1/US2/US3 all build on. US4 does NOT depend on this phase.

**⚠️ Complete before starting US1/US2/US3.**

- [X] T002 [P] Write failing unit tests for live level/peaks in `apps/web/tests/editor/liveMeter.test.ts` — `frameLevel(block)` peak = max|sample| across channels and rms = √mean(sample²), both clamped 0..1 (signal > 0, silence ≈ 0); rolling scrolling-peaks accumulator appends one min/max/rms column per block and drops the oldest past its cap (bounded length).
- [X] T003 Implement `apps/web/src/features/editor/engine/liveMeter.ts` (`frameLevel` + rolling scrolling-peaks accumulator, pure, no DOM) to green T002.
- [X] T004 [P] Add a failing `trackEndFrames` test to `apps/web/tests/editor/edlModelV5.test.ts` — returns `max(positionFrames + length)` over a track's segments and `0` for an empty track.
- [X] T005 Implement `trackEndFrames(edl, trackIndex)` in `apps/web/src/features/editor/engine/edlModel.ts` to green T004.
- [X] T006 Add an optional live-sample tap `onFrame?: (block: Float32Array[], sampleRate: number) => void` to `createRecorder` in `apps/web/src/features/editor/engine/recorder.ts`, invoked once per capture block from the existing `onaudioprocess`; the `Recorder` interface is otherwise unchanged (guard with `RecorderOptions.onFrame`).
- [X] T007 Simplify `apps/web/src/features/editor/recordingStore.ts` — remove `armedTrackIndex`, `destinations`, `arm`, `assignDestination`, `armedDestination`; keep `status`, `recordStartFrame`, `markerBuffer`, `inputDeviceId`, `start`/`stop`/`dropMarker`/`setInputDevice`/`clearTake`/`reset`; `start()` no longer guards on arming/destination. (Compilation of dependents is fixed in US1.)

**Checkpoint**: Pure helpers green; recorder taps live samples; store simplified — record-flow stories can begin.

---

## Phase 3: User Story 1 — Choose destination + device, then capture (Priority: P1) 🎯 MVP

**Goal**: The Record button opens a blocking modal that gathers destination (new file / empty file) + input device, runs Start/Stop capture, and keeps/discards the take — writing a kept empty-file take to a default track (append) and a new-file take as a capture-only file.

**Independent test**: Press Record → modal opens (background inert); pick destination + device; Start → Stop → Keep writes to the chosen destination; dismiss-before-Start creates nothing.

### Tests (write first, red)

- [X] T008 [P] [US1] `apps/web/tests/editor/recordDialog.test.tsx` — Record button opens the modal; background is inert/`aria-modal`; Esc/overlay/close before Start creates nothing (FR-013/020); destination radio new↔empty; empty-file list shows only media-less files with a "no empty files" message when none (FR-002/003); device selector present with a default (FR-005a); Start→recording state→Stop→keep/discard controls appear (FR-005/006). (getUserMedia/enumerateDevices/recorder mocked.)
- [X] T009 [P] [US1] `apps/web/tests/editor/recordPlacement.test.tsx` — Keep (empty-file) appends the segment **after the target track's last segment** on the default track and is undoable/redoable (FR-010); Keep (new-file) creates a file via import and makes **no** EDL/track change (FR-004); Discard writes nothing (FR-013).
- [X] T010 [P] [US1] `apps/web/tests/editor/recordDialogErrors.test.tsx` — mic-denied / no-device surfaces a localized message and Start is disabled (FR-012); a kept take whose empty file is no longer empty (mocked 409 `already_has_media`) surfaces a **distinct conflict message** (not the generic save-failed) and does not overwrite/place anything, leaving the take re-routable/discardable (FR-011/SC-006); dialog respects the `Editor` flag and editor focus guards.

### Implementation

- [X] T011 [US1] Create `apps/web/src/features/editor/RecordDialog.tsx` on the shadcn `Dialog` (`@components/ui/dialog`) following `SaveEditDialog` — phases configuring/recording/reviewing; destination radio; empty-file list via `useFolderContents` + `useSelectedFolderStore` (media-less filter); mount `InputDevicePicker`; Start/Stop; keep/discard review; inline error display. Accessible title, focus management, tooltips on icon buttons (§VI), all strings via i18n.
- [X] T012 [US1] Rework `apps/web/src/features/editor/useRecording.ts` — drive from dialog selections (destinationKind/selectedEmptyFileId/device) instead of arming; on Start, **stop any in-progress editor playback first (FR-021)**, then begin overdub monitoring from the current playhead (`transport.playRange(playhead, editEnd)`, unchanged); on Keep, empty-file → `attachRecordedMedia` then `editorStore.keepRecording` (append), new-file → `recordIntoNewFile` only (no `keepRecording`); **map a 409 `already_has_media` response to a distinct `conflict` error state (not the generic `save-failed`), keeping the take in review to re-route or discard (FR-011)**; wire the recorder `onFrame` tap to expose `liveLevel`/`livePeaks` refs for US2; remove arm/destination reads.
- [X] T013 [US1] Change `keepRecording` in `apps/web/src/features/editor/editorStore.ts` to place the take at `trackEndFrames(edl, target)` (append after last segment), dropping the record-position `startFrame − compensation` placement; keep the `addRecordedSegment` no-overlap snap, undo commit, and new-segment selection.
- [X] T014 [US1] Update `apps/web/src/features/editor/TransportBar.tsx` — the Record button opens `RecordDialog` (controlled `open` state) instead of rendering inline `RecordingControls`.
- [X] T015 [US1] Update `apps/web/src/features/editor/recordingController.ts` and `apps/web/src/features/editor/useEditorShortcuts.ts` — the `R` shortcut opens (toggles) the record dialog via the controller registry, flag- and focus-guarded.
- [X] T016 [US1] Enforce single entry point (FR-018): remove the arm toggle and `RecordDestinationControl` from `apps/web/src/features/editor/TrackControls.tsx` (leaving `TrackLevels` + delete), then delete `apps/web/src/features/editor/RecordingControls.tsx` and `apps/web/src/features/editor/RecordDestinationControl.tsx`.
- [X] T017 [US1] Rewire Sprint-19 tests to the dialog flow and prune dead strings: update `apps/web/tests/editor/record.test.tsx`, `apps/web/tests/editor/overdub.test.tsx` (assert Start **stops any in-progress editor playback** then monitors from the current playhead, FR-021), `apps/web/tests/editor/recordingController.test.tsx`; remove/replace `apps/web/tests/editor/recordDestination.test.tsx`; delete the now-unused inline-control i18n keys (`arm`, `armed`, `destination*`, `chooseFile`, `selectFolder`, `noEmptyFiles` if unused) from `en.json`/`vi.json`.

**Checkpoint**: MVP — record via a blocking dialog to a new or empty file, keep/discard, append placement, undoable. US1 tests + full editor suite green.

---

## Phase 4: User Story 2 — Live waveform + meter during capture (Priority: P2)

**Goal**: While recording, the dialog shows a scrolling waveform of the take-so-far and a live level/VU meter, both updating in real time; silence is visibly distinguished; denied/no-device never shows an empty/frozen visualization.

**Independent test**: Start a capture with a signal → both the waveform and meter animate; go silent → flat trace + floor meter; Stop → both freeze.

### Tests (write first, red)

- [X] T018 [P] [US2] `apps/web/tests/editor/recordLiveViz.test.tsx` — during recording, feeding capture blocks updates both the level meter (`role="meter"` `aria-valuenow` rises) and the waveform (peaks change); a silent block leaves the meter at floor and the waveform flat (FR-007/008/019); Stop halts updates; a denied/no-device start renders the message, not an empty canvas (FR-012).

### Implementation

- [X] T019 [P] [US2] Create `apps/web/src/features/editor/LiveLevelMeter.tsx` — `{ level: { peak, rms }, label }`, `role="meter"` with live `aria-valuenow`, reusing the `LevelMeter` visual language (green→amber→red `meter-*` tokens, §XV.a exception).
- [X] T020 [P] [US2] Create `apps/web/src/features/editor/LiveCaptureWaveform.tsx` — `{ peaks: Peaks, label }` DPR-crisp `<canvas>` drawn with the pure `drawWaveform` and the `--waveform` token (dark+light).
- [X] T021 [US2] Wire the recorder `onFrame` tap through `useRecording` (`frameLevel` + rolling peaks, rAF-coalesced) into `RecordDialog`; render `LiveLevelMeter` + `LiveCaptureWaveform` in the recording phase; show the silence/active `role="status"` and stop updates on Stop.

**Checkpoint**: Live, honest capture feedback in the dialog. US2 tests green; US1 unaffected.

---

## Phase 5: User Story 3 — Optional track targeting (empty-file only) (Priority: P3)

**Goal**: For the empty-file flow, the dialog optionally targets a specific track (default when unset); the new-file flow shows no track selector.

**Independent test**: With Empty file + ≥2 tracks, pick a track → the take appends to that track; record without picking → lands on the default; switch to New file → the selector is absent and no track changes.

### Tests (write first, red)

- [X] T022 [P] [US3] Extend `apps/web/tests/editor/recordDialog.test.tsx` and `apps/web/tests/editor/recordPlacement.test.tsx` — the track selector lists tracks for the empty-file flow only (absent for new-file, FR-004/009); a chosen track receives the appended segment; unset uses the default track (active track else a newly added track).

### Implementation

- [X] T023 [US3] Add the target-track selector to `apps/web/src/features/editor/RecordDialog.tsx` (empty-file destination only) and thread `targetTrackIndex` through `useRecording`/`keepRecording`; implement the default-track resolution (chosen → active → new track) at Keep time.

**Checkpoint**: Track targeting for overdub-style placement; new-file remains capture-only. US3 tests green.

---

## Phase 6: User Story 4 — Fixed-height track headers (Priority: P4)

**Goal**: Every track header renders at a single fixed height (= its lane row height), aligned with its lane, with no header overlapping the lane or growing to fit its controls. Independent of the record dialog.

**Independent test**: Render several tracks (incl. an ≥8-track edit) with varying header content → all headers share the fixed height, aligned, non-overlapping.

### Tests (write first, red)

- [X] T024 [P] [US4] `apps/web/tests/editor/trackHeaderHeight.test.tsx` — every track-header column has the fixed lane-row height regardless of control count; header height equals its row (no growth, no overlap of the adjacent lane) across multiple tracks (FR-014/015/016).

### Implementation

- [X] T025 [US4] In `apps/web/src/features/editor/EditTimeline.tsx`, pin the per-track header column (the `sticky left-0 w-44` div) to an explicit height of `laneHeight(index, expandedTrackIndex)` with overflow managed, so it matches the lane area's height per row; keep `HEADER_PX`/overlay offsets aligned. Apply at the `EditTimeline` column wrapper (NOT inside shared `TrackHeader`, which the mockup also uses).

**Checkpoint**: Headers fixed-height and aligned on any track count. US4 shippable on its own.

---

## Phase 7: Polish & Cross-Cutting

- [X] T026 [P] Update `docs/architecture/overview.md` — record-dialog entry point (blocking modal, sole entry), append-after-last-segment placement, new-file-capture-only, live waveform+meter, and fixed track-header height; note the removed inline arm/destination controls.
- [X] T027 [P] Create `specs/028-record-dialog-waveform/checklists/manual-ui.md` and run the quickstart manual scenarios — dark + light, keyboard operability + focus trap, tooltips, en + vi, ≥8-track header check.
- [X] T028 Full green gate: `pnpm vitest run tests/editor`, `pnpm tsc -p tsconfig.app.json --noEmit`, `pnpm lint` (all zero); confirm back-end suites are untouched and green (no `src/` change).

---

## Dependencies & Execution Order

- **Setup (T001)** → before dialog UI (strings). Non-blocking for pure-helper tests.
- **Foundational (T002–T007)** → blocks US1, US2, US3. (US4 is independent of this phase.)
- **US1 (T008–T017)** → the MVP; US2 and US3 extend `RecordDialog`, so they follow US1.
- **US2 (T018–T021)** → after US1; depends on the recorder tap (T006) + liveMeter (T003).
- **US3 (T022–T023)** → after US1; small addition to the dialog + keep path.
- **US4 (T024–T025)** → independent; can proceed in parallel with the record-flow stories (touches `EditTimeline.tsx` only; T016 touches `TrackControls.tsx`, a different file).
- **Polish (T026–T028)** → after the stories it documents/validates.

### Story dependency graph

```
Setup(T001) ─┐
             ├─▶ US1(P1, MVP) ─┬─▶ US2(P2)
Foundational─┘                 └─▶ US3(P3)
(T002–T007)

US4(P4) ── independent ── (parallel to US1–US3)
```

## Parallel Execution Examples

- **Foundational tests together**: T002 (liveMeter) ∥ T004 (trackEndFrames) — different files.
- **US1 test scaffolding together**: T008 ∥ T009 ∥ T010 — three separate test files.
- **US2 components together**: T019 (LiveLevelMeter) ∥ T020 (LiveCaptureWaveform) — different files, before wiring T021.
- **Cross-story**: US4 (T024–T025) runs alongside US1–US3 (disjoint files).
- **Polish**: T026 ∥ T027 — docs vs. manual checklist.

## Implementation Strategy

- **MVP = Setup + Foundational + US1** (T001–T017): a working blocking record dialog (destination + device + capture + keep/discard, append placement, undoable) — demoable and shippable behind the `Editor` flag.
- **Incremental**: add **US2** (live waveform + meter) for capture confidence, then **US3** (track targeting) for overdub placement. **US4** (fixed header height) can land at any point independently.
- Keep every step test-first and the full editor suite green (zero regression, §X); the back end is not touched.

---

## Rework Addendum — Two-Step Recorder (implemented)

After the initial single-dialog build (T001–T028), the recorder was reworked per user feedback into a **two-step professional recorder**. The tasks below supersede the single-dialog UI tasks (the pure helpers, append placement, and US4 header fix carried over unchanged). All complete.

- [X] R01 Unified capture engine `engine/recordingSession.ts` — one acquired stream → analysers (live L/R levels) + gated ScriptProcessor capture (begin/pause/resume/stop) + AudioBuffer playback + `onFrame` waveform tap.
- [X] R02 `RecordSetupDialog.tsx` (step 1) — device select, in-dialog `RecordFolderPicker`, empty-file pick / new-file **file name**, live `InputLevelIndicator`, permission-up-front states, Continue.
- [X] R03 `RecordingDialog.tsx` (step 2) — idle-until-Record; footer transport (Record/Pause/Resume/Play/Save/Discard + `DeviceSelect`); full-width `LiveCaptureWaveform` + horizontal `StereoVuMeter` (L/R); elapsed time.
- [X] R04 `RecordFlow.tsx` — orchestrates the two steps + the single session (mount→acquire / unmount→dispose), waveform peaks ref, persistence on Save (append empty-file / capture-only new-file / 409 conflict).
- [X] R05 Shared bits — `DeviceSelect` (re-enumerate on permission grant + `devicechange`), `StereoVuMeter`, `InputLevelIndicator`, `recordConfig.ts`, hooks `useSessionLevels`/`useElapsedSeconds`/`useLivePeaks`.
- [X] R06 Behavior — permission requested up front; destination chosen in-popup (no browser-panel dependency); **no auto-play** on Record (records in silence); browser-default input processing (no raw-capture override, no display normalizer); dialogs sized to content (`max-w-4xl` recorder, scroll within bounded height).
- [X] R07 Wiring — `TransportBar` mounts `RecordFlow` while open; `recordingController`/`useEditorShortcuts` `R` opens it.
- [X] R08 Cleanup — delete `RecordDialog.tsx`, `useRecording.ts`, `recordingStore.ts`, `InputDevicePicker.tsx`, `RecordingControls.tsx`, `RecordDestinationControl.tsx`, `LiveLevelMeter.tsx`, and their now-obsolete tests.
- [X] R09 Tests — `recordingDialog.test.tsx` (transport states + waveform + VU + `formatElapsed`), `recordFlow.test.tsx` (two-step flow, session mocked); rewire `recordingKeep`/`recordingController`/`keyboard`/`EditorApp.inert`; keep `liveMeter`/`trackEndFrames`/`trackHeaderHeight`.
- [X] R10 i18n (en+vi) — setup/recording titles, device, folder/file/name, transport, meter L/R, elapsed, silence/denied/conflict; docs (`spec`, `plan`, `research`, `data-model`, `contracts`, `quickstart`, `overview.md`) updated to the two-step recorder.

**Gate**: full editor suite green (289 tests across 52 files, run in batches); `tsc` + ESLint clean on all new code; back end untouched.
