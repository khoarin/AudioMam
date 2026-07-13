---

description: "Task list for Sprint 19 — Editor Recording (feature 027)"
---

# Tasks: Editor Recording — Single-track, Multitrack Overdub & Preview

**Input**: Design documents from `specs/027-editor-recording/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Tests**: INCLUDED — the spec and constitution mandate test-first (Principle VIII). Every pure
module and back-end unit has its red test authored before implementation.

**Organization**: Tasks are grouped by user story (US1 P1 → US5 P5), each independently
implementable and testable. This is a **two-sided sprint**: front end under `apps/web/` (the bulk)
plus a **minimal, layered** back-end delta under `src/` (attach recorded media to an empty file) and
one `docs/api/` change. **No database migration** (the `catalog.file_media` table already exists).
New-file recording reuses the unchanged Sprint-9 import endpoint.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1–US5; Setup/Foundational/Polish carry no story label
- All paths are repository-relative

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: De-risk the Principle V gate and prepare shared scaffolding before any capture code.

- [ ] T001 **Latency-compensation spike (Principle V go/no-go gate, research §1)**: measure `AudioContext.baseLatency`/`outputLatency` + input latency in target browsers, fix the record-start compensation offset and the quantitative overdub-sync threshold (target ≤ ~20 ms, refine), and record the numbers + go/no-go outcome in `specs/027-editor-recording/research.md` §1. **Blocks US2 sync work.**
- [X] T002 [P] Add placeholder i18n keys for the recording surface (arm, record, stop, recording, keep/discard, marker, head/tail preview, destination, device picker, permission/error) to `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`
- [X] T003 [P] Confirm the `Editor` + `Media` feature-flag gating and the secure-context (HTTPS/localhost) requirement for `getUserMedia`; note both in `docs/architecture/overview.md` (recording section stub)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared pure model + capture primitives every recording story depends on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 [P] Test (red): pure WAV encoder in `apps/web/tests/editor/wavEncoder.test.ts` — 16-bit PCM WAV header fields, mono + stereo interleave, sample clamp to [-1,1], round-trip re-decode via `decodeToChannels`
- [X] T005 [P] Test (red): EDL v5 core in `apps/web/tests/editor/edlModelV5.test.ts` — `addRecordedSegment` places at a frame + snaps under the no-overlap rule; `v4→v5` upgrade defaults `markers` absent; serialize/parse identity + round-trip (marker geometry tests come in US4)
- [X] T006 [P] Implement pure `encodeWav(channels, sampleRate) → Uint8Array` in `apps/web/src/features/editor/engine/wavEncoder.ts` (no DOM) — makes T004 green
- [X] T007 Implement EDL v5 in `apps/web/src/features/editor/engine/edlModel.ts` — bump `EDL_VERSION` 4→5, add `Segment.markers?` type, `addRecordedSegment(...)`, and extend `parse` v1..v4 → v5 — makes T005 green
- [X] T008 Extend `apps/web/src/features/editor/editorSchemas.ts` — `markerSchema` (`frameInSource` int ≥ 0, `name?` ≤ 120), `segmentSchema.markers?`, version union `1|2|3|4|5`
- [X] T009 [P] Create runtime `apps/web/src/features/editor/recordingStore.ts` (Zustand) — `armedTrackIndex` (single), `destinations` map, `status`, `recordStartFrame`, `markerBuffer`, `inputDeviceId`; `arm`/`assignDestination`/`start`/`stop`/`dropMarker`; never persisted, reset on New/load (mirror `selectionStore`)
- [X] T010 [P] Add media-device helpers to `apps/web/src/features/editor/platform.ts` — `requestInput(deviceId?)` (getUserMedia + consent/denial mapping) and `listInputDevices()` (enumerateDevices)

**Checkpoint**: Pure model, WAV encoder, runtime store, and device access ready — stories can begin.

---

## Phase 3: User Story 1 - Arm & record into a reserved empty file (Priority: P1) 🎯 MVP

**Goal**: Arm a track, record a live take into a reserved named empty file, keep/discard; a kept
take is saved durably and placed as an undoable segment.

**Independent Test**: With `Editor`+`Media` on and a reserved empty file assigned+armed, Record →
speak → Stop → Keep places a segment that plays back the capture; Discard writes nothing; undo
removes the placement while the file persists; no existing media altered.

### Back-end — attach recorded media to an empty file (test-first)

- [X] T011 [P] [US1] Test (red): `tests/AudioMam.Tests/Domain/Catalog/FileEntryRecordingTests.cs` — `AttachRecordedMedia` sets media on an empty entry once; throws when it already has media; throws when trashed
- [X] T012 [P] [US1] Test (red): `tests/AudioMam.Tests/Application/Catalog/AttachRecordingTests.cs` — write-right gate (403); stage→format-read→media-row+blob-commit atomicity; discard-on-failure + blob compensation; non-WAV/corrupt/too-large errors
- [X] T013 [P] [US1] Test (red): `tests/AudioMam.Tests/Catalog/AttachRecordingEndpointTests.cs` (WebApplicationFactory + Testcontainers) — `POST /api/files/{id}/media` multipart happy path (200), flag-off 404, no-write 403, already-has-media 409/400, too-large 413
- [X] T014 [US1] Domain: in `src/AudioMam.Domain/Catalog/FileEntry.cs` make `Media { get; private set; }` and add guarded `AttachRecordedMedia(MediaInfo)` (require empty + live) — makes T011 green
- [X] T015 [US1] Application: `src/AudioMam.Application/Catalog/AttachRecording/AttachRecording.cs` — `AttachRecordingCommand` + `AttachRecordingHandler` mirroring `ImportFileHandler` (rights, staging, format-read, media row, blob commit, compensation) — makes T012 green
- [X] T016 [US1] Infrastructure: ensure `src/AudioMam.Infrastructure/Persistence/FileEntryRepository.cs` persists the attached-media update (+ `IFileMediaRepository` insert) — no migration
- [X] T017 [US1] Api: add `POST /api/files/{id}/media` (multipart, streamed like import, `WithMediaFlag`) to `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` mapping errors to RFC 7807 (`already_has_media`, etc.) — makes T013 green
- [X] T018 [P] [US1] Docs: add the `POST /files/{fileId}/media` path to `docs/api/audiomam-api.openapi.yaml` (from `contracts/recording-media.openapi.yaml`)

### Front-end — capture, persist & place (test-first)

- [X] T019 [P] [US1] Test (red): `apps/web/tests/editor/record.test.tsx` (mock `getUserMedia`/AudioWorklet) — arm exactly one + auto-engage/release + recording state; Keep places a segment + Discard writes nothing; undo/redo; device-denied graceful; flag-off/focus guard
- [X] T020 [US1] Add `attachRecordedMedia(fileId, blob)` to `apps/web/src/lib/apiClient.ts` (POST multipart to `/files/{id}/media`)
- [X] T021 [US1] Capture glue `apps/web/src/features/editor/engine/recorder.ts` — `requestInput` → `MediaStreamAudioSourceNode` → input `GainNode` → capture `AudioWorkletNode` (ScriptProcessor fallback); `start(atFrame)`/`stop()` → `{ channels, sampleRate, startFrame }`; encode via `wavEncoder`
- [X] T022 [US1] `apps/web/src/features/editor/recording/recordingApi.ts` — reserved-file path calls `attachRecordedMedia`; returns `FileDto`
- [X] T023 [US1] Wire keep/discard in `apps/web/src/features/editor/editorStore.ts` — on Keep: register the recorded file as an EDL source + `addRecordedSegment` at `recordStartFrame` + `commit()` (undoable); on Discard: no-op
- [X] T024 [US1] Make Record live in `apps/web/src/features/editor/TransportBar.tsx` — wire to `recordingStore` start/stop + recording state (replace the inert Record placeholder)
- [X] T025 [P] [US1] Add per-lane ARM toggle to `apps/web/src/features/editor/TrackControls.tsx` (single-arm; theme-token armed indicator)
- [X] T026 [P] [US1] `apps/web/src/features/editor/RecordDestinationControl.tsx` — assign a reserved empty file to the armed track (reserved-file mode this story)
- [X] T027 [P] [US1] `apps/web/src/features/editor/TakeReviewDialog.tsx` — keep/discard the just-captured take
- [X] T028 [US1] Add record/stop shortcuts in `apps/web/src/features/editor/useEditorShortcuts.ts` (Editor-flag + focus guarded)
- [X] T029 [P] [US1] Finalize en+vi labels for US1 in `apps/web/src/i18n/locales/{en,vi}.json` (arm, record, stop, recording, keep/discard, permission/error)
- [X] T029a [US1] Client-side size guard in `apps/web/src/features/editor/engine/recorder.ts` (FR-004 / edge "Take reaching the 2 GiB limit") — track captured bytes during a take, **warn** as it approaches the 2 GiB media limit and **stop cleanly** at the limit keeping whatever was captured (offer keep/discard); covered by a case in `apps/web/tests/editor/record.test.tsx`

**Checkpoint**: US1 fully functional — record into a reserved file, keep/discard, undo. **MVP.**

---

## Phase 4: User Story 2 - Multitrack overdub (Priority: P2)

**Goal**: Record a track while existing tracks play back in sync (no live input monitor), applying
the track's Sprint-17 input level, aligned within the latency budget.

**Independent Test**: With one track carrying audio, record a second armed track; existing plays in
sync, input isn't monitored, and on Keep the two tracks line up within the threshold; input level
applies to the capture.

- [X] T030 [P] [US2] Test (red): `apps/web/tests/editor/overdub.test.tsx` — existing tracks play from `recordStartFrame` in sync; input NOT routed to output; `inputLevelDb` applied to capture; placement compensated by the spike offset
- [X] T031 [US2] Extend `apps/web/src/features/editor/engine/recorder.ts` — drive the Sprint-16 playback engine from `recordStartFrame` for monitoring (input path not connected to destination); apply `dbToGain(track.inputLevelDb)` on the capture gain
- [X] T032 [US2] Apply the T001 latency-compensation offset to the placed `recordStartFrame` in `apps/web/src/features/editor/editorStore.ts` so overdubs align on playback
- [X] T033 [P] [US2] Add en+vi overdub/monitor labels to `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: US1 + US2 both work — layered overdub in sync.

