---
description: "Task list for Folder Tree on Web (Sprint 3)"
---

# Tasks: Folder Tree on Web (Sprint 3)

**Input**: Design documents from `specs/004-folder-tree-web/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED — Constitution Principle VIII (Test-First) is NON-NEGOTIABLE. Every implementation
task is preceded by a failing test that is seen red first (red → green → refactor).

**Scope reality**: Sprint 1 delivered the Catalog **Domain + Application** only (no persistence/API/
contract). This sprint **completes the vertical slice** (persistence + endpoints + 2 new use cases +
contract merge) **and** the Web folder tree, so the increment is end-to-end testable (Principle I).

**Organization**: Tasks are grouped by user story. MVP = User Story 1.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1 / US2 / US3 (Setup/Foundational/Polish have no story label)
- Exact file paths included. Back-end = `src/` (DDD onion), back-end tests = `tests/`, front-end =
  `apps/web/`, migration = `infrastructure/postgres/migration/`, contract = `docs/api/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Tooling/dependencies for the cross-layer slice.

- [X] T001 Add **Dapper** + **Npgsql** package references to `src/AudioMam.Infrastructure/AudioMam.Infrastructure.csproj`
- [X] T002 [P] Ensure/create the integration test project `tests/AudioMam.Api.Tests` with **Testcontainers.PostgreSql**, **FluentAssertions 7.x**, **NSubstitute** (per backend-test-constitution); confirm `tests/AudioMam.Application.Tests` references the same
- [X] T003 [P] Add the **`Catalog`** feature flag (default enabled for dev) to `src/AudioMam.Api/appsettings.Development.json` and `appsettings.json`
- [X] T004 [P] Confirm front-end dev deps in `apps/web/package.json` (`@hookform/resolvers`, `zod`, `@axe-core/playwright`, `vitest-axe`); add any missing

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Catalog persistence, API wiring, and the front-end data layer that ALL stories need.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Back-end persistence & wiring

- [X] T005 Create the Flyway migration `infrastructure/postgres/migration/V2__catalog_folders.sql` — `catalog` schema with `folders` (id, name, name_key, parent_id, owner_id, is_personal, depth CHECK 1..10, is_deleted, deleted_at) + `files` (id, folder_id, name, title, owner_id, group_id, category_id, status_id, is_deleted, deleted_at); partial unique index `ux_folders_parent_namekey (parent_id, name_key) WHERE NOT is_deleted`; indexes for children, owner-roots (per [data-model.md](data-model.md) §1)
- [X] T006 Extend the Domain port `src/AudioMam.Domain/Catalog/Ports/IFolderRepository.cs` — add `UpdateAsync(Folder, ct)` (rename) and `GetRootsAsync(UserId owner, ct)`, plus `GetFilesAsync(FolderId, ct)` for the by-name listing
- [X] T007 [P] Implement `src/AudioMam.Infrastructure/Persistence/CatalogConnectionFactory.cs` — config-driven Npgsql connection (connection string from configuration)
- [X] T008 [US-shared] Write the repository **integration test** `tests/AudioMam.Api.Tests/Catalog/FolderRepositoryTests.cs` (Testcontainers PostgreSQL) — durable round-trip (add→get), children/roots queries, name-key uniqueness, soft-delete subtree cascade; **see it FAIL** (no impl yet)
- [X] T009 Implement `src/AudioMam.Infrastructure/Persistence/FolderRepository.cs` (Dapper) — all `IFolderRepository` methods incl. `GetRootsAsync`, `UpdateAsync` (name + name_key), `GetFilesAsync`, and `SoftDeleteSubtreeAsync` via recursive CTE over `parent_id`; make T008 GREEN
- [X] T010 Implement `src/AudioMam.Infrastructure/Persistence/UnitOfWork.cs` — `IUnitOfWork` (Npgsql transaction / SaveChanges) consumed by the Application handlers
- [X] T011 Implement `src/AudioMam.Infrastructure/DependencyInjection.cs` — register `IFolderRepository`, `IUnitOfWork`, `CatalogConnectionFactory` (scoped)
- [X] T012 Map Catalog domain exceptions → RFC 7807 in `src/AudioMam.Api/Endpoints/ApiProblems.cs` — stable codes `catalog.folder.invalid_name` (400), `catalog.folder.depth_exceeded` (400), `catalog.access.denied` (403), `catalog.folder.not_found` (404), `catalog.folder.duplicate_name` (409)
- [X] T013 Create `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` with `MapCatalogEndpoints` skeleton (route group `/api/folders`, `RequireAuthorization`, gated by the `Catalog` flag) and register it + the Infrastructure DI in `src/AudioMam.Api/Program.cs` (owner = current authenticated user)

