# Tasks: Data Model Completion — Files, Reference Data & Permissions (Sprint 8)

**Input**: Design documents from `specs/014-data-model-completion/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/catalog-data-api.openapi.yaml](contracts/catalog-data-api.openapi.yaml),
[quickstart.md](quickstart.md)

**Tests**: INCLUDED — test-first is NON-NEGOTIABLE (constitution Principle VIII; spec FR-016).
Within each story, test tasks are written first and MUST fail before the implementation tasks
make them pass (red → green → refactor).

**Organization**: Grouped by user story. US1 (file entries) is the MVP; US2 (reference-data
management) and US3 (permissions) build on the same foundation and are independently testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (user-story phases only)

## Path Conventions

.NET 10 DDD onion monorepo (from plan.md): domain `src/AudioMam.Domain/`, use cases
`src/AudioMam.Application/`, Dapper adapters `src/AudioMam.Infrastructure/Persistence/`, endpoints
`src/AudioMam.Api/Endpoints/`, tests `tests/AudioMam.Tests/`, migrations
`infrastructure/postgres/migration/`, contract source of truth `docs/api/`.

---

## Phase 1: Setup

**Purpose**: Contract-first groundwork (Principle VI) — no new projects or dependencies.

- [X] T001 Merge the design contract `specs/014-data-model-completion/contracts/catalog-data-api.openapi.yaml` additively into `docs/api/audiomam-api.openapi.yaml` (new paths: `/folders/{folderId}/files`, `/files/{fileId}`, `/folders/{folderId}/access`, `/groups`, `/groups/{groupId}/members/{userId}`, `/categories`, `/categories/{categoryId}`, `/statuses`; extend the `/folders/{folderId}/contents` response with `files[]`; add schemas + stable ProblemDetails codes; update the existing `POST /folders` documentation to the new **max depth 3** rule per FR-017)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema, seeds, and identity groundwork every story depends on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 Author Flyway migration `infrastructure/postgres/migration/V4__catalog_reference_permissions.sql`: create `identity.users`, `identity.groups`, `identity.group_members`, `catalog.categories` (NFC name_key + partial unique sibling indexes + depth CHECK 1–10, mirroring V2 folder technique), `catalog.statuses`, `catalog.folder_access_grants`; alter `catalog.files` — add FKs (`owner_id`, `group_id`, `category_id`, `status_id`) plus a backfilled `name_key` column with partial unique index `(folder_id, name_key) WHERE is_deleted = false` (FR-003 file-name uniqueness); alter `catalog.folders` — replace the depth CHECK `BETWEEN 1 AND 10` with `BETWEEN 1 AND 3` (FR-017); seed deterministic fixed-UUID rows (Default group, system "Uncategorized" category, statuses `New`(initial)/`Ready`/`OnAir`/`Archived`, Sprint-0 user + primary membership) with the UUIDs documented in the script header (research §1/§9/§9a, data-model persistence notes)
- [X] T003 [P] Add typed ids `FileId`, `CategoryId`, `StatusId` to `src/AudioMam.Domain/Catalog/ValueObjects/Ids.cs` and `GroupId` to `src/AudioMam.Domain/Identity/GroupId.cs` (readonly record structs with `New()` factories, matching existing id conventions)
- [X] T004 [P] Extend `src/AudioMam.Domain/Identity/AuthorizedUser.cs` with `PrimaryGroupId`; align `src/AudioMam.Infrastructure/Persistence/InMemoryUserRepository.cs` and configuration (`src/AudioMam.Api/appsettings.json`) so the authenticated user's `UserId`/`PrimaryGroupId` match the V4 seed constants (research §3)
- [X] T005 Update the integration/contract test harness in `tests/AudioMam.Tests/` (shared Testcontainers fixture / API factory) so V4 is applied to the containerized PostgreSQL before tests run, and expose the seed constants to tests
- [X] T043 Tighten the folder depth limit from 10 to 3 (FR-017): update the domain constant/validation in `src/AudioMam.Domain/Catalog/Folder.cs`, adjust existing depth-boundary unit/integration/contract tests in `tests/AudioMam.Tests/` (create-at-level-3 succeeds, level-4 rejected with the existing depth-exceeded ProblemDetails code), keeping the V4 CHECK (T002) and domain rule in lockstep *(numbered out of sequence — executes in Phase 2)*

**Checkpoint**: Schema + seeds live; ids, identity, and the tightened folder rules aligned — user stories can start.

---

## Phase 3: User Story 1 — Catalog files with metadata inside folders (Priority: P1) 🎯 MVP

**Goal**: Create a file entry in a folder (name required, defaults applied), see it in folder
browse, read it back with 100% fidelity across sessions, soft-delete with its folder.

**Independent Test**: Quickstart Scenario 1 — create folder + file with only a name → defaults
(owner, Default group, Uncategorized, `New`) applied → appears in `contents.files[]` → intact
after restart → gone (recoverably) after folder delete.

### Tests for User Story 1 (write first — must fail)

- [X] T006 [P] [US1] Domain unit tests for `FileEntry` (creation requires name+owner; defaults applied via options; name validation empty/whitespace/over-length/NFC; `FileName` comparison key treats case/diacritic variants as equal for uniqueness; `MarkDeleted`) in `tests/AudioMam.Tests/Domain/Catalog/FileEntryTests.cs`
- [X] T007 [P] [US1] Application unit tests for `CreateFileEntry` (defaults resolved from reference reader; unknown group/category/status → unresolved-reference error; duplicate name in folder → conflict; folder missing/deleted → not-found) and `GetFileEntry` (found / missing / soft-deleted → not-found) with substituted ports in `tests/AudioMam.Tests/Application/Catalog/FileEntryHandlersTests.cs`
- [X] T008 [P] [US1] Failing integration tests for the Dapper repositories (file round-trip incl. Vietnamese diacritics; defaults columns persisted; folder-delete cascade hides files; **same-name/case-variant/diacritic-variant file in one folder rejected — concurrent loser conflicts; same name in a different folder and reuse after soft-delete succeed**; reference reader resolves seeds) vs Testcontainers PostgreSQL in `tests/AudioMam.Tests/Infrastructure/Catalog/FileEntryRepositoryTests.cs`
- [X] T009 [P] [US1] Failing API contract tests (POST `/folders/{id}/files` → 201 with defaults; 400 invalid name; **409 duplicate name in folder**; 422 unknown reference; GET `/files/{id}` full fidelity; `contents.files[]` present; 404 shape for missing/deleted; Catalog-flag gating) via `WebApplicationFactory` in `tests/AudioMam.Tests/Catalog/FileEndpointsTests.cs`

### Implementation for User Story 1

- [X] T010 [P] [US1] `FileName` + `FileTitle` value objects (trim, non-empty for name, ≤255, NFC; `FileName` exposes the case-insensitive comparison key for uniqueness) in `src/AudioMam.Domain/Catalog/ValueObjects/FileName.cs` and `FileTitle.cs`
- [X] T011 [US1] `FileEntry` aggregate (`Create` with defaults options, `Reconstitute`, `MarkDeleted`; no update behavior — clarification 2; folder-scoped name uniqueness re-checked at the repository/DB boundary) in `src/AudioMam.Domain/Catalog/FileEntry.cs` → T006 green
- [X] T012 [US1] Ports `IFileEntryRepository` and `IReferenceDataReader` (exists-checks for group/category/status; initial status + Uncategorized + primary-group lookups) in `src/AudioMam.Domain/Catalog/Ports/`
- [X] T013 [US1] `CreateFileEntry` + `GetFileEntry` use cases, DTOs, and error codes in `src/AudioMam.Application/Catalog/CreateFileEntry/`, `GetFileEntry/`, extending `CatalogDtos.cs`/`CatalogErrors.cs` → T007 green
- [X] T014 [US1] Extend `BrowseFolder` results with live file entries (update `src/AudioMam.Application/Catalog/BrowseFolder/` DTO + `src/AudioMam.Infrastructure/Persistence/FolderContentReader.cs` SQL)
- [X] T015 [US1] Extend the `DeleteFolder` cascade so contained files soft-delete with the subtree (use case in `src/AudioMam.Application/Catalog/DeleteFolder/` + SQL in `src/AudioMam.Infrastructure/Persistence/FolderRepository.cs`)
- [X] T016 [US1] Dapper `FileEntryRepository` + `ReferenceDataReader` (reuse `CatalogSession`/`UnitOfWork`; hand-mapped rehydration; persist `name_key` and map the unique-index violation to the duplicate-name conflict, mirroring `FolderRepository`) in `src/AudioMam.Infrastructure/Persistence/` and DI registration in `src/AudioMam.Infrastructure/DependencyInjection.cs` → T008 green
- [X] T017 [US1] Endpoints POST `/folders/{folderId}/files` + GET `/files/{fileId}` and the `contents.files[]` extension in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (Catalog flag, ProblemDetails via `ApiProblems`) → T009 green

**Checkpoint**: US1 fully functional — quickstart Scenario 1 passes; MVP demoable.

---

## Phase 4: User Story 2 — Reference data: groups, category taxonomy, statuses (Priority: P2)

**Goal**: Manage groups + membership and a hierarchical category taxonomy; list the fixed status
set; referential integrity protects in-use values.

**Independent Test**: Quickstart Scenario 2 — build a taxonomy, list statuses, create files
referencing them; invalid references → 422; in-use/system category delete → 409; taxonomy reads
back intact across sessions.

### Tests for User Story 2 (write first — must fail)

- [X] T018 [P] [US2] Domain unit tests for `Category` (sibling name key case/NFC-insensitive; depth ≤10; system node refuses rename) in `tests/AudioMam.Tests/Domain/Catalog/CategoryTests.cs` and `Group` (name validity; idempotent add/remove member) in `tests/AudioMam.Tests/Domain/Identity/GroupTests.cs`
- [X] T019 [P] [US2] Application unit tests for category use cases (create root/child, duplicate sibling → conflict, depth>10 rejected, rename, delete refused while children/live-file references/system, cycle impossible), group use cases, and `ListStatuses` in `tests/AudioMam.Tests/Application/Catalog/ReferenceDataHandlersTests.cs`
- [X] T020 [P] [US2] Failing integration tests (category tree round-trip incl. Vietnamese labels + concurrent duplicate-sibling loses; group/membership round-trip; status seeds read) in `tests/AudioMam.Tests/Infrastructure/Catalog/ReferenceRepositoriesTests.cs`
- [X] T021 [P] [US2] Failing API contract tests (`/categories` tree + 409 codes `catalog.category.in_use`/duplicate/system, `/statuses` fixed set with `New` initial, `/groups` + `PUT`/`DELETE` membership idempotence, 404 shapes) in `tests/AudioMam.Tests/Catalog/ReferenceDataEndpointsTests.cs`

### Implementation for User Story 2

- [X] T022 [P] [US2] `CategoryName` value object + `Category` aggregate (`CreateRoot`/`CreateChild`/`Rename`, `IsSystem`, depth) in `src/AudioMam.Domain/Catalog/ValueObjects/CategoryName.cs` and `Category.cs`; port `ICategoryRepository` (+`IStatusReader` consolidated with `IReferenceDataReader`) in `src/AudioMam.Domain/Catalog/Ports/`
- [X] T023 [P] [US2] `GroupName` value object + `Group` aggregate (members set, idempotent add/remove) + `IGroupRepository` port in `src/AudioMam.Domain/Identity/` → T018 green
- [X] T024 [US2] Category + status use cases (`CreateCategory`, `RenameCategory`, `DeleteCategory` with in-use/children/system protection, `ListCategories` tree, `ListStatuses`) in `src/AudioMam.Application/Catalog/`
- [X] T025 [P] [US2] Group use cases (`CreateGroup`, `AddGroupMember`, `RemoveGroupMember`, `ListGroups`) in `src/AudioMam.Application/Identity/` → T019 green
- [X] T026 [US2] Dapper `CategoryRepository` + `GroupRepository` (+ status reads) in `src/AudioMam.Infrastructure/Persistence/` and DI registration in `src/AudioMam.Infrastructure/DependencyInjection.cs` → T020 green
- [X] T027 [US2] Endpoints `/categories`, `/categories/{categoryId}` (PATCH/DELETE), `/statuses` in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` and new `src/AudioMam.Api/Endpoints/GroupEndpoints.cs` for `/groups` + membership (Catalog flag) → T021 green

