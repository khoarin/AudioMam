# Implementation Plan: Data Model Completion — Files, Reference Data & Permissions (Sprint 8)

**Branch**: `main` (spec directory `014-data-model-completion`) | **Date**: 2026-07-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-data-model-completion/spec.md`

## Summary

Sprint 8 (roadmap v2.1) closes the data-model gaps left after features 002/004 delivered the
folder tree: **file catalog entries** with metadata and creation defaults (create-and-read only),
the **reference data** they depend on (groups with membership, a hierarchical category taxonomy,
a fixed seeded status set), and **group-based per-folder access permissions** with inheritance,
owner-always-allowed evaluation, and enforcement on every catalog operation. Technical approach:
extend the existing **Catalog** bounded context (and the `Identity` context with `Group` +
primary-group membership) in the .NET 10 DDD onion under `src/`; realize the design feature 002
already planned but never implemented (`FileEntry`, `Category`, `Status`, `AccessGrant`,
`FolderAccessPolicy`); ship one Flyway migration (`V4`) that creates the reference/permission
tables, adds the missing foreign keys to the existing `catalog.files` stub table, and seeds the
defaults; expose everything through OpenAPI-first endpoints behind the existing `Catalog` feature
flag. No new UI (Sprint 9), no restore operation (Sprint 10), no status transitions (Sprint 11).

## Technical Context

**Language/Version**: Back-end C# on .NET 10 (LTS). No front-end work this sprint (file browser UI
is Sprint 9).

**Primary Dependencies**: ASP.NET Core Minimal APIs + OpenAPI, **Dapper + Npgsql** (hand-written
SQL, Infrastructure only), **Flyway** (versioned SQL migrations, run externally — CLI/Docker),
Microsoft.FeatureManagement (existing `Catalog` flag), Serilog (existing). Tests: xUnit +
FluentAssertions (pinned Apache-2.0 7.x), NSubstitute, **Testcontainers for PostgreSQL** +
`WebApplicationFactory` for integration/contract tests. No AutoMapper — DTOs stay flat and
hand-mapped. All choices carry over from feature 002; no new dependency is introduced.

**Storage**: **PostgreSQL** (existing since feature 004). New versioned migration
`V4__catalog_reference_permissions.sql` under `infrastructure/postgres/migration/`: reference
tables (`groups`, `group_members`, `categories`, `statuses`, `folder_access_grants`), foreign keys
for the existing `catalog.files` columns (`group_id`, `category_id`, `status_id`, `owner_id` →
seeded user), and deterministic seed rows (default group, "Uncategorized" category, fixed status
set, Sprint-0 user + membership).

**Testing**: Test-first per Principle VIII. Domain/Application unit tests framework-free (folder
access policy, FileEntry defaults, category tree invariants); Infrastructure integration tests via
Testcontainers PostgreSQL (repositories, migration, seeds); API contract tests via
`WebApplicationFactory` (endpoints, ProblemDetails codes, permission allow/deny matrix per SC-004).

**Target Platform**: Linux containers (Docker), on-prem or cloud via connection string — unchanged.

**Project Type**: Web application (multi-module monorepo); this sprint touches `src/`, `tests/`,
`infrastructure/postgres/migration/`, and `docs/api/` only.

**Performance Goals**: Browse a folder of ≤100 items (subfolders + files) within 2 s while holding
~10k file entries and folder depth ≤3 (SC-006); ≥10 concurrent users without degradation (SC-007).

**Constraints**: Create-and-read-only file entries (no update/restore endpoints this sprint —
clarifications 2/4); fixed system-defined status set (clarification 3); grants managed by folder
owner only, reference data open to any authorized user (clarification 1); owner ⇒ allow, union of
group grants, subtree override semantics (FR-011/FR-012); referential integrity with
deletion-protection for in-use reference data (FR-010); Unicode/NFC handling identical to folders
(FR-014) with **file-name uniqueness within a folder** (FR-003) and **folder depth tightened to
≤3** (FR-017, domain + CHECK constraint change); OpenAPI-first under `docs/api/` (Principle VI);
`Catalog` feature-flag gating (Principle III).

**Scale/Scope**: Small tier — ≤100 items/folder, folder depth ≤3 (categories ≤10), ~10k file
entries, ≥10 concurrent users (carried from feature 002; depth tightened per clarification).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Each user story demoable end-to-end via API on staging: P1 file create→read-back, P2 taxonomy/groups round-trip, P3 allow/deny matrix; quickstart documents manual scenarios | PASS |
| II | Verified Against Standard Sample Media | Catalog records only — no audio consumed (applies from Sprint 9); Vietnamese Unicode text exercised in names/titles/labels | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | All new endpoints behind the existing `Catalog` flag; existing folder/workspace endpoints unchanged in shape (contents response gains a `files` array additively); CI gate blocks regressions | PASS |
| IV | Non-Destructive Editing | No audio editing; deletion remains soft-delete; no destructive operations added | PASS (editing N/A) |
| V | Performance Budgets as Acceptance Gates | SC-006 (2 s browse @ 100 items / 10k catalog) and SC-007 (10 users) are acceptance criteria with tests | PASS |
| VI | Repository Architecture & API-First | Layout extended, not reshaped; OpenAPI authored in `docs/api/`; migration under `infrastructure/postgres/migration/` | PASS |
| VII | Living Documentation | research/data-model/contracts/quickstart produced; `docs/api/` + architecture overview updated in DoD | PASS |
| VIII | Test-First Development | Tasks ordered test-first; permission-matrix tests written before the policy implementation; architecture test still guards the onion | PASS |

**Back-end DDD (constitution-csharp-backend.md)**: Realizes the feature-002 design in the existing
`Catalog` context: aggregates `FileEntry`, `Category`; reference data `Status`; `Group` aggregate
in `Identity` with membership; value objects (`FileName`, `FileTitle`, `AccessRight`,
`AccessGrant`, typed ids) — no primitive obsession; **`FolderAccessPolicy` domain service**
computes effective rights (owner ⇒ allow; else union of group grants from the nearest ancestor
with explicit grants); repository ports in Domain (`IFileEntryRepository`, `ICategoryRepository`,
`IGroupRepository`, `IStatusReader`, `IFolderAccessReader`), Dapper adapters in Infrastructure
reusing the existing `CatalogSession`/`UnitOfWork`; aggregates rehydrated explicitly (no public
setters); ProblemDetails with stable locale-independent codes via the existing `ApiProblems`
helper. **No violations.**

**Result**: No violations. Complexity Tracking not required. *(Post-design re-check after Phase 1:
still PASS — no new projects, no new dependencies, one migration, additive API surface.)*

> Drift note (Principle VII): feature 002's plan designed `FileEntry`/`Category`/`Status`/grants
> but implementation stopped at `Folder` (the roadmap's shell phase took priority); the `V2`
> migration left `catalog.files` as a stub with dangling `group_id`/`category_id`/`status_id`.
> This sprint reconciles that drift — the stub table gains real foreign keys, and the
> `InMemoryUserRepository` user is seeded into the database so ownership references resolve.

## Project Structure

### Documentation (this feature)

```text
specs/014-data-model-completion/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── catalog-data-api.openapi.yaml   # Design-time contract (merges into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new in this feature.

