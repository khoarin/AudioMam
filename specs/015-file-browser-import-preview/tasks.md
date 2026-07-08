# Tasks: File Browser, Import, Preview & Format Reading (Sprint 9)

**Input**: Design documents from `specs/015-file-browser-import-preview/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/media-api.openapi.yaml](contracts/media-api.openapi.yaml), [quickstart.md](quickstart.md)

**Tests**: REQUIRED — constitution Principle VIII (test-first, NON-NEGOTIABLE) and FR-020. Every implementation task is preceded by its failing-test task; verify red before green.

**Organization**: Grouped by user story. US1 (browse) is the MVP slice; US2 (import) unlocks US3 (preview); US4 (empty file) is independent of US2/US3.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1–US4 traceability (user-story phases only)

## Path Conventions

Monorepo per plan.md: back end `src/` + `tests/AudioMam.Tests/`, front end `apps/web/`, migrations `infrastructure/postgres/migration/`, contracts `docs/api/`.

---

## Phase 1: Setup (spike, fixtures, flags, dependencies)

**Purpose**: Sprint-opening spike (constitution "spike before ambiguity" — feasibility only, limits are fixed by clarification), canonical sample fixtures (Principle II), and shared plumbing.

- [X] T001 Spike: validate 2 GiB streaming multipart upload through Kestrel (no memory buffering, `MaxRequestBodySize` override) with browser XHR `upload.onprogress`; record findings as an addendum section in specs/015-file-browser-import-preview/research.md
- [X] T002 [P] Spike: validate `mpg123-decoder` (WASM) streaming decode → Web Audio playback of an MP2 file in Chrome, Edge, and Firefox; record findings in the same research.md addendum
- [X] T003 [P] Create the standard sample fixture set in tests/AudioMam.Tests/TestData/samples/ — `sample-pcm.wav` (~5 s, 48 kHz/16-bit stereo), `sample-bwf.wav` (same audio + bext chunk whose Description contains Vietnamese diacritics), committed `sample-mp2.mp2` (~5 s, 48 kHz, 256 kbps Layer II), truncated/corrupt variants, plus the deterministic generation script for the WAV pair (research §6)
- [X] T004 [P] Add the `Media` feature flag: `FeatureManagement` entry in src/AudioMam.Api/appsettings.json (+ Development), surfaced through the existing `/features` endpoint, and consumed by the front-end flags feature in apps/web/src/features/featureFlags/ (research §9)
- [X] T005 [P] Add `mpg123-decoder` to apps/web/package.json (pnpm), and add `Media:StorageRoot` configuration + Docker volume for the media root in src/AudioMam.Api/appsettings*.json and the compose file (research §1)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: Domain media model, schema, and media-metadata persistence that US1 (media fields/ordering) and US2/US3 (import/stream) all build on.

**⚠️ CRITICAL**: No user story work until this phase completes.

- [X] T006 [P] Write failing unit tests for `MediaFormat` (closed set, serialization values) and `MediaInfo` invariants (positive duration/rate/size, bit depth XOR bit rate by format, bounded source name) in tests/AudioMam.Tests/Domain/Catalog/MediaInfoTests.cs
- [X] T007 [P] Write failing unit tests for the `FileEntry` media extension — `CreateImported` sets `MediaInfo` at birth, `Create` leaves it null (empty entry), media immutable after construction, `Reconstitute` round-trip — in tests/AudioMam.Tests/Domain/Catalog/FileEntryMediaTests.cs
- [X] T008 Implement `MediaFormat` and `MediaInfo` value objects in src/AudioMam.Domain/Catalog/ValueObjects/MediaFormat.cs and MediaInfo.cs (turns T006 green)
- [X] T009 Extend `FileEntry` with optional `MediaInfo` + `CreateImported` factory + widened `Reconstitute` in src/AudioMam.Domain/Catalog/FileEntry.cs (turns T007 green)
- [X] T010 [P] Define ports `IAudioFormatReader`, `IMediaStore` (Stage/Commit/OpenRead/Discard/sweep), `IFileMediaRepository` in src/AudioMam.Domain/Catalog/Ports/ (contracts per data-model.md)
- [X] T011 Author Flyway migration infrastructure/postgres/migration/V5__file_media.sql — `catalog.file_media` table (columns/CHECKs per data-model.md), `CREATE COLLATION catalog.vietnamese (provider = icu, locale = 'vi')`
- [X] T012 [P] Write failing Testcontainers integration tests for `FileMediaRepository` (insert with `FileEntry`, load, absent row ⇒ null media, vi-collation ordering probe) in tests/AudioMam.Tests/Infrastructure/Catalog/FileMediaRepositoryTests.cs
- [X] T013 Implement `FileMediaRepository` (Dapper, reuse `CatalogSession`/`UnitOfWork`) in src/AudioMam.Infrastructure/Persistence/FileMediaRepository.cs and register in DI (turns T012 green)

**Checkpoint**: Domain + schema + persistence ready — user stories can start (in parallel if staffed).

---

## Phase 3: User Story 1 — Browse a folder's files in three display modes (P1) 🎯 MVP

**Goal**: Browser panel fills with the selected folder's entries — detail/mosaic/snippet, vi-aware alphabetical order, media/empty distinction, per-user persisted mode, permission-aware, empty state.

**Independent Test**: Seed entries via the Sprint 8 API, select the folder → correct ordered rendering in all three modes; reload restores the last mode (quickstart Scenario 1).

### Tests for User Story 1 (write first, verify FAIL)

- [X] T014 [P] [US1] Write failing contract tests: folder browse returns files ordered by `catalog.vietnamese` collation (Âm thanh → bản tin → Ca nhạc) with nullable `media` fields, soft-deleted excluded, browse-without-read withholds details — in tests/AudioMam.Tests/Catalog/BrowseMediaFieldsTests.cs
- [X] T015 [P] [US1] Write failing component tests: three modes render the same ordered entries (detail columns; mosaic name+duration tiles; snippet rows with metadata summary), empty entries visually distinct (no duration), empty-folder state, Vietnamese names render — in apps/web/tests/catalog/browser/modes.test.tsx
- [X] T016 [P] [US1] Write failing tests for display-mode persistence through the workspaces ui-state key `catalog.browser.displayMode` (default detail, restore on mount) in apps/web/tests/catalog/browser/displayMode.test.tsx

### Implementation for User Story 1

- [X] T017 [US1] Extend the `BrowseFolder` read model + query: LEFT JOIN `catalog.file_media` into file DTOs (nullable), `ORDER BY name COLLATE catalog.vietnamese, id` — in src/AudioMam.Application/Catalog/BrowseFolder.cs and the Dapper query in src/AudioMam.Infrastructure/Persistence/ (turns T014 green)
- [X] T018 [US1] Update docs/api/audiomam-api.openapi.yaml: `media` object (per contracts/media-api.openapi.yaml `MediaInfo` schema) on file DTOs + documented ordering guarantee
- [X] T019 [US1] Extend the front-end browse query hook + TypeScript types with the `media` field in apps/web/src/features/catalog/api/ (types + query key unchanged for folders)
- [X] T020 [P] [US1] Implement `DetailList` (columns: name, title, duration, format, status, category, owner; empty indicator) in apps/web/src/features/catalog/browser/modes/DetailList.tsx
- [X] T021 [P] [US1] Implement `MosaicGrid` (tiles: name + duration + empty indicator) in apps/web/src/features/catalog/browser/modes/MosaicGrid.tsx
- [X] T022 [P] [US1] Implement `SnippetList` (compact rows: name + multi-line metadata summary) in apps/web/src/features/catalog/browser/modes/SnippetList.tsx
- [X] T023 [US1] Implement `BrowserPanel` — folder-selection wiring, mode switcher (a11y radiogroup), explicit refresh action (query invalidation), empty state, register the panel in the dockview shell — in apps/web/src/features/catalog/browser/BrowserPanel.tsx (+ shell panel registration) (turns T015 green)
- [X] T024 [US1] Implement display-mode persistence via `/workspaces/ui-state` (`catalog.browser.displayMode`) in apps/web/src/features/catalog/browser/displayMode.ts (turns T016 green)
- [X] T025 [US1] Add en/vi i18n strings for the browser panel (modes, columns, empty states, refresh) in apps/web/src/i18n/locales/en.json and vi.json

**Checkpoint**: US1 demoable end-to-end against Sprint 8-seeded data — MVP.

---

## Phase 4: User Story 2 — Import audio by drag-and-drop (P2)

**Goal**: Drop PCM/BWF/MP2 files onto the browser → streamed upload with per-file progress, content-based validation, technical-property extraction, auto-uniquified names, durable original bytes, per-file outcomes, no partial state.

**Independent Test**: Drop the three standard samples in one drop → three correct entries; negative drops each rejected per file (quickstart Scenario 2).

### Tests for User Story 2 (write first, verify FAIL)

- [X] T026 [P] [US2] Write failing parser tests against TestData/samples/: RIFF/BWF — format id (bext ⇒ bwf), sample rate/channels/bit depth/duration ±0.1 s, Vietnamese bext Description extraction, corrupt/truncated ⇒ typed rejection; MP2 — properties from frame header, duration, rejection of Layer I/III and MPEG-2, extension ignored (content sniff) — in tests/AudioMam.Tests/Infrastructure/Media/FormatReaderTests.cs
- [X] T027 [P] [US2] Write failing `FileSystemMediaStore` tests: stage → commit is atomic move to `{root}/{2-hex}/{id}.bin`, discard removes staging, orphan sweep clears stale tmp, OpenRead honors offset/length — in tests/AudioMam.Tests/Infrastructure/Media/FileSystemMediaStoreTests.cs
- [X] T028 [P] [US2] Write failing `ImportFile` use-case tests (substituted ports): write-permission denied, unsupported/corrupt propagate with no persistence, defaults + bext-title fallback applied, uniquify retry on unique-violation ("name (2)", bound at 100 ⇒ `media.name_exhausted`), compensating cleanup when blob commit fails — in tests/AudioMam.Tests/Application/Catalog/ImportFileTests.cs
- [X] T029 [P] [US2] Write failing endpoint contract tests: 201 per format with correct body incl. applied name; ProblemDetails matrix `media.unsupported_format`/`media.corrupt_content`/`media.too_large` (413)/`catalog.access_denied`/`folders.not_found`; `Media` flag off ⇒ 404; multipart streaming of a large body — in tests/AudioMam.Tests/Catalog/ImportEndpointTests.cs

### Implementation for User Story 2

- [X] T030 [P] [US2] Implement `RiffWaveFormatReader` (RIFF/WAVE walk, fmt/data/bext, PCM + extensible-PCM, duration from byte rate) in src/AudioMam.Infrastructure/Media/RiffWaveFormatReader.cs (turns RIFF half of T026 green)
- [X] T031 [P] [US2] Implement `Mpeg1Layer2FormatReader` (frame sync, header tables, CBR duration) in src/AudioMam.Infrastructure/Media/Mpeg1Layer2FormatReader.cs (turns MP2 half of T026 green)
- [X] T032 [P] [US2] Implement `FileSystemMediaStore` + startup orphan sweep registration in src/AudioMam.Infrastructure/Media/FileSystemMediaStore.cs (turns T027 green)
- [X] T033 [US2] Implement `ImportFile` use case (permission check → parse → defaults/bext title → uniquify-on-conflict → transactional insert → blob commit → compensation) in src/AudioMam.Application/Catalog/ImportFile.cs (turns T028 green)
- [X] T034 [US2] Add `POST /folders/{folderId}/files/import` endpoint — streaming multipart (no buffering), per-endpoint `MaxRequestBodySize` 2 GiB + slack, `Media` flag gate — in src/AudioMam.Api/Endpoints/CatalogEndpoints.cs (turns T029 green)
- [X] T035 [US2] Merge the import path + schemas from contracts/media-api.openapi.yaml into docs/api/audiomam-api.openapi.yaml
- [X] T036 [P] [US2] Write failing upload-queue tests: ≤20 files/drop enforced up front (client-side — the server cannot see a "drop"; per analysis U1), 3 parallel uploads, per-file progress/outcome (success shows applied name; failure isolated), retry after interruption, folder-drop rejected with message, and queue survives folder navigation (uploads continue against the originally dropped-on folder, outcomes remain discoverable — spec edge case, analysis C1) — in apps/web/tests/catalog/browser/uploadQueue.test.ts
- [X] T037 [US2] Implement `uploadQueueStore` (Zustand) + XHR upload client with `upload.onprogress` in apps/web/src/features/catalog/browser/uploadQueueStore.ts and apps/web/src/features/catalog/api/importFile.ts (turns T036 green)
- [X] T038 [US2] Implement `ImportDropZone` — drag-over highlight, drop handling (files only; folder items produce the not-supported message), hidden-file-picker keyboard fallback, gate on write rights + `Media` flag — in apps/web/src/features/catalog/browser/ImportDropZone.tsx wired into BrowserPanel
- [X] T039 [US2] Per-file outcome UI (progress list, errors, applied-name notice), browse-query invalidation on each success, en/vi i18n for all import strings — in apps/web/src/features/catalog/browser/ (extends BrowserPanel/ImportDropZone) and apps/web/src/i18n/locales/

**Checkpoint**: Drop-to-visible works for the standard samples; reject matrix behaves; US1 unaffected.

---

## Phase 5: User Story 3 — Preview an imported file (P3, depends on US2)

**Goal**: Linear preview of stored originals — play/pause/resume/stop + position, ≤2 s start, single active preview, WAV/BWF native + MP2 WASM path, read-rights enforced.

**Independent Test**: Import each sample, preview each — audio matches source in Chrome/Edge/Firefox (quickstart Scenario 3).

### Tests for User Story 3 (write first, verify FAIL)

- [X] T040 [P] [US3] Write failing streaming contract tests: 200 full body with `Accept-Ranges: bytes` + correct Content-Type per format, 206 + `Content-Range` for valid Range, 416 for invalid, `media.no_media` for empty entries, read-denied ⇒ 404-shaped with no content leak, soft-deleted entry ⇒ 404-shaped (no further access after concurrent folder delete — spec edge case, analysis C2), `Media` flag off ⇒ hidden — in tests/AudioMam.Tests/Catalog/MediaStreamingTests.cs
- [X] T041 [P] [US3] Write failing preview-controller tests: single active preview (start second ⇒ first stops), play/pause/resume/stop transitions, position updates, empty entry ⇒ affordance disabled, engine selected by format — in apps/web/tests/catalog/browser/preview.test.tsx

### Implementation for User Story 3

- [X] T042 [US3] Implement `OpenMediaStream` use case (read-rights check via `FolderAccessPolicy`, resolve blob handle + content type/length) in src/AudioMam.Application/Catalog/OpenMediaStream.cs
- [X] T043 [US3] Add `GET /files/{fileId}/media` endpoint with Range support (`Media` flag gate) in src/AudioMam.Api/Endpoints/CatalogEndpoints.cs, and merge the streaming path into docs/api/audiomam-api.openapi.yaml (turns T040 green)
- [X] T044 [US3] Implement `previewEngine` — `<audio>` element for pcm_wav/bwf (media URL, progressive Range fetch); mpg123-decoder streaming decode → Web Audio for mpeg1_layer2 (bounded memory, position tracking) — in apps/web/src/features/catalog/browser/audio/previewEngine.ts
- [X] T045 [US3] Implement `previewStore` (single-active state machine) + `PreviewBar` controls (play/pause/resume/stop, position display, a11y) + per-item preview affordance (disabled + labeled for empty entries) + en/vi strings — in apps/web/src/features/catalog/browser/previewStore.ts and PreviewBar.tsx (turns T041 green)

**Checkpoint**: Import → preview matches source; the sprint's headline test passes.

---

## Phase 6: User Story 4 — Create a named empty file (P4)

**Goal**: Toolbar flow creating a media-less entry via the existing Sprint 8 endpoint; visibly empty in all modes (rendering shipped with US1); explicit names still reject duplicates.

**Independent Test**: Create `Ghi âm sáng thứ hai` → appears empty in all three modes, persists across sessions, duplicate/invalid names rejected (quickstart Scenario 4).

### Tests for User Story 4 (write first, verify FAIL)

- [X] T046 [P] [US4] Write failing dialog tests: Zod validation (empty/whitespace/over-length), server `files.duplicate_name` and `files.invalid_name` surfaced inline (no auto-uniquify), success closes + invalidates browse query, write-rights gating — in apps/web/tests/catalog/browser/createEmptyFile.test.tsx

### Implementation for User Story 4

- [X] T047 [US4] Implement `CreateEmptyFileDialog` (RHF + Zod, existing `POST /folders/{folderId}/files`, optional title) + "New file" toolbar action in BrowserPanel + en/vi strings — in apps/web/src/features/catalog/browser/CreateEmptyFileDialog.tsx (turns T046 green)

**Checkpoint**: All four stories independently functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T048 [P] Add the cross-cutting permission allow/deny contract test — owner / group-with-read / group-without-write / non-member across list, import, and stream — in tests/AudioMam.Tests/Catalog/MediaPermissionMatrixTests.cs
- [X] T049 [P] Add the Vietnamese round-trip test (import BWF with diacritic name + bext title → browse in ordered position → stream) covering SC-007 in tests/AudioMam.Tests/Catalog/VietnameseMediaRoundTripTests.cs
- [X] T050 [P] Update docs/architecture/overview.md — media pipeline section (store, parsers, streaming, flag), and move the Sprint 9 items out of "Deferred (by design)"
- [X] T051 [P] Generate the manual UI test checklist (constitution DoD) via `/speckit-checklist` into specs/015-file-browser-import-preview/checklists/manual-ui.md, covering the quickstart scenarios and edge cases — explicitly including the UX half of preview-during-concurrent-soft-delete (playback stops or completes without further access; entry gone from live browsing)
- [ ] T052 Execute quickstart.md end-to-end on staging — all four scenarios, cross-actor freshness check, and the three-browser listening check for `sample-bwf.wav`/`sample-mp2.mp2`; record results in the quickstart or PR notes
- [ ] T053 Validate performance gates: preview start ≤2 s (SC-002), mode switch ≤1 s at ~100 items (SC-003), 2 GiB upload completes with visible progress (SC-001/FR-013); capture numbers alongside T052 results
- [X] T054 Full regression + docs sync pass: `dotnet test` and `pnpm --dir apps/web test` green, lint clean, OpenAPI in docs/api/ matches implementation, `Media` flag default state confirmed per environment (Principles III/VII)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately; T001/T002 (spike) are the go/no-go for research §2/§4 assumptions.
- **Foundational (Phase 2)**: after Setup — BLOCKS all stories. Within it: T006/T007 before T008/T009; T011 before T012/T013; T010 anytime after T008.
- **US1 (Phase 3)**: after Phase 2. Backend T014→T017→T018; frontend T015/T016 before T019–T025; T019 before T020–T023.
- **US2 (Phase 4)**: after Phase 2 (independent of US1's frontend, but T038/T039 mount into BrowserPanel — coordinate on that file). Tests T026–T029, T036 first; T030/T031/T032 parallel; T033 after T030–T032; T034 after T033; T037 after T036; T038/T039 after T037 and T023.
- **US3 (Phase 5)**: after US2 (needs stored media) — T040/T041 first; T042→T043; T044→T045.
- **US4 (Phase 6)**: after US1's T023 (toolbar host) only — independent of US2/US3.
- **Polish (Phase 7)**: after all desired stories; T048/T049/T050/T051 parallel; T052–T054 sequential last.

### Story Dependency Graph

```text
Setup → Foundational ─┬→ US1 (P1, MVP) ─┬→ US4 (P4)
                      └→ US2 (P2) ──────→ US3 (P3)
                                          → Polish (needs all)
