# Implementation Plan: Data Model & Folder Management (Sprint 1)

**Branch**: `002-data-model-folder-management` | **Date**: 2026-06-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-data-model-folder-management/spec.md`

## Summary

Sprint 1 builds the durable data foundation the whole system plugs into: a **Catalog** bounded
context that organizes content in a folder tree, records files with extensible metadata, and
governs access with Dalet-style per-folder rights — all persisted so a folder tree can be created
and read back intact across restarts. Technical approach: extend the existing .NET 10 / DDD onion
solution under `src/` with a new `Catalog` bounded context (and a small extension of `Identity`
for `Group`/`UserId`); introduce **real persistence now** with **PostgreSQL accessed via Dapper**
(a micro-ORM with hand-written SQL) behind domain-owned repository ports (the first SQL migration
lands under `infrastructure/postgres/migration/`, which Sprint 0 scaffolded empty); expose folder/file/
category/access capabilities as an OpenAPI-first HTTP API gated behind a `Catalog` feature flag.
No Web UI (Sprint 3), no audio media (Sprint 4), no Dalet/Netia integration (Sprint 11) — only the
data shape and service-level operations, exercised programmatically and through the contract.

This resolves the spec's one deferred decision (storage technology/timing): Sprint 1 is the
"data model & file storage" sprint, durable round-trip persistence is a hard acceptance behavior
(SC-001/SC-002), and the constitution already names PostgreSQL with a pre-scaffolded migration
folder — so the real database is introduced here, superseding a stale Sprint 0 note that placed it
later. See [research.md](research.md).

## Technical Context

**Language/Version**: Back-end C# on .NET 10 (LTS). No front-end work this sprint (UI is Sprint 3).

**Primary Dependencies**: ASP.NET Core Minimal APIs + OpenAPI (Swashbuckle), **Dapper + Npgsql**
(hand-written SQL over ADO.NET, Infrastructure layer only), **Flyway** to apply versioned SQL
migration scripts (CLI/Docker, run in CI and deploy — not in-process), Microsoft.FeatureManagement (the `Catalog` flag), Serilog (existing). **No AutoMapper this sprint** — Catalog DTOs are flat and hand-mapped (back-end §VI); AutoMapper 14.x (MIT) stays the approved choice for a future complex projection. Tests: xUnit +
**FluentAssertions (pinned to the Apache-2.0 7.x line — NOT the commercial v8+)**, **NSubstitute**
(free/BSD — substituting domain ports in Application unit tests; hand-rolled in-memory fakes for
repositories where clearer), **Testcontainers for PostgreSQL** for integration tests against a real
containerized database.

**Storage**: **PostgreSQL** (introduced this sprint). Chosen for cross-platform hybrid deploy and
strong Unicode/Vietnamese collation & normalization support (needed for FR-006/FR-011). Data access
uses **Dapper with hand-written SQL** (per the user's direction — not EF Core), confined to
`AudioMam.Infrastructure`; the Domain stays persistence-ignorant (no Dapper/ADO.NET types escape
Infrastructure). Schema ships as **versioned SQL migration scripts** under
`infrastructure/postgres/migration/`, applied by **Flyway**.

**Testing**: xUnit + FluentAssertions (**pinned 7.x, Apache-2.0 — not commercial v8+**) +
**NSubstitute** (free; substitutes domain ports — plus hand-rolled in-memory fakes for repositories
where a real fake reads better). Domain/Application
unit tests run with **no infrastructure** (framework-free, fast); Infrastructure/API integration
tests use `WebApplicationFactory` + a containerized PostgreSQL (Testcontainers). Test-first
(red→green→refactor) per Principle VIII. (Moq avoided — SponsorLink history; no commercial mocking.)

**Target Platform**: Linux containers (Docker), deployable on-premise and cloud from one image
(FR-011 carried forward). PostgreSQL runs as a container in dev/staging (compose) and as a managed/
hosted instance per environment via connection string only — no code change.

**Project Type**: Web application — multi-module monorepo; this sprint touches the back-end (`src/`)
and `infrastructure/` only.

**Performance Goals**: Browse a folder of ≤100 items within 2s while holding ~10k files and depth
≤10 (SC-006); sustain ≥10 concurrent authenticated users (SC-007). Larger-scale load → Hardening
(H1).

**Constraints**: Durable round-trip persistence across restarts (SC-001/SC-002); UTF-8/Unicode
correct end to end with case-insensitive, Unicode-normalized folder-name uniqueness within a parent
(FR-006/FR-011); soft-delete (recoverable) deletion (FR-004); owner-always-full + per-folder
group rights with inheritance (FR-010); OpenAPI-first contract under `docs/api/` (Principle VI);
feature-flag gating (Principle III); onion dependency rule enforced by project references + an
architecture test.

**Scale/Scope**: Small tier — ≤100 items/folder, depth ≤10, ~10k files total, ≥10 concurrent users.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Folder create→read-back is demoable end-to-end on staging; ships ≥1 automated test + 1 manual scenario (quickstart) | PASS |
| II | Verified Against Standard Sample Media | Non-audio catalog data → no PCM/BWF/MPEG1L2 fixtures; Vietnamese Unicode text **is** exercised in names/metadata | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | All new endpoints gated behind a `Catalog` feature flag; CI build/test gate blocks regressions; Sprint 0 paths untouched | PASS |
| IV | Non-Destructive Editing | No audio editing; deletion is non-destructive **soft-delete** (recoverable), consistent with the principle's spirit | PASS (editing N/A) |
| V | Performance Budgets as Acceptance Gates | SC-006 (2s browse @100 items / 10k catalog / depth 10) and SC-007 (10 users) are acceptance criteria | PASS |
| VI | Repository Architecture & API-First | Layout **extended** not reshaped; OpenAPI authored in `docs/api/`; first migration under `infrastructure/postgres/migration/` | PASS |
| VII | Living Documentation & Constitution Upkeep | research/data-model/contracts/quickstart produced; doc-sync (OpenAPI + architecture notes) in the DoD | PASS |
| VIII | Test-First Development | Tasks ordered test-first; Domain/Application unit tests precede implementation; architecture test guards the dependency rule | PASS |

**Back-end DDD (constitution-csharp-backend.md)**: New `Catalog` bounded context under
`AudioMam.Domain/Catalog`; aggregates (`Folder`, `FileEntry`, `Category`) referenced by typed ids;
rich, always-valid domain types; value objects (`FolderName`, `AccessGrant`, ids) avoid primitive
obsession; repository ports declared in Domain, **Dapper adapters in Infrastructure** (hand-written
SQL; no `IQueryable`/ADO.NET types leak out); an explicit **Dapper-based unit of work** owns the
transaction boundary (Application layer), satisfying one-aggregate-per-transaction without EF change
tracking; persistence ignorance (no Dapper/ADO.NET types in Domain); SQL migrations under
`infrastructure/postgres/migration/`; ProblemDetails with stable locale-independent codes at the
API edge. **Object mapping**: Sprint 1 DTOs are flat, so they are **hand-mapped** (`ToDto()`); **no
AutoMapper is introduced this sprint** — back-end §VI restricts a mapping library to complicated
object graphs (AutoMapper 14.x remains the approved choice if/when a complex projection appears).
**Aggregate rehydration from SQL stays explicit** (no public setters / parameterless constructors),
preserving the rich, always-valid domain (§II/§IV). **No violations** — the constitution's persistence-mapping example (§VIII) names EF Core
illustratively; Dapper is an equally valid Infrastructure adapter that arguably strengthens
persistence ignorance (no ORM types anywhere near the Domain).

**Result**: No violations. Complexity Tracking not required.

> Drift reconciliation (not a violation, recorded per Principle VII): Sprint 0 artifacts noted the
> real database arriving at "Sprint 4". The master roadmap (`plan.md`) makes Sprint 1 the data
> model & file-storage sprint, and this spec requires durable persistence as acceptance behavior.
> Introducing PostgreSQL here aligns code with the roadmap; the Sprint 0 note is superseded and the
> Sprint 0 `InMemoryUserRepository` may be migrated to the DB-backed repository in a follow-up
> (left intact this sprint to preserve Sprint 0's green tests; see research.md).

## Project Structure

### Documentation (this feature)

```text
specs/002-data-model-folder-management/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── catalog-api.openapi.yaml   # Design-time contract (canonical copy merges into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the Sprint 0 layout; **bold** = new in Sprint 1.