```text
docs/api/audiomam-api.openapi.yaml      # + files, groups, categories, statuses, access paths

src/
├── AudioMam.Domain/
│   ├── Identity/
│   │   ├── AuthorizedUser.cs           # + PrimaryGroupId
│   │   ├── **Group.cs**                # NEW aggregate: name, members (UserId set)
│   │   └── Ports/**IGroupRepository.cs**
│   └── Catalog/
│       ├── Folder.cs                   # shape unchanged; max depth 10 → 3 (FR-017)
│       ├── **FileEntry.cs**            # NEW aggregate (folder, name, title, owner, group,
│       │                               #   category, status, soft-delete)
│       ├── **Category.cs**             # NEW aggregate (taxonomy node, parent, depth ≤10)
│       ├── **Status.cs**               # NEW reference value (fixed seeded set)
│       ├── **FolderAccessPolicy.cs**   # NEW domain service: effective-rights evaluation
│       ├── ValueObjects/               # + **FileName, FileTitle, CategoryName, AccessRight,**
│       │                               #   **AccessGrant, FileId, CategoryId, StatusId, GroupId**
│       └── Ports/                      # + **IFileEntryRepository, ICategoryRepository,**
│                                       #   **IStatusReader, IFolderAccessReader/Writer**
├── AudioMam.Application/
│   ├── Catalog/                        # + **CreateFileEntry, GetFileEntry,**
│   │                                   #   **CreateCategory, RenameCategory, DeleteCategory,**
│   │                                   #   **ListCategories, ListStatuses,**
│   │                                   #   **SetFolderAccess, GetFolderAccess**
│   │                                   #   BrowseFolder extended to include files +
│   │                                   #   permission checks added to existing folder use cases
│   └── Identity/                       # + **CreateGroup, AddGroupMember, RemoveGroupMember,**
│                                       #   **ListGroups**
├── AudioMam.Infrastructure/
│   └── Persistence/                    # + **FileEntryRepository, CategoryRepository,**
│                                       #   **GroupRepository, StatusReader, FolderAccessStore**
│                                       #   (Dapper; reuse CatalogSession/UnitOfWork)
│                                       #   InMemoryUserRepository → seeded-id alignment
└── AudioMam.Api/
    └── Endpoints/
        ├── CatalogEndpoints.cs         # + file/category/status/access endpoints (Catalog flag)
        └── **GroupEndpoints.cs**       # group + membership endpoints (Catalog flag)

infrastructure/postgres/migration/
└── **V4__catalog_reference_permissions.sql**  # groups, group_members, categories, statuses,
                                               # folder_access_grants; FKs onto catalog.files;
                                               # deterministic seeds

tests/AudioMam.Tests/
├── Domain/Catalog/                     # + FileEntry defaults/invariants, Category tree,
│                                       #   FolderAccessPolicy matrix (unit)
├── Domain/Identity/                    # + Group membership invariants
├── Application/Catalog/                # + use-case orchestration w/ substituted ports
├── Infrastructure/Catalog/             # + repository round-trips vs Testcontainers PostgreSQL
└── Catalog/                            # + endpoint contract tests incl. SC-004 allow/deny matrix
```

**Structure Decision**: Extend the existing constitution-mandated onion in place. No new projects,
schemas beyond `catalog`/`identity` tables, or dependencies. The `catalog.files` stub table from
`V2` is completed (FKs + seeds) rather than replaced, so feature-004's by-name listing keeps
working. The OpenAPI source of truth in `docs/api/` is extended additively.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
