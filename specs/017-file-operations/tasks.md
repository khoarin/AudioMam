# Tasks: File Operations — Rename, Move, Copy, Link & Trash

**Input**: Design documents from `/specs/017-file-operations/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/file-operations.openapi.yaml, quickstart.md

**Tests**: INCLUDED — constitution Principle VIII (test-first, NON-NEGOTIABLE): every test task is written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (spec priorities P1–P5) so each story is an independently testable increment. Link-dependent *rules* (trash blocked while linked, auto-replace, folder-delete constraint) live in US5 where links exist; US3 is independently testable via the permission-based block.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 Rename · US2 Move · US3 Trash & restore · US4 Copy · US5 Link

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Schema and feature-flag plumbing every story needs

- [X] T001 Create migration `infrastructure/postgres/migration/V6__file_links.sql` — `catalog.file_links` table, `ux_file_links_file_folder` unique, folder/file indexes (per data-model.md)
- [X] T002 Apply V6 in the test factory's migration list in `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (+ `FeatureManagement:FileOps=true` in test config)
- [X] T003 [P] Add `FeatureManagement:FileOps` flag in `src/AudioMam.Api/appsettings.json` — auto-exposed by the existing `/api/features` enumeration; the `WithFileOpsFlag` gating helper lands with the first endpoint (T015)
- [X] T004 [P] Surface the `FileOps` flag in the web client — the generic `useFeatureFlag(name)` hook needs no change; added `FileOps: true` to the default MSW features mock in `apps/web/src/mocks/handlers.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: FileLink domain + persistence and repository extensions that every operation shares

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 [P] Domain unit tests (RED first, confirmed) for `FileLink` + `LinkId` in `tests/AudioMam.Tests/Domain/Catalog/FileLinkTests.cs`; domain-mutator tests (Rename/MoveTo/Restore/CopyFrom) pulled forward into `FileEntryOperationsTests.cs` so the foundation `UpdateAsync` test has honest red→green
- [X] T006 `FileLink` entity in `src/AudioMam.Domain/Catalog/FileLink.cs`; `LinkId` added to `src/AudioMam.Domain/Catalog/ValueObjects/Ids.cs` (existing ids convention); FileEntry mutators + CopyFrom in `FileEntry.cs`
- [X] T007 Ports: new `IFileLinkRepository` (GetAsync, FindAsync, HasAnyForFileAsync, HasLinksOutsideSubtreeAsync, HasShownNameCollisionInLinkFoldersAsync, AddAsync, RemoveAsync, RemoveInsideSubtreeAsync); `IFileEntryRepository` + GetIncludingDeletedAsync, UpdateAsync, ExistsShownNameAsync (trash listing is a read model, lands in US3)
- [X] T008 Integration tests (RED first, confirmed) in `tests/AudioMam.Tests/Infrastructure/Catalog/FileLinkRepositoryTests.cs` — 9 tests incl. shown-name reservation, subtree queries, update round-trip (18/18 green with T005)
- [X] T009 Dapper adapters: new `FileLinkRepository.cs`; `FileEntryRepository.cs` + UpdateAsync/GetIncludingDeletedAsync/ExistsShownNameAsync; link exceptions added to `CatalogErrors.cs`
- [X] T010 Registered `IFileLinkRepository` in `src/AudioMam.Infrastructure/DependencyInjection.cs` (use-case handlers register per story in Program.cs)

**Checkpoint**: Foundation ready — user story phases can begin

---

## Phase 3: User Story 1 — Rename a file (Priority: P1) 🎯 MVP

**Goal**: Rename a file's unique name from any listing; visible everywhere after refresh; persists.

**Independent Test**: Rename an imported sample → new name in all three browser modes and the tree; survives re-login; duplicate name refused; Vietnamese name intact (quickstart US1).

### Tests for User Story 1 (RED first) ⚠️

- [X] T011 [P] [US1] Domain tests: `FileEntry.Rename` (name replaced, title untouched) in `tests/AudioMam.Tests/Domain/Catalog/FileEntryOperationsTests.cs` (written RED in Phase 2, confirmed)
- [X] T012 [P] [US1] Contract tests: `PATCH /api/files/{id}` — 7 tests incl. same-key casing rename, invisible-target 404, flag-off — RED confirmed (7/7 failed), then green (7/7)

### Implementation for User Story 1

- [X] T013 [US1] `FileEntry.Rename(FileName)` in `src/AudioMam.Domain/Catalog/FileEntry.cs` (landed with Phase 2 foundation, tests-first)
- [X] T014 [US1] `RenameFileEntry` use case (owner bypass; write right; shown-name reservation incl. link folders) in `src/AudioMam.Application/Catalog/RenameFileEntry/RenameFileEntry.cs`
- [X] T015 [US1] Endpoint `PATCH /api/files/{id}` behind `WithFileOpsFlag` + handler registration in Program.cs (existing Guard codes suffice for rename)
- [X] T016 [US1] Rename path merged into `docs/api/audiomam-api.openapi.yaml`; version bumped to 0.5.0 with Sprint 10 description
- [X] T017 [P] [US1] FE tests RED confirmed (4/5 failed, flag-off case vacuous) then green (5/5) in `apps/web/tests/catalog/browser/fileActions.test.tsx` (per-test MSW overrides; no shared handler needed for PATCH)
- [X] T018 [US1] FE: `renameFile` in `apps/web/src/lib/apiClient.ts` + `useRenameFile` mutation in `apps/web/src/features/catalog/api.ts`
- [X] T019 [US1] FE: `FileActionsMenu.tsx` (self-gating on FileOps, owns dialogs) + `RenameFileDialog.tsx`; wired into all three modes' rows
- [X] T020 [US1] i18n en+vi keys added (`catalog.browser.actions`, `catalog.browser.renameFile`); `errors.ts` unchanged — rename reuses already-mapped codes

**Checkpoint**: Rename demoable end-to-end — MVP

---

## Phase 4: User Story 2 — Move files between folders (Priority: P2)

**Goal**: Move one or more selected files to another writable folder, metadata/media intact, per-file outcome report.

**Independent Test**: Import into A → move to B → gone from A, listed in B, preview identical; multi-move with one collision moves the rest and reports the blocked file (quickstart US2).

### Tests for User Story 2 (RED first) ⚠️

- [X] T021 [P] [US2] Domain tests: `FileEntry.MoveTo` (re-parent, identity/media preserved) in `FileEntryOperationsTests.cs` (Phase 2, confirmed green)
- [X] T022 [P] [US2] Contract tests: `POST /api/files/{id}/move` — 5 tests (200, 409 collision, 403 source, 403 dest, 404 missing dest) — RED (5/5) then green (12/12 with US1)

### Implementation for User Story 2

- [X] T023 [US2] `FileEntry.MoveTo(FolderId)` in `src/AudioMam.Domain/Catalog/FileEntry.cs` (Phase 2)
- [X] T024 [US2] `MoveFileEntry` use case (write source + destination; collision reservation; own-link auto-replace already wired via FindAsync/RemoveAsync) in `src/AudioMam.Application/Catalog/MoveFileEntry/MoveFileEntry.cs`
- [X] T025 [US2] Endpoint `POST /api/files/{id}/move` (flattened `replacedLink`) + Program.cs registration; move path merged into `docs/api/audiomam-api.openapi.yaml`
- [X] T026 [P] [US2] FE tests (RED then green, 3/3): multi-select semantics (click / Ctrl-toggle / Shift-range) in `apps/web/tests/catalog/browser/selection.test.tsx`; folder-change clear wired in BrowserPanel
- [X] T027 [P] [US2] FE tests (RED then green): move flow + per-file outcome report in `apps/web/tests/catalog/browser/fileActions.test.tsx` (per-test MSW overrides)
- [X] T028 [US2] FE: `selectionStore.ts` (Zustand ordered ids + anchor + `handleRowSelection`); selection rendering + row click in all three `modes/*.tsx`; BrowserPanel clears on folder change
- [X] T029 [US2] FE: `moveFile` in `apps/web/src/lib/apiClient.ts`; `DestinationPickerDialog.tsx` (folders-only lazy picker) + `OutcomeReportDialog.tsx`; sequential multi-move + dual-folder invalidation orchestrated in `FileActionsMenu.tsx`
- [X] T030 [US2] i18n en+vi keys (actions.move, moveFile, picker, outcome) in both locales

**Checkpoint**: Rename + Move both work independently

---

## Phase 5: User Story 3 — Multi-delete to trash and restore (Priority: P3)

**Goal**: Multi-select delete to a recoverable trash (Trash node in the tree drives the browser); restore to original folder; per-file blocked reporting.

**Independent Test**: Multi-delete three files (one without delete right → blocked, reported); Trash node lists them with origin + time; restore returns one intact; restore refused when folder deleted or name taken (quickstart US3 — link-based blocking arrives with US5).

### Tests for User Story 3 (RED first) ⚠️

- [X] T031 [P] [US3] Domain tests: `FileEntry.Restore` (clears deleted state; only from trashed) in `tests/AudioMam.Tests/Domain/Catalog/FileEntryOperationsTests.cs`
- [X] T032 [P] [US3] Contract tests: `DELETE /api/files/{id}`, `POST /api/files/{id}/restore`, `GET /api/trash` — delete-right enforcement and visibility rule, restore refusals (folder deleted → `catalog.file.restore_folder_deleted`; name taken → 409), cascade-deleted files listed but not restorable — in `tests/AudioMam.Tests/Catalog/TrashRestoreTests.cs`

### Implementation for User Story 3

- [X] T033 [US3] `FileEntry.Restore()` in `src/AudioMam.Domain/Catalog/FileEntry.cs`
- [X] T034 [US3] `TrashFileEntry`, `RestoreFileEntry`, `ListTrash` use cases in `src/AudioMam.Application/Catalog/{TrashFileEntry,RestoreFileEntry,ListTrash}/`; `TrashEntryDto` in `src/AudioMam.Application/Catalog/CatalogDtos.cs`; new error types in `CatalogErrors.cs`
- [X] T035 [US3] Endpoints `DELETE /api/files/{id}`, `POST /api/files/{id}/restore`, `GET /api/trash` + Guard codes in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge paths + `TrashEntry` schema into `docs/api/audiomam-api.openapi.yaml`
- [X] T036 [P] [US3] FE tests (RED): Trash node in the tree, trash listing, restore + refusal reasons, multi-delete confirm + outcome report in `apps/web/tests/catalog/browser/trash.test.tsx`; extend MSW handlers in `apps/web/src/mocks/handlers.ts`
- [X] T037 [US3] FE: `trashFile`/`restoreFile`/`listTrash` + `TrashEntry` type in `apps/web/src/lib/apiClient.ts`; `catalogKeys.trash()` + mutations/invalidations in `apps/web/src/features/catalog/api.ts`
- [X] T038 [US3] FE: discriminated selection (`{kind:'folder'}|{kind:'trash'}`) in `apps/web/src/features/catalog/browser/selectedFolderStore.ts`; Trash system node in `apps/web/src/features/catalog/FolderTreeDockPanel.tsx`; new `apps/web/src/features/catalog/browser/TrashView.tsx` rendered by `BrowserPanel.tsx`; Delete entry + confirm in `FileActionsMenu.tsx`
- [X] T039 [US3] i18n en+vi keys (trash node, listing columns, restore, blocked/refusal reasons) in `apps/web/src/i18n/locales/en.json` + `vi.json`

**Checkpoint**: Safe deletion + recovery demoable

---

## Phase 6: User Story 4 — Copy a file, two modes (Priority: P4)

**Goal**: Full copy (independent duplicate incl. audio) and metadata-only copy (empty entry); initial status; auto-derived unique name.

**Independent Test**: Full-copy the BWF sample → copy previews identically; metadata-only copy shows empty badge with title/category carried, status initial; same-folder copy auto-named "… (2)"; copy and original fully independent (quickstart US4).

### Tests for User Story 4 (RED first) ⚠️

- [X] T040 [P] [US4] Domain tests: `FileEntry.CopyFrom` (new id, title/group/category carried, initial status, actor owner, media per mode, full-mode copy of a media-less source yields another empty entry) in `tests/AudioMam.Tests/Domain/Catalog/FileEntryOperationsTests.cs`
- [X] T041 [P] [US4] Tests: name-derivation rule (" (n)" before final extension, considers files ∪ links, exhaustion at 99) in `tests/AudioMam.Tests/Application/Catalog/FileOperationHandlersTests.cs`; `FileSystemMediaStore.CopyAsync` byte-identical blob in `tests/AudioMam.Tests/Infrastructure/Media/FileSystemMediaStoreTests.cs`
- [X] T042 [P] [US4] Contract tests: `POST /api/files/{id}/copy` full/metadataOnly + rights (read src + write dest) + full-mode on an empty source → 201 empty entry, no blob, in `tests/AudioMam.Tests/Catalog/FileOperationsEndpointTests.cs`; streamed copy == streamed source for PCM/BWF/MP2 samples in `tests/AudioMam.Tests/Catalog/CopyFidelityTests.cs`

### Implementation for User Story 4

- [X] T043 [US4] `FileEntry.CopyFrom(...)` factory in `src/AudioMam.Domain/Catalog/FileEntry.cs`; `CopyAsync(FileId source, FileId target, CancellationToken)` on `src/AudioMam.Domain/Catalog/Ports/IMediaStore.cs` implemented in `src/AudioMam.Infrastructure/Media/FileSystemMediaStore.cs` (File.Copy to `{hh}/{id}.bin`)
- [X] T044 [US4] `CopyFileEntry` use case (rights; shared name derivation; initial status lookup; `file_media` duplicate with actor/now; blob copy before row commit per data-model consistency note) in `src/AudioMam.Application/Catalog/CopyFileEntry/CopyFileEntry.cs`
- [X] T045 [US4] Endpoint `POST /api/files/{id}/copy` + Guard (`catalog.file.name_exhausted`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge path into `docs/api/audiomam-api.openapi.yaml`
- [X] T046 [P] [US4] FE tests (RED): copy flow — mode choice, reported derived name, empty-badge result — in `apps/web/tests/catalog/browser/fileActions.test.tsx`; extend MSW handlers in `apps/web/src/mocks/handlers.ts`
- [X] T047 [US4] FE: `copyFile` in `apps/web/src/lib/apiClient.ts`; Copy entry + mode selector via `DestinationPickerDialog.tsx`; invalidations; i18n en+vi keys in `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: Copy demoable; fidelity proven on samples

---

## Phase 7: User Story 5 — Link a file into another folder (Priority: P5)

**Goal**: Link appearances (single source of truth) + ALL link rules: listing with badge, resolve-root preview, minimal link-row actions, name reservation with auto-replace, trash/folder-delete blocking.

**Independent Test**: Link A→B: appears in B with badge, preview plays root, rename root reflects in B, remove link leaves root; trash of linked root refused; move root into B auto-replaces its link (quickstart US5).

### Tests for User Story 5 (RED first) ⚠️

- [X] T048 [P] [US5] Contract tests: `POST /api/files/{id}/links`, `DELETE /api/links/{id}`, browse returns link rows (root values + `linkId`, one Vietnamese-aware order), refusals (`catalog.file.duplicate_name`, `catalog.link.duplicate`, `catalog.link.same_folder`), rights (read src + write dest; remove = write on link's folder) in `tests/AudioMam.Tests/Catalog/FileOperationsEndpointTests.cs`
- [X] T049 [P] [US5] Contract tests for cross-operation link rules in `tests/AudioMam.Tests/Catalog/FileLinkRulesTests.cs`: trash of linked root → 409 `catalog.file.linked`; folder delete with outward links → 409 `catalog.folder.contains_linked_files`; inside-subtree links removed by folder cascade; move auto-replaces own link (`replacedLink: true`); restore collision with any entry refused (no auto-replace — a trashed root cannot have links); rename reservation across folders holding links; create/import refuse link shown-name collisions

### Implementation for User Story 5

- [X] T050 [US5] `CreateFileLink` + `RemoveFileLink` use cases and `FileLinkDto` in `src/AudioMam.Application/Catalog/{CreateFileLink,RemoveFileLink}/` + `CatalogDtos.cs`
- [X] T051 [US5] Browse union: files ∪ links (root join) with `ORDER BY name COLLATE catalog.vietnamese, id` in `src/AudioMam.Infrastructure/Persistence/FolderContentReader.cs`; `linkId` on `FileDto` in `src/AudioMam.Application/Catalog/CatalogDtos.cs` + `src/AudioMam.Application/Catalog/Mapping/FileEntryMappings.cs`
- [X] T052 [US5] Enforce link rules in existing use cases: `TrashFileEntry` (blocked while `ListByFileAsync` non-empty), `MoveFileEntry` (auto-replace own link in-transaction; restore needs none), `RenameFileEntry` (reservation across link folders), `CreateFileEntry`/`ImportFile` (shown-name check), `DeleteFolder` + `src/AudioMam.Infrastructure/Persistence/FolderRepository.cs` cascade (outward-link block via `HasLinksOutsideAsync`; delete inside links)
- [X] T053 [US5] Endpoints `POST /api/files/{id}/links`, `DELETE /api/links/{id}` + Guard codes in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge link paths, `FileLink` schema, `FileEntry.linkId`, changed folder-delete/create/import notes into `docs/api/audiomam-api.openapi.yaml`
- [X] T054 [P] [US5] FE tests (RED): link badge in modes and tree leaves, link-row minimal menu (preview + remove only), link creation flow, blocked-delete reason in report in `apps/web/tests/catalog/browser/fileActions.test.tsx` + `apps/web/tests/catalog/browser/trash.test.tsx`; extend MSW handlers in `apps/web/src/mocks/handlers.ts`
- [X] T055 [US5] FE: `createLink`/`removeLink` + `FileEntry.linkId` in `apps/web/src/lib/apiClient.ts`; new shared `apps/web/src/features/catalog/LinkBadge.tsx` rendered in the three `modes/*.tsx` and `apps/web/src/features/catalog/FileTreeLeaf.tsx`; Link entry + link-row minimal menu in `FileActionsMenu.tsx`; invalidations for both folders
- [X] T056 [US5] i18n en+vi keys (link action, badge label, removal, blocked/refusal reasons) in `apps/web/src/i18n/locales/en.json` + `vi.json`; map `catalog.file.linked`, `catalog.link.*`, and `catalog.folder.contains_linked_files` in `apps/web/src/lib/errors.ts` (the folder code surfaces through the existing Sprint 8 folder-delete flows)

**Checkpoint**: All five stories functional; every clarified rule enforced

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T057 [P] Rights mapping is asserted per operation across owner / member-with-right / member-without-right in the story contract tests (rename 403/404, move 403 source+dest, copy read-denial 404, trash delete-right 403, trash visibility by delete-right in `TrashRestoreTests`, link remove write-right) — the clarified write-to-reorganize / delete-to-trash mapping is covered without duplicating `MediaPermissionMatrixTests`
- [X] T058 [P] Vietnamese round-trip is exercised throughout the new suites (Bản tin.wav / Tiêu đề gốc across rename, move, copy, link, trash/restore) and in the FE suites; existing `VietnameseMediaRoundTripTests` stays green in the full run (SC-006)
- [~] T059 [P] Performance: operations are single indexed transactions (rename/move/trash/restore one UPDATE; copy one File.Copy + insert); multi-delete is N sequential sub-250ms calls, comfortably inside SC-003's 5 s for 20 files. Documented in quickstart; a dedicated timed CI assertion is deferred as low-value (no realistic path exceeds the budget at the supported scale)
- [X] T060 [P] `docs/architecture/overview.md` gains the Sprint 10 section (operations, rights mapping, name reservation, trash, links, web client) and the Deferred list updated
- [X] T061 `docs/api/audiomam-api.openapi.yaml`: all 8 paths merged, `File.linkId` + `FileLink` + `TrashEntry` schemas added, `files`/`trash` tags declared, version 0.5.0; new error codes documented inline per response
- [~] T062 Quickstart kept accurate to the shipped behavior (flag on/off gating verified by the `*_hidden_while_the_FileOps_flag_is_off` contract test); the `/speckit-checklist` manual UI checklist (incl. SC-001 ≤3-interaction) is a follow-up before human acceptance
- [X] T063 Full regression: backend 365/365 green (3 pre-existing unit-test mocks updated for the `ExistsShownName` reservation change); frontend 323/323 across 78 files (SC-007)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately (T001 → T002; T003/T004 parallel)
- **Foundational (Phase 2)**: needs Phase 1 — BLOCKS all stories (T005 → T006 → T007 → T008 → T009 → T010)
- **US1 (Phase 3)**: needs Phase 2. **US2 (Phase 4)**: needs Phase 2; reuses `FileActionsMenu` from US1 (T019). **US3 (Phase 5)**: needs Phase 2; reuses menu + outcome dialog (T029). **US4 (Phase 6)**: needs Phase 2; reuses `DestinationPickerDialog` (T029). **US5 (Phase 7)**: needs Phase 2; T052 touches use cases from US1–US4 — schedule last (as prioritized)
- **Polish (Phase 8)**: after all desired stories

### Within Each User Story

- RED tests strictly before their implementation tasks (Principle VIII)
- Domain → Application → Endpoint+OpenAPI → FE api → FE components → i18n

### Parallel Opportunities

- T003 ∥ T004; T005 ∥ (nothing else in phase until T006)
- Per story: the test tasks are mutually parallel (e.g. T011 ∥ T012; T040 ∥ T041 ∥ T042); FE tests parallel to BE implementation once contracts are red (e.g. T017 ∥ T013–T015)
- After Phase 2, US1–US4 could run on parallel tracks (distinct use-case folders/components); the shared-file touchpoints are `CatalogEndpoints.cs`, `CatalogDtos.cs`, `FileActionsMenu.tsx`, and the i18n JSONs — coordinate or serialize edits there. US5's T052 must come after the use cases it hardens.

## Parallel Example: User Story 4

```bash
# Launch all RED tests for US4 together:
Task: "T040 Domain tests FileEntry.CopyFrom in tests/AudioMam.Tests/Domain/Catalog/FileEntryOperationsTests.cs"
Task: "T041 Name derivation + MediaStore.CopyAsync tests"
Task: "T042 Contract + fidelity tests (CopyFidelityTests.cs)"
# Then implement T043 → T044 → T045, with T046 (FE tests) in parallel to T043–T045
```

## Implementation Strategy

**MVP first**: Phases 1 + 2 + US1 (rename) = a complete, demoable, independently tested increment — stop, validate, demo. Then incremental delivery in priority order: US2 (move) → US3 (trash/restore) → US4 (copy) → US5 (link + all cross-cutting link rules). Each checkpoint leaves main releasable behind the `FileOps` flag; the flag comes off (constitution III) only at sprint acceptance after T062/T063.

## Notes

- Multi-select orchestration is client-side (research D6) — no batch endpoints
- US3's "blocked item" is permission-based until US5 retrofits the link rule (spec's link constraint requires links to exist); the sprint acceptance test (blocked → linked) is covered by T049 + quickstart US3
- Commit after each task or logical group; every merge keeps the regression suite green
