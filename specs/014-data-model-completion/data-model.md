# Phase 1 Data Model: Data Model Completion (Sprint 8)

Extends the **Catalog** bounded context (and `Identity`) delivered in features 002/004. Aggregates
reference each other **by typed id** only; domain types are rich and always-valid. Persistence
(Dapper + PostgreSQL) stays in Infrastructure. The existing `Folder` aggregate keeps its shape,
with one rule change: the **maximum depth tightens from 10 to 3** (FR-017 — domain constant +
`V4` CHECK constraint). Grants live behind their own port, not inside `Folder`.

## Value Objects (new this feature)

| Value Object | Shape | Rules |
|---|---|---|
| `FileId`, `CategoryId`, `StatusId`, `GroupId` | `readonly record struct (Guid Value)` | `New()` factory; never bare `Guid` |
| `FileName` | `record (string Value)` | Trimmed; non-empty; ≤255; NFC-normalized; exposes the case-insensitive comparison key; **unique within a folder among live entries** (FR-003) |
| `FileTitle` | `record (string Value)` | Optional; trimmed; ≤255; NFC-normalized |
| `CategoryName` | `record (string Value)` | Same validation as `FolderName`; exposes the case-insensitive/NFC comparison key for sibling uniqueness |
| `GroupName` | `record (string Value)` | Trimmed; non-empty; ≤255; NFC-normalized; unique among groups |
| `AccessRight` | `enum { Browse, Read, Write, Delete }` | Action-level granularity (FR-011) |
| `AccessGrant` | `record (GroupId Group, IReadOnlySet<AccessRight> Rights)` | Group-subject only this sprint; empty rights set invalid |

## Aggregates & Entities

### FileEntry (aggregate root, NEW) — `AudioMam.Domain/Catalog/FileEntry.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `FileId` | identity |
| `FolderId` | `FolderId` | exactly one folder (FR-001) |
| `Name` | `FileName` | required at creation (FR-002/FR-003) |
| `Title` | `FileTitle?` | optional |
| `OwnerId` | `UserId` | the authenticated creator |
| `GroupId` | `GroupId` | defaulted to owner's primary group when omitted |
| `CategoryId` | `CategoryId` | defaulted to **Uncategorized** when omitted |
| `StatusId` | `StatusId` | defaulted to the initial status (`New`) when omitted |
| `IsDeleted` / `DeletedAt` | `bool` / `DateTimeOffset?` | soft-delete, set only via folder cascade this sprint |

**Behavior**: `FileEntry.Create(folder, name, owner, options)` — validates name, applies defaults;
`Reconstitute(...)` for rehydration; `MarkDeleted(now)` (invoked by the folder-delete use case
cascade). Name uniqueness within the folder is re-checked at the repository/DB boundary (partial
unique index), exactly like folder sibling names — the concurrent loser gets a conflict. **No
update behavior this sprint** (clarification 2). Metadata shape extensible without reshaping the
aggregate.

### Category (aggregate root, NEW) — `AudioMam.Domain/Catalog/Category.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `CategoryId` | identity |
| `Name` | `CategoryName` | unique (case-insensitive, NFC) among siblings |
| `ParentId` | `CategoryId?` | null ⇒ taxonomy root; tree, no cycles |
| `Depth` | `int` | 1–10, validated at creation (category taxonomy keeps its own ≤10 bound; folders are ≤3 per FR-017) |
| `IsSystem` | `bool` | true only for seeded **Uncategorized**; system nodes cannot be renamed/deleted |

**Behavior**: `Category.CreateRoot(name)` / `CreateChild(parent, name)`; `Rename(newName)` (refused
for system nodes). Deletion is a use-case decision (refused while the node has children or is
referenced by live files — FR-010); the aggregate carries no delete flag (hard reference data).

### Status (reference value, NEW) — `AudioMam.Domain/Catalog/Status.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `StatusId` | fixed seeded UUID |
| `Code` | `string` | stable, locale-independent: `New`, `Ready`, `OnAir`, `Archived` |
| `IsInitial` | `bool` | true for `New` only |

Fixed system-defined set (clarification 3): read-only through `IStatusReader`; no create/update
port exists. Transitions are Sprint 11.

### Group (aggregate root, NEW) — `AudioMam.Domain/Identity/Group.cs`

| Field | Type | Notes |
|---|---|---|
| `Id` | `GroupId` | identity |
| `Name` | `GroupName` | unique among groups |
| `Members` | `IReadOnlySet<UserId>` | membership owned by the aggregate |

**Behavior**: `Group.Create(name)`; `AddMember(userId)` / `RemoveMember(userId)` (idempotent;
removing a user does not touch content they own). Any authorized user may manage groups this
sprint (clarification 1).

