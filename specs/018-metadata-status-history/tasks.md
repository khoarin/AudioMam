# Tasks: AM Form Metadata, File Status & History

**Input**: Design documents from `/specs/018-metadata-status-history/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/metadata-status-history.openapi.yaml, quickstart.md

**Tests**: INCLUDED — constitution Principle VIII (test-first, NON-NEGOTIABLE): every test task is written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (spec priorities P1–P3). History *recording* is woven into whichever use case mutates the file (research §2), so US1 and US2 append their own entries as part of their FRs; US3 adds the read surface and retrofits the 017 operations. The foundation carries the schema, value objects, and ports all three share.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 AM form · US2 Manual status · US3 History

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Schema and feature-flag plumbing every story needs

- [X] T001 Create migration `infrastructure/postgres/migration/V7__file_metadata_history.sql` — `catalog.languages` (seed vi/en, fixed UUIDs), `statuses.is_protected` (OnAir=true), AM columns on `catalog.files`, `catalog.file_keywords`, `catalog.file_history` + `ix_file_history_file` (data-model §8 verbatim)
- [X] T002 Apply V7 in the test factory's migration list in `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (+ `FeatureManagement:Metadata=true` in test config)
- [X] T003 [P] Add `FeatureManagement:Metadata` flag in `src/AudioMam.Api/appsettings.json` (auto-exposed by `/api/features`); `WithMetadataFlag` gating helper lands with the first endpoint (T016)
- [X] T004 [P] Surface the `Metadata` flag in the web client — add `Metadata: true` to the default MSW features mock in `apps/web/src/mocks/handlers.ts` (generic `useFeatureFlag` needs no change)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Value objects, reference data, history entity/port, and the extended `FileEntry` aggregate that every story shares

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 [P] Domain unit tests (RED first) in `tests/AudioMam.Tests/Domain/Catalog/FileEntryMetadataTests.cs` — `MetadataText`/`Keyword`/`AirTime` validation (bounds, trimming, Vietnamese, keyword normalized-key equality); `FileEntry.UpdateMetadata` (applies set, refused when trashed); `FileEntry.ChangeStatus` (free-form, no-op on same status, refused when trashed); keyword duplicate rejection on the aggregate
- [X] T006 Domain: `LanguageId` in `src/AudioMam.Domain/Catalog/ValueObjects/Ids.cs`; new `src/AudioMam.Domain/Catalog/ValueObjects/MetadataValues.cs` (`MetadataText`, `Keyword`, `AirTime` per data-model §1); AM fields + `UpdateMetadata(...)` + `ChangeStatus(...)` + extended `Reconstitute` on `src/AudioMam.Domain/Catalog/FileEntry.cs`; new `src/AudioMam.Domain/Catalog/Language.cs` and `src/AudioMam.Domain/Catalog/FileHistoryEntry.cs` (+ `FileHistoryKind`, kind-specific detail factories per data-model §5)
- [X] T007 Ports: new `src/AudioMam.Domain/Catalog/Ports/IFileHistoryRepository.cs` (`AppendAsync`, `ListByFileAsync` newest-first) and `src/AudioMam.Domain/Catalog/Ports/ILanguageReader.cs` (`ListAsync`, `ExistsAsync`); `IsProtected` exposure on `IStatusReader`; `UpdateMetadataAsync(FileEntry)` on `IFileEntryRepository`
- [X] T008 Integration tests (RED first) in `tests/AudioMam.Tests/Infrastructure/Catalog/FileHistoryRepositoryTests.cs` and `FileMetadataPersistenceTests.cs` — history append/list round-trip (JSONB detail incl. Vietnamese values, newest-first order); `UpdateMetadataAsync` persists fields + replaces keyword set atomically; keyword PK refuses duplicate normalized keys; languages seeded; `is_protected` readable
- [X] T009 Dapper adapters: new `src/AudioMam.Infrastructure/Persistence/FileHistoryRepository.cs` (jsonb detail) and `LanguageReader.cs`; `is_protected` in `StatusReader.cs`; `UpdateMetadataAsync` (files UPDATE + keywords delete/insert in one transaction) and AM-field rehydration in `FileEntryRepository.cs`; AM fields on browse rows in `FolderContentReader.cs`
- [X] T010 Register `IFileHistoryRepository` + `ILanguageReader` in `src/AudioMam.Infrastructure/DependencyInjection.cs`; new error types (`StatusProtectedException`, `LanguageNotFoundException`, `FileTrashedException`) in `src/AudioMam.Application/Catalog/CatalogErrors.cs`