---

## Phase 5: User Story 3 - Record into a newly-created file (Priority: P3)

**Goal**: Assign a track a "new file in a chosen folder" destination; on keep, auto-create an
auto-named catalog file (reusing import) referenced by the placed segment.

**Independent Test**: With no reservation, assign new-file + folder, record → Keep → a new
auto-named file appears in the folder with the media, referenced by a segment; auto-name uniquifies;
write-rights enforced.

- [X] T034 [P] [US3] Test (red): `apps/web/tests/editor/recordDestination.test.tsx` — new-file destination pick + folder; on Keep calls import (not attach); auto-name generated; write-right refusal surfaces feedback
- [X] T035 [US3] Extend `apps/web/src/features/editor/RecordDestinationControl.tsx` — add "new file" mode with a folder picker (write-rights aware)
- [X] T036 [US3] Extend `apps/web/src/features/editor/recording/recordingApi.ts` — new-file path reuses the existing streamed multipart uploader in `apps/web/src/features/catalog/browser/importUpload.ts` (POST `/folders/{id}/files/import`); extract/share it if needed rather than assuming an `apiClient.importFile`; pass an auto-generated (date/time) name
- [X] T037 [P] [US3] Add en+vi new-file destination labels to `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: US1–US3 — both destination modes work.

---

## Phase 6: User Story 4 - Markers while recording (Priority: P4)

**Goal**: Drop segment-relative markers during a take that travel with the segment on
move/split/trim, persist with the edit, and are undoable.

**Independent Test**: Drop markers while recording; after Keep they show on the segment and are
navigable; split partitions them, trim drops out-of-range ones, move preserves them; they survive
save/reopen and marker add/remove is undoable.

- [X] T038 [P] [US4] Test (red): marker geometry in `apps/web/tests/editor/edlModelV5.test.ts` — `addMarker`/`removeMarker`; `splitSegment` partitions at the cut's source frame; `applyTrimSilence`/`setSegmentBounds` drop out-of-range; move preserves
- [X] T039 [P] [US4] Test (red): `apps/web/tests/editor/markers.test.tsx` — drop during record; travel on split/trim; persist across save/reopen; undo
- [X] T040 [US4] Implement marker ops in `apps/web/src/features/editor/engine/edlModel.ts` — `addMarker`/`removeMarker` (segment-relative) and marker handling in `splitSegment`/`applyTrimSilence`/`setSegmentBounds`/move — makes T038 green
- [X] T041 [US4] Add `markerBuffer`/`dropMarker` handling in `apps/web/src/features/editor/recordingStore.ts` and convert buffered offsets → `sourceInFrames + offset` on Keep in `editorStore.ts`
- [X] T042 [US4] `editorStore` `addMarker`/`removeMarker` actions routed through `commit()` (undoable) in `apps/web/src/features/editor/editorStore.ts`
- [X] T043 [P] [US4] Render segment-relative marker glyphs on `apps/web/src/features/editor/SegmentBlock.tsx` (theme tokens, DPR-crisp)
- [X] T044 [US4] Add drop-marker action to `apps/web/src/features/editor/SegmentActions.tsx` + a drop-marker shortcut in `useEditorShortcuts.ts`
- [X] T044a [US4] Marker **navigation** (FR-016 "navigate the playhead to them") — add a jump-to-marker affordance (prev/next marker or click-a-glyph) in `apps/web/src/features/editor/SegmentBlock.tsx`/`SegmentActions.tsx` that seeks the playhead (Sprint-16 transport) to a marker's timeline position; assert in `apps/web/tests/editor/markers.test.tsx`
- [X] T045 [P] [US4] Add en+vi marker labels to `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: US1–US4 — markers work and travel with edits.

