# Tasks: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Input**: Design documents from `specs/030-editor-punch-live-editing/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/README.md](contracts/README.md)

**Tests**: REQUIRED — Principle VIII (Test-First, NON-NEGOTIABLE). Every test task is written and seen to FAIL before its implementation task.

**Organization**: Grouped by user story so each is independently implementable, testable, and demoable. **This feature is entirely front-end** (`apps/web/` + docs) — zero new endpoints, zero migrations. **US1 (punch in/out) is the MVP**; US2 (sentence re-record) drives the same machinery from the selection; US3 (edit-while-recording) adds the non-blocking guarantees + capture guard; US4 (insert-while-playing) is guarantee-plus-tests.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (setup, foundational, polish carry no story label)

---

## Phase 1: Setup

**Purpose**: De-risk the one genuinely new engine capability before building on it.

- [X] T001 Punch-alignment spike (Principle V go/no-go, SC-012): extend the Sprint-19 harness (`specs/027-editor-recording/spike-latency-harness.html`) to the shared-`AudioContext` punch round-trip — play a reference click schedule and capture it through a `recordingSession` handed the same context; measure capture latency (compare `AudioContext.baseLatency`/`outputLatency`, `MediaStreamTrack.getSettings().latency`, empirical loopback) and residual splice misalignment after trim; confirm no drift over a long take on a ≥8-track arrangement. Record the chosen offset source and the quantitative alignment threshold in [research.md](research.md) §1. Save the harness as specs/030-editor-punch-live-editing/spike-punch-harness.html. Blocks T011.

**Checkpoint**: Alignment approach + threshold fixed; the capture/playback bridge is proven feasible.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The pure engine core + punch state that US1 AND US2 both drive — punch program, re-splice, transport punch state, and the shared-context session. No UI yet.

**⚠️ CRITICAL**: No user story delivery can begin until this phase is green.

- [X] T002 [P] Write failing unit tests for the punch program in apps/web/tests/editor/punchSchedule.test.ts — assert: `prerollStartFrames = max(0, in − 2 s·rate)` and post-roll end clamped at content edges (plays what exists, possibly nothing); reuses `PLAY_AROUND_ROLL_SECONDS = 2`; entries equal `buildSchedule(edl, prerollStart, 1)` except **armed-track segments are trimmed/excluded inside `[in, out)`** — a straddling segment plays up to the in-point and resumes after the out-point; other tracks untouched; early-stop end supported. MUST FAIL.
- [X] T003 [P] Write failing unit tests for the re-splice in apps/web/tests/editor/edlModelReplaceRegion.test.ts — assert: `replaceRegionWithRecording` replaces exactly `[in, end)` (head/tail keep original `sourceFileId` + offsets); handles a region inside one segment (double split), spanning multiple segments + gaps, extending beyond content (append into empty timeline), and an early-stop partial span (`end` < out-point preserves the region remainder); **refuses when a locked segment overlaps** (`regionHasLockedSegment`); source-relative markers partition at the bounds and markers inside the replaced span leave with it; the op is **one whole-EDL snapshot** (undo restores the exact pre-punch arrangement, redo re-applies); **refuses cleanly (typed error, EDL untouched) when the target track index no longer exists**; envelope stays version 5. MUST FAIL.
- [X] T004 [P] Write failing unit tests for transport punch state in apps/web/tests/editor/punchState.test.ts — assert: `armedTrackIndex` is exactly-one (arming another disarms the previous); `setPunchIn`/`setPunchOut` drop at the current playhead and **re-set** on re-invoke; points normalize (earlier = in); zero-length region invalid; `armPunch` requires both points + non-zero span + no locked overlap on the armed track; `punchStatus` transitions exposed; `setPunchIn`/`setPunchOut` are no-ops (disabled) when no track is armed and pending points clear on disarm; all of it off the undo stack and cleared on `reset`. MUST FAIL.
- [X] T005 Implement the pure punch program `punchProgram(edl, armedTrackIndex, region, sampleRate)` in apps/web/src/features/editor/engine/punchSchedule.ts (reuse `buildSchedule` + `PLAY_AROUND_ROLL_SECONDS` from engine/playbackSchedule.ts). Make T002 green.
- [X] T006 Implement `replaceRegionWithRecording(edl, trackIndex, {inFrames, endFrames}, take)` + `regionHasLockedSegment(edl, trackIndex, region)` (reusing `splitSegment` marker partitioning + the no-overlap invariant) in apps/web/src/features/editor/engine/edlModel.ts — version stays 5, no schema change. Make T003 green.
- [X] T007 Implement the transport punch state — `armedTrackIndex`, `punchRegion`, `punchStatus`, `setPunchIn/setPunchOut/armPunch/disarm/clearPunch` — in apps/web/src/features/editor/transportStore.ts. Make T004 green.
- [X] T008 [P] Write failing unit tests for the punch session state machine in apps/web/tests/editor/punchSession.test.ts — with injected fake `AudioContext`/session/engine: `idle → preroll → recording (at in) → postroll (at out, auto-punch-out) → review`; early Stop during `recording` ⇒ review with span `[in, stop)`; Stop during `postroll` ends the roll only; take **trimmed to the recorded span with the measured latency offset**; discard drops the take and returns to idle; device loss / `InputAccessException` mid-punch ⇒ clean error state, arrangement untouched; 2 GiB cap warn-and-stop via `exceedsTakeLimit`. MUST FAIL.
- [X] T009 [P] Extend apps/web/tests/editor/recordFlow.test.tsx with a pinned regression assertion: `createRecordingSession` called without a context creates its own `AudioContext` and the 028 modal RecordFlow behaves unchanged; plus a NEW failing assertion that a session **can** be constructed on a provided shared context. The new assertion MUST FAIL (the parameter does not exist yet); the pins stay green.
- [X] T010 Extend `createRecordingSession` in apps/web/src/features/editor/engine/recordingSession.ts to accept an optional existing `AudioContext` (default behavior unchanged). Make T009's new assertion green with all pins intact.
- [X] T011 Implement the punch session in apps/web/src/features/editor/engine/punchSession.ts — one shared `AudioContext` for reference playback (schedules `punchProgram` entries via the playback node recipe) + capture (`createRecordingSession(deviceId, …, sharedCtx)`); state machine; `tIn`/`tOut` clock capture; trim with the spike-chosen offset (T001); keep/discard/dispose API; injected factories for tests. Make T008 green (depends on T001, T005, T007, T010).

