# Phase 0 Research: Data Model & Folder Management (Sprint 1)

All Technical Context unknowns are resolved below. Each entry: **Decision / Rationale /
Alternatives considered.**

## 1. Storage technology and timing (the spec's deferred decision)

**Decision**: Introduce **PostgreSQL** as the system database **now, in Sprint 1**, accessed via
**Dapper + Npgsql** (hand-written SQL) confined to `AudioMam.Infrastructure`. The first SQL
migration is authored under `infrastructure/postgres/migration/`. (Data-access library choice —
Dapper vs. EF Core — is its own decision; see §1a.)

**Rationale**:
- Sprint 1 is the roadmap's "Data model & **file storage**" sprint, and the spec makes durable
  round-trip persistence a hard acceptance behavior (SC-001/SC-002: structures survive a restart).
  In-memory cannot satisfy that.
- The main constitution names PostgreSQL as the planned DB (cross-platform hybrid deploy, strong
  Unicode/Vietnamese full-text & collation), and Sprint 0 already scaffolded
  `infrastructure/postgres/migration/` empty. This is the moment it's filled.
- PostgreSQL gives first-class Unicode normalization/collation, directly serving FR-006 (case-
  insensitive, Unicode-normalized name uniqueness) and FR-011 (Vietnamese round-trip).

**Alternatives considered**:
- *Keep in-memory (as Sprint 0)* — rejected: fails SC-002 (no durability across restart); defers the
  inevitable and creates throwaway code.
- *File/snapshot persistence* — rejected: re-implements a database poorly; no transactional
  integrity, no Unicode collation, no query story for browse/scale.
- *SQLite* — rejected: weaker Unicode collation/normalization story and diverges from the production
  target; would make integration tests non-representative.

**Drift reconciliation (Principle VII)**: A Sprint 0 note placed the DB at "Sprint 4". The master
`plan.md` and this spec supersede it. Recorded in plan.md Constitution Check; the Sprint 0
`InMemoryUserRepository` is left intact this sprint (keeps Sprint 0 tests green); migrating Identity
onto the DB is an optional follow-up, not required for Sprint 1 acceptance.

## 1a. Data-access library: Dapper (not EF Core)

**Decision**: Use **Dapper** (a micro-ORM) with **hand-written SQL** as the persistence adapter,
**not EF Core**, per the user's direction. Companion choices to fill the gaps EF would otherwise
provide:
- **Migrations**: plain, **versioned SQL scripts** (`V<n>__<desc>.sql`) under
  `infrastructure/postgres/migration/`, applied by **Flyway** (official Docker image, run in CI and at
  deploy — not in-process). In dev/staging it runs as a **docker-compose `flyway` service** that
  waits for the `postgres` healthcheck (`depends_on: condition: service_healthy`), runs `migrate`,
  and exits; the `api` service starts only after it (`condition: service_completed_successfully`).
  Scripts are the source of truth — a natural fit for the constitution's "schema ships as migration
  scripts" rule (§VIII / Principle VI). No ORM-generated migrations.
- **Seed / init data**: handled as a Flyway **seed script** (`V4__seed_reference.sql`, or a
  repeatable `R__seed.sql`), NOT Postgres `/docker-entrypoint-initdb.d`. Rationale: initdb scripts
  only run on first-volume creation and do not apply to managed/cloud databases, whereas Flyway runs
  identically on-prem and in cloud (FR-011) — one mechanism, one source of truth, every environment.
- **Unit of work / transaction boundary**: an explicit `IUnitOfWork` backed by `IDbConnection` +
  `IDbTransaction` (Infrastructure), opened/committed by the Application use case — replacing EF's
  implicit change tracking, so "one aggregate per transaction" (§III) stays explicit.
- **Aggregate rehydration**: repositories run SQL and **hand-map rows → aggregates** (including the
  owned `Grants` collection via a second query / multi-map), returning fully-rehydrated aggregates
  (§VII); persistence concerns (concurrency token via a `version`/`xmin` column) stay in
  Infrastructure.