**Checkpoint**: Foundation ready — user story phases can begin

---

## Phase 3: User Story 1 — Open, edit & save a file's metadata (AM form) (Priority: P1) 🎯 MVP

**Goal**: Info panel shows the full AM record for the selected file; editable fields (incl. title, keywords tags, language pick-list, air date-time) save with one `metadata_edited` history entry per effective save; values persist with Vietnamese fidelity.

**Independent Test**: Import a sample → edit title/description/keywords/language/air date in the Info panel → save → values on every surface after refresh and after re-login; duplicate keyword and over-length field refused; read-only name/owner/media (quickstart §1).

### Tests for User Story 1 (RED first) ⚠️

- [X] T011 [P] [US1] Application tests in `tests/AudioMam.Tests/Application/Catalog/UpdateFileMetadataTests.cs` — server-side diff (only changed fields in the entry), identical save = no-op (no history append), reference validation (group/category/language), trashed refusal, link id not addressable (root only), rights: write required / owner bypass
- [X] T012 [P] [US1] Contract tests in `tests/AudioMam.Tests/Catalog/MetadataEndpointTests.cs` — `PATCH /api/files/{fileId}/metadata` (200 + updated FileDto; 400 over-length/malformed airAt; 409 `language_not_found`/`file_trashed`; 403 without write; 404 invisible; flag-off 404) and `GET /api/languages` (seeded vi/en); browse response carries AM fields
- [X] T013 [P] [US1] FE tests (RED) in `apps/web/tests/catalog/info/amForm.test.tsx` and `keywordsInput.test.tsx` — form loads selected file's values (empty pre-feature fields shown empty), read-only name/owner/media, save success + invalidation, field-specific validation surface, keyword add/remove + duplicate refusal (`thời sự` vs `Thời Sự`), disabled (read-only) without write right, placeholder when flag off; selecting a **link row** loads the root file's record and edits target the root id (FR-011)

### Implementation for User Story 1

- [X] T014 [US1] `UpdateFileMetadata` use case in `src/AudioMam.Application/Catalog/UpdateFileMetadata/UpdateFileMetadata.cs` — write right; validates refs via readers; loads row in-transaction, computes diff, `UpdateMetadataAsync`, appends one `MetadataEdited` entry (research §6); `GetLanguages` use case in `src/AudioMam.Application/Catalog/GetLanguages/GetLanguages.cs`
- [X] T015 [US1] DTOs: AM fields on `FileDto` (pulled into Phase 2 with the browse reader), new `LanguageDto` in `src/AudioMam.Application/Catalog/CatalogDtos.cs` + mapping in `src/AudioMam.Application/Catalog/Mapping/FileEntryMappings.cs`
- [X] T016 [US1] Endpoints `PATCH /api/files/{fileId}/metadata` + `GET /api/languages` (OpenAPI merge consolidated into T039) behind `WithMetadataFlag` + Guard codes + Program.cs registration in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge paths + `UpdateFileMetadataRequest`/`Language`/extended `FileEntry` schemas into `docs/api/audiomam-api.openapi.yaml` (version bump)
- [X] T017 [US1] FE: `updateFileMetadata`/`getLanguages` + AM fields on `FileEntry` type in `apps/web/src/lib/apiClient.ts`; `catalogKeys.languages()` + metadata mutation (invalidates `contents` + selected file) in `apps/web/src/features/catalog/api.ts`; MSW handlers for both endpoints in `apps/web/src/mocks/handlers.ts`
- [X] T018 [US1] FE: new `apps/web/src/features/catalog/info/InfoDockPanel.tsx` (selected-file resolution from selection store, empty/none states), `AmForm.tsx` (RHF + Zod; read-only name/owner/technical block; group/category/language selects from reference queries; air date-time in local time), `KeywordsInput.tsx` (tag input, normalized duplicate refusal); map `'info'` → `InfoDockPanel` (flag-gated, placeholder fallback) in `apps/web/src/features/shell/dockPanels.tsx`
- [X] T019 [US1] i18n en+vi keys (AM field labels, form actions, validation messages) in `apps/web/src/i18n/locales/en.json` + `vi.json`; new stable codes mapped in `apps/web/src/lib/errors.ts`