### Front-end data layer & shell

- [X] T014 [P] Add folder types + API functions to `apps/web/src/lib/apiClient.ts` — `Folder`, `FileEntry`, `FolderContents` types and `listRootFolders`, `browseFolder`, `createFolder`, `renameFolder`, `deleteFolder` (credentials-included; `throwProblem` on !ok)
- [X] T015 [P] Extend `apps/web/src/lib/errors.ts` — map `catalog.*` codes to i18n keys (per [contracts/folder-tree-ui.md](contracts/folder-tree-ui.md))
- [X] T016 [P] Create `apps/web/src/features/catalog/api.ts` — `catalogKeys` factory + hook stubs `useFolderRoots`, `useFolderContents`, `useCreateFolder`, `useRenameFolder`, `useDeleteFolder` (wired in story phases)
- [X] T017 [P] Add the `catalog.*` i18n namespace (labels, validation, errors) to `apps/web/src/i18n/locales/en.json` and `vi.json` (Vietnamese)
- [X] T018 [P] Add MSW folder handlers to `apps/web/src/mocks/handlers.ts` (roots/contents/create/rename/delete) for component/hook tests
- [X] T019 Mount a `FolderTreePanel` slot in the Sprint 2 side nav — `apps/web/src/features/catalog/FolderTreePanel.tsx` (skeleton) wired into `apps/web/src/app/AppShell.tsx`, route/nav gated via existing `GET /features`

**Checkpoint**: Persistence, API scaffolding, and FE data layer ready — user stories can begin.

---

## Phase 3: User Story 1 - Browse and open folders in a tree (Priority: P1) 🎯 MVP

**Goal**: Render the user's folder tree (lazy-expanded), open a folder to see subfolders + a by-name
file list; the tree is correct after reload.

**Independent Test**: With a pre-seeded tree, open the app → tree renders with correct hierarchy/
names; expand/collapse; open a folder → subfolders + file names listed; reload → same tree.

### Tests for User Story 1 (write first, see them fail) ⚠️

- [X] T020 [P] [US1] Unit test `tests/AudioMam.Application.Tests/Catalog/ListRootFoldersHandlerTests.cs` — returns owner's roots only; excludes soft-deleted
- [X] T021 [P] [US1] Integration test `tests/AudioMam.Api.Tests/Catalog/BrowseEndpointsTests.cs` — `GET /api/folders` (roots) and `GET /api/folders/{id}/contents` (child folders + files by name; deleted excluded; 401 unauth; 404 missing)
- [X] T022 [P] [US1] Hook tests `apps/web/tests/catalog/useFolderQueries.test.tsx` (MSW) — `useFolderRoots`/`useFolderContents` loading/empty/error/success
- [X] T023 [P] [US1] Component test `apps/web/tests/catalog/FolderTree.test.tsx` — renders roots, expand/collapse lazy-loads children, keyboard nav (arrows/Enter), `role=tree/treeitem`, `aria-expanded`/selected, focus ring
- [X] T024 [P] [US1] Component test `apps/web/tests/catalog/FolderContents.test.tsx` — subfolders + by-name file list; empty state; Vietnamese name renders intact

### Implementation for User Story 1

