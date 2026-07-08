# Tasks: Multi-mode Open, Watch-folder Export & MP3 Download

**Input**: Design documents from `/specs/019-open-modes-export-download/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/open-modes-export-download.openapi.yaml, quickstart.md

**Tests**: INCLUDED — constitution Principle VIII (test-first, NON-NEGOTIABLE): every test task is written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (spec priorities P1–P3). US1 (MP3 download) and US2 (watch-folder export) both consume the shared FFmpeg transcoder in the foundation; US2 adds the drop-folder store + `exported` history kind; US3 (multi-mode open) is front-end-only and independent of the transcoder. **No database migration** this sprint (research §5).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 MP3 download · US2 Watch-folder export · US3 Multi-mode open

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Feature-flag, configuration, and toolchain plumbing every story needs

- [X] T001 Add `FeatureManagement:Delivery=true` plus `Export:{DropFolder:"./data/export", CanonicalFormat:"bwf"}` and `Download:{Mp3BitrateKbps:192}` to `src/AudioMam.Api/appsettings.json` (auto-exposed by `/api/features`; data-model §9)
- [X] T002 Install FFmpeg (`libmp3lame`) into the runtime stage of `infrastructure/docker/api.Dockerfile` (`apt-get update && apt-get install -y --no-install-recommends ffmpeg`); note the local-dev PATH requirement in `specs/019-open-modes-export-download/quickstart.md` (already documented)
- [X] T003 [P] Set `FeatureManagement:Delivery=true` in the test factory config in `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs`
- [X] T004 [P] Add `Delivery: true` to the default MSW features mock in `apps/web/src/mocks/handlers.ts` (generic `useFeatureFlag('Delivery')` needs no change)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The FFmpeg transcoder port + adapter shared by US1 and US2, and the endpoint-gating helper

**⚠️ CRITICAL**: US1 and US2 cannot begin until this phase is complete (US3 is independent of it)

- [X] T005 [P] Transcoder integration test (RED first) in `tests/AudioMam.Tests/Catalog/FfmpegTranscoderTests.cs` — for each standard sample (PCM, BWF, MPEG1L2 from `tests/AudioMam.Tests/TestData/samples/`): transcode to MP3 (192 kbps, channels preserved) yields a decodable MP3, and transcode to canonical BWF/PCM WAV yields a valid WAV FFmpeg can re-read (Principle II; research §1)
- [X] T006 Domain port `src/AudioMam.Domain/Catalog/Ports/IAudioTranscoder.cs` — `TranscodeAsync(Stream source, MediaFormat sourceFormat, TranscodeTarget target, CancellationToken)` returning a forward-only rendition stream + content type; `TranscodeTarget` (Mp3 with bitrate/channels-preserved, BroadcastWav with fallback) value type
- [X] T007 Infrastructure adapter `src/AudioMam.Infrastructure/Media/FfmpegAudioTranscoder.cs` + `TranscodeOptions.cs` (subprocess FFmpeg, stdin→stdout stream, mp3/bwf targets); throw `TranscodeFailedException` on non-zero exit / decode failure; add `TranscodeFailedException` (code `catalog.media.transcode_failed`) to `src/AudioMam.Application/Catalog/CatalogErrors.cs`; register the transcoder + bind `Download`/`Export` options in `src/AudioMam.Api/Program.cs`
- [X] T008 Add the `WithDeliveryFlag(...)` gating helper (mirroring `WithMediaFlag`/`WithMetadataFlag`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`

**Checkpoint**: Transcoder ready and green — US1 and US2 can begin

---

## Phase 3: User Story 1 — Download a file as MP3 (Priority: P1) 🎯 MVP

**Goal**: Any live file the user may read downloads as a playable MP3 (transcoded from PCM/BWF/MPEG1L2), with a Vietnamese-safe filename; not audited; empty/trashed refused.

**Independent Test**: Download the BWF, PCM, and MPEG1L2 samples → each plays end-to-end in an external player at the sample's duration; empty file → refused; download does not appear in history (quickstart §1).

### Tests for User Story 1 (RED first) ⚠️