**Checkpoint**: Pure program, re-splice, punch state, and the bridged session are green — every story below is UI + wiring.

---

## Phase 3: User Story 1 — Punch in/out over a region with a 2-second pre-roll (Priority: P1) 🎯 MVP

**Goal**: Arm a track, set in/out at the playhead, arm the punch, record through pre-roll → capture → auto-out → post-roll, then keep (non-destructive re-splice into a new auto-created "Recordings" file, one undo step) or discard (nothing written).

**Independent Test**: On a sample-media timeline, mark a region on an armed track → Record → hear ~2 s pre-roll, armed track mutes in-region while other tracks play, capture auto-releases at the out-point, ~2 s post-roll → Keep → only the region is replaced, a new file appears in "Recordings", one Ctrl+Z restores exactly; Discard → nothing anywhere. Locked overlap refused; early Stop replaces in→stop; save failure leaves no half-splice.

### Tests for User Story 1 (write first, must fail)

- [X] T012 [P] [US1] Write failing component/flow tests in apps/web/tests/editor/punchFlow.test.tsx — (mock session/engine/`fetch`): arm toggle exactly-one on track headers; Set In/Set Out drop at the playhead, re-set, normalize, zero-length disables Arm; Arm requires both points; Record runs the state machine and shows punch/recording state on transport + armed track; **Keep** calls the Recordings save then commits the re-splice (single undo restores; Recordings file persists through undo); **Discard** leaves the EDL untouched and retains the points; locked-overlap arming refused with localized feedback; save failure ⇒ clean error, **no splice**; a punch-session fault (thrown error) surfaces inside the Editor panel's error boundary while the app shell and other panels stay usable (FR-018); flag-off hides the entire surface. MUST FAIL.
- [X] T013 [P] [US1] Write failing API-glue tests in apps/web/tests/editor/recordingsFolder.test.ts — `findOrCreateRecordingsFolder()` returns the existing root "Recordings" folder or creates it via the existing folder APIs; `savePunchTake(blob, name)` imports into it (multipart to `/api/folders/{id}/files/import`), generates a date/time name, and invalidates the folder-contents query; failure surfaces a typed error. MUST FAIL.

### Implementation for User Story 1

