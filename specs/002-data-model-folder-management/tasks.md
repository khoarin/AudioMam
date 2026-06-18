---
description: "Task list for Data Model & Folder Management (Sprint 1)"
---

# Tasks: Data Model & Folder Management (Sprint 1)

**Input**: Design documents from `specs/002-data-model-folder-management/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/catalog-api.openapi.yaml, quickstart.md

**Tests**: REQUIRED. The constitution (Principle VIII, back-end §XII, and the back-end **testing**
constitution) mandates **test-first** — every test task is written and seen to FAIL before its
implementation. Within each story, tests precede implementation.

**Stack**: .NET 10 · DDD onion · **PostgreSQL + Dapper** (hand-written SQL) · **Flyway** (versioned
SQL migrations via docker-compose) · **hand-written DTO mapping** (no AutoMapper this sprint — flat
DTOs, back-end §VI) · **xUnit + FluentAssertions 7.x + NSubstitute + Testcontainers** (all free/OSS). New bounded context:
**Catalog**. All endpoints gated behind the `Catalog` feature flag.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 (folders) · US2 (files+metadata) · US3 (permissions)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project/dependency initialization for the Catalog context.

- [X] T001 Create `Catalog` folders in the back-end projects: `src/AudioMam.Domain/Catalog/` (`ValueObjects/`, `Ports/`), `src/AudioMam.Application/Catalog/`, `src/AudioMam.Infrastructure/Persistence/` (`Repositories/`, `Sql/`)
- [ ] T002 [P] Add **Dapper** + **Npgsql** package references to `src/AudioMam.Infrastructure/AudioMam.Infrastructure.csproj`
- [X] T003 [P] Establish the hand-written DTO-mapping convention (static `ToDto()` mappers under `src/AudioMam.Application/Catalog/Mapping/`) — **no AutoMapper this sprint**: every Catalog DTO is flat, so it is hand-mapped per back-end constitution §VI (a mapping library is only for complicated object graphs)
- [ ] T004 [P] Add **Testcontainers.PostgreSql** package reference to `tests/AudioMam.Tests/AudioMam.Tests.csproj` (NSubstitute + FluentAssertions 7.x already present)
- [ ] T005 [P] Register the `Catalog` feature flag (default off in prod profile, on in Development) in `src/AudioMam.Api/appsettings.json` and `appsettings.Development.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Persistence plumbing, composition root, identity baseline, and test harness that ALL
stories depend on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T006 Add `UserId` value object and extend `AuthorizedUser` with `UserId` + `PrimaryGroupId` in `src/AudioMam.Domain/Identity/`
- [X] T007 [P] Create shared Catalog id value objects (`FolderId`, `FileId`, `CategoryId`, `StatusId`, `GroupId`) in `src/AudioMam.Domain/Catalog/ValueObjects/`
- [ ] T008 [P] Create `NpgsqlConnectionFactory` in `src/AudioMam.Infrastructure/Persistence/NpgsqlConnectionFactory.cs`
- [ ] T009 Create `IUnitOfWork` port in `src/AudioMam.Application/Abstractions/IUnitOfWork.cs` and `DapperUnitOfWork` (IDbConnection/IDbTransaction) in `src/AudioMam.Infrastructure/Persistence/DapperUnitOfWork.cs`
- [ ] T010 Wire the composition root in `src/AudioMam.Api/Program.cs`: bind `ConnectionStrings:Catalog` via Options with **fail-fast** on missing config; register connection factory, UoW, and Catalog services (DI)
- [ ] T011 Create the `Catalog` endpoint group gated behind the `Catalog` feature flag (empty group + flag filter) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`, mapped from `Program.cs`
- [ ] T012 [P] Author `V1__identity_baseline.sql` (users table + seed the Sprint 0 user with its `UserId`) in `infrastructure/postgres/migration/`
- [ ] T013 [P] Create the Testcontainers PostgreSQL **collection fixture** + Flyway-script application helper (per-test reset/respawn) in `tests/AudioMam.Tests/Infrastructure/CatalogPostgresFixture.cs`
- [X] T014 [P] Create the DTO-mapping helpers folder + a sample mapping unit test (`Folder` → `FolderDto`) verifying hand-written projection in `src/AudioMam.Application/Catalog/Mapping/` and `tests/AudioMam.Tests/Application/Catalog/MappingTests.cs`
- [X] T015 [P] Extend the architecture/dependency-rule test to cover `AudioMam.Domain/Catalog` (Domain depends on nothing; no Dapper/ADO.NET/`IQueryable` escaping Infrastructure) in `tests/AudioMam.Tests/Architecture/`

**Checkpoint**: Foundation ready — DB reachable & migrated in tests, DI wired, flag + endpoint group live.

---

## Phase 3: User Story 1 — Organize content in a folder hierarchy (Priority: P1) 🎯 MVP

**Goal**: Create root/nested folders, browse a folder's contents, soft-delete a folder+contents, and read the tree back intact across restarts.

**Independent Test**: Create a multi-level tree → retrieve it in a fresh session with hierarchy/names intact (SC-001/002); duplicate-name (case/Unicode) → 409; soft-delete hides folder+contents and the name becomes reusable.

### Tests for User Story 1 (write first — must FAIL before implementation) ⚠️

- [X] T016 [P] [US1] Domain unit tests for `FolderName` (trim/NFC-normalize, empty/whitespace/over-length rejection, case-insensitive key) and `Folder` invariants (depth ≤ 10, owner required) in `tests/AudioMam.Tests/Domain/Catalog/FolderNameTests.cs`, `FolderTests.cs`
- [X] T017 [P] [US1] Application unit tests for `CreateFolder` / `BrowseFolder` / `DeleteFolder` handlers (ports substituted with NSubstitute; UoW save asserted; not-found → typed failure) in `tests/AudioMam.Tests/Application/Catalog/FolderHandlersTests.cs`
- [ ] T018 [P] [US1] Integration tests (Testcontainers) in `tests/AudioMam.Tests/Infrastructure/Catalog/FolderRepositoryTests.cs`: create→read-back + durability (SC-001/002), Vietnamese NFC round-trip (SC-003), case-insensitive/normalized uniqueness within parent → conflict (FR-006), depth > 10 rejected, soft-delete hides folder+descendants and allows name reuse (FR-004)
- [ ] T019 [P] [US1] API contract tests (`WebApplicationFactory`) for `POST /folders`, `GET /folders/{id}`, `GET /folders/{id}/contents`, `DELETE /folders/{id}` — status codes, ProblemDetails `code`s, unauthenticated → 401 — in `tests/AudioMam.Tests/Api/Catalog/FolderEndpointsTests.cs`

### Implementation for User Story 1

- [ ] T020 [US1] Author `V2__folders.sql` (folders table incl. `is_personal` (FR-002) and `owner_id`; `(parent_id, normalized_name)` partial unique index with case-insensitive collation filtered to non-deleted; soft-delete columns; `parent_id`/owner indexes) in `infrastructure/postgres/migration/`
- [X] T021 [P] [US1] `FolderName` value object (NFC normalization + validation + comparison key) in `src/AudioMam.Domain/Catalog/ValueObjects/FolderName.cs`
- [X] T022 [US1] `Folder` aggregate root (`CreateRoot`/`CreateChild` with depth guard, `Rename`, `MarkDeleted`) in `src/AudioMam.Domain/Catalog/Folder.cs`
- [X] T023 [US1] `IFolderRepository` port in `src/AudioMam.Domain/Catalog/Ports/IFolderRepository.cs`
- [ ] T024 [US1] `FolderRepository` Dapper adapter (hand-written SQL, row→aggregate rehydration, soft-delete cascade over subtree, uniqueness→conflict mapping) in `src/AudioMam.Infrastructure/Persistence/Repositories/FolderRepository.cs`
- [X] T025 [P] [US1] `FolderDto` + `FolderContentsDto` + hand-written `ToDto()` mappers (Folder → DTO) in `src/AudioMam.Application/Catalog/Mapping/`
- [X] T026 [US1] `CreateFolderCommand` + handler (validates parent, enforces uniqueness/depth) in `src/AudioMam.Application/Catalog/CreateFolder/`
- [X] T027 [US1] `BrowseFolderQuery` + handler (returns child folders + files, excludes deleted) in `src/AudioMam.Application/Catalog/BrowseFolder/`
- [X] T028 [US1] `DeleteFolderCommand` + handler (soft-delete cascade) in `src/AudioMam.Application/Catalog/DeleteFolder/`
- [ ] T029 [US1] Map folder endpoints (POST/GET/contents/DELETE) on the Catalog group + stable ProblemDetails codes (`catalog.folder.duplicate_name`, `.not_found`, `.invalid_name`, `.max_depth`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; **update `docs/api/audiomam-api.openapi.yaml` with these folder paths/schemas in the same change** (API-first, §VI)

**Checkpoint**: US1 fully functional and independently testable — the Sprint 1 deliverable + independent test (create folder tree → read back).

---

## Phase 4: User Story 2 — Represent files and their metadata (Priority: P2)

**Goal**: Record files inside folders with metadata (name+owner required; group/category/status optional with defaults); reference data is a hierarchical category taxonomy + status lookup.

**Independent Test**: Create a file with only name in a folder → retrieve with defaults applied and all fields intact (SC-004); the file appears in the folder's contents; references resolve.

### Tests for User Story 2 (write first — must FAIL) ⚠️

- [ ] T030 [P] [US2] Domain unit tests for `FileEntry.Create` (name+owner required; group/category/status default when omitted) and `Category` (hierarchical parent/child) / `Status` invariants in `tests/AudioMam.Tests/Domain/Catalog/FileEntryTests.cs`, `CategoryTests.cs`
- [ ] T031 [P] [US2] Application unit tests for `CreateFile` / `GetFile` / `ListCategories` / `ListStatuses` handlers (ports substituted) in `tests/AudioMam.Tests/Application/Catalog/FileHandlersTests.cs`
- [ ] T032 [P] [US2] Integration tests (Testcontainers): create file with defaults + retrieve all metadata intact (SC-004), file listed in folder contents, references resolve, **Vietnamese diacritics in file name/title round-trip without corruption (FR-011/SC-003)**, seed data present in `tests/AudioMam.Tests/Infrastructure/Catalog/FileRepositoryTests.cs`
- [ ] T033 [P] [US2] API contract tests for `POST /files`, `GET /files/{id}`, `GET /categories`, `GET /statuses` in `tests/AudioMam.Tests/Api/Catalog/FileEndpointsTests.cs`

### Implementation for User Story 2

- [ ] T034 [US2] Author `V3__files_reference.sql` (files, categories, statuses, groups, group_members tables + indexes; soft-delete columns on files) in `infrastructure/postgres/migration/`
- [ ] T035 [US2] Author `V4__seed_reference.sql` (root **"Uncategorized"** category, initial **Status**, the Sprint 0 user's default **Group** + membership) in `infrastructure/postgres/migration/`
- [ ] T036 [P] [US2] `Category` aggregate (hierarchical `ParentId`) in `src/AudioMam.Domain/Catalog/Category.cs`
- [ ] T037 [P] [US2] `Status` reference type in `src/AudioMam.Domain/Catalog/Status.cs`
- [ ] T038 [P] [US2] `Group` aggregate + membership in `src/AudioMam.Domain/Identity/Group.cs`
- [ ] T039 [US2] `FileEntry` aggregate (`Create` requires name+owner, applies group/category/status defaults; `MarkDeleted`) in `src/AudioMam.Domain/Catalog/FileEntry.cs`
- [ ] T040 [US2] Ports `IFileEntryRepository`, `ICategoryRepository`, `IStatusRepository`, `IGroupRepository` in `src/AudioMam.Domain/Catalog/Ports/` (and `Identity/Ports/` for groups)
- [ ] T041 [US2] Dapper adapters for file/category/status/group repositories in `src/AudioMam.Infrastructure/Persistence/Repositories/`
- [ ] T042 [P] [US2] `FileDto`, `CategoryDto`, `StatusDto` + hand-written `ToDto()` mappers in `src/AudioMam.Application/Catalog/Mapping/`
- [ ] T043 [US2] `CreateFileCommand` + handler (apply defaults) and `GetFileQuery` + handler in `src/AudioMam.Application/Catalog/`
- [ ] T044 [US2] `ListCategoriesQuery` + `ListStatusesQuery` handlers in `src/AudioMam.Application/Catalog/`
- [ ] T045 [US2] Map file/category/status endpoints + ProblemDetails codes (`catalog.file.*`, reference `not_found`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; **update `docs/api/audiomam-api.openapi.yaml` with these paths/schemas in the same change** (§VI)

**Checkpoint**: US1 + US2 both work independently — folders hold files with resolvable, defaulted metadata.

---

## Phase 5: User Story 3 — Basic access permissions (Priority: P3)

**Goal**: Per-folder group/role access rights (browse/read/write/delete) with inheritance; owner always full; deny unauthorized without leaking content.

**Independent Test**: Grant a group read-only on a folder → member reads OK / delete denied; non-member fully denied (SC-005); child inherits; owner always allowed (SC-008).

### Tests for User Story 3 (write first — must FAIL) ⚠️

- [ ] T046 [P] [US3] Domain unit tests for `FolderAccessPolicy` decision matrix — owner⇒allow, direct grant, group grant, inherited, explicit child override, deny — across browse/read/write/delete (SC-008) in `tests/AudioMam.Tests/Domain/Catalog/FolderAccessPolicyTests.cs`
- [ ] T047 [P] [US3] Application unit tests: `SetFolderAccess` / `ListFolderAccess` handlers, and that folder/file use cases invoke the authorization check in `tests/AudioMam.Tests/Application/Catalog/AccessHandlersTests.cs`
- [ ] T048 [P] [US3] Integration tests (Testcontainers): member read OK + delete denied, non-member denied & no content leaked (SC-005), child inherits parent rights, owner full in `tests/AudioMam.Tests/Infrastructure/Catalog/FolderAccessTests.cs`
- [ ] T049 [P] [US3] API contract tests for `PUT /folders/{id}/access`, `GET /folders/{id}/access`, and 403 paths on protected folder/file ops in `tests/AudioMam.Tests/Api/Catalog/AccessEndpointsTests.cs`

### Implementation for User Story 3

- [ ] T050 [US3] Author `V5__access_grants.sql` (folder_access_grants table; subject type/id + rights) in `infrastructure/postgres/migration/`
- [ ] T051 [P] [US3] `AccessRight` enum + `AccessGrant` value object in `src/AudioMam.Domain/Catalog/ValueObjects/`
- [ ] T052 [US3] Extend `Folder` aggregate with `Grants` + `GrantAccess`/`RevokeAccess` in `src/AudioMam.Domain/Catalog/Folder.cs`
- [ ] T053 [US3] `FolderAccessPolicy` domain service (owner⇒allow; else direct + group + inherited grants, child override) in `src/AudioMam.Domain/Catalog/FolderAccessPolicy.cs`
- [ ] T054 [US3] Extend `FolderRepository` to persist/rehydrate grants (folder_access_grants multi-map) in `src/AudioMam.Infrastructure/Persistence/Repositories/FolderRepository.cs`
- [ ] T055 [US3] `SetFolderAccessCommand` + `ListFolderAccessQuery` handlers in `src/AudioMam.Application/Catalog/`
- [ ] T056 [US3] Enforce access checks (inject `FolderAccessPolicy` + current user) in Create/Browse/Delete folder and Create/Get file use cases in `src/AudioMam.Application/Catalog/`
- [ ] T057 [US3] Map access endpoints (PUT/GET `/folders/{id}/access`) + 403 ProblemDetails (`catalog.access.denied`) in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; **update `docs/api/audiomam-api.openapi.yaml` with the access paths/schemas in the same change** (§VI)

**Checkpoint**: All three stories independently functional; the full Catalog data model + folder management is in place.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T058 [P] Final OpenAPI reconciliation: verify `docs/api/audiomam-api.openapi.yaml` matches the implemented endpoints (paths/schemas/ProblemDetails codes) and the design-time `contracts/catalog-api.openapi.yaml` — per-endpoint sync already done in T029/T045/T057 (Principle VI/VII)
- [ ] T059 [P] Performance smoke test: browse a 100-item folder within 2s with ~10k files / depth 10 seeded (SC-006) in `tests/AudioMam.Tests/Infrastructure/Catalog/BrowsePerformanceTests.cs`
- [ ] T060 [P] Confirm the architecture/dependency-rule test is green across all Catalog code (onion rule, no leaky abstractions)
- [ ] T061 [P] Coverage review (coverlet) — ensure Domain/Application success + invariant-violation + failure paths are covered; no assertion-light tests
- [ ] T062 Update `docs/architecture/` with the Catalog bounded context + persistence approach (Dapper/Flyway; hand-written DTO mapping) — Principle VII
- [ ] T063 Run the [quickstart.md](quickstart.md) validation scenarios end-to-end via `docker compose` (postgres → flyway migrate/seed → api)
- [ ] T064 Code cleanup/refactor with the suite green (DDD §XIII/§XIV)
- [ ] T065 [P] Concurrency smoke test: ≥10 concurrent authenticated users performing folder/file create + browse without errors or noticeable degradation (SC-007); larger-scale load deferred to Hardening (H1) in `tests/AudioMam.Tests/Infrastructure/Catalog/ConcurrencyTests.cs`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **BLOCKS all user stories**.
- **US1 (Phase 3)**: depends on Foundational. The Sprint 1 MVP.
- **US2 (Phase 4)**: depends on Foundational; files live in folders, so builds on US1's `Folder`/migrations (tests may seed a folder directly to stay independent).
- **US3 (Phase 5)**: depends on Foundational; **extends US1's `Folder` aggregate + `FolderRepository`** (grants), so it follows US1.
- **Polish (Phase 6)**: depends on the desired stories being complete.

### Within Each User Story

- **Test-first (NON-NEGOTIABLE)**: T016–T019 before US1 impl; T030–T033 before US2 impl; T046–T049 before US3 impl. See each test FAIL first.
- Migration/value-objects → aggregate → repository → DTO/mapping → use cases → endpoints.

### Parallel Opportunities

- Setup: T002, T003, T004, T005 in parallel.
- Foundational: T007, T008, T012, T013, T014, T015 in parallel (T009/T010/T011 touch the composition root — sequence them).
- Each story's `[P]` test tasks run together (different files); `[P]` value-object/DTO tasks run together.
- With staff: after Foundational, US1 and US2 can largely proceed in parallel; US3 starts once US1's Folder aggregate exists.

---

## Parallel Example: User Story 1 tests (write first)

```bash
# Launch US1 test tasks together (all different files), confirm they FAIL:
Task: "T016 Domain unit tests FolderName/Folder"
Task: "T017 Application unit tests folder handlers"
Task: "T018 Integration tests FolderRepository (Testcontainers)"
Task: "T019 API contract tests folder endpoints (WebApplicationFactory)"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup → 2. Phase 2 Foundational (CRITICAL) → 3. Phase 3 US1 → **STOP & VALIDATE** the
   independent test (create folder tree → read back across restart) → demo on staging.

### Incremental Delivery

Foundation → US1 (MVP, the Sprint 1 deliverable) → US2 (files+metadata) → US3 (permissions) → Polish.
Each story is an independently testable increment behind the `Catalog` feature flag.

---

## Notes

- All endpoints stay behind the `Catalog` feature flag until accepted (Principle III).
- Migrations are versioned SQL applied by Flyway via docker-compose; never edit an applied script —
  add a new `V<n>__*.sql` (research §1a).
- **No AutoMapper this sprint** — every Catalog DTO is flat and hand-mapped via `ToDto()` (back-end
  §VI: a mapping library is only for complicated object graphs; AutoMapper 14.x stays the approved
  choice for a future complex projection). Aggregates are rehydrated by hand in the Dapper
  repositories (no public setters).
- No Web UI (Sprint 3), no audio media (Sprint 4), no Dalet/Netia integration (Sprint 11).
- Definition of Done per feature: tests green, OpenAPI + architecture docs updated, migration
  committed, behind flag, reviewed/merged (constitution DoD).