- [X] T025 [P] [US1] Implement `src/AudioMam.Application/Catalog/ListRootFolders/ListRootFolders.cs` — `ListRootFoldersQuery` + handler (`GetRootsAsync` → `FolderDto[]`); make T020 green
- [X] T026 [US1] Update `src/AudioMam.Application/Catalog/BrowseFolder/BrowseFolder.cs` — populate `Files` via `GetFilesAsync` (no longer empty) for the by-name listing
- [X] T027 [US1] Wire `GET /api/folders` (list roots) and `GET /api/folders/{id}/contents` (browse) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; make T021 green
- [X] T028 [P] [US1] Implement `useFolderRoots` + `useFolderContents` (lazy `enabled` on expand) in `apps/web/src/features/catalog/api.ts`; make T022 green
- [X] T029 [P] [US1] Implement the accessible tree `apps/web/src/features/catalog/FolderTree.tsx` + `FolderTreeItem.tsx` (WAI-ARIA tree, roving tabindex, lazy expand); make T023 green
- [X] T030 [P] [US1] Implement `apps/web/src/features/catalog/FolderContents.tsx` (subfolders + by-name file list via shadcn `list`, empty/loading/error states); make T024 green
- [X] T031 [US1] Compose tree + contents into `FolderTreePanel.tsx`/`AppShell.tsx` (selection state local `useState`; open-folder shows contents); add `catalog.*` labels used here
- [X] T032 [P] [US1] E2E `apps/web/e2e/folder-tree.spec.ts` (initial slice) — load seeded tree, expand, open folder, **reload shows same tree**; add to it in later stories

**Checkpoint**: US1 fully functional and independently testable — the folder tree renders and persists across reload. **MVP deployable.**

---

## Phase 4: User Story 2 - Create folders from the Web (Priority: P2)

**Goal**: Create a top-level (root) folder and nested child folders; invalid names (duplicate/empty/
over-depth) rejected with clear messages and no change.

**Independent Test**: Create a root + a child → appear in the tree and persist across reload; attempt
duplicate and empty names → rejected with clear messages, nothing created.

### Tests for User Story 2 (write first, see them fail) ⚠️

- [X] T033 [P] [US2] Integration test `tests/AudioMam.Api.Tests/Catalog/CreateFolderEndpointTests.cs` — `POST /api/folders`: 201 root (parentId null) and child; 409 duplicate (case/diacritic-insensitive); 400 empty/over-length; 400 depth>10; 403 no write right; 404 parent missing
- [X] T034 [P] [US2] Hook test `apps/web/tests/catalog/useCreateFolder.test.tsx` (MSW) — success invalidates `roots`/`contents(parentId)`; error surfaces code
- [X] T035 [P] [US2] Component test `apps/web/tests/catalog/CreateFolderDialog.test.tsx` — RHF+Zod client validation; maps `catalog.folder.duplicate_name`/`invalid_name`/`depth_exceeded` to field/dialog errors; no false-positive on failure

### Implementation for User Story 2

- [X] T036 [US2] Wire `POST /api/folders` in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (reuses existing `CreateFolderHandler`); make T033 green
- [X] T037 [P] [US2] Create `apps/web/src/features/catalog/catalogSchemas.ts` — `folderNameSchema` (Zod) + inferred types (single source, §XIV)
- [X] T038 [P] [US2] Implement `useCreateFolder` (mutation + invalidate) in `apps/web/src/features/catalog/api.ts`; make T034 green
- [X] T039 [US2] Implement `apps/web/src/features/catalog/CreateFolderDialog.tsx` (shadcn `dialog` + RHF + Zod; server error-code mapping); make T035 green
- [X] T040 [US2] Add "new root folder" (panel) and "new child folder" (per-node `dropdown-menu`) actions in `FolderTreePanel.tsx`/`FolderTreeItem.tsx`; show target parent before create (edge case)
- [X] T041 [US2] Extend `apps/web/e2e/folder-tree.spec.ts` — create root + child via UI; duplicate/empty rejected; reload persists