**Checkpoint**: US1 + US2 independently green; quickstart Scenarios 1–2 pass.

---

## Phase 5: User Story 3 — Group-based access permissions (Priority: P3)

**Goal**: Owner-managed per-folder group grants (browse/read/write/delete) with inheritance,
subtree override, owner ⇒ allow, multi-group union — enforced on every folder/file operation.

**Independent Test**: Quickstart Scenario 3 + the automated SC-004 matrix — every (actor, folder,
action) combination matches expected allow/deny with no content leakage on denial.

### Tests for User Story 3 (write first — must fail)

- [X] T028 [P] [US3] Domain unit tests for `FolderAccessPolicy` — full matrix: owner all-allow (folder & file owner), member allow per granted action only, non-member deny, child inherits, explicit child grants replace inherited (override), multi-group union, no-grants-anywhere → deny, empty-rights grant invalid in `tests/AudioMam.Tests/Domain/Catalog/FolderAccessPolicyTests.cs`
- [X] T029 [P] [US3] Application unit tests for `GetFolderAccess`/`SetFolderAccess` (owner-only mutation → denied for non-owner; unknown group → unresolved reference; empty rights → validation error; atomic replace) and enforcement wiring in existing use cases in `tests/AudioMam.Tests/Application/Catalog/FolderAccessHandlersTests.cs`
- [X] T030 [P] [US3] Failing integration tests for the grants store (replace-set round-trip, ancestor-chain read order) in `tests/AudioMam.Tests/Infrastructure/Catalog/FolderAccessStoreTests.cs`
- [X] T031 [P] [US3] Failing API contract tests — GET/PUT `/folders/{id}/access` (204/400/403/404/422) plus the end-to-end SC-004 allow/deny matrix using extra users/groups seeded at the repository level (denied reads return the not-found shape with no protected content) in `tests/AudioMam.Tests/Catalog/FolderAccessEndpointsTests.cs`