- [X] T014 [US1] Implement `findOrCreateRecordingsFolder()` + `savePunchTake(blob, fileName)` (reusing `recordIntoNewFile`; stable unlocalized folder name `Recordings`) in apps/web/src/features/editor/recording/recordingApi.ts. Make T013 green.
- [X] T015 [US1] Implement `keepPunch(takeFileId, trackIndex, region, recordedEndFrames)` in apps/web/src/features/editor/editorStore.ts — **import-then-commit ordering** (splice only after the take file exists), one `commit` via `replaceRegionWithRecording`, locked re-check at keep.
- [X] T016 [US1] Add the per-track **Arm** toggle (exactly-one semantics, armed indication via theme tokens) in apps/web/src/features/editor/TrackControls.tsx
- [X] T017 [US1] Implement apps/web/src/features/editor/PunchControls.tsx — Set In / Set Out / Arm punch / Record–Stop, punch status display, and the post-roll **keep/discard bar** (non-modal, focus-managed, keyboard-operable); wires `punchSession` → `keepPunch`/discard; encodes the trimmed take with `encodeWav` before `savePunchTake`.
- [X] T018 [US1] Implement apps/web/src/features/editor/PunchRegionOverlay.tsx — region highlight + in/out marker glyphs on the armed track (theme tokens, visually distinct from Sprint-19 segment markers, dark/light correct) and mount it in the timeline; mount PunchControls beside the transport in apps/web/src/features/editor/EditorApp.tsx / TransportBar.tsx with recording state on the transport.
- [X] T019 [US1] Add set-in / set-out / arm-punch / punch-record shortcuts (flag + editor-focus guarded, discoverable labels) in apps/web/src/features/editor/useEditorShortcuts.ts
- [X] T020 [P] [US1] Add en+vi strings (arm, set in/out, arm punch, pre-roll/recording/post-roll states, keep/discard, locked-refusal, save-failure, Recordings labels) in apps/web/src/i18n/locales/en.json and apps/web/src/i18n/locales/vi.json

**Checkpoint**: US1 is a complete, demoable punch MVP (T012 green).

---

## Phase 4: User Story 2 — Re-record a sentence inside a segment (Priority: P2)

**Goal**: One gesture: derive the punch region from the current selection, auto-arm the selection's track, and run the same punch ride.

**Independent Test**: Select a sentence (segment or range) on an unarmed track → Re-record → the track auto-arms (previous disarms), region = selection, pre-roll/capture/auto-out/post-roll behave as US1 → Keep replaces only the selected span, one undo step; no/zero-length selection ⇒ action disabled with localized feedback.

### Tests for User Story 2 (write first, must fail)

- [X] T021 [P] [US2] Write failing tests in apps/web/tests/editor/sentenceRerecord.test.tsx — region derived from a selected segment's span and from a transport range selection (in = start, out = end); invoking **auto-arms the selection's track and disarms any other**; starts the punch immediately (no manual arming step); disabled + localized feedback with no selection / zero-length selection; locked selection refused. MUST FAIL.

### Implementation for User Story 2

- [X] T022 [US2] Add the **Re-record sentence** action (derive region → auto-arm → start punch via the same PunchControls path) in apps/web/src/features/editor/SelectionControls.tsx and apps/web/src/features/editor/SegmentActions.tsx, plus a guarded shortcut in useEditorShortcuts.ts. Make T021 green.
- [X] T023 [P] [US2] Add en+vi strings (re-record sentence, no-selection feedback) in apps/web/src/i18n/locales/en.json and vi.json

**Checkpoint**: US2 works end-to-end on top of the same engine (no new engine code).

---

## Phase 5: User Story 3 — Keep editing while a take is recording (Priority: P2)

**Goal**: Capture is non-blocking — copy on other tracks, save, use Search, drag catalog files onto non-armed tracks during a take; armed-track mutations/drops are refused with feedback; the take is never corrupted.

**Independent Test**: Start a punch on one track and, while it records: copy a segment on another track ✓, save the edit ✓ (in-flight take excluded), search ✓, drag a file onto a non-armed track ✓ (lands, undoable); drop onto the armed track ✗ refused with feedback; delete/move an armed-track segment ✗ refused; device loss mid-punch ⇒ clean error, arrangement untouched.

### Tests for User Story 3 (write first, must fail)

