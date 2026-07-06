# Phase 0 Research: Data Model Completion (Sprint 8)

No NEEDS CLARIFICATION markers remained in the Technical Context — the stack is inherited wholesale
from features 002/004 (decided there after research: .NET 10, Dapper + Npgsql, Flyway, PostgreSQL,
xUnit/FluentAssertions 7.x/NSubstitute/Testcontainers). This phase records the decisions specific
to this feature.

## 1. Seeded status set (spec leaves values to planning)

- **Decision**: Seed four statuses with stable, locale-independent codes:
  `New` (**initial/default**), `Ready`, `OnAir`, `Archived`. Display names are localized
  client-side; codes never change. IDs are fixed (hard-coded UUIDs in the seed script) so tests
  and clients can rely on them.
- **Rationale**: Matches the broadcast lifecycle vocabulary the roadmap already uses (production /
  on-air / archive, S12 multi-mode open, S11 status machine). Small enough not to prejudice the
  Sprint 11 state-machine investigation, which owns any evolution of the set (clarification 3).
- **Alternatives considered**: A single `New` status (too bare to exercise SC-002/US2 acceptance
  meaningfully); user-manageable statuses (rejected by clarification 3).

## 2. Completing the `catalog.files` stub vs. recreating it

- **Decision**: Keep the existing `catalog.files` table (from `V2__catalog_folders.sql`) and
  complete it in `V4`: add FK constraints for `folder_id` (exists), `group_id`, `category_id`,
  `status_id` to the new reference tables, plus an FK for `owner_id` to the new `identity.users`
  table. No column changes needed — the stub already has `name`, `title NULL`, soft-delete columns.
- **Rationale**: Feature 004's folder-contents listing already reads this table; recreating it
  would churn working code for no behavioral gain. FKs give FR-010's referential integrity at the
  storage layer; the Application layer still validates first to return the spec's clear errors.
- **Alternatives considered**: Drop-and-recreate (needless churn); validate only in code without
  FKs (weaker integrity, silent drift possible).

## 3. Where users live (ownership FKs need a users table)

- **Decision**: Add a minimal `identity.users` table (id, username, primary_group_id) and seed the
  Sprint-0 authorized user with a **deterministic UUID**; keep the existing configuration-based
  authenticator and `InMemoryUserRepository` for login, aligning its `UserId` with the seeded row
  (id supplied via configuration/seed constant). `AuthorizedUser` gains `PrimaryGroupId`.
- **Rationale**: `files.owner_id` and `group_members.user_id` need a referent; full multi-user
  provisioning/SSO stays out of scope (spec assumption). Aligning the in-memory identity with a
  seeded row is the smallest change that makes FKs sound.
- **Alternatives considered**: DB-backed user repository now (bigger Identity rework than the
  sprint needs); no users table / no owner FK (leaves the same dangling-reference drift this
  sprint exists to fix).

## 4. Permission evaluation semantics (FR-011/FR-012 made precise)