**Checkpoint**: AM form demoable end-to-end — MVP

---

## Phase 4: User Story 2 — Change a file's status manually (Priority: P2)

**Goal**: Free-form manual status change from file actions and the AM form, recorded with actor; protected status (OnAir) blocks trashing.

**Independent Test**: New → Ready → OnAir; trash refused with protected-status reason; OnAir → Archived then trash succeeds; same-status change is a silent no-op (quickstart §2).

### Tests for User Story 2 (RED first) ⚠️

- [X] T020 [P] [US2] Application tests in `tests/AudioMam.Tests/Application/Catalog/ChangeFileStatusTests.cs` — free-form transition allowed (any → any over seeded set), unknown status refused, same-status no-op appends nothing, trashed refusal, write right / owner bypass, `status_changed` entry carries previous/new/actor/time
- [X] T021 [P] [US2] Contract tests in `tests/AudioMam.Tests/Catalog/ProtectedStatusTrashTests.cs` — `POST /api/files/{fileId}/status` (200; 409 `status_not_found`/`file_trashed`; 403; flag-off 404); `DELETE /api/files/{id}` on an OnAir file → 409 `file_status_protected`; Archived file trashes fine; statuses listing exposes `isProtected`
- [X] T022 [P] [US2] FE tests (RED) in `apps/web/tests/catalog/browser/statusChange.test.tsx` — status select in AM form + Change status action in the menu, surfaces update after change, protected-trash refusal reason shown in the outcome/report path, no-op selection produces no mutation call

### Implementation for User Story 2