---

## Phase 7: User Story 5 - Head/tail preview (Priority: P5)

**Goal**: Audition a short window at the start/end of a recorded (or imported) segment, reusing
Sprint-16 audition, without playing the whole segment.

**Independent Test**: Preview head plays a short window from the start; preview tail a short window
at the end; a segment shorter than the window plays whole; controls keyboard-operable + labeled;
preview never alters the edit.

- [X] T046 [P] [US5] Test (red): `apps/web/tests/editor/headTailPreview.test.tsx` — head/tail reuse the S16 audition path; short-segment plays whole; a11y (keyboard + labels); edit unchanged
- [X] T047 [US5] Add head/tail preview entries to `apps/web/src/features/editor/SegmentActions.tsx` calling the Sprint-16 audition engine with a small fixed window
- [X] T048 [P] [US5] Add a head/tail preview affordance to `apps/web/src/features/editor/SegmentBlock.tsx`
- [X] T049 [P] [US5] Add en+vi head/tail preview labels to `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: All five stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Enhancements, docs, and the constitution's Definition-of-Done gates.

- [X] T050 [P] `apps/web/src/features/editor/InputDevicePicker.tsx` — optional input-device selection (default device when unset); wire to `recordingStore.inputDeviceId`
- [X] T051 [P] Update `docs/architecture/overview.md` — recording (arm/record/overdub/markers/preview), EDL envelope v5, the `POST /files/{id}/media` attach endpoint, and the explicit "no migration / import reused" note
- [X] T052 Run the full back-end suite `dotnet test` — confirm zero regression (import/edits/architecture green, SC-009)
- [X] T053 [P] Run the front-end suite `cd apps/web && pnpm test` and typecheck/lint — all green
- [ ] T054 Performance validation (FR-026/SC-011) — gap-free capture + overdub sync within threshold on a ≥8-populated-track edit; no dropped samples/UI freeze
- [ ] T055 [P] Visual/theme review — armed indicator, recording state, marker glyphs match the approved mockup, theme-token-driven, DPR-crisp, correct in dark (default) + light (SC-010)
- [X] T056 Generate the manual UI test checklist via `/speckit-checklist` and run `specs/027-editor-recording/quickstart.md` end-to-end per story

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies; T001 spike should land before US2 (T030–T032).
- **Foundational (Phase 2)**: depends on Setup; **BLOCKS all user stories**.
- **User Stories (Phase 3–7)**: all depend on Foundational. US1 is the MVP; US2–US5 build on US1's capture/place plumbing but are independently testable.
- **Polish (Phase 8)**: depends on the desired stories being complete.

### User Story Dependencies

- **US1 (P1)**: after Foundational — no dependency on other stories (delivers the core loop).
- **US2 (P2)**: after US1 (extends `recorder.ts` + placement); needs the T001 spike.
- **US3 (P3)**: after US1 (extends `RecordDestinationControl` + `recordingApi`).
- **US4 (P4)**: after Foundational; touches `edlModel`/`SegmentBlock` — independent of US2/US3.
- **US5 (P5)**: after Foundational; reuses S16 audition — independent of US2–US4.

### Within Each Story

- Tests (red) precede implementation (Principle VIII).
- Back-end: Domain → Application → Infrastructure → Api (T014→T015→T016→T017).
- Front-end: engine/store → API glue → components → shortcuts.

### Parallel Opportunities

- Setup: T002, T003 in parallel.
- Foundational: T004/T005 (tests) in parallel; T006 with T009/T010; T007→T008 sequential (same file).
- US1: back-end tests T011–T013 in parallel; UI components T025/T026/T027/T029 in parallel; back-end (T014–T018) and front-end (T019–T029) tracks can proceed by different developers once contracts are fixed.
- Different stories (US2/US3/US4/US5) can be staffed in parallel after US1's shared plumbing lands.

---

## Parallel Example: User Story 1 (back-end tests)

```bash
# Author the three red back-end tests together:
Task: "FileEntryRecordingTests.cs — AttachRecordedMedia guards"
Task: "AttachRecordingTests.cs — handler rights/atomicity/errors"
Task: "AttachRecordingEndpointTests.cs — multipart contract + flag/permission codes"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup (spike first) → Phase 2 Foundational → Phase 3 US1.
2. **STOP and VALIDATE**: record into a reserved empty file, keep/discard, undo — demo the MVP.

### Incremental Delivery

US1 (MVP) → US2 (overdub, the "2 tracks in sync" headline) → US3 (new-file) → US4 (markers) →
US5 (head/tail) → Polish. Each story adds value without breaking the prior ones.

### Parallel Team Strategy

After Foundational: one developer owns the back-end attach path (T011–T018) while another builds the
FE capture/place surface (T019–T029); US2–US5 fan out once US1's plumbing is in.

---

## Notes

- [P] = different files, no incomplete-dependency; [Story] label maps each task to its user story.
- Verify every red test fails for the right reason before implementing.
- **No DB migration** this sprint — the `catalog.file_media` table already exists.
- Two flags gate the feature: `Editor` (FE surface) + `Media` (persistence endpoints).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