- **Decision**: `FolderAccessPolicy` evaluates, for (actor, folder, action):
  1. Actor is the folder's (or file's) owner → **allow** (all actions).
  2. Walk from the target folder up toward the root; the **first folder with any explicit
     grants** is the deciding node (explicit grants *replace* inherited ones for the subtree —
     the spec's override semantics).
  3. At the deciding node, allow iff **any group the actor belongs to** holds the action (union).
  4. No deciding node found (no grants anywhere up the chain) → deny for non-owners.
  Files take their containing folder's decision. Denied reads return not-found-shaped results to
  avoid existence leaks (FR-013).
- **Rationale**: Directly encodes the spec + feature-002 clarifications ("owner ⇒ allow; otherwise
  evaluate granted/inherited rights"; "explicit child rights override the inherited parent rights
  for that subtree"). First-explicit-node-wins is the simplest model satisfying both inheritance
  and override, and is testable as a pure domain service.
- **Alternatives considered**: Additive merge of all ancestor grants (contradicts the override
  clarification); per-action override merging (more complex, no requirement demands it).

## 5. Grant administration surface

- **Decision**: `GET /folders/{id}/access` (owner or anyone with browse on the folder may read)
  and `PUT /folders/{id}/access` replacing the folder's full grant set atomically (**folder owner
  only**, per clarification 1). Grants are group-subject only this sprint (FR-011 grants to
  groups; per-user grants can be added later without reshaping the table).
- **Rationale**: Replace-set semantics make the override model explicit and idempotent, and avoid
  designing per-grant add/remove endpoints the UI (later sprint) may not want.
- **Alternatives considered**: POST/DELETE per grant (chattier, ordering-sensitive); user-subject
  grants now (feature-002's data model allowed it, but the spec scopes grants to groups — YAGNI).

## 6. Category management surface

- **Decision**: `GET /categories` (full tree), `POST /categories` (create node under optional
  parent), `PATCH /categories/{id}` (rename), `DELETE /categories/{id}` (refused with a stable
  ProblemDetails code while the node has children or is referenced by live files — FR-010).
  Sibling-name uniqueness, NFC/case-insensitive comparison, and depth ≤ 10 reuse the exact
  normalization rules (and index technique) proven for folders in V2. The seeded
  **Uncategorized** node is undeletable (it is the default and always referenced or reserved).
- **Rationale**: Mirrors the folder implementation the team already ships and tests; the rename
  edge case in the spec implies rename must exist.
- **Alternatives considered**: Move/reparent nodes (no requirement this sprint); flat list UI
  concession (spec models a tree; UI may flatten later).

## 7. Enforcement rollout on existing folder endpoints

- **Decision**: Apply the permission check inside the existing folder use cases (create child,
  rename, delete, browse, list roots filtered to accessible), not as API middleware. With the
  single seeded user owning everything, behavior on staging is unchanged (owner ⇒ allow), so this
  is zero-regression; the allow/deny matrix is exercised in tests with additional seeded
  users/groups injected at the repository level.
- **Rationale**: Use-case-level checks keep the rule next to the aggregate operation (DDD), work
  identically for future callers, and avoid inventing an HTTP-layer permission model. FR-013
  demands every exposed operation enforce; tests, not live multi-user auth, prove SC-004 this
  sprint (auth stays single-credential per spec assumption).
- **Alternatives considered**: Endpoint filters/middleware (splits the rule from the domain);
  deferring enforcement to the multi-user sprint (violates FR-013).

## 8. Browse-contents contract extension

- **Decision**: Extend the existing `GET /folders/{folderId}/contents` response with a `files`
  array (id, name, title, ownerId, groupId, categoryId, statusId) — additive, no breaking change.
  Reference values are returned as ids; `GET /files/{fileId}` returns the full entry. Clients
  resolve display names via the reference-data endpoints (statuses/categories/groups are small and
  cacheable at this tier).
- **Rationale**: Sprint 9's browser needs files in the listing; ids-only keeps the payload lean at
  the ≤100-items/2 s budget and avoids N+1 joins in the hot path.
- **Alternatives considered**: Embedded display names per file row (denormalizes three lookups
  into the hot query; unnecessary at this scale); separate `GET /folders/{id}/files` endpoint
  (splits "direct contents" across two calls for no gain).

## 9a. Tightened naming & depth rules (user direction, 2026-07-06)

- **Decision**: (a) **File names are unique within their folder** among live entries, using the
  same case-insensitive NFC comparison and partial-unique-index technique as folder names
  (`catalog.files` gains a `name_key` column + `(folder_id, name_key) WHERE is_deleted = false`
  index; concurrent loser → conflict). (b) Folder-name uniqueness stays as delivered. (c)
  **Maximum folder depth is 3** (was 10): the `Folder` domain constant changes and `V4` replaces
  the V2 CHECK constraint (`BETWEEN 1 AND 3`); existing folder tests asserting the 10-level
  boundary are updated. The category taxonomy keeps its own ≤10 bound (FR-008 unchanged).
- **Rationale**: Explicit product direction superseding the earlier duplicates-allowed default
  and the feature-002 depth tier. Reusing the proven V2 normalization/index approach keeps one
  uniqueness mechanism across the catalog.
- **Alternatives considered**: Uniqueness in code only (race-prone, weaker than the folder
  precedent); keeping depth 10 with a UI-level limit (rule belongs in the domain + schema).

## 9. Deterministic seeds

- **Decision**: All seed rows (`Uncategorized` category, 4 statuses, `Default` group, Sprint-0
  user + membership) use fixed literal UUIDs in `V4`, documented in the data model and reused by
  tests and the API's "current user" identity.
- **Rationale**: Round-trip acceptance (SC-001/SC-002) and the permission matrix need stable
  identities across environments and test runs; Flyway seeds are idempotent by migration
  versioning.
- **Alternatives considered**: Runtime seeding on startup (races with migrations, weaker
  guarantees); random ids (breaks cross-environment determinism).