**Checkpoint**: US1 + US2 work independently — users can browse and create folders on the Web.

---

## Phase 5: User Story 3 - Rename and delete folders from the Web (Priority: P3)

**Goal**: Rename a folder (same validity/uniqueness rules) and soft-delete a folder with confirmation;
changes reflect immediately and persist across reload.

**Independent Test**: Rename to a valid name → tree updates, persists; duplicate/empty rejected;
delete → confirmation → node (and contents) gone, still gone after reload (recoverable).

### Tests for User Story 3 (write first, see them fail) ⚠️

- [X] T042 [P] [US3] Unit test `tests/AudioMam.Application.Tests/Catalog/RenameFolderHandlerTests.cs` — renames; rejects duplicate sibling (409) and not-found (404); invalid name (400)
- [X] T043 [P] [US3] Integration test `tests/AudioMam.Api.Tests/Catalog/RenameDeleteEndpointTests.cs` — `PATCH /api/folders/{id}` (200/400/403/404/409) and `DELETE /api/folders/{id}` (204 soft-delete cascade; 404; gone from browse; durable)
- [X] T044 [P] [US3] Hook tests `apps/web/tests/catalog/useMutateFolder.test.tsx` (MSW) — `useRenameFolder`/`useDeleteFolder` invalidate correctly; keep last-known-good on error
- [X] T045 [P] [US3] Component tests `apps/web/tests/catalog/RenameFolderDialog.test.tsx` + `DeleteFolderConfirm.test.tsx` — rename validation/error mapping; delete confirmation copy (folder + contents, recoverable); cancel = no-op

### Implementation for User Story 3

