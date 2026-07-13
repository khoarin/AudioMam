# Tasks: Editor Export — Render the Current Edit to a Deliverable Audio File

**Input**: Design documents from `specs/029-editor-export/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/editor-exports.openapi.yaml](contracts/editor-exports.openapi.yaml)

**Tests**: REQUIRED — Principle VIII (Test-First, NON-NEGOTIABLE). Every test task is written and seen to FAIL before its implementation task.

**Organization**: Grouped by user story so each is independently implementable, testable, and demoable. **US1 (download) is the MVP and needs no migration/back-end persistence**; US2 adds the watch-folder path + audit; US3 adds progress/cancel.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (setup, foundational, polish carry no story label)

---

## Phase 1: Setup

**Purpose**: De-risk the client render and establish shared types before building on them.

- [ ] T001 Render-feasibility spike (Principle V go/no-go): prototype an `OfflineAudioContext` render of a standard-sample multitrack edit (≥8 tracks, PCM/BWF/MP2 sources); confirm render + encode completes within the ≤10 s budget (SC-005) and memory stays bounded near the 2 GiB cap; record the result and the single-shot-vs-chunked-render decision in [research.md](research.md) §1. Blocks T004.
- [X] T002 [P] Add shared export types/constants (`ExportFormat = 'mp3' | 'bwf'`; re-export `MAX_TAKE_BYTES` as the export size cap) in apps/web/src/features/editor/exportTypes.ts

**Checkpoint**: Render approach validated; shared types available.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The client-side render core that BOTH US1 and US2 depend on — the EDL → PCM WAV master. No delivery yet.

**⚠️ CRITICAL**: No user story delivery can begin until the render core is green.

- [X] T003 [P] Write failing unit tests for the render core in apps/web/tests/editor/renderEdit.test.ts — assert: reuses `buildSchedule`/`trackOutputGains`; per-track `dbToGain(outputLevelDb)` applied; phase-fix inverts the RIGHT channel only (stereo); span is frame 0 → end of last segment (leading + inter-segment silence present, no trailing); channel layout is stereo iff any source stereo or any phase-fix else mono; gaps render as silence; sum overflow hard-clips at full scale; `wavByteLength(lengthFrames, numChannels) > 2 GiB` is refused before rendering; a segment whose source cannot be resolved (null resolver / forbidden) causes a clean refusal with no partial output (FR-010). Inject an `OfflineAudioContext` double. MUST FAIL.
- [X] T004 Implement the render core in apps/web/src/features/editor/engine/renderEdit.ts — `renderEditToWav(edl, resolver, offlineCtxFactory) → Uint8Array`: reuse the pure `playbackSchedule` + the Sprint-16 node recipe (per-segment `AudioBufferSourceNode(offset,duration)` → per-track `GainNode` → destination; phase-fix baked via right-channel invert), pick channel count, size-cap guard, `startRendering()` → `encodeWav`. Make T003 green.

**Checkpoint**: `renderEditToWav` produces a faithful PCM WAV master; render core reusable by all stories.

---

## Phase 3: User Story 1 — Download the current edit as a finished file (Priority: P1) 🎯 MVP

**Goal**: From a visible Export button (and File ▸ Export), flatten the current edit and download it as MP3 or Broadcast WAV. No config, no migration.

**Independent Test**: Build an edit from sample media (≥2 tracks, a level change, a phase-fixed segment, a gap) → Export as MP3 → a `.mp3` downloads, plays end-to-end at full timeline duration, sounds identical to playback → repeat as Broadcast WAV → `.wav` identical; Vietnamese-named edit yields a safe filename; empty edit disables Export; unavailable source fails cleanly.

### Tests for User Story 1 (write first, must fail)

- [X] T005 [P] [US1] Back-end failing tests `ExportEditDownloadTests` (transcode invoked `PcmWav`→`Mp3`/`BroadcastWav`; response stream + content-type/extension; filesystem-safe Vietnamese filename; missing/invalid multipart → 400) in tests/AudioMam.Tests/Application/Editor/ExportEditDownloadTests.cs
- [X] T006 [P] [US1] Back-end failing contract test `ExportEditEndpointTests` — download cases (multipart 200 stream + `Content-Disposition`; 404 when `Editor` flag off; 422 transcode-failed) in tests/AudioMam.Tests/Editor/ExportEditEndpointTests.cs
- [X] T007 [P] [US1] Front-end failing tests in apps/web/tests/editor/exportDialog.test.tsx — toolbar Export button + File ▸ Export open the dialog; format picker (MP3/BWF); Download destination triggers a save with the correct name + `.mp3`/`.wav`; Export disabled/refused on empty edit; unavailable-source shows a clear failure; flag-off hides Export (mock Web Audio + `fetch`). MUST FAIL.

### Implementation for User Story 1

- [X] T008 [US1] Implement `ExportEditDownloadHandler` (command + handler) transcoding the uploaded master via `IAudioTranscoder` and producing a `MediaDownloadDto`-style result with a filesystem-safe suggested name (reuse/extract the `DownloadFile.SafeBaseName` sanitizer as a shared helper) in src/AudioMam.Application/Editor/ExportEditDownload/ExportEditDownload.cs
- [X] T009 [US1] Add `POST /api/editor/exports/download` (multipart, in the `Editor`-flag `/api/editor` group, `Guard`/`OwnerId`; `Results.Stream` + `Content-Disposition`) in src/AudioMam.Api/Endpoints/EditorEndpoints.cs and register the handler in src/AudioMam.Api/Program.cs
- [X] T010 [US1] Merge `exportEditDownload` path + schemas from contracts/editor-exports.openapi.yaml into docs/api/audiomam-api.openapi.yaml (Principle VI, same change set)
- [X] T011 [P] [US1] Client `exportEditDownload(master, format, name) → Blob` (multipart POST) in apps/web/src/lib/apiClient.ts
- [X] T012 [US1] Implement download orchestration in apps/web/src/features/editor/exportEdit.ts — **refuse before rendering when the edit is empty or has any unresolved/forbidden source** (`editorStore.unresolvedSourceIds` non-empty ⇒ clean refusal, FR-010) → decode sources → `renderEditToWav` → upload → save the returned blob via an object-URL anchor; map errors to i18n (depends on T004, T011)
- [X] T013 [US1] Implement apps/web/src/features/editor/ExportDialog.tsx — format radio (MP3/BWF) + Download destination + Export action; theme tokens, accessible labels (depends on T012)
- [X] T014 [US1] Wire the entry points: add a visible **Export** button (Upload icon, disabled when the edit has no segments) next to Save in apps/web/src/features/editor/EditToolbar.tsx, and make File ▸ Export live (was `noop`) in apps/web/src/features/editor/EditorMenuBar.tsx — both open `ExportDialog`
- [X] T015 [P] [US1] Add en+vi strings (export button/menu, dialog title, format labels, download, empty/unavailable/transcode errors) in apps/web/src/i18n/locales/en.json and apps/web/src/i18n/locales/vi.json

**Checkpoint**: US1 is a complete, demoable download MVP — no migration, no watch folder.

---

## Phase 4: User Story 2 — Export the current edit to the watch folder (Priority: P2)

**Goal**: Export the flattened edit (MP3 or Broadcast WAV) to the configured drop-folder as an atomic, unique-named pair, audited on the saved edit.

**Independent Test**: With `Export:DropFolder` configured and V11 applied → export an edit to the watch folder → a complete, uniquely-named pair appears and plays; the saved edit's history shows an `Exported` event (actor/time/format/destination); re-export writes a second pair; MP3→watch-folder works; unsaved edit still writes (best-effort audit); unwritable sink fails fast with nothing partial.

### Tests for User Story 2 (write first, must fail)

- [X] T016 [P] [US2] Back-end failing domain tests `EditHistoryEntryTests` (immutable; `Exported(...)` factory; `"exported"` wire round-trip) in tests/AudioMam.Tests/Domain/Editor/EditHistoryEntryTests.cs
- [X] T017 [P] [US2] Back-end failing tests `ExportEditToWatchFolderTests` (fail-fast `EnsureWritableAsync` → 503 before transcode; atomic `WritePairAsync`; unique base name; `Exported` audit appended when `editId` owned, skipped when absent/foreign; transcode failure → 422; pair-first/audit-after ordering) in tests/AudioMam.Tests/Application/Editor/ExportEditToWatchFolderTests.cs
- [X] T018 [P] [US2] Extend `ExportEditEndpointTests` with watch-folder cases (200 `EditExportResult`; 404 flag-off; 422 transcode-failed; 503 sink-unavailable) in tests/AudioMam.Tests/Editor/ExportEditEndpointTests.cs
- [X] T019 [P] [US2] Extend apps/web/tests/editor/exportDialog.test.tsx — Watch folder destination shows the result toast; MP3→watch-folder allowed; unsaved-edit export succeeds. MUST FAIL.

### Implementation for User Story 2

- [X] T020 [US2] Migration `V11__editor_edit_history.sql` (append-only `editor.edit_history`: id, edit_id FK→`editor.edits` on delete cascade, actor_id, kind, detail jsonb, created_at; index `(edit_id, created_at desc)`) in infrastructure/postgres/migration/V11__editor_edit_history.sql
- [X] T021 [P] [US2] Domain: `EditHistoryEntry` (immutable, `EditHistoryKind.Exported`, factory `Exported(...)`, wire map) + `Ports/IEditHistoryRepository` in src/AudioMam.Domain/Editor/
- [X] T022 [US2] Infrastructure: Dapper `EditHistoryRepository` (append/list, owner-scoped) in src/AudioMam.Infrastructure/Persistence/EditHistoryRepository.cs and register in src/AudioMam.Api/Program.cs (depends on T020, T021)
- [X] T023 [P] [US2] Application: `EditExportSidecarWriter` (minimal `<DaletFile>` Name + `<Technical>` from the master; reuse `Utf8StringWriter`/`XDocument` escaping) in src/AudioMam.Application/Editor/Mapping/EditExportSidecarWriter.cs
- [X] T024 [US2] Application: `ExportEditToWatchFolderHandler` (command + handler; `EnsureWritableAsync` fail-fast → transcode → `WritePairAsync(baseName, rendition, ext, xml)` → append `Exported` when edit owned; return a **new** `EditExportResultDto(exportedAs, format)` — NOT 019's `ExportResultDto`, whose enum is `[bwf, pcm_wav]`; editor uses `[mp3, bwf]`) in src/AudioMam.Application/Editor/ExportEditToWatchFolder/ExportEditToWatchFolder.cs (depends on T021, T022, T023)
- [X] T025 [US2] Add `POST /api/editor/exports/watch-folder` (multipart, `Editor` group) in src/AudioMam.Api/Endpoints/EditorEndpoints.cs and register the handler in src/AudioMam.Api/Program.cs
- [X] T026 [US2] Merge `exportEditToWatchFolder` path + `EditExportResult` schema into docs/api/audiomam-api.openapi.yaml (Principle VI)
- [X] T027 [P] [US2] Client `exportEditToWatchFolder(master, format, name, editId?) → ExportResult` in apps/web/src/lib/apiClient.ts and a `useExportEditToWatchFolder` mutation (invalidate edit-history key) in apps/web/src/features/editor/api.ts
- [X] T028 [US2] Extend apps/web/src/features/editor/exportEdit.ts + ExportDialog.tsx with the Watch folder destination (pass `savedId` as `editId` when saved; result toast) (depends on T027)
- [X] T029 [P] [US2] Add en+vi strings (Watch folder destination, done toast with base name, sink-unavailable error) in apps/web/src/i18n/locales/en.json and vi.json

**Checkpoint**: US1 and US2 both work independently; watch-folder exports are audited.

---

## Phase 5: User Story 3 — Understand and control a long-running export (Priority: P3)

**Goal**: Long exports show progress and stay cancellable; the editor stays interactive; cancel/failure leaves no artifact.

**Independent Test**: Export a long edit → progress shows, editor stays interactive → cancel mid-export → nothing downloads, no partial pair, edit unchanged → re-run completes; a mid-export failure surfaces a clear message with no partial artifact.

### Tests for User Story 3 (write first, must fail)

- [X] T030 [P] [US3] Front-end failing tests: staged progress + `AbortController` cancel (no file delivered, no artifact) + error mapping in apps/web/tests/editor/exportEdit.test.ts; progress indicator + Cancel + one-export-at-a-time disable in apps/web/tests/editor/exportDialog.test.tsx. MUST FAIL.

### Implementation for User Story 3

- [X] T031 [US3] Add staged progress (decode → render → upload) reporting and `AbortController`-based cancel (abort discards the rendered buffer; aborted request leaves no download/no promoted pair) to apps/web/src/features/editor/exportEdit.ts
- [X] T032 [US3] Add a progress indicator + Cancel button + in-flight disable (one export at a time) to apps/web/src/features/editor/ExportDialog.tsx (depends on T031)
- [X] T033 [P] [US3] Add en+vi strings for progress/cancel states in apps/web/src/i18n/locales/en.json and vi.json

**Checkpoint**: All three stories independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T034 [P] Update docs/architecture/overview.md — editor export (client `OfflineAudioContext` render → server FFmpeg transcode → download / watch-folder), the `editor.edit_history` surface, and the two new endpoints
- [X] T035 [P] Verify en/vi i18n key parity (no missing/orphan keys) across apps/web/src/i18n/locales/{en,vi}.json
- [X] T036 Run [quickstart.md](quickstart.md) validation — all three stories, the ≤10 s performance gate + 2 GiB refusal, Vietnamese filename, and the SC-006 no-mutation check
- [X] T037 Confirm zero regression — existing editor-edits, catalog import, and feature-019 delivery suites plus the back-end architecture test stay green with the flag on and off

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: T001 (spike) blocks T004; T002 independent.
- **Foundational (Phase 2)**: T003→T004; blocks all user stories (US1/US2/US3 orchestration depends on `renderEditToWav`).
- **US1 (Phase 3)**: after Foundational. MVP — no migration.
- **US2 (Phase 4)**: after Foundational. Independent of US1 on the back end; on the front end it *extends* `exportEdit.ts`/`ExportDialog.tsx` (built in US1), so if US2 is done before US1 those files must be created first — sequence US1 → US2 for the shared FE files.
- **US3 (Phase 5)**: after Foundational; enhances the US1/US2 orchestration + dialog (shared FE files), so sequence after US1 (and US2 if present).
- **Polish (Phase 6)**: after all desired stories.

### Within each story

- Tests (T005–T007, T016–T019, T030) MUST be written and fail before their implementation tasks.
- Back end: domain/migration → repository → handler → endpoint → OpenAPI.
- Front end: client → orchestration → dialog → entry-point wiring → i18n.

### Parallel opportunities

- **Setup**: T002 ∥ T001.
- **US1 tests**: T005 ∥ T006 ∥ T007 (different files). Back-end impl (T008–T010) ∥ front-end impl (T011–T015) once tests exist — different code trees.
- **US2 tests**: T016 ∥ T017 ∥ T018 ∥ T019. Impl: T021 ∥ T023 (domain vs sidecar); T027 (client) ∥ back-end chain.
- **US3**: T033 (i18n) ∥ T031/T032.
- **Polish**: T034 ∥ T035.

---

## Parallel Example: User Story 1

```bash
# Write the failing tests together (different files):
Task: "ExportEditDownloadTests in tests/AudioMam.Tests/Application/Editor/ExportEditDownloadTests.cs"
Task: "ExportEditEndpointTests (download) in tests/AudioMam.Tests/Editor/ExportEditEndpointTests.cs"
Task: "exportDialog.test.tsx (download) in apps/web/tests/editor/exportDialog.test.tsx"