- [X] T009 [P] [US1] Application tests in `tests/AudioMam.Tests/Application/Catalog/DownloadFileTests.cs` — read right required / owner bypass; `NoMedia` for empty entry; trashed ⇒ not-found (reuses OpenMediaStream resolution, research §8); transcoder invoked with the MP3 target (192 kbps, channels preserved); suggested filename derived + RFC 5987 encoded from a Vietnamese title; link id resolves to root file; **no** history append
- [X] T010 [P] [US1] Contract tests in `tests/AudioMam.Tests/Catalog/DeliveryEndpointTests.cs` — `GET /api/files/{id}/download`: 200 `audio/mpeg` + `Content-Disposition: attachment; filename*=…`; 409 `catalog.media.no_media`; 422 `catalog.media.transcode_failed` (unencodable/corrupt content, via a failing fake transcoder); 404 trashed/invisible; 403 without read; **flag-off ⇒ 404**
- [X] T011 [P] [US1] FE test in `apps/web/tests/catalog/browser/deliveryActions.test.tsx` — "Download as MP3" present for a readable file with media, disabled/absent for an empty file, hidden when the `Delivery` flag is off; clicking triggers navigation to the download URL

### Implementation for User Story 1

- [X] T012 [US1] `DownloadFile` use case in `src/AudioMam.Application/Catalog/DownloadFile/DownloadFile.cs` — resolve live entry + read right (OpenMediaStream pattern), require media, open blob, transcode→MP3, return `MediaDownloadDto(Stream, ContentType, SuggestedFileName)`; filename sanitizer/encoder (title→name fallback, `.mp3`)
- [X] T013 [US1] Endpoint `GET /api/files/{id}/download` behind `WithDeliveryFlag` in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (`Results.Stream(..., "audio/mpeg")` + `Content-Disposition`, no Range); map `no_media`/`transcode_failed`; register `DownloadFileHandler` in `src/AudioMam.Api/Program.cs`; merge the download path into `docs/api/audiomam-api.openapi.yaml` (version bump)
- [X] T014 [US1] FE: `downloadFileUrl(id)` in `apps/web/src/lib/apiClient.ts`; "Download as MP3" action in `apps/web/src/features/catalog/browser/FileActionsMenu.tsx` (read+media gated); labels in `apps/web/src/i18n/locales/en.json` + `vi.json`; MSW download handler (blob) in `apps/web/src/mocks/handlers.ts`

**Checkpoint**: MP3 download demoable end-to-end — MVP

---

## Phase 4: User Story 2 — Export a file to the watch folder (media + Dalet XML) (Priority: P2)

**Goal**: Export writes a canonical BWF (fallback PCM WAV) + a well-formed Dalet XML sidecar atomically into the drop-folder under a unique name, records one `exported` history entry, and leaves status unchanged.

**Independent Test**: Export a file with a filled AM form → drop-folder holds a matching `.wav`+`.xml` pair (XML fields equal the form, Vietnamese intact); history shows an Exported entry with actor+time; status unchanged; a second export writes a new unique pair; an unwritable drop-folder fails cleanly with nothing written (quickstart §2).

### Tests for User Story 2 (RED first) ⚠️

- [X] T015 [P] [US2] Domain test in `tests/AudioMam.Tests/Domain/Catalog/FileHistoryExportedTests.cs` — `FileHistoryKind.Exported` ↔ `"exported"` wire round-trip; `Exported(...)` factory detail carries `exportedAs`/`format`
- [X] T016 [P] [US2] Application tests in `tests/AudioMam.Tests/Application/Catalog/ExportFileTests.cs` (fake `IAudioTranscoder` + `IWatchFolderExportStore`) — read right / owner bypass; `NoMedia`; trashed ⇒ not-found; unique base name per export (two exports ⇒ two names); transcoder invoked with BWF target; store `WritePairAsync` receives media + XML; one `Exported` history entry appended in-transaction; **status unchanged**; `ExportSinkUnavailable` when the store probe fails (no history, nothing written); link id resolves to root
- [X] T017 [P] [US2] Sidecar test in `tests/AudioMam.Tests/Catalog/DaletSidecarTests.cs` — `DaletSidecarWriter` emits well-formed XML with resolved display values (group/category/status/language names), Vietnamese preserved, `AirDate` as ISO-8601 UTC, optional empty fields omitted/empty, and a `<Technical>` block (format/duration/sampleRate/channels/bitDepth|bitRate) matching the entry's `MediaInfo` (data-model §6, FR-004)
- [X] T018 [P] [US2] Contract test (extend) in `tests/AudioMam.Tests/Catalog/DeliveryEndpointTests.cs` — `POST /api/files/{id}/export`: 200 `ExportResult{exportedAs, format}`; 409 `no_media`; 422 `catalog.media.transcode_failed`; 503 `catalog.export.sink_unavailable`; 404 trashed/invisible; 403; flag-off ⇒ 404
- [X] T019 [P] [US2] FE test (extend) in `apps/web/tests/catalog/browser/deliveryActions.test.tsx` — "Export to watch folder" present per read+media; success surfaces confirmation and invalidates the history query; a `sink_unavailable` error surfaces a clear message