**Rationale**: Honours the explicit user preference. Dapper keeps SQL visible and predictable
(helpful for the Unicode-collation index and the partial unique index this feature needs), has a
tiny surface, and arguably **strengthens persistence ignorance** — no ORM types, change-tracker, or
`IQueryable` exist anywhere near the Domain. The constitution names EF Core only as an *example*
mapping technology (§VIII), so Dapper is fully compliant.

**Trade-offs accepted**: more hand-written SQL and manual mapping; no automatic change tracking or
LINQ querying; migrations are authored by hand. Acceptable at this scale and mitigated by
integration tests against a real database (§8).

**Alternatives considered**:
- *EF Core* — rejected per user direction (previously the plan's choice; superseded).
- *Dapper without a migration runner (ad-hoc SQL)* — rejected: loses ordered, repeatable schema
  evolution; Flyway gives deterministic, versioned, idempotent application of the scripts with a
  schema-history table.
- *FluentMigrator / DbUp (in-process .NET runners)* — rejected: the constitution wants migration
  **scripts** as the source of truth, and Flyway's versioned plain-SQL scripts + external CLI/Docker
  execution keep SQL canonical and decoupled from the app runtime (run in CI/deploy).

## 1b. Object mapping: hand-mapped flat DTOs (no AutoMapper this sprint)

**Decision**: Map domain aggregates to response DTOs with **explicit, hand-written `ToDto()`
mappers** in the Application layer. **No AutoMapper is introduced in Sprint 1.** Every Catalog DTO
(`FolderDto`, `FileDto`, `CategoryDto`, `StatusDto`, `FolderContentsDto`) is **small and flat**, so
a one-line manual map is clearer and debuggable. **Aggregate rehydration (DB row → aggregate) stays
explicit** in the Dapper repositories via factory/reconstitution; nothing constructs an aggregate by
reflection. Inbound request DTO → command mapping is trivial and explicit too.

**Rationale**: The back-end constitution §VI mapping discipline restricts a mapping library
(AutoMapper) to **complicated/large object graphs — not small/flat DTOs**. Sprint 1 has only flat
DTOs, so adopting AutoMapper here would contradict that rule and add a dependency for no benefit.
Hand mapping also keeps the rich, always-valid domain (§II/§IV) intact — no public setters or
parameterless constructors are introduced to satisfy a mapper.

**When AutoMapper would be revisited**: if a later sprint introduces a genuinely complex projection
(deep/nested graphs, many fields), AutoMapper **14.x (MIT)** is the approved tool — pinned to 14.x
and never the **commercial v15+**; CI should pin the exact version (and ideally a license guard) so
a transitive bump cannot pull the commercial release. Adoption would be outbound (domain→DTO) only,
profiles in the Application layer with an `AssertConfigurationIsValid()` test, never for rehydration.

**Alternatives considered**:
- *AutoMapper for the flat Sprint 1 DTOs* — rejected: conflicts with constitution §VI (library only
  for complicated objects) and adds a dependency for a one-line map. (Supersedes the earlier
  "AutoMapper for DTOs only" decision, which predated the §VI mapping-discipline amendment.)
- *AutoMapper for rehydration* — rejected: would force public setters/anemic models (§II/§IV).

## 2. Aggregate boundaries (DDD §III)

**Decision**: Three aggregate roots in the `Catalog` context, each referenced **by typed id**:
- **Folder** — root of the storage tree. Holds its own `FolderName`, `ParentId?`, `OwnerId`,
  `IsPersonal`, soft-delete state, and its **own** `AccessGrant` set (grants are owned by the
  folder, not a separate aggregate).
- **FileEntry** — catalog record; holds `FolderId`, `OwnerId`, and metadata (title, `GroupId`,
  `CategoryId`, `StatusId`) — all references by id.
- **Category** — a node in the classification taxonomy (`ParentId?`); reference data.

`Group` (and `UserId`) extend the existing **Identity** context. `Status` is small reference data
in `Catalog` (a code+name lookup; the state machine is S10).

**Rationale**: Each folder is independently created/renamed/deleted, so a folder is its own
consistency boundary; the tree is a set of `Folder` aggregates linked by `ParentId` (constitution:
reference other aggregates by identity, keep aggregates small). Making the whole tree one aggregate
would violate "small aggregates" and serialize unrelated edits.

**Alternatives considered**:
- *Whole folder tree as one aggregate* — rejected: unbounded size, contention, breaks one-aggregate-
  per-transaction.
- *AccessGrant as its own aggregate* — rejected: grants have no life independent of their folder;
  they are part of the Folder invariant (owner cannot be locked out).

## 3. Folder-name uniqueness: case-insensitive + Unicode-normalized (FR-006)

**Decision**: Normalize names to **Unicode NFC** on the domain `FolderName` value object
(construction-time), then enforce uniqueness within a parent using a **case-insensitive** match. At
the DB level, back it with a unique index on `(ParentId, normalized_name)` using a case-insensitive
collation (PostgreSQL `citext` or a non-deterministic ICU collation), filtered to non-deleted rows.

**Rationale**: Two-layer guard — the domain rejects on read-back race-free within a transaction, and
the DB unique index is the ultimate arbiter under concurrency (handles the "two simultaneous creates"
edge case: at most one succeeds; the loser maps to a 409). NFC makes composed vs. decomposed
Vietnamese diacritics compare equal.

**Alternatives considered**: case-sensitive exact (rejected — clarified against); application-only
check without a DB constraint (rejected — loses the concurrency guarantee).

## 4. Soft-delete (FR-004)

**Decision**: Model deletion as a non-destructive **soft-delete**: a `DeletedAt`/`IsDeleted` marker
on `Folder` and `FileEntry`. Deleting a folder soft-deletes the folder **and cascades the marker to
its descendant folders and files** as one unit. All browse/lookup queries filter out deleted rows;
the unique-name index is partial (non-deleted only) so a name can be reused after delete.

**Rationale**: Satisfies the clarified recoverable-delete with minimal surface; the full multi-file
trash UI/restore workflow is Sprint 7 and will build on this marker. Keeping a recursive marker
cascade (not a hard delete) preserves recoverability and referential integrity.

**Alternatives considered**: hard delete (rejected — not recoverable, clarified against); refuse
non-empty delete (rejected — clarified against); separate Trash table/move (rejected for Sprint 1 —
heavier; deferred to S7).

## 5. Access-rights evaluation with inheritance + owner rule (FR-010)

**Decision**: A Domain service **`FolderAccessPolicy`** computes effective rights for an
(actor, folder, action): **owner ⇒ allow**; otherwise walk the folder's ancestor chain collecting
the nearest explicit `AccessGrant` set (a child's explicit grants override inherited ones), union
the actor's direct + group grants, and allow iff the requested `AccessRight` is present. `FileEntry`
access derives from its containing folder.

**Rationale**: Pure, framework-free, unit-testable decision logic in the Domain (the SC-008 matrix
is a domain unit test). Ancestor walk is bounded by depth ≤10 (cheap). Owner-first short-circuit
guarantees no lockout.

**Alternatives considered**: per-file ACLs (rejected — out of scope; folder-derived is the clarified
model); precomputed/denormalized effective-rights table (rejected — premature at small scale; revisit
in H1 if needed).

## 6. Category taxonomy & Status as reference data (FR-009)

**Decision**: `Category` is a hierarchical aggregate (`ParentId?`) seeded with a root
**"Uncategorized"** node used as the default. `Status` is a seeded reference lookup with an initial
default status (e.g., `New`). Both are seeded by the first migration.

**Rationale**: Matches the clarified hierarchical-category decision and the "optional metadata takes
sensible defaults" decision (FR-008). The status **state machine** is explicitly S10, so Sprint 1
only needs the value + default.

**Alternatives considered**: flat category (rejected — clarified against); status as a C# enum
(rejected — not extensible without redeploy; reference data keeps it data-driven for S10).

## 7. Metadata: required vs. optional at creation (FR-008)

**Decision**: `FileEntry.Create` requires **name + owner**; `group`, `category`, `status` are
optional and default at creation to the owner's primary group, the "Uncategorized" category node,
and the initial status respectively. The metadata shape is kept open for extension (new fields
added later without reshaping the aggregate).

**Rationale**: Directly encodes the clarification; keeps the create contract low-friction while the
record stays complete and valid (rich, always-valid domain type).

## 8. Testing strategy (Principle VIII, DDD §XII)

**Decision**:
- **Domain/Application unit tests** with no infrastructure: folder/file/category invariants,
  `FolderName` normalization/validation, `FolderAccessPolicy` decision matrix (SC-008), use-case
  orchestration with ports substituted via **NSubstitute** (free/BSD) — or hand-rolled in-memory
  fakes where a reusable real fake reads better (e.g., an in-memory `IFolderRepository`). These are
  the primary safety net and are written first (red). **Moq is avoided** (SponsorLink history); no
  commercial mocking tools.
- **Infrastructure/API integration tests** with **Testcontainers PostgreSQL** + `WebApplicationFactory`:
  the create→read-back round trip across a real DB and restart (SC-001/SC-002), Vietnamese round-trip
  (SC-003), uniqueness/concurrency (409), browse performance smoke (SC-006), authz denials (SC-005).
- **Architecture test** extended to assert the onion dependency rule across the new `Catalog` code.

**Rationale**: Constitution mandates framework-free fast Domain/Application tests plus real-DB
integration where it matters; Testcontainers makes integration representative without a shared DB.

**Licensing constraint (firm)**: assertion and mocking libraries stay **free**. **FluentAssertions is
pinned to the Apache-2.0 7.x line** (v8+ is commercially licensed — do NOT upgrade); **NSubstitute**
(free/BSD) is the mocking library; **Moq is avoided** (SponsorLink history) and no commercial mocking
tools (JustMock/Typemock) are used. If a free assertion path beyond 7.x is ever needed, the
drop-in fork **AwesomeAssertions** is the fallback — not a FluentAssertions v8 license.

**Alternatives considered**: mocking `IDbConnection`/Dapper for "integration" (rejected — would not
exercise the real SQL, Unicode collation, or unique/partial indexes the feature depends on, masking
the very behaviors under test); a shared dev database (rejected — non-isolated, flaky); SQLite
(rejected — different SQL dialect and collation semantics than the PostgreSQL target, so tests would
be non-representative). Testcontainers runs the **same** hand-written SQL against real PostgreSQL.

## 9. Feature-flag gating & zero regression (Principle III)

**Decision**: Register a `Catalog` feature flag (Microsoft.FeatureManagement, already wired in
Sprint 0); all new `CatalogEndpoints` are gated so the work stays hidden until accepted and cannot
destabilize Sprint 0 paths. CI build/test gate (existing) blocks regressions.

**Rationale**: Direct application of the constitution's feature-flag mandate; Sprint 0 endpoints and
tests remain untouched and green.

## 10. API shape (OpenAPI-first, Principle VI)

**Decision**: Extend `docs/api/audiomam-api.openapi.yaml` with `Catalog` paths (folders, files,
categories, access grants) and schemas; the feature's design-time copy lives in
`contracts/catalog-api.openapi.yaml`. Errors use RFC 7807 ProblemDetails with stable,
locale-independent `code`s (DDD §XI); the client localizes (no server-side localization).

**Rationale**: Contracts authored first as the source of truth the Sprint 3 UI / mobile / search
streams build against; stable codes keep the back-end locale-independent (FR-011/FR-013).