- [X] T024 [P] [US3] Write failing unit tests in apps/web/tests/editor/captureGuard.test.ts — during `preroll/recording/postroll`: armed-track mutations (delete/move/trim/split/paste-onto) and drops onto the armed track are blocked; copy anywhere, other-track mutations, save, undo/redo of committed history, and drops onto non-armed tracks are allowed; **removeTrack of the armed track is blocked**; everything allowed when idle/review. MUST FAIL.
- [X] T025 [P] [US3] Write failing flow tests in apps/web/tests/editor/editWhileRecording.test.tsx — while a mocked capture runs: copy on another track succeeds; save serializes the committed EDL only (no in-flight take); drag onto a non-armed track places an undoable segment; drop onto the armed track shows localized refusal; armed-track delete/move refused; the session keeps recording through all of it; device loss ⇒ localized error, EDL untouched, editor usable. MUST FAIL.

### Implementation for User Story 3

- [X] T026 [US3] Implement the pure guard predicate in apps/web/src/features/editor/engine/captureGuard.ts. Make T024 green.
- [X] T027 [US3] Wire the guard into the armed-track mutation entry points in apps/web/src/features/editor/editorStore.ts (refuse/defer with a typed reason) and into apps/web/src/features/editor/EditDropZone.tsx + dnd.ts (armed-track drop refusal with localized feedback). Make T025 green.
- [X] T028 [P] [US3] Add en+vi strings (armed-track-busy refusals) in apps/web/src/i18n/locales/en.json and vi.json

**Checkpoint**: The roadmap's "during record drag a file into another track" test passes.

---

## Phase 6: User Story 4 — Search and insert a clip while the timeline is playing (Priority: P3)

**Goal**: Inserting a found clip at an explicit anchor (drop position / current selection — never the moving playhead) lands as a normal undoable segment while the transport keeps playing.

**Independent Test**: During playback, search → drag a result onto a track (and paste at a selection) → the clip lands at the anchor under the no-overlap/snap rule, one undo step, and playback continues with no stop-restart.

### Tests for User Story 4 (write first, must fail)

- [X] T029 [P] [US4] Write failing tests in apps/web/tests/editor/insertWhilePlaying.test.tsx — with the transport playing: a drag-drop insert lands at the drop position and a paste lands at the selection (never the playhead); no-overlap/snap identical to the stopped case; single undo step; **the transport status stays `playing` through the insert** (no stop/restart call on the engine). MUST FAIL if any code path stops the transport on an EDL mutation.
- [X] T030 [US4] Verify/fix: audit insert paths (`EditDropZone`/`dnd` → `addSource`, paste in editorStore) for any transport stop/restart on EDL change and remove/guard it if found (playing schedule stays a snapshot — no live reschedule added, research §7). Make T029 green.

**Checkpoint**: All four stories independently functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T031 [P] Update docs/architecture/overview.md — punch pipeline (shared-context capture + reference playback → latency-trimmed take → import into the client-convention "Recordings" folder → pure EDL re-splice), the non-modal punch surface vs the 028 modal recorder, and the no-API-delta determination (Principle VII; contracts/README.md)
- [X] T032 [P] Extend the i18n label-guard test for all new keys (en+vi parity) in apps/web/tests/editor/i18n-labels.test.tsx, and verify keyboard operability + screen-reader names for every new control (arm, set in/out, arm punch, record/stop, keep/discard, re-record) — shortcuts inert when the `Editor` flag is off or focus is outside the editor (FR-019/FR-020)
- [ ] T033 Re-run the alignment criteria from T001 on the finished build (SC-012 gate): pre-roll→in seamless, splices within the spike threshold, no drift on the ≥8-track load target, no UI freeze/dropped samples while editing/searching/dragging during capture and playback; record the result in [research.md](research.md) §1
- [X] T034 Zero-regression pass: run the full front-end suite (`apps/web` Vitest — editor 15–19 suites, recorder 028, export 029, browse/import/metadata/search) and the back-end suite (`tests/AudioMam.Tests`, unchanged) — all green with the `Editor` flag on and off (SC-010)
- [ ] T035 Execute [quickstart.md](quickstart.md) manually end-to-end (US1–US4 + cross-cutting checks, en+vi, dark/light/high-DPI visual review per FR-022) and record the independent-test note (Principle I / DoD)
- [X] T036 Generate the manual UI test checklist via `/speckit-checklist` (constitution Development Workflow: required before done) into specs/030-editor-punch-live-editing/checklists/

---

## Phase 8: Delivered UX follow-ups (post-review, sessions 2026-07-12/13) 🔁

Requested during review after the MVP shipped; each test-first, green, docs synced (Principle VII).