### AuthorizedUser (existing, extended) — `AudioMam.Domain/Identity/AuthorizedUser.cs`

Gains `PrimaryGroupId` (`GroupId`), sourced from the seeded membership — used as the file-creation
default (FR-007). Id aligned with the seeded `identity.users` row (research §3).

### FolderAccessPolicy (domain service, NEW) — `AudioMam.Domain/Catalog/FolderAccessPolicy.cs`

Pure function over in-memory inputs (no I/O):
`Evaluate(actor: UserId + memberships, ownerId, ancestorGrants: ordered folder→root list of grant
sets, action) → allow/deny` implementing research §4: owner ⇒ allow; first ancestor folder with
any explicit grants decides; union across the actor's groups; otherwise deny. Files delegate to
their containing folder's evaluation (file owner also ⇒ allow on that file).

## Relationships

```text
FileEntry ─FolderId───▶ Folder            (exactly one; soft-delete cascades from folder)
FileEntry ─OwnerId────▶ User (identity.users, seeded)
FileEntry ─GroupId────▶ Group
FileEntry ─CategoryId─▶ Category          (one node per file)
FileEntry ─StatusId───▶ Status            (fixed set)
Category  ─ParentId───▶ Category          (tree, depth ≤ 10, no cycles)
Group     ◀─members───  User              (group_members; primary flag per user)
Folder    ◀─grants────  AccessGrant(GroupId → rights set)   (folder_access_grants)
```

## Validation rules (traceable)

| Rule | Source |
|---|---|
| File name non-empty, ≤255, NFC; **unique within folder** (case-insensitive/NFC, live entries only) | FR-003 |
| File requires name + authenticated owner; group/category/status defaulted | FR-002 |
| Folder nesting depth ≤ **3**; deeper creation rejected (tightened from 10) | FR-017 |
| File references must resolve (group, category, status) at creation | FR-010 |
| Category sibling names unique (case-insensitive, NFC); depth ≤ 10; no cycles | FR-008 |
| Category undeletable while it has children or live file references; Uncategorized undeletable | FR-010 / research §6 |
| Statuses fixed seeded set; `New` initial; not user-manageable | FR-009 |
| Grants: group-subject, non-empty rights; managed by folder owner only | FR-011 / clarification 1 |
| Owner ⇒ allow; first-explicit-ancestor decides; union across groups; else deny | FR-012 / research §4 |
| Denied operations return defined result without content exposure | FR-013 |
| All text NFC/UTF-8, Vietnamese-safe | FR-014 |

## State & lifecycle

- **FileEntry**: `Active → (soft) Deleted` — only via folder-delete cascade this sprint; no
  restore operation (clarification 4).
- **Category / Group / Status**: hard reference data, no soft-delete states; category/group
  deletion refused while referenced (groups: while referenced by live files, memberships, or
  grants).
- **Status transitions**: out of scope (Sprint 11).

## Persistence mapping notes (Infrastructure only)

Dapper + hand-written SQL; reuse `CatalogSession`/`UnitOfWork`; one aggregate mutated per
transaction. Migration **`V4__catalog_reference_permissions.sql`**:

- `identity.users` (id uuid PK, username text, primary_group_id uuid) — seeded Sprint-0 user.
- `identity.groups` (id uuid PK, name text, name_key text unique) + `identity.group_members`
  (group_id, user_id, is_primary bool, PK(group_id, user_id)).
- `catalog.categories` (id uuid PK, name, name_key, parent_id uuid NULL self-FK, depth int CHECK
  1–10, is_system bool) + partial unique index `(parent_id, name_key)` and a root-scoped variant,
  mirroring the V2 folder indexes.
- `catalog.statuses` (id uuid PK, code text unique, is_initial bool) — seeded 4 rows.
- `catalog.folder_access_grants` (folder_id FK, group_id FK, rights int2/bitmask or 4 bools,
  PK(folder_id, group_id)).
- `ALTER TABLE catalog.files` — add FKs: `owner_id → identity.users`, `group_id →
  identity.groups`, `category_id → catalog.categories`, `status_id → catalog.statuses`; add a
  `name_key` column (`lower(NFC(name))`, backfilled) with a partial unique index
  `(folder_id, name_key) WHERE is_deleted = false` (file-name uniqueness, FR-003 — same
  technique as the V2 folder indexes).
- `ALTER TABLE catalog.folders` — replace the depth CHECK: `BETWEEN 1 AND 10` →
  `BETWEEN 1 AND 3` (FR-017; dev/staging data contains no deeper rows).
- Deterministic seed UUIDs (fixed literals, documented in the script header): Default group,
  Uncategorized category (is_system), 4 statuses, Sprint-0 user + primary membership.
- Indexes: existing `ix_files_folder` retained (browse hot path); FK-side indexes on grants and
  memberships.