- [X] T023 [US2] `ChangeFileStatus` use case in `src/AudioMam.Application/Catalog/ChangeFileStatus/ChangeFileStatus.cs` (write right; exists-check via `IStatusReader`; no-op guard; appends `StatusChanged`); protected-status guard in `TrashFileEntry.cs` (`IStatusReader.IsProtected` → `StatusProtectedException`); `isProtected` on the statuses DTO in `CatalogDtos.cs`
- [X] T024 [US2] Endpoint `POST /api/files/{fileId}/status` (OpenAPI merge consolidated into T039) behind `WithMetadataFlag` + Guard (`catalog.file.status_protected`, `catalog.status.not_found`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge status path + changed DELETE 409 + `Status.isProtected` into `docs/api/audiomam-api.openapi.yaml`
- [X] T025 [US2] FE: `changeFileStatus` in (status change from the menu opens a small dialog — jsdom-reliable and consistent with the other actions — instead of a submenu) `apps/web/src/lib/apiClient.ts`; status mutation + invalidations in `apps/web/src/features/catalog/api.ts`; new `apps/web/src/features/catalog/info/StatusSelect.tsx` used by `AmForm.tsx`; "Change status…" entry in `apps/web/src/features/catalog/browser/FileActionsMenu.tsx`; MSW handler
- [X] T026 [US2] i18n en+vi keys (status action, status names surface, protected-trash reason) in `apps/web/src/i18n/locales/{en,vi}.json`; map `catalog.file.status_protected` + `catalog.status.not_found` in `apps/web/src/lib/errors.ts`

**Checkpoint**: AM form + status workflow both work independently

---

## Phase 5: User Story 3 — View a file's history (Priority: P3)

**Goal**: History dialog from file actions lists every change newest-first with actor, time, and kind-specific detail; 017 operations (rename/move/trash/restore) and creation paths (create/import/copy) record their entries; copies start fresh.

**Independent Test**: Edit title, change status, rename, move, trash+restore → History shows all six kinds in order with `admin` and timestamps, previous/new values present; copy's history holds only its creation; move entry confirms status untouched (quickstart §3).

### Tests for User Story 3 (RED first) ⚠️

- [X] T027 [P] [US3] Contract tests in `tests/AudioMam.Tests/Catalog/HistoryRecordingTests.cs` — recording matrix: metadata save / status change / rename / move / trash / restore / create / import / copy each append exactly their kind with the data-model §5 detail shape; atomicity (failed save appends nothing); no-ops append nothing; copy gets `created` + `copiedFromFileId` and nothing inherited; history survives trash→restore; hard folder-cascade purges it; two successive saves from different form snapshots (stale second writer) → both `metadata_edited` entries recorded, last write wins (concurrency edge case)
- [X] T028 [P] [US3] Contract tests in `tests/AudioMam.Tests/Catalog/MetadataEndpointTests.cs` (extend) — `GET /api/files/{fileId}/history`: newest-first order, `actorName` resolved, read right required, trashed file's history visible under the 017 trash-visibility rule, 404 invisible, flag-off 404
- [X] T029 [P] [US3] FE tests (RED) in `apps/web/tests/catalog/browser/historyDialog.test.tsx` — History action opens dialog, kind-specific lines render (metadata diff rows, status previous→new, rename, move), Vietnamese values intact, empty-history state, ordering

### Implementation for User Story 3

- [X] T030 [US3] `GetFileHistory` use case in `src/AudioMam.Application/Catalog/GetFileHistory/GetFileHistory.cs` (read right; trash-visibility reuse; actor name resolution); `FileHistoryEntryDto` in `CatalogDtos.cs`
- [X] T031 [US3] Retrofit history appends into existing use cases (same transaction, research §2/§11): `RenameFileEntry.cs` (`Renamed` prev/new), `MoveFileEntry.cs` (`Moved` from/to ids **+ folder-name snapshots**, data-model §5), `TrashFileEntry.cs` (`Trashed`), `RestoreFileEntry.cs` (`Restored`), `CreateFileEntry.cs` + `ImportFile.cs` (`Created`), `CopyFileEntry.cs` (`Created` + `copiedFromFileId`) under `src/AudioMam.Application/Catalog/`
- [X] T032 [US3] Endpoint `GET /api/files/{fileId}/history` (OpenAPI merge consolidated into T039) behind `WithMetadataFlag` + Program.cs registration in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge history path + `FileHistoryEntry` schema into `docs/api/audiomam-api.openapi.yaml`
- [X] T033 [US3] FE: `getFileHistory` + `FileHistoryEntry` type in `apps/web/src/lib/apiClient.ts`; `catalogKeys.history(fileId)` query in `apps/web/src/features/catalog/api.ts`; new `apps/web/src/features/catalog/browser/FileHistoryDialog.tsx` (kind-specific i18n lines, newest-first, local-time stamps); "History…" entry in `FileActionsMenu.tsx`; MSW handler
- [X] T034 [US3] i18n en+vi keys (history action, dialog title, per-kind line templates, field names for diffs, empty state) in `apps/web/src/i18n/locales/en.json` + `vi.json`

**Checkpoint**: All three stories functional; every mutation audited

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T035 [P] Permission-matrix rows for the three new endpoints (owner / member-with-right / member-without-right × read/write) in `tests/AudioMam.Tests/Catalog/MediaPermissionMatrixTests.cs`
- [X] T036 [P] Vietnamese round-trip extension in `tests/AudioMam.Tests/Catalog/VietnameseMediaRoundTripTests.cs` — AM fields (title, description, keywords `thời sự`) and history detail values survive save→read→history end-to-end (SC-001)
- [X] T037 [P] Performance sanity per SC-005: AM form read is the browse row + languages/statuses reference queries; history is one indexed list — document the measured local timings in `specs/018-metadata-status-history/quickstart.md` (dedicated timed CI assertion remains low-value at supported scale, consistent with 017 T059)
- [X] T038 [P] `docs/architecture/overview.md` gains the Sprint 11 section (AM form, status workflow + protection, history model, deferred migration note) and the Deferred list updated (S12: move-triggered migration)
- [X] T039 `docs/api/audiomam-api.openapi.yaml` final pass (version 0.6.0; recorded deviation: language/status reference failures use the established 422 `catalog.reference.unknown` rather than dedicated 409 codes; AM validation is 400 `catalog.file.invalid_metadata`): all four new paths + changed DELETE merged, schemas complete, version bumped, stable error codes documented per response
- [~] T040 Validate AM field set + length bounds against the item-12 requirements document — the document was NOT available at implementation time; the open state is recorded in `specs/018-metadata-status-history/research.md` §11 (bounds centralized in `MetadataValues.cs` + OpenAPI). **Resolve before the `Metadata` flag comes off at acceptance.**
- [X] T041 Full regression: backend 427/427 green, frontend 339/339 across 82 files, `tsc -b` clean (Principle III). Note: `eslint` reports 4 pre-existing a11y errors in 017's uncommitted `modes/MosaicGrid.tsx` / `modes/SnippetList.tsx` selection handlers (not 018 files). The quickstart §1–§4 manual walk remains for human acceptance (like 017 T062)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately (T001 → T002; T003/T004 parallel)
- **Foundational (Phase 2)**: needs Phase 1 — BLOCKS all stories (T005 → T006 → T007 → T008 → T009 → T010)
- **US1 (Phase 3)**: needs Phase 2 — delivers the Info panel + metadata history entries
- **US2 (Phase 4)**: needs Phase 2; reuses `AmForm` slot for `StatusSelect` (T018) and the actions menu; independently testable via the endpoint + actions menu even without US1's form
- **US3 (Phase 5)**: needs Phase 2; T031 touches US1/US2 use cases and the 017 operations — schedule after US1/US2 land (as prioritized); the read surface (T030/T032–T034) only needs Phase 2
- **Polish (Phase 6)**: after all desired stories; T040 can run any time after Phase 2 (earlier is cheaper if bounds change)

### Within Each User Story

- RED tests strictly before their implementation tasks (Principle VIII)
- Domain → Application → Endpoint+OpenAPI → FE api → FE components → i18n

### Parallel Opportunities

- T003 ∥ T004; T005 is the only Phase 2 starter (T006 depends on it being red)
- Per story: test tasks are mutually parallel (T011 ∥ T012 ∥ T013; T020 ∥ T021 ∥ T022; T027 ∥ T028 ∥ T029); FE tests run parallel to BE implementation once contracts are red (e.g. T013 ∥ T014–T016)
- After Phase 2, US1 and US2 could run on parallel tracks (distinct use-case folders/components); shared-file touchpoints are `CatalogEndpoints.cs`, `CatalogDtos.cs`, `FileActionsMenu.tsx`, `api.ts`, and the i18n JSONs — coordinate or serialize edits there. US3's T031 must come last among use-case edits.

## Parallel Example: User Story 1

```bash
# Launch all RED tests for US1 together:
Task: "T011 Application tests UpdateFileMetadata (diff/no-op/refs/rights) in UpdateFileMetadataTests.cs"
Task: "T012 Contract tests PATCH metadata + GET languages in MetadataEndpointTests.cs"
Task: "T013 FE tests AM form + keywords input in apps/web/tests/catalog/info/"
# Then implement T014 → T015 → T016, with T017–T018 (FE) in parallel to T016
```

## Implementation Strategy

**MVP first**: Phases 1 + 2 + US1 (AM form) = a complete, demoable, independently tested increment — stop, validate, demo. Then incremental delivery in priority order: US2 (status + protection) → US3 (history surface + retrofits). Each checkpoint leaves main releasable behind the `Metadata` flag; the flag comes off (constitution III) only at sprint acceptance after T039/T041.

## Notes

- History appends are always in the mutating use case's transaction — never a separate call after commit (SC-002's "no change without entry" is the invariant T027 enforces)
- Move-triggered status migration is OUT of scope (deferred to Sprint 12 per clarification); T027 asserts a move leaves status untouched
- T040 is the standing item-12 caveat from the spec — resolve it before the flag comes off
- Commit after each task or logical group; every merge keeps the regression suite green