US1 ∥ US2 (parallelizable across developers; shared touchpoint: BrowserPanel.tsx)
```

### Parallel Opportunities

- **Setup**: T002–T005 all [P] alongside T001.
- **Foundational**: T006+T007 together; T010/T012 while T011 lands.
- **US1**: T014/T015/T016 together; T020/T021/T022 (three mode components) together.
- **US2**: T026/T027/T028/T029/T036 together (five failing-test files); then T030/T031/T032 together.
- **US1 ∥ US2**: a backend dev on US2 parsers/store while a frontend dev builds US1 modes.
- **Polish**: T048–T051 together.

## Parallel Example: User Story 2 test wave

```bash
Task: "Failing parser tests vs samples in tests/AudioMam.Tests/Infrastructure/Media/FormatReaderTests.cs"
Task: "Failing media store tests in tests/AudioMam.Tests/Infrastructure/Media/FileSystemMediaStoreTests.cs"
Task: "Failing ImportFile use-case tests in tests/AudioMam.Tests/Application/Catalog/ImportFileTests.cs"
Task: "Failing import endpoint contract tests in tests/AudioMam.Tests/Catalog/ImportEndpointTests.cs"
Task: "Failing upload queue tests in apps/web/tests/catalog/browser/uploadQueue.test.ts"
```

## Implementation Strategy

### MVP First (US1 only)

1. Phase 1 (spike gates the plan's §2/§4 bets early) → Phase 2.
2. Phase 3 (US1) → **STOP and VALIDATE** quickstart Scenario 1 on staging → demoable browser panel over Sprint 8 data.

### Incremental Delivery

1. US1 → demo (browse in 3 modes) — MVP.
2. US2 → demo (drop standard samples → entries with correct properties).
3. US3 → demo (preview matches source — the sprint's stated test).
4. US4 → demo (named empty file for S19).
5. Polish → constitution DoD (permission matrix, Vietnamese round-trip, docs sync, manual checklist, performance gates) → merge.

### Notes

- Verify each test task FAILS before starting its implementation task (Principle VIII — reviewers must see red precede green).
- Commit per task or logical pair (test + implementation).
- `BrowserPanel.tsx` is the one cross-story file (US1 owns it; US2 T038/T039 and US4 T047 extend it) — sequence those merges.
- All new endpoints stay behind the `Media` flag until acceptance (Principle III).