### Implementation for User Story 3

- [X] T032 [US3] `AccessRight` enum + `AccessGrant` value object (group subject, non-empty rights) in `src/AudioMam.Domain/Catalog/ValueObjects/AccessGrant.cs`
- [X] T033 [US3] `FolderAccessPolicy` domain service (pure evaluation per research §4: owner ⇒ allow; first ancestor with explicit grants decides; union across actor's groups; else deny) in `src/AudioMam.Domain/Catalog/FolderAccessPolicy.cs` → T028 green
- [X] T034 [US3] Ports `IFolderAccessReader` (grants along folder→root chain; actor memberships via `IGroupRepository`) + `IFolderAccessWriter` (atomic replace-set) in `src/AudioMam.Domain/Catalog/Ports/`
- [X] T035 [US3] `GetFolderAccess` + `SetFolderAccess` use cases (owner-only mutation) in `src/AudioMam.Application/Catalog/` and permission enforcement added to existing use cases — `CreateFolder` (child: write on parent), `RenameFolder`, `DeleteFolder`, `BrowseFolder`, `ListRootFolders` (filter to accessible), `CreateFileEntry` (write), `GetFileEntry` (read) → T029 green
- [X] T036 [US3] Dapper `FolderAccessStore` in `src/AudioMam.Infrastructure/Persistence/FolderAccessStore.cs` + DI registration → T030 green
- [X] T037 [US3] Endpoints GET/PUT `/folders/{folderId}/access` in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (Catalog flag; PUT owner-only) → T031 green

**Checkpoint**: All three stories independently functional; owner-only staging behavior unchanged
(zero regression — single seeded user owns everything).

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T038 [P] Performance guard tests per SC-006/SC-007 — seed ~10k file entries across a depth-3 tree, assert `contents` on a 100-item folder < 2 s and 10 concurrent authenticated users complete a mixed workload without errors in `tests/AudioMam.Tests/Catalog/CatalogPerformanceTests.cs`
- [X] T039 [P] Update `docs/architecture/overview.md` — catalog data model completion, reference data, permission evaluation model (Principle VII)
- [X] T040 Verify architecture test still enforces the onion over the new Domain/Application/Infrastructure types in `tests/AudioMam.Tests/Architecture/` (extend coverage if the new namespaces aren't matched)
- [X] T041 Run quickstart Scenarios 1–3 manually against the compose stack (`infrastructure/docker/docker-compose.yml`), including the API-restart persistence check, and record the documented manual test note (`sample input → expected result`) per constitution Principle I in `specs/014-data-model-completion/quickstart.md`
- [X] T042 Final sweep: full `dotnet test tests/AudioMam.Tests` green; confirm `docs/api/audiomam-api.openapi.yaml` matches shipped endpoints exactly; confirm Catalog-flag-off returns the flag-disabled response for every new endpoint (Principle III)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (P1)** → none. **Foundational (P2)** → T001 recommended first (contract-first), T002 blocks T004/T005; T003/T004 parallel after T002's seed constants are fixed.
- **User stories** → all require Phase 2. US1 has no story dependencies (MVP). US2 is independent of US1 (uses seeded reference data + its own aggregates). US3 depends on **US1 existing use cases** for enforcement wiring (T035 touches `CreateFileEntry`/`GetFileEntry`) — implementable after US1; its policy/domain tasks (T028/T032–T034) can start right after Phase 2.
- **Polish** → after desired stories complete (T038 needs US1; T042 needs everything).

### User Story Dependencies

- **US1 (P1)**: Foundational only.
- **US2 (P2)**: Foundational only (independent of US1; delete-protection tests that reference live files can create them via the repository, or run after US1 for API-level coverage).
- **US3 (P3)**: Foundational + US1 (enforcement touches US1 use cases); domain policy work independent.

### Within Each Story

Tests (fail) → value objects → aggregates/ports → use cases → Dapper adapters + DI → endpoints.
One aggregate per transaction; no cross-story file conflicts except the shared
`CatalogEndpoints.cs`, `CatalogDtos.cs`/`CatalogErrors.cs`, and `DependencyInjection.cs` —
sequence tasks touching those (T017 / T027 / T037; T016 / T026 / T036) rather than parallelizing
across stories.

### Parallel Opportunities

- Phase 2: T003 ∥ T004 ∥ T043 (after T002 fixes seed UUIDs and the depth CHECK).
- Per story, all test-authoring tasks are parallel: T006–T009 ∥, T018–T021 ∥, T028–T031 ∥.
- US1: T010 ∥ T012 after tests; US2: T022 ∥ T023, T024 ∥ T025.
- With two developers after US1: one takes US2, the other US3 (policy/domain first, enforcement last).

## Parallel Example: User Story 1

```text
# After Phase 2, launch US1's failing tests together:
T006 FileEntryTests.cs | T007 FileEntryHandlersTests.cs | T008 FileEntryRepositoryTests.cs | T009 FileEndpointsTests.cs
# Then implement bottom-up: T010 ∥ T012 → T011 → T013 → T014/T015 → T016 → T017
```

## Implementation Strategy

**MVP first**: Phases 1–2, then US1 only → validate quickstart Scenario 1 → demoable increment
(Sprint 9's browser is unblocked at this point). Then US2 → Scenario 2 → demo. Then US3 →
SC-004 matrix → demo. Each story lands green and flag-gated without breaking prior stories;
staging behavior stays owner-only (zero regression) until real multi-user auth arrives.
