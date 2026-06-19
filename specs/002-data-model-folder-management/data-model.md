# Phase 1 Data Model: Data Model & Folder Management (Sprint 1)

Bounded context: **Catalog** (new), with a small **Identity** extension. Aggregates reference each
other **by typed id** only. Domain types are rich and always-valid (DDD §II/§IV). Persistence
(Dapper + PostgreSQL) lives in Infrastructure; nothing here implies storage detail.

## Value Objects

| Value Object | Shape | Rules |
|---|---|---|
| `FolderId`, `FileId`, `CategoryId`, `StatusId`, `GroupId`, `UserId` | `readonly record struct (Guid Value)` | `New()` factory; never bare `Guid` (anti-primitive-obsession §IV) |
| `FolderName` | `record (string Value)` | Trimmed; non-empty; ≤ max length (e.g., 255 chars); **normalized to Unicode NFC**; exposes a case-insensitive comparison key for uniqueness (FR-006) |
| `FileTitle` | `record (string Value)` | Optional; trimmed; ≤ max length; NFC-normalized |
| `AccessRight` | `enum { Browse, Read, Write, Delete }` | Action-level granularity (FR-010) |
| `AccessGrant` | `record (GrantSubject Subject, IReadOnlySet<AccessRight> Rights)` | `Subject` = `UserId` **or** `GroupId`; immutable; empty rights set is invalid |

## Aggregates & Entities

### Folder (aggregate root) — `AudioMam.Domain/Catalog/Folder.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `FolderId` | identity |
| `Name` | `FolderName` | unique (case-insensitive, NFC) within `ParentId` among non-deleted siblings |
| `ParentId` | `FolderId?` | null ⇒ root folder |
| `OwnerId` | `UserId` | owner always holds full rights (FR-010) |
| `IsPersonal` | `bool` | personal vs. root/shared structure (FR-002) |
| `Grants` | `IReadOnlyCollection<AccessGrant>` | explicit per-folder grants; owned by the aggregate |
| `Depth` | `int` (derived/validated) | create rejected if it would exceed **10** (edge case) |
| `IsDeleted` / `DeletedAt` | `bool` / timestamp? | soft-delete marker (FR-004) |

**Behavior (intention-revealing, invariant-enforcing):**
- `Folder.CreateRoot(name, owner, isPersonal)` / `Folder.CreateChild(parent, name, owner)` —
  factories validate name and depth (≤10); a child inherits nothing structurally but evaluation
  inherits rights at read time.
- `Rename(newName)` — re-validates name (uniqueness re-checked at the repository/DB boundary).
- `GrantAccess(subject, rights)` / `RevokeAccess(subject)` — mutate `Grants`; owner cannot be
  removed from effective full rights.
- `MarkDeleted(clock)` — sets soft-delete state (cascade to descendants handled by the use case +
  repository over the subtree).

**Invariants**: name always valid & NFC; owner present; depth ≤ 10; a deleted folder is not
returned by browse/get queries.

### FileEntry (aggregate root) — `AudioMam.Domain/Catalog/FileEntry.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `FileId` | identity |
| `FolderId` | `FolderId` | belongs to exactly one folder (FR-007) |
| `Name` | `FolderName`-like `FileName` VO | **required** at creation |
| `OwnerId` | `UserId` | **required** at creation |
| `Title` | `FileTitle?` | optional |
| `GroupId` | `GroupId` | optional → defaults to owner's primary group (FR-008) |
| `CategoryId` | `CategoryId` | optional → defaults to "Uncategorized" node |
| `StatusId` | `StatusId` | optional → defaults to initial status |
| `IsDeleted` / `DeletedAt` | `bool` / timestamp? | soft-delete marker |

**Behavior**: `FileEntry.Create(folderId, name, owner, options)` requires name + owner and applies
defaults for omitted group/category/status; `MarkDeleted(clock)`. Metadata shape is open for
extension (later sprints add fields without reshaping the aggregate).

**Note (Sprint 4)**: actual audio media (bytes, waveform, decode) is **not** modeled here; this is
the catalog record only.

### Category (aggregate root) — `AudioMam.Domain/Catalog/Category.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `CategoryId` | identity |
| `Name` | `string` (validated) | classification label |
| `ParentId` | `CategoryId?` | null ⇒ taxonomy root; **hierarchical** (FR-009) |