- [X] T046 [US3] Implement `src/AudioMam.Application/Catalog/RenameFolder/RenameFolder.cs` — `RenameFolderCommand` + handler (load, uniqueness via `ExistsWithNameAsync`, `Folder.Rename`, `UpdateAsync`, `SaveChangesAsync`); make T042 green
- [X] T047 [US3] Wire `PATCH /api/folders/{id}` (rename) and `DELETE /api/folders/{id}` (existing `DeleteFolderHandler`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; make T043 green
- [X] T048 [P] [US3] Implement `useRenameFolder` + `useDeleteFolder` (mutations + invalidate) in `apps/web/src/features/catalog/api.ts`; make T044 green
- [X] T049 [P] [US3] Implement `apps/web/src/features/catalog/RenameFolderDialog.tsx` (shadcn `dialog` + RHF + Zod) and `DeleteFolderConfirm.tsx` (confirmation); make T045 green
- [X] T050 [US3] Wire rename/delete into the per-node `dropdown-menu` in `FolderTreeItem.tsx`; hide/disable actions where the user lacks rights (FR-009)
- [X] T051 [US3] Complete `apps/web/e2e/folder-tree.spec.ts` — full **create → rename → delete → reload** journey

**Checkpoint**: All three stories independently functional — full folder management on the Web.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Contract/doc sync, accessibility/perf gates, and DoD closure.

- [X] T052 Merge the folder contract into `docs/api/audiomam-api.openapi.yaml` (canonical source, Principle VI) — folder schemas + **add** `PATCH /folders/{id}` (rename) and `GET /folders` (roots), keeping it in sync with [contracts/catalog-folders.openapi.yaml](contracts/catalog-folders.openapi.yaml)
- [X] T053 [P] Update `docs/architecture/overview.md` — document the Catalog vertical slice (persistence + endpoints + Web folder tree) and the S1→S3 slice-completion reconciliation
- [X] T054 [P] Add the axe both-theme accessibility audit `apps/web/tests/a11y/folder-tree.a11y.test.tsx` (and `@axe-core/playwright` assertion in the E2E) — zero violations in light and dark (FR-012/FR-014); include a **responsiveness check** asserting the folder tree + contents remain legible and usable at the desktop-first breakpoints **≥1024px** and **~768px (tablet)** (FR-015)
- [X] T055 [P] Verify Vietnamese folder-name round-trip end to end (create→reload) in an integration + E2E assertion (FR-013)
- [X] T056 Run the regression suite (back-end `dotnet test`, front-end `pnpm test` + lint) — Sprint 0/1/2 flows stay green (Principle III); confirm the ~2 s browse/expand budget at small tier (SC-008)
- [ ] T057 Execute the **manual UI checklist** in [quickstart.md](quickstart.md) (both themes) and record results, including a **shared-components-only review** confirming the folder-tree UI uses 100% Sprint 2 shared components + design tokens with **zero one-off styled elements** (the only bespoke piece is the recorded `FolderTree`) (FR-011/SC-006) and a **responsiveness pass** at ≥1024px and ~768px (FR-015); close the Definition of Done (doc-sync + checklist)

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (P1)**: no dependencies — start immediately.
- **Foundational (P2)**: depends on Setup — **BLOCKS all user stories**. Within P2: T005/T006/T007 →
  T008 (test) → T009 → T010/T011 → T012/T013 (back-end); T014–T019 (front-end) run in parallel with
  the back-end track.
- **User Stories (P3–P5)**: each depends on Foundational. After P2, US1/US2/US3 can proceed in
  parallel (different files), or sequentially P1→P2→P3 for incremental delivery.
- **Polish (P6)**: depends on the targeted stories being complete.

### Story dependencies

- **US1 (P1)**: needs only Foundational. MVP.
- **US2 (P2)**: needs Foundational; composes into the US1 tree (the "create" actions live on tree
  nodes) but the create endpoint/dialog are independently testable.
- **US3 (P3)**: needs Foundational; rename/delete actions live on tree nodes (US1) but are
  independently testable via their own endpoints/dialogs.

### Within each story

- Tests first (red), then Models/handlers → endpoints → FE hooks → FE components → integration/E2E.

---

## Parallel Opportunities

- **Setup**: T002, T003, T004 in parallel.
- **Foundational**: the back-end track (T005–T013) and the front-end track (T014–T019) are largely
  parallel; T007 parallel to T006; T014–T018 all `[P]`.
- **Per story**: all test tasks `[P]` together first; then `[P]` impl tasks in different files
  (handlers vs. hooks vs. components) in parallel.
- **Across stories**: with capacity, US1/US2/US3 by different developers after Foundational.

### Parallel example — User Story 1 tests

```bash
Task: "Unit test ListRootFoldersHandler in tests/AudioMam.Application.Tests/Catalog/ListRootFoldersHandlerTests.cs"
Task: "Integration test browse endpoints in tests/AudioMam.Api.Tests/Catalog/BrowseEndpointsTests.cs"
Task: "Hook tests useFolderRoots/useFolderContents in apps/web/tests/catalog/useFolderQueries.test.tsx"
Task: "Component test FolderTree in apps/web/tests/catalog/FolderTree.test.tsx"
Task: "Component test FolderContents in apps/web/tests/catalog/FolderContents.test.tsx"
```

---

## Implementation Strategy

### MVP first (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (CRITICAL) → 3. Phase 3 US1 → **STOP & VALIDATE** the
   tree renders/opens/persists → demo. This is the smallest end-to-end slice (UI → API → PostgreSQL).

### Incremental delivery

1. Setup + Foundational → foundation ready.
2. US1 (browse/open) → test → demo (MVP).
3. US2 (create) → test → demo.
4. US3 (rename/delete) → test → demo (full `create → rename → delete → reload`).
5. Polish: contract merge, docs, axe/perf gates, manual checklist.

---

## Notes

- `[P]` = different files, no incomplete dependency; `[Story]` maps the task for traceability.
- Test-first is mandatory (Principle VIII): write the test, see it fail, then implement.
- Back-end keeps business logic in Domain/Application; endpoints stay thin (DDD). Front-end keeps
  server data only in TanStack Query; UI state local (front-end §III).
- Folder **move/reparenting is out of scope** (FR-003a) — not a task here.
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
