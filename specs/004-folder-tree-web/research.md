# Phase 0 Research: Folder Tree on Web (Sprint 3)

All Technical Context items resolved; no open `NEEDS CLARIFICATION` remain (the spec's three
clarifications — free top-level nodes, basic file list, folder-move out of scope — are already
encoded). Decisions below are grounded in the actual repo state (Sprint 1 left the Catalog at the
Application layer) and the two constitutions.

## D1 — Sprint 3 completes the Catalog vertical slice (not UI-only)

- **Decision**: Implement, in this sprint, the **Catalog persistence + HTTP endpoints + two new use
  cases + contract merge** alongside the Web folder tree, so the feature runs end-to-end
  (UI → API → PostgreSQL).
- **Rationale**: Constitution Principle I requires every feature to be demoable and independently
  testable end-to-end on staging. Sprint 1 (002) shipped only the Catalog **Domain** (`Folder`
  aggregate with `Rename`, `FolderName`, `IFolderRepository`) and **Application** (`CreateFolder`,
  `BrowseFolder`, `DeleteFolder`) layers with unit tests — there is **no** persistence adapter,
  `IUnitOfWork` implementation, HTTP endpoint, or `docs/api/` merge. A "UI sprint" alone could not be
  demoed or pass its `create → rename → delete → reload` test. The spec anticipated this (FR-016 and
  the contract-first / rename assumptions: "add to the contract and service what the UI needs").
- **Alternatives considered**: (a) *Front-end against an in-memory/mock service* — rejected: fails
  durable reload/later-session persistence (FR-008/SC-001), violates Principle I, and defers the same
  back-end work. (b) *Split into a separate back-end sprint first* — rejected: the roadmap allocates
  one Sprint 3; the slice is small (folders only) and best delivered as one testable increment.

## D2 — Persistence: Dapper + Npgsql + PostgreSQL, schema via Flyway

- **Decision**: Implement `FolderRepository` (Dapper) and `UnitOfWork` in `AudioMam.Infrastructure`
  against the existing `IFolderRepository` / `IUnitOfWork` ports; create the `catalog` schema with a
  **Flyway** migration (`folders` table + a minimal `files` table for the by-name listing), including
  soft-delete columns.
- **Rationale**: The `IFolderRepository` XML doc already states "Implemented by a **Dapper** adapter in
  Infrastructure"; the dev **PostgreSQL + Flyway** compose and API port 5080 were just added
  (`8a18643`); the migration folder exists (`infrastructure/postgres/migration/.gitkeep`). Dapper keeps
  the Domain persistence-ignorant (raw SQL in Infrastructure only) per the back-end constitution.
  Soft-delete (FR-004) is a row-marker cascade — `SoftDeleteSubtreeAsync` updates the folder and all
  descendants (recursive CTE over `parent_id`).
- **Alternatives considered**: EF Core (rejected — no ORM mandated; port and back-end standard favor
  Dapper persistence-ignorance and explicit SQL/migrations); in-memory repository like Sprint 0's
  `InMemoryUserRepository` (rejected — no durability across sessions/restart, fails SC-001/FR-008).

## D3 — Two new Application use cases + two new port methods