Seeded with a root **"Uncategorized"** node (the FileEntry default). Distinct from the storage
folder tree.

### Status (reference data) — `AudioMam.Domain/Catalog/Status.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `StatusId` | identity |
| `Code` | `string` | stable, locale-independent (e.g., `New`) |
| `Name` | `string` | display label (client localizes) |

Seeded with an initial default status. The **state machine / transitions are Sprint 10** — not
modeled here.

### Identity extension — `AudioMam.Domain/Identity`

| Type | Change |
|---|---|
| `UserId` | NEW value object; the existing `AuthorizedUser` gains a stable `UserId` and a `PrimaryGroupId` |
| `Group` (aggregate root) | NEW: `GroupId`, `Name`, membership (set of `UserId`) used to grant shared folder access |

The Sprint 0 single hardcoded user is seeded with a `UserId`, a default `Group`, and membership.

## Relationships

```text
Folder ──ParentId──▶ Folder            (tree; null = root)
Folder ──OwnerId───▶ User              (Identity)
Folder ──Grants────▶ User | Group      (AccessGrant subjects)
FileEntry ─FolderId▶ Folder            (exactly one)
FileEntry ─OwnerId─▶ User
FileEntry ─GroupId─▶ Group
FileEntry ─CategoryId▶ Category        (one node)
FileEntry ─StatusId▶ Status
Category ──ParentId─▶ Category         (taxonomy tree)
Group   ◀─members──  User              (membership)
```

## Validation rules (traceable to requirements)

| Rule | Source |
|---|---|
| Folder name non-empty, ≤ max length, NFC-normalized | FR-006, FR-011 |
| Folder name unique within parent, case-insensitive + Unicode-normalized, among non-deleted | FR-006 |
| Folder nesting depth ≤ 10; deeper creation rejected | Edge case / scale |
| File requires name + owner; group/category/status default when omitted | FR-008 |
| File belongs to exactly one folder | FR-007 |
| Category references resolve; one category node per file | FR-009 |
| Owner ⇒ full rights; otherwise effective = direct + group + inherited grants | FR-010 |
| Delete = soft-delete; folder + descendants recoverable; hidden from browse | FR-004 |
| All text Unicode/UTF-8 round-trips (Vietnamese diacritics) | FR-011 |

## State & lifecycle

- **Folder/FileEntry**: `Active → (soft) Deleted`. Restore is Sprint 7. No other states this sprint.
- **Status** values exist as reference data; **transitions are out of scope (Sprint 10)**.

## Persistence mapping notes (Infrastructure only — not domain concerns)

Data access is **Dapper + Npgsql** (hand-written SQL); there is no ORM, change tracker, or
`IQueryable` — repositories run SQL and hand-map rows to aggregates, returning fully-rehydrated
aggregates. The Domain has no persistence types.

- Tables: `folders`, `files`, `categories`, `statuses`, `groups`, `group_members`, and a
  `folder_access_grants` table for the owned `Grants` collection (loaded via a second query /
  Dapper multi-map when rehydrating a `Folder`).
- Typed ids stored as `uuid`; mapping handled in the repository's SQL/mapper (no value converters
  needed — Dapper maps the `Guid` and the repository wraps it in the id value object).
- Unique index on `(parent_id, normalized_name)` using a **case-insensitive collation** (`citext`
  or a non-deterministic ICU collation), **filtered** to `is_deleted = false` — enables name reuse
  after soft-delete and enforces the concurrency edge case (loser → 409).
- Indexes on `files.folder_id` and the soft-delete columns to keep browse within SC-006.
- Optimistic concurrency via a `version`/`xmin` column checked in `UPDATE … WHERE version = @expected`.
- Transactions: an explicit `IUnitOfWork` (`IDbConnection` + `IDbTransaction`) owns the boundary;
  one aggregate mutated per transaction.
- **Migrations are versioned SQL scripts** (`V<n>__<desc>.sql`) under
  `infrastructure/postgres/migration/`, applied by **Flyway** (CLI/Docker in CI/deploy). The first
  script creates the schema (tables, collation, indexes); a seed script adds the "Uncategorized"
  category, the initial `Status`, and the Sprint 0 user's `UserId` + default `Group` + membership.