- [X] T037 [US1] Input-device picker (FR-024/SC-013): reuse the shared `DeviceSelect` on the punch surface, shown once a lane is armed, locked while capturing/reviewing; local `deviceId` state flows to `createPunchSession`. Tests: `punchFlow.test.tsx` (default-null passthrough; picked device reaches the session; disabled mid-ride). Files: apps/web/src/features/editor/PunchControls.tsx
- [X] T038 [US1] Live punch waveform (FR-025/SC-014): a module-level `punchMonitor` feed (peaksRef + levels), `punchSession.onFrame` forwarding TAKE-only blocks, `PunchControls` growing the rolling peaks window (`appendColumn`, 480 cols), and `PunchRegionOverlay` drawing the live `WaveformView` band in the region. On keep, `computePeaks(take.channels, DEFAULT_PEAK_BUCKETS)` → `setSourcePeaks` so the spliced segment renders immediately. Tests: `punchLiveMonitor.test.tsx`, `punchSession.test.ts` (take-only forwarding), `punchFlow.test.tsx` (peaks present on keep). Files: apps/web/src/features/editor/{punchMonitor.ts,PunchControls.tsx,PunchRegionOverlay.tsx,engine/punchSession.ts}
- [X] T039 [US1] Live meter bridge (FR-026/SC-015): a master-output tap in `playbackEngine` (lanes → metered master `GainNode` + stereo analysers → `levels()`), reusing pure `frameLevel`; `MeterBridge` reuses its own `LevelMeter`s driven by the capture input (ride) / master output (playing) / silence (rest) via an rAF poll (render-on-change, §V); placeholder readings retired. Tests: `punchLiveMonitor.test.tsx` (0/0 → 80/60 playing → 50/25 capturing → 0/0). Files: apps/web/src/features/editor/{MeterBridge.tsx,engine/playbackEngine.ts}
- [X] T040 [US1] Fixes surfaced in review: punch destination FFmpeg export unblocked (dev `Ffmpeg:Path`); `punchSession.releaseGraph` no longer double-closes the engine-owned shared `AudioContext` (state-guarded `close()`, test-pinned); track-header column widened to `w-52`/120px default lane so the arm+levels+delete stack fits without scrolling (`trackHeaderHeight.test.tsx` updated). Files: src/AudioMam.Api/appsettings.Development.json, apps/web/src/features/editor/{engine/punchSession.ts,EditTimeline.tsx}, apps/web/src/components/editor/TrackHeader.tsx
- [X] T041 Docs sync (Principle VII): spec FR-024/025/026 + SC-013/014/015, this phase, data-model §1.5 (punch-monitor feed) + §2.3 (metered master bus), architecture overview, and the manual-UI checklist all updated.

---

## Dependencies & Execution Order

```text
Phase 1 (T001 spike) ──────────────────┐
Phase 2: T002/T003/T004 [P] → T005/T006/T007 → T008 [P] + T009 → T010 → T011 (needs T001)
                                       │
Phase 3 (US1): T012/T013 [P] → T014 → T015 → T016 → T017 → T018 → T019 → T020 [P]
                                       │  (US1 is the MVP checkpoint)
Phase 4 (US2): T021 → T022 → T023      │  needs US1's PunchControls path
Phase 5 (US3): T024/T025 [P] → T026 → T027 → T028   needs Phase 2 (guard reads punchStatus); UI refusals reuse US1 surface
Phase 6 (US4): T029 → T030             independent of US1–US3 (only needs the existing transport + insert paths)
Phase 7: T031–T036 after all stories (T033 needs T001's threshold)
```

- **Story order**: US1 → US2 → US3 → US4 matches priority; US4 (T029–T030) can start any time after Phase 2 — it touches none of the punch UI.
- **Parallel opportunities**: T002+T003+T004 (three pure test files); T005+T006+T007 (three different modules); T008 alongside T009; T012+T013; T020/T023/T028 (i18n) alongside neighbors; T024+T025; T031+T032 in polish.

## Implementation Strategy

**MVP first (Phases 1–3)**: the spike, the pure core, and US1 deliver the roadmap's headline test — *select → punch → 2 s preview → overwrite region* — as a complete demoable increment with zero back-end risk. Stop and demo here.

**Incremental delivery**: US2 is a thin UI action over the same engine (one afternoon-sized phase); US3 is the guard + wiring (its refusal UX reuses US1's feedback patterns); US4 is verification-grade. Each phase ends at an independently testable checkpoint per Principle I, and every implementation task is preceded by its failing test per Principle VIII.
