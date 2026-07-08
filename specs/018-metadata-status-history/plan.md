# Implementation Plan: AM Form Metadata, File Status & History

**Branch**: `main` (spec directory `018-metadata-status-history`) | **Date**: 2026-07-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/018-metadata-status-history/spec.md`

## Summary

Sprint 11 makes the catalog record fully descriptive and auditable on top of the 014–017 stack:
the Info panel is filled with the **AM form** (title/group/category become editable; new fields
description, author, editor, keywords-as-tags, source, language pick-list, air date-time),
files get **manual, free-form status changes** with a protected status (OnAir) that blocks
trashing, and every change lands in an **append-only per-file history** (actor, time, per-field
previous/new values) viewable from a file-actions History dialog. Move-triggered status
migration is explicitly deferred to Sprint 12.

Technical approach: one migration (`V7`) adds the AM columns + `catalog.file_keywords`,
`catalog.languages` (seeded vi/en), `catalog.file_history` (JSONB detail), and
`statuses.is_protected`. Two new use cases (`UpdateFileMetadata`, `ChangeFileStatus`) plus a
`GetFileHistory` read; history entries are appended **inside each mutating use case's
transaction** via a new `IFileHistoryRepository` port — the 017 operations (rename, move, trash,
restore, create/import/copy) are extended to record their own kinds. The Web client fills the
registered `info` placeholder with an `InfoDockPanel` (RHF + Zod form) and adds a
`FileHistoryDialog` to 017's actions menu. Everything sits behind a new `Metadata` feature flag.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# /.NET 10
minimal API + Dapper/Npgsql under `src/`. Both unchanged from features 002–017.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, React Hook Form + Zod,
shadcn/ui, lucide-react, react-i18next; Dapper, Npgsql, Testcontainers. **No new dependency.**

**Storage**: PostgreSQL — one new migration `V7__file_metadata_history.sql` (AM columns on
`catalog.files`, `catalog.file_keywords`, `catalog.languages` seeded vi/en,
`catalog.file_history` with JSONB `detail`, `catalog.statuses.is_protected`). History survives
trash (soft delete); hard folder-cascade purges cascade it.

**Testing**: Test-first (Principle VIII). Backend: xUnit + FluentAssertions + NSubstitute for
Domain/Application (metadata diffing, status rules, history kinds); `CatalogApiFactory`
(Testcontainers PostgreSQL) contract tests per endpoint plus a history-recording matrix over the
017 operations; permission-matrix rows for the new endpoints; Vietnamese round-trip through form
and history detail. Front end: Vitest/RTL for the AM form, keyword tag input, status action,
history dialog against MSW handlers.

**Target Platform**: Evergreen browsers; Linux containers — unchanged.

**Project Type**: Web application monorepo — touches `src/` (API/Application/Domain/
Infrastructure), `apps/web/`, `infrastructure/postgres/migration/`, `tests/`, `docs/api/`.

**Performance Goals**: AM form and History dialog populated within 2 s at supported scale
(SC-005) — single-row + single-indexed-list reads, well under budget locally.

**Constraints**: Whole-form save with server-side diff (one history entry per effective save;
identical save = no-op); last-write-wins concurrency, both saves audited — no optimistic-lock
token; free-form status transitions over the fixed seeded set; protected status blocks trash
only (not transitions); history append-only and atomic with its change (same transaction);
name stays with 017 Rename; link rows resolve the root record; trashed files immutable;
refresh-on-action freshness; en+vi i18n; air date-time stored UTC, rendered local. Field length
bounds are plan defaults (data-model §1) — validate against the item-12 requirements document
(spec Assumption) at review.

**Scale/Scope**: Small tier carried forward (~100 items/folder, ~10k entries, tens of history
events per file — no paging); single-account authentication, rights scenarios exercised
programmatically.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Three prioritized stories, each demoable end-to-end alone (AM form alone is a working increment); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Scenarios run on imported BWF/MPEG1L2 samples; technical fields shown read-only must match the import; Vietnamese values exercised in form and history | PASS |
| III | Feature Flags & Zero Regression | New endpoints, Info panel form, and History action behind a `Metadata` flag (same pattern as `Media`/`FileOps`); existing suites stay green | PASS |
| IV | Non-Destructive Editing | History is append-only; metadata edits never touch media; trash remains soft and now additionally guarded for protected statuses | PASS |
| V | Performance Budgets | SC-005 (2 s form/history) acceptance-tested at supported scale | PASS |
| VI | Repository Architecture & API-First | New/changed endpoints contracted in `contracts/metadata-status-history.openapi.yaml`, merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; V7 under `infrastructure/postgres/migration/` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD | PASS |
| VIII | Test-First | Contract, application, domain, and component tests written red before implementation, per story | PASS |

**Back-end (constitution-csharp-backend.md)**: mutation semantics live in the aggregate
(`FileEntry.UpdateMetadata/ChangeStatus`, keyword VO uniqueness) with reference validation in use
cases against reader ports (014 contract); history is a domain entity behind
`IFileHistoryRepository`, appended explicitly in each use case's transaction — no hidden
pipeline, endpoints stay thin, persistence ignorance intact. **Front-end
(constitution-frontend.md + §XV)**: fills the existing `info` placeholder via `dockPanels.tsx`;
server state in TanStack Query (form reads/mutations invalidate the shared
`catalogKeys.contents(...)` plus new `file`/`history` keys); form via RHF + Zod; composes
shadcn/ui; minimal, content-first surfaces. **No violations.**

**Result**: No violations pre- or post-design. Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/018-metadata-status-history/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── metadata-status-history.openapi.yaml   # New/changed paths + schemas (merged into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
infrastructure/postgres/migration/
└── **V7__file_metadata_history.sql**   # AM columns, file_keywords, languages, file_history,
                                        #   statuses.is_protected (data-model §8)

docs/api/audiomam-api.openapi.yaml      # + metadata/status/history/languages paths,
                                        #   FileEntry AM fields, Status.isProtected,
                                        #   file_status_protected error

src/AudioMam.Domain/Catalog/
├── FileEntry.cs                        # + AM fields, UpdateMetadata(...), ChangeStatus(...)
├── **Language.cs**                     # NEW reference value (vi/en seed)
├── **FileHistoryEntry.cs**             # NEW append-only entity + FileHistoryKind
├── ValueObjects/
│   ├── Ids.cs                          # + LanguageId
│   └── **MetadataValues.cs**           # NEW: MetadataText, Keyword, AirTime
└── Ports/
    ├── **IFileHistoryRepository.cs**   # NEW: AppendAsync, ListByFileAsync (newest first)
    ├── **ILanguageReader.cs**          # NEW: ListAsync, ExistsAsync
    ├── IStatusReader.cs                # + IsProtected exposure
    └── IFileEntryRepository.cs         # + UpdateMetadataAsync (fields + keyword set, atomic)

src/AudioMam.Application/Catalog/
├── **UpdateFileMetadata/UpdateFileMetadata.cs**  # write right; validates refs; server-side
│                                                 #   diff; one metadata_edited entry; no-op safe
├── **ChangeFileStatus/ChangeFileStatus.cs**      # write right; free-form; no-op safe;
│                                                 #   status_changed entry
├── **GetFileHistory/GetFileHistory.cs**          # read right (trash visibility rule reused)
├── **GetLanguages/GetLanguages.cs**              # pick-list read
├── RenameFileEntry/RenameFileEntry.cs            # + renamed history entry
├── MoveFileEntry/MoveFileEntry.cs                # + moved history entry (status untouched)
├── TrashFileEntry/TrashFileEntry.cs              # + protected-status guard; trashed entry
├── RestoreFileEntry/RestoreFileEntry.cs          # + restored entry
├── CreateFileEntry / ImportFile / CopyFileEntry  # + created entry (copy: copiedFromFileId)
├── CatalogDtos.cs                                # FileDto + AM fields; **FileHistoryEntryDto**;
│                                                 #   **LanguageDto**; StatusDto + isProtected
└── CatalogErrors.cs                              # + StatusProtectedException,
                                                  #   LanguageNotFoundException, FileTrashedException

src/AudioMam.Infrastructure/
├── Persistence/FileEntryRepository.cs            # UpdateMetadataAsync (files + keywords in txn)
├── Persistence/**FileHistoryRepository.cs**      # NEW Dapper adapter (jsonb detail)
├── Persistence/**LanguageReader.cs**             # NEW
├── Persistence/StatusReader.cs                   # + is_protected
├── Persistence/FolderContentReader.cs            # browse rows carry AM fields (single shape)
└── DependencyInjection.cs                        # register new use cases/adapters

src/AudioMam.Api/
├── Endpoints/CatalogEndpoints.cs                 # + PATCH /api/files/{id}/metadata;
│                                                 #   POST /api/files/{id}/status;
│                                                 #   GET /api/files/{id}/history;
│                                                 #   GET /api/languages — behind Metadata flag
└── appsettings.json                              # FeatureManagement:Metadata

apps/web/src/features/catalog/
├── info/
│   ├── **InfoDockPanel.tsx**                     # NEW: AM form for the selected file
│   ├── **AmForm.tsx**                            # NEW: RHF + Zod; read-only name/owner/media
│   ├── **KeywordsInput.tsx**                     # NEW: tag input, duplicate-key refusal
│   └── **StatusSelect.tsx**                      # NEW: status change (also in actions menu)
├── browser/
│   ├── FileActionsMenu.tsx                       # + Change status…, History…
│   └── **FileHistoryDialog.tsx**                 # NEW: newest-first, kind-specific lines
└── api.ts                                        # + file(id)/history(id)/languages keys,
                                                  #   metadata & status mutations (invalidate
                                                  #   contents + file + history)

apps/web/src/features/shell/dockPanels.tsx        # map 'info' → InfoDockPanel (flag-gated)
apps/web/src/lib/apiClient.ts                     # updateFileMetadata/changeFileStatus/
                                                  #   getFileHistory/getLanguages; FileEntry AM
                                                  #   fields; FileHistoryEntry; Language
apps/web/src/lib/errors.ts                        # new stable codes → i18n keys
apps/web/src/i18n/locales/{en,vi}.json            # AM form labels, status, history kinds, errors
apps/web/src/mocks/handlers.ts                    # MSW: new endpoints

tests/AudioMam.Tests/
├── Domain/Catalog/**FileEntryMetadataTests.cs**      # UpdateMetadata/ChangeStatus/keyword VO
├── Application/Catalog/**UpdateFileMetadataTests.cs**# diff, refs, no-op, trashed refusal
├── Application/Catalog/**ChangeFileStatusTests.cs**  # free-form, no-op, protected untouched
├── Catalog/**MetadataEndpointTests.cs**              # contract: PATCH/POST/GET + error codes
├── Catalog/**HistoryRecordingTests.cs**              # matrix: every op ⇒ its kind, atomicity,
│                                                     #   copy-fresh, trash-survival
├── Catalog/**ProtectedStatusTrashTests.cs**          # OnAir blocks trash; archive then trash ok
├── Catalog/VietnameseMediaRoundTripTests.cs          # + AM fields & history detail round-trip
└── Catalog/MediaPermissionMatrixTests.cs             # + rows for new endpoints

apps/web/tests/catalog/
├── info/**amForm.test.tsx**                      # load, edit, save, validation, read-only
├── info/**keywordsInput.test.tsx**               # add/remove, duplicate refusal (diacritics)
├── browser/**statusChange.test.tsx**             # action + protected-trash error surface
├── browser/**historyDialog.test.tsx**            # kinds render, order, actor/time
└── (existing suites)                             # guards: 015–017 behavior unchanged
```

**Structure Decision**: History is one append-only table written inside each mutating use case's
transaction (research §1–2) — atomicity with the change is the requirement (SC-002), and the use
case is the only layer that knows both the actor and the domain kind. AM fields are typed columns
plus a keywords child table keyed on the catalog's normalized-key convention (research §3), so
duplicate tags and dangling language references are refused by the schema. Status change is a
dedicated endpoint, not part of the metadata PATCH (research §7), keeping "one history entry per
form save" clean and giving S12's automatic migration the same `status_changed` kind to write.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