```text
docs/
└── api/
    └── audiomam-api.openapi.yaml   # source of truth — extended with Catalog paths/schemas

src/                                # .NET 10 back-end (DDD onion)
├── AudioMam.Domain/
│   ├── Identity/                   # existing; + UserId, + Group aggregate, + GroupId
│   ├── Catalog/                    # NEW bounded context
│   │   ├── Folder.cs               # aggregate root (name, ParentId, OwnerId, grants, soft-delete)
│   │   ├── FileEntry.cs            # aggregate root (FolderId, OwnerId, metadata)
│   │   ├── Category.cs             # aggregate root (taxonomy node, ParentId)
│   │   ├── Status.cs               # reference data (lifecycle value; state machine = S10)
│   │   ├── ValueObjects/           # FolderName, FileTitle, AccessRight, AccessGrant, *Id
│   │   ├── FolderAccessPolicy.cs   # domain service: effective rights (owner + inherited grants)
│   │   └── Ports/                  # IFolderRepository, IFileEntryRepository, ICategoryRepository, …
│   └── SharedKernel/               # existing (CorrelationId, …)
├── AudioMam.Application/
│   └── Catalog/                    # use cases: CreateFolder, BrowseFolder, DeleteFolder (soft),
│                                   #   CreateFileEntry, GetFile, GrantAccess, ListCategories …
│                                   #   (commands/queries + DTOs)
├── AudioMam.Infrastructure/
│   └── Persistence/
│       ├── NpgsqlConnectionFactory.cs  # opens connections (Infrastructure-only)
│       ├── DapperUnitOfWork.cs         # IDbConnection/IDbTransaction-backed UoW (txn boundary)
│       ├── Sql/                        # hand-written SQL + Dapper row→aggregate mappers
│       └── Repositories/               # Dapper adapters implementing the Domain ports
│                                       # (migrations run externally via Flyway — not in-process)
└── AudioMam.Api/
    └── Endpoints/
        └── CatalogEndpoints.cs     # folder/file/category/access endpoints (behind Catalog flag)

infrastructure/
├── docker/
│   └── docker-compose.yml          # + postgres service (healthcheck) and a `flyway` service
│                                   #   (depends_on postgres: service_healthy → runs `migrate` → exits);
│                                   #   api depends_on flyway: service_completed_successfully
└── postgres/
    ├── flyway.conf                 # Flyway config (locations → migration/, JDBC url per env)
    └── migration/                  # versioned SQL, per-story: V1__identity_baseline, V2__folders,
                                    #   V3__files_reference, V4__seed_reference, V5__access_grants
                                    #   (Flyway naming V<n>__<desc>.sql; was empty in Sprint 0)

tests/
└── AudioMam.Tests/
    ├── Domain/Catalog/             # unit: Folder/FileEntry/Category invariants, FolderAccessPolicy
    ├── Application/Catalog/        # unit: use-case orchestration (mocked ports)
    ├── Infrastructure/Catalog/     # integration: Dapper repositories vs containerized PostgreSQL
    └── Architecture/               # dependency-rule test extended to cover Catalog
```

**Structure Decision**: Extend the existing constitution-mandated layout. The back-end gains a new
`Catalog` bounded context (Domain → Application → Infrastructure/Api) plus a small `Identity`
extension (`Group`, `UserId`). Persistence moves from Sprint 0 in-memory stubs to Dapper +
PostgreSQL **inside Infrastructure only**; Domain/Application stay framework-free. The OpenAPI
source of truth in `docs/api/` is extended (not replaced), and the first DB migration is added
under the pre-existing `infrastructure/postgres/migration/`.

## Complexity Tracking

> No constitution violations — this section is intentionally empty. (The PostgreSQL introduction is
> a planned roadmap step and a documented drift reconciliation, not an added-complexity deviation.)
