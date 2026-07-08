# Implementation Plan: File Operations — Rename, Move, Copy, Link & Trash

**Branch**: `main` (spec directory `017-file-operations`) | **Date**: 2026-07-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/017-file-operations/spec.md`

## Summary

Sprint 10 completes day-to-day file management on the catalog delivered by Sprints 8–9: rename a
file's unique name, move files between folders, copy in two modes (metadata + media / metadata
only), link a file into a second folder (single source of truth, "link resolves root"), and
multi-delete to a recoverable trash — with deletion blocked for linked roots — plus restore from a
Trash node in the folder tree.

Technical approach: one new table (`catalog.file_links`, migration V6) models link appearances;
everything else extends existing aggregates and queries. Single-file operation endpoints
(rename/move/copy/link/trash/restore) follow the established use-case-per-folder pattern with
`IFolderAccessEvaluator` enforcing the clarified rights mapping; the Web client orchestrates
multi-selections client-side and reports per-file outcomes. The browse contract gains a nullable
`linkId` on file rows so link appearances list inside their folder; media copying is one new
`IMediaStore.CopyAsync`. All new endpoints and UI actions sit behind a `FileOps` feature flag.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# /.NET 10
minimal API + Dapper/Npgsql under `src/`. Both unchanged from features 002–016.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, shadcn/ui, lucide-react,
react-i18next; Dapper, Npgsql, Testcontainers. **No new dependency.**

**Storage**: PostgreSQL — one new migration `V6__file_links.sql` (table `catalog.file_links`);
media blobs duplicated on full copy via the existing `FileSystemMediaStore` layout
(`{root}/{first-2-hex}/{fileId}.bin`). Soft-delete columns on `catalog.files` already exist
(`is_deleted`, `deleted_at`) — trash needs no schema change.

**Testing**: Test-first (Principle VIII). Backend: xUnit + FluentAssertions + NSubstitute for
Domain/Application; `CatalogApiFactory` (Testcontainers PostgreSQL) contract tests per endpoint,
extending the permission-matrix pattern to the new rights mapping; BWF/MPEG1L2/PCM samples verify
copy fidelity (Principle II). Front end: Vitest/RTL for selection, dialogs, trash node, link
badges, and outcome reporting against MSW handlers.

**Target Platform**: Evergreen browsers; Linux containers — unchanged.

**Project Type**: Web application monorepo — touches `src/` (API/Application/Domain/
Infrastructure), `apps/web/`, `infrastructure/postgres/migration/`, `tests/`, `docs/api/`.

**Performance Goals**: Single operation visible on the acting surface within 2 s at ~100
files/folder (SC-001); multi-delete of 20 files within 5 s (SC-003) — met with sequential
single-file calls (each a small indexed transaction, well under 250 ms locally).

**Constraints**: Rename edits the unique name only; deletion blocked for linked roots and missing
delete right; links reserve their root's name (auto-replace only when the arriving file is the
link's own root); rights mapping per clarification (write to reorganize, delete to trash/restore);
Trash is a tree pseudo-node, no purge; refresh-on-action freshness; en+vi i18n; Vietnamese-aware
ordering for link rows like files. FR-012's SHOULD (hide unavailable actions) is trivially
satisfied under single-account auth (the sole user is owner ⇒ owner bypass grants all rights);
no effective-rights contract field ships this sprint — server-side 403s remain the enforcement,
and a rights signal is deferred to a multi-user sprint.

**Scale/Scope**: Small tier carried forward (~100 items/folder, ~20 files per multi-operation,
depth ≤ 3, ~10k entries); single-account authentication, permission scenarios exercised
programmatically.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable end-to-end on its own (rename alone is a working increment); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Full copy of BWF and MPEG1L2 samples must preview identically to source (SC-002); Vietnamese names exercised in every operation (SC-006) | PASS |
| III | Feature Flags & Zero Regression | New endpoints and UI actions behind a `FileOps` feature flag (same pattern as Sprint 9's `Media` flag); existing suites must stay green (SC-007) | PASS |
| IV | Non-Destructive Editing | Deletion is soft (trash + restore); media blobs never mutated — copy duplicates, trash retains | PASS |
| V | Performance Budgets | SC-001 (2 s) and SC-003 (5 s / 20 files) acceptance-tested at supported scale | PASS |
| VI | Repository Architecture & API-First | New/changed endpoints contracted in `contracts/file-operations.openapi.yaml` and merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; V6 migration under `infrastructure/postgres/migration/` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD | PASS |
| VIII | Test-First | Contract, application, domain, and component tests written red before implementation, per story | PASS |

**Back-end (constitution-csharp-backend.md)**: link and trash logic live in Domain
(`FileEntry.Rename/MoveTo/Restore`, new `FileLink` entity) and Application use cases; endpoints
stay thin; new port methods (`IFileLinkRepository`, `IMediaStore.CopyAsync`,
`IFileEntryRepository` extensions) keep persistence ignorance; cross-table name-reservation checks
run inside the use-case transaction. **Front-end (constitution-frontend.md + §XV)**: extends the
existing `features/catalog` slice; server state stays in TanStack Query (mutations invalidate the
same `catalogKeys.contents(...)` cache the tree and browser share); selection is a small Zustand
store; dialogs/menus compose shadcn/ui; minimal, content-first surfaces. **No violations.**

**Result**: No violations pre- or post-design. Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/017-file-operations/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── file-operations.openapi.yaml   # New/changed paths + schemas (merged into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
infrastructure/postgres/migration/
└── **V6__file_links.sql**              # catalog.file_links (unique (file_id, folder_id))

docs/api/audiomam-api.openapi.yaml      # + file-operation paths, TrashEntry/link schemas,
                                        #   FileEntry.linkId, error codes

src/AudioMam.Domain/Catalog/
├── FileEntry.cs                        # + Rename(FileName), MoveTo(FolderId), Restore(),
│                                       #   CopyTo(...) factory (initial status, new owner)
├── **FileLink.cs**                     # NEW entity: appearance of a root file in a folder
└── Ports/
    ├── IFileEntryRepository.cs         # + UpdateAsync, SoftDeleteAsync, RestoreAsync,
    │                                   #   ListTrashedAsync
    ├── **IFileLinkRepository.cs**      # NEW: Add/Remove/Get, ListByFolder, ListByFile,
    │                                   #   ExistsShownNameAsync
    └── IMediaStore.cs                  # + CopyAsync(source, target)

src/AudioMam.Application/Catalog/
├── **RenameFileEntry/RenameFileEntry.cs**   # write on folder; name-reservation check
├── **MoveFileEntry/MoveFileEntry.cs**       # write src+dest; auto-replace own link
├── **CopyFileEntry/CopyFileEntry.cs**       # read src + write dest; full/metadataOnly;
│                                            #   name derivation "name (2)"
├── **CreateFileLink/CreateFileLink.cs**     # read src + write dest; collision refused
├── **RemoveFileLink/RemoveFileLink.cs**     # write on link's folder
├── **TrashFileEntry/TrashFileEntry.cs**     # delete right; blocked while links exist
├── **RestoreFileEntry/RestoreFileEntry.cs** # delete right; folder-live + name checks
├── **ListTrash/ListTrash.cs**               # trashed entries the actor may see
├── DeleteFolder/DeleteFolder.cs             # + blocked when subtree roots are linked
│                                            #   outside the subtree; delete inside links
├── BrowseFolder/BrowseFolder.cs             # + link rows merged into files listing
├── CatalogDtos.cs                           # FileDto + linkId; **TrashEntryDto**
└── CatalogErrors.cs                         # + FileLinkedException, LinkNotFoundException,
                                             #   RestoreFolderDeletedException, ...

src/AudioMam.Infrastructure/
├── Persistence/FileEntryRepository.cs       # new methods (update/trash/restore/trash query)
├── Persistence/**FileLinkRepository.cs**    # NEW Dapper adapter
├── Persistence/FolderContentReader.cs       # files ∪ links, ORDER BY displayed name
│                                            #   COLLATE catalog.vietnamese
├── Persistence/FolderRepository.cs          # cascade also hard-deletes links in subtree
├── Media/FileSystemMediaStore.cs            # + CopyAsync (File.Copy of blob)
└── DependencyInjection.cs                   # register new use cases/adapters

src/AudioMam.Api/
├── Endpoints/CatalogEndpoints.cs            # + PATCH /api/files/{id}; POST move/copy/restore;
│                                            #   POST/DELETE links; DELETE /api/files/{id};
│                                            #   GET /api/trash — all behind FileOps flag
└── appsettings.json                         # Features:FileOps

apps/web/src/features/catalog/
├── browser/
│   ├── BrowserPanel.tsx                     # trash view mode; action wiring
│   ├── **selectionStore.ts**                # NEW multi-select (Set<fileId>, anchor)
│   ├── **FileActionsMenu.tsx**              # NEW context/toolbar actions per rights+flag
│   ├── **RenameFileDialog.tsx**             # NEW
│   ├── **DestinationPickerDialog.tsx**      # NEW folder picker (move/copy/link; mode switch)
│   ├── **OutcomeReportDialog.tsx**          # NEW per-file outcome report (multi-ops)
│   ├── **TrashView.tsx**                    # NEW trash listing + restore
│   └── modes/*.tsx                          # selection visuals; link badge on rows
├── **LinkBadge.tsx**                        # NEW visual link marker (shared modes+tree)
├── FolderTreeDockPanel.tsx                  # + Trash system node (bottom)
└── api.ts                                   # mutations + catalogKeys.trash()

apps/web/src/lib/apiClient.ts                # renameFile/moveFile/copyFile/createLink/
                                             #   removeLink/trashFile/restoreFile/listTrash;
                                             #   FileEntry.linkId; TrashEntry
apps/web/src/lib/errors.ts                   # new stable codes → i18n keys
apps/web/src/i18n/locales/{en,vi}.json       # actions, dialogs, trash, outcomes, errors

tests/AudioMam.Tests/
├── Domain/Catalog/**FileEntryOperationsTests.cs**     # rename/move/restore/copy factory
├── Application/Catalog/**FileOperationHandlersTests.cs**
├── Catalog/**FileOperationsEndpointTests.cs**         # contract: happy paths + error codes
├── Catalog/**FileLinkRulesTests.cs**                  # reservation, auto-replace, blocked
│                                                      #   delete, folder-delete constraint
├── Catalog/**TrashRestoreTests.cs**                   # trash list rights, restore rules
├── Catalog/**CopyFidelityTests.cs**                   # BWF/MP2/PCM byte-identical stream
└── Catalog/MediaPermissionMatrixTests.cs              # + rights mapping rows for new ops

apps/web/tests/catalog/browser/
├── **selection.test.tsx**                   # multi-select semantics
├── **fileActions.test.tsx**                 # rename/move/copy/link dialogs + outcomes
├── **trash.test.tsx**                       # trash node, listing, restore
└── (existing suites)                        # guards: modes/import/preview unchanged
```

**Structure Decision**: Links are a separate appearance table (`catalog.file_links`) rather than
duplicated file rows — the root file stays the single source of truth, so "link resolves root" and
metadata freshness hold by construction. Operation endpoints are single-file; the Web client
orchestrates multi-selections and aggregates the per-file outcome report (each file's outcome is
independent — no cross-file transaction exists to justify a batch contract). The browse response
carries links as file rows with a `linkId`, so all three display modes and the 016 tree leaves
render them with one shared shape.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