### Implementation for User Story 2

- [X] T020 [US2] Domain: add `FileHistoryKind.Exported`, its `"exported"` wire mapping, and the `Exported(fileId, actor, now, exportedAs, format)` factory in `src/AudioMam.Domain/Catalog/FileHistoryEntry.cs`
- [X] T021 [US2] Port `src/AudioMam.Domain/Catalog/Ports/IWatchFolderExportStore.cs` — `EnsureWritableAsync()` probe and `WritePairAsync(string baseName, Stream media, string mediaExtension, string xml, CancellationToken)` (atomic)
- [X] T022 [US2] Infrastructure adapter `src/AudioMam.Infrastructure/Media/FileSystemWatchFolderExportStore.cs` — temp-subdir stage `.part` then atomic rename **media first, XML last**; discard temp on failure; bind `Export:DropFolder`; throw `ExportSinkUnavailableException` (code `catalog.export.sink_unavailable`, added to `src/AudioMam.Application/Catalog/CatalogErrors.cs`); register in `src/AudioMam.Api/Program.cs`
- [X] T023 [US2] `DaletSidecarWriter` in `src/AudioMam.Application/Catalog/Mapping/DaletSidecarWriter.cs` — pure entity + resolved reference display values → XML (data-model §6)
- [X] T024 [US2] `ExportFile` use case in `src/AudioMam.Application/Catalog/ExportFile/ExportFile.cs` — resolve live entry + read right, require media, resolve reference display values via readers, transcode→BWF, build XML, generate unique base name (`<sanitized>-<UTC timestamp>`), `WritePairAsync`, append `Exported` history in the same transaction, return `ExportResultDto`; status untouched; add `ExportResultDto` to `src/AudioMam.Application/Catalog/CatalogDtos.cs`
- [X] T025 [US2] Endpoint `POST /api/files/{id}/export` behind `WithDeliveryFlag` in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (200 `ExportResult`; map `no_media`/`transcode_failed`/`sink_unavailable`); register `ExportFileHandler` in `src/AudioMam.Api/Program.cs`; merge the export path + `ExportResult` schema + new error codes into `docs/api/audiomam-api.openapi.yaml`
- [X] T026 [US2] FE: `exportFile(id)` in `apps/web/src/lib/apiClient.ts`; export mutation invalidating the history key in `apps/web/src/features/catalog/api.ts`; `ExportAction.tsx` + "Export to watch folder" item in `apps/web/src/features/catalog/browser/FileActionsMenu.tsx`; MSW export handler in `apps/web/src/mocks/handlers.ts`; labels + `export_sink_unavailable`/`transcode_failed` in `apps/web/src/i18n/locales/{en,vi}.json` and `apps/web/src/lib/errors.ts`

**Checkpoint**: US1 (download) AND US2 (export) both work independently

---

## Phase 5: User Story 3 — Open a file in a working mode (Priority: P3)

**Goal**: An Open ▸ chooser routes metadata → the AM form, preview → the player, and production/on-air → labelled placeholders; opening is status-neutral, non-exclusive, and never a dead end. Front-end only.

**Independent Test**: Open the same file in metadata (AM form opens), preview (player auditions), production and on-air (labelled placeholders naming the file); status unchanged; opening in a second mode is not blocked (quickstart §3).

### Tests for User Story 3 (RED first) ⚠️

- [X] T027 [P] [US3] FE test in `apps/web/tests/catalog/browser/openModes.test.tsx` — Open ▸ metadata focuses the Info-panel AM form on the file (available even for an empty entry, FR-010); preview opens the player (empty file ⇒ "nothing to play"); production and on-air open their labelled placeholders naming the file; opening does not change status and does not block a second mode (FR-009); the menu is hidden when the `Delivery` flag is off; a link row routes to the root file

### Implementation for User Story 3