# Then split back-end and front-end streams in parallel:
Task: "ExportEditDownloadHandler + endpoint + OpenAPI (T008–T010)"
Task: "apiClient + exportEdit + ExportDialog + entry points + i18n (T011–T015)"
```

---

## Implementation Strategy

### MVP first (User Story 1 only)

1. Phase 1 Setup (incl. the render-feasibility spike — the Principle V go/no-go).
2. Phase 2 Foundational (`renderEditToWav`).
3. Phase 3 US1 (download).
4. **STOP & VALIDATE**: download an edit as MP3 and Broadcast WAV; matches playback; Vietnamese filename safe; empty-edit disabled. Demo the MVP.

### Incremental delivery

1. Setup + Foundational → render core ready.
2. US1 → download works end-to-end → demo (MVP).
3. US2 → watch-folder + audit (adds migration V11) → demo.
4. US3 → progress + cancel → demo.
Each story adds value without breaking the previous.

---

## Notes

- **[P]** = different files, no incomplete-task dependency. The shared FE files `exportEdit.ts` / `ExportDialog.tsx` are created in US1 and *extended* in US2/US3 — not parallel across stories.
- Test-first is non-negotiable (Principle VIII): verify each test fails for the right reason before implementing.
- US1 requires **no database migration**; V11 arrives only with US2.
- Reuse, don't reinvent: `IAudioTranscoder`, `IWatchFolderExportStore`, the transcode/sink problem mappings, `buildSchedule`/`trackOutputGains`, `encodeWav`, and the `SafeBaseName` sanitizer.
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