- **Decision**: Add `RenameFolderHandler` (`RenameFolderCommand`) and `ListRootFoldersHandler`
  (`ListRootFoldersQuery`) in `AudioMam.Application/Catalog`; extend `IFolderRepository` with
  `UpdateAsync(Folder)` (persist a rename) and `GetRootsAsync(UserId owner)` (the tree's top level).
- **Rationale**: The `Folder` aggregate already exposes `Rename(FolderName)`; the handler loads the
  folder, runs the **same** case-insensitive/NFC sibling-uniqueness check used by `CreateFolderHandler`
  (`ExistsWithNameAsync(parentId, comparisonKey)`), calls `Rename`, and persists via `UpdateAsync` +
  `uow.SaveChangesAsync`. The tree needs to list a user's **root** folders (parentId = null); the
  existing port only has `GetChildrenAsync(parentId)`, so `GetRootsAsync(owner)` is added. Business
  rules stay in Domain/Application; endpoints stay thin.
- **Alternatives considered**: A single "get whole tree" query (rejected for D4's lazy-load reason); a
  generic `SaveAsync` upsert (rejected — explicit `AddAsync`/`UpdateAsync` is clearer and matches the
  existing repository style).

## D4 — Tree loading: lazy per-node expansion

- **Decision**: Load the **root** folders first (`GET /folders`), then a node's children **on
  expand** via the existing `GET /folders/{id}/contents`. Front-end caches each level under a
  hierarchical TanStack Query key.
- **Rationale**: Matches the small-tier scale (≤100 children, depth ≤10, ~10k total), keeps the
  initial paint light, and reuses the already-specified `contents` endpoint. The ~2 s budget (SC-008)
  is per level, which lazy loading satisfies naturally. No extra "whole tree" endpoint or over-fetch.
- **Alternatives considered**: Eager full-tree fetch (rejected — over-fetches at the 10k tier, needs a
  new endpoint, slower first paint); virtualization (deferred — unnecessary at ≤100 children per
  level; front-end §V says optimize only on a measured need).

## D5 — Accessible tree: custom WAI-ARIA `FolderTree` (no shadcn primitive)

- **Decision**: Build a small in-repo `FolderTree` / `FolderTreeItem` implementing the **WAI-ARIA
  Tree View** pattern (`role="tree"`/`treeitem`/`group`, `aria-expanded`, `aria-selected`, **roving
  tabindex**, Up/Down/Left/Right/Home/End keyboard nav), composed from owned components and tokens.
- **Rationale**: shadcn/ui and Radix provide no tree primitive; front-end §I permits a custom
  component "only when no suitable library exists," with the reason recorded — done here. A custom
  component is lighter and lower-risk than adding a third-party tree library, and still meets a11y
  (FR-014/§VI), types (§II), tokens (§VIII), and tests (§IX). Per-node actions (create child, rename,
  delete) use the existing shadcn `dropdown-menu`; dialogs use shadcn `dialog`.
- **Alternatives considered**: A third-party React tree (e.g., react-arborist) — rejected for bundle/
  maintenance/license cost vs. a ~2-component owned tree; nesting shadcn `sidebar`/`list` alone —
  rejected (cannot express tree roles/keyboard semantics accessibly).

## D6 — Server-confirmed writes, error-code → i18n mapping

- **Decision**: Create/rename/delete use TanStack Query `useMutation` and **invalidate** the affected
  `catalogKeys` queries on success (server-confirmed refetch), **not** optimistic cache writes.
  Validation uses **RHF + Zod**; server failures surface from the mutation's `ApiError.problem.code`
  mapped through an extended `errors.ts` to en/vi messages (toast for action errors, inline
  `aria-invalid`/`aria-describedby` for field-level conflicts like duplicate name).
- **Rationale**: FR-010 forbids leaving a false-positive optimistic change on screen and requires the
  tree to stay last-known-good on failure; invalidate-on-success is the simplest correct path
  (front-end §III allows optimistic only "with a correct rollback path" — not needed here). The
  back-end returns stable codes (`catalog.folder.duplicate_name`, `catalog.folder.invalid_name`,
  `catalog.folder.depth_exceeded`, `catalog.folder.not_found`, `catalog.access.denied`); the client
  owns localization (§VII). This extends the existing `errors.ts`/`ApiError` pattern (Sprint 0).
- **Alternatives considered**: Optimistic updates with rollback (rejected — extra complexity, risks the
  false-positive FR-010 forbids, negligible UX gain at this scale).

## D7 — Feature flag + contract source of truth

- **Decision**: Gate all Catalog endpoints behind a `Catalog` **`Microsoft.FeatureManagement`** flag
  (config-driven), gate the front-end nav/route via the existing `GET /features`. **Merge** the
  folder contract into `docs/api/audiomam-api.openapi.yaml` (the canonical source) — carrying over the
  Sprint 1 folder/file/contents schemas and **adding** `PATCH /folders/{id}` (rename) and
  `GET /folders` (current user's roots).
- **Rationale**: Principle III (unfinished work flagged; not-yet-built file ops hidden, FR-017) and
  Principle VI (one OpenAPI source of truth, updated in the same change set). The Sprint 1 contract
  lives only under `specs/002/`; this sprint promotes it to `docs/api/` as the endpoints land.
- **Alternatives considered**: Keeping the contract only under `specs/` (rejected — violates Principle
  VI); a new separate OpenAPI doc (rejected — one canonical project contract is required).

## D8 — Testing strategy (test-first, both stacks)

- **Decision**: *Back-end* — xUnit unit tests for `RenameFolderHandler` and `ListRootFoldersHandler`
  (NSubstitute the repo/UoW; assert uniqueness, not-found, owner scoping); integration tests with
  **WebApplicationFactory + Testcontainers PostgreSQL** for the endpoints and the Dapper repository
  (create/browse/delete/rename/list-roots, soft-delete cascade, duplicate → 409, depth → 400,
  unauthorized → 401/403, durable round-trip). *Front-end* — Vitest + RTL + **MSW** for the query/
  mutation hooks and components (loading/empty/error/success; keyboard tree nav; dialog validation);
  **Playwright** `create → rename → delete → reload` with **@axe-core/playwright** in both themes. All
  written **test-first** (red → green → refactor, Principle VIII), tests preceding implementation.
- **Rationale**: Matches `backend-test-constitution` (real Postgres via Testcontainers for repository/
  contract behavior; deterministic, no shared DB) and front-end §IX (user-centric RTL, network mocked
  at the MSW boundary, E2E for the one critical journey). The reload assertion proves durable
  persistence (SC-001).
- **Alternatives considered**: SQLite/in-memory provider for repo tests (rejected — Dapper raw SQL +
  Postgres-specific recursive CTE must be tested against real Postgres); snapshot/visual regression
  (out of scope, deferred to hardening per the Sprint 2 precedent).

## Resolved unknowns summary

| Technical Context item | Resolution |
|---|---|
| Back-end scope (was S1 service ready?) | No — S1 = Domain+Application only; S3 completes persistence + API + 2 use cases + contract (D1, D3) |
| Storage technology | PostgreSQL via Dapper/Npgsql; schema via Flyway migration; soft-delete columns (D2) |
| How the UI lists root folders | New `GET /folders` + `GetRootsAsync(owner)`; lazy children via existing `contents` (D3, D4) |
| Folder rename mechanism | New `PATCH /folders/{id}` + `RenameFolderHandler` reusing `Folder.Rename` + uniqueness check (D3) |
| Tree component | Custom WAI-ARIA `FolderTree` (no shadcn primitive; reason recorded) (D5) |
| Update strategy & errors | Server-confirmed invalidate; RHF+Zod; stable codes → en/vi via extended `errors.ts` (D6) |
| Flagging & contract home | `Catalog` feature flag; merge contract into `docs/api/` (D7) |
| Test approach | xUnit + Testcontainers PG (back-end); Vitest/RTL/MSW + Playwright/axe (front-end), test-first (D8) |
</content>