- [X] T028 [P] [US3] `ProductionPlaceholder.tsx` and `OnAirPlaceholder.tsx` in `apps/web/src/features/catalog/browser/` — labelled surfaces naming the file and stating the editor (S15) / playout arrive later
- [X] T029 [US3] `OpenModeMenu.tsx` in `apps/web/src/features/catalog/browser/` — the four intents; metadata focuses the Info panel (selection store), preview opens the existing player, production/on-air open the placeholders
- [X] T030 [US3] Wire `OpenModeMenu` into `apps/web/src/features/catalog/browser/FileActionsMenu.tsx` (Open ▸ submenu, `Delivery`-gated); add mode/placeholder labels to `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: All three stories independently functional — R2a (file management complete)

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Cross-story verification and documentation sync (constitution Principle VII / DoD)

- [X] T031 [P] Add download + export rows to the permission matrix in `tests/AudioMam.Tests/Catalog/MediaPermissionMatrixTests.cs` (read-required, owner bypass, unpermitted denied without output)
- [X] T032 [P] Update `docs/architecture/overview.md` — record the delivery surface (download/export/open modes), the FFmpeg transcoder + drop-folder adapters, and the R2a "file management complete" milestone
- [X] T033 Confirm the OpenAPI delta is fully merged into `docs/api/audiomam-api.openapi.yaml` (both paths, `ExportResult`, all new error codes) and the version is bumped (Principle VI)
- [X] T034 Run the `quickstart.md` scenarios (download 3 formats, export + history + unique re-export + sink failure, four open modes, permissions + flag-off) and confirm all automated suites green (`dotnet test`, `pnpm --dir apps/web test`) with zero regression (Principle III); while running, verify the SC-006 interactive-time budget (download/export ≤ 10 s or visibly streaming) and confirm a plain **move** still leaves status unchanged (FR-014, existing 018 behavior)
- [ ] T035 Generate the manual UI test checklist for this feature via `/speckit-checklist` and save it under `specs/019-open-modes-export-download/checklists/` (DoD "manual UI test checklist" quality gate; covers the US1–US3 acceptance scenarios and key edge cases)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately.
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS US1 and US2 (not US3).
- **US1 (Phase 3)** and **US2 (Phase 4)**: Depend on Foundational; independent of each other.
- **US3 (Phase 5)**: Depends only on Setup (front-end flag) — can run in parallel with everything.
- **Polish (Phase 6)**: Depends on the stories it verifies (T031/T033 after US1+US2; T034 after all).

### User Story Dependencies

- **US1 (P1)**: Foundational transcoder only. No dependency on US2/US3.
- **US2 (P2)**: Foundational transcoder + its own store/history/sidecar. Independent of US1 (shares only the transcoder port).
- **US3 (P3)**: Front-end only; routes to existing (018 AM form, 009 player) surfaces + new placeholders. Fully independent.

### Within Each User Story

- Tests (RED) before implementation (Principle VIII).
- Ports/domain before adapters; adapters/use cases before endpoints; endpoints before FE wiring.

### Parallel Opportunities

- Setup: T003, T004 in parallel.
- Foundational: T005 (test) authored in parallel with nothing implemented yet.
- US1 tests T009/T010/T011 in parallel; US2 tests T015–T019 in parallel.
- US3 (all) can proceed in parallel with US1/US2 by a front-end developer.
- Polish: T031, T032 in parallel.

---

## Parallel Example: User Story 2

```bash
# Launch US2 tests together (RED first):
Task: "Domain Exported-kind round-trip in tests/AudioMam.Tests/Domain/Catalog/FileHistoryExportedTests.cs"
Task: "ExportFile application tests in tests/AudioMam.Tests/Application/Catalog/ExportFileTests.cs"
Task: "Dalet sidecar test in tests/AudioMam.Tests/Catalog/DaletSidecarTests.cs"
Task: "Export contract test in tests/AudioMam.Tests/Catalog/DeliveryEndpointTests.cs"
Task: "Export FE test in apps/web/tests/catalog/browser/deliveryActions.test.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup → Phase 2 Foundational (FFmpeg transcoder green against samples).
2. Phase 3 US1 (MP3 download).
3. **STOP and VALIDATE**: download each sample format → plays externally.
4. Demo: users can get audio out of the system as MP3.

### Incremental Delivery

1. Setup + Foundational → transcoder ready.
2. US1 (download) → test → demo (MVP).
3. US2 (export) → test → demo (drop-folder + XML + history).
4. US3 (open modes) → test → demo (in parallel any time after Setup).
5. Polish → docs sync, permission matrix, quickstart run → R2a complete.

### Parallel Team Strategy

- After Foundational: Developer A → US1, Developer B → US2; a front-end developer takes US3 in parallel from the start.

---

## Notes

- [P] tasks = different files, no dependencies.
- No database migration this sprint — the `exported` history kind is a new string in the existing free-text column (research §5).
- FFmpeg is a runtime system dependency (container + local PATH); the transcoder integration test (T005) requires it.
- Documented defaults to validate against the requirements document at review: the Dalet XML schema, the MP3 bitrate (192 kbps), and the canonical export format (BWF).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
