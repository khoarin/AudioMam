# Phase 1 Data Model: Folder Tree on Web (Sprint 3)

This sprint **completes the vertical slice** for the existing Sprint 1 Catalog Domain model — it
adds persistence, contract DTOs (already defined), port methods, and front-end view/query models. The
**Domain aggregate is unchanged** (`Folder` in `src/AudioMam.Domain/Catalog/Folder.cs`, with its
`Rename`, soft-delete, depth, and root/child rules already implemented). Nothing here redefines
Sprint 1 invariants; they are persisted and surfaced.

## 1. Persistence schema (PostgreSQL — Flyway `V2__catalog_folders.sql`)

Schema `catalog`. All textual columns are UTF-8; folder names store both the display value and a
**comparison key** (lower-cased, NFC-normalized) so the unique index enforces FR-006 in the database.

### `catalog.folders`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | `FolderId` |
| `name` | `text` NOT NULL | display name (Unicode, NFC; ≤255) |
| `name_key` | `text` NOT NULL | lower(NFC(name)) — uniqueness comparison key (FR-006) |
| `parent_id` | `uuid` NULL → `catalog.folders(id)` | NULL ⇒ root folder |
| `owner_id` | `uuid` NOT NULL | `UserId` of the owner (always full rights, FR-009) |
| `is_personal` | `boolean` NOT NULL DEFAULT false | per-folder shared/personal property |
| `depth` | `int` NOT NULL | 1 = root; CHECK `depth BETWEEN 1 AND 10` (FR-007) |
| `is_deleted` | `boolean` NOT NULL DEFAULT false | soft-delete marker (FR-004) |
| `deleted_at` | `timestamptz` NULL | set on soft-delete |

- **Unique index** `ux_folders_parent_namekey` on (`parent_id`, `name_key`) **WHERE `is_deleted =
  false`** — sibling-name uniqueness, case-insensitive/NFC, ignoring soft-deleted rows (FR-006). A
  partial index treats NULL `parent_id` (roots) as one sibling group per Postgres NULL semantics; root
  uniqueness is additionally scoped per owner in the repository query.
- **Index** `ix_folders_parent` on (`parent_id`) WHERE `is_deleted = false` — children/browse.
- **Index** `ix_folders_owner_root` on (`owner_id`) WHERE `parent_id IS NULL AND is_deleted = false`
  — `GetRootsAsync(owner)`.

### `catalog.files` (minimal — supports the by-name listing only)

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | `FileId` |
| `folder_id` | `uuid` NOT NULL → `catalog.folders(id)` | containing folder |
| `name` | `text` NOT NULL | shown by name in the opened folder (Sprint 3) |
| `title` | `text` NULL | optional |
| `owner_id` | `uuid` NOT NULL | |
| `group_id` | `uuid` NOT NULL | |
| `category_id` | `uuid` NOT NULL | |
| `status_id` | `uuid` NOT NULL | |
| `is_deleted` | `boolean` NOT NULL DEFAULT false | cascaded with the folder soft-delete |
| `deleted_at` | `timestamptz` NULL | |

> Sprint 3 surfaces files **read-only, by name** (no create/import/media UI). The table exists so an
> opened folder can list any file records present and so the folder soft-delete cascade has a target.
> Audio media/import is Sprint 4; rich display modes are Sprint 12.

**Soft-delete cascade** (`SoftDeleteSubtreeAsync`): a recursive CTE over `parent_id` from the target
folder marks the folder, all descendant folders, and their files `is_deleted = true, deleted_at =
:now` in one transaction (FR-004) — recoverable; the Sprint 7 trash restore UI is out of scope.

## 2. Domain port additions (`IFolderRepository`)

Unchanged existing methods: `GetAsync`, `ExistsWithNameAsync`, `GetChildrenAsync`, `AddAsync`,
`SoftDeleteSubtreeAsync`. **Added this sprint:**

| Method | Purpose |
|---|---|
| `Task UpdateAsync(Folder folder, CancellationToken ct)` | Persist a rename (the only mutable field is `Name`) |
| `Task<IReadOnlyList<Folder>> GetRootsAsync(UserId owner, CancellationToken ct)` | The current user's top-level (root, `parent_id IS NULL`) non-deleted folders for the tree's first level |

`IUnitOfWork.SaveChangesAsync` gains its first real (Dapper transaction) implementation in
Infrastructure; the Application handlers already call it.

## 3. Application use cases (commands/queries)

Existing: `CreateFolderCommand`, `BrowseFolderQuery`, `DeleteFolderCommand`. **Added:**

- **`RenameFolderCommand(Guid FolderId, Guid OwnerId, string NewName)`** → `RenameFolderHandler`:
  load folder (404 `catalog.folder.not_found`), build `FolderName` (400 `catalog.folder.invalid_name`),
  reject duplicate sibling via `ExistsWithNameAsync(folder.ParentId, key)` (409
  `catalog.folder.duplicate_name`), `folder.Rename(name)`, `UpdateAsync`, `SaveChangesAsync` →
  `FolderDto`.
- **`ListRootFoldersQuery(Guid OwnerId)`** → `ListRootFoldersHandler`: `GetRootsAsync(owner)` →
  `IReadOnlyList<FolderDto>`.

DTOs are the existing `FolderDto`, `FileDto`, `FolderContentsDto` (no change).

## 4. Contract resources (HTTP — see `contracts/catalog-folders.openapi.yaml`)

| Resource | Shape |
|---|---|
| `Folder` | `{ id, name, parentId?, ownerId, isPersonal }` (existing) |
| `FolderContents` | `{ folders: Folder[], files: File[] }` (existing; `files` now populated by name) |
| `File` (listed) | `{ id, folderId, name, title?, ownerId, groupId, categoryId, statusId }` (existing; shown by name) |
| `CreateFolderRequest` | `{ name, parentId?, isPersonal? }` (existing) |
| **`RenameFolderRequest`** | `{ name }` — **new** (PATCH /folders/{id}) |
| `Problem` | RFC 7807 `{ title, status, code, correlationId? }` (existing; stable `code`) |

## 5. Front-end models (TypeScript — derived from the contract, §II)

- **`Folder`** `{ id: string; name: string; parentId: string | null; ownerId: string; isPersonal:
  boolean }` — mirrors the DTO; `lib/apiClient.ts` types.
- **`FolderContents`** `{ folders: Folder[]; files: FileEntry[] }`; **`FileEntry`** `{ id; folderId;
  name; title?: string | null; … }` (rendered by `name` only this sprint).
- **`TreeNodeState`** (local UI state, **not** server data; `useState` in `FolderTree`) `{ expanded:
  Set<string>; selectedId: string | null }` — never stored in TanStack Query or a Zustand store
  (front-end §III).
- **`catalogSchemas.ts`** (Zod, single source of validation, §XIV): `folderNameSchema` = non-empty,
  trimmed, ≤255, `z.string()` — the inferred type drives the create/rename forms; server-side
  uniqueness/depth come back as error codes (client does not duplicate those rules).
- **`catalogKeys`** factory (§III): `all → ['catalog']`; `roots → ['catalog','folders','roots']`;
  `contents(id) → ['catalog','folders','contents',id]`. Mutations invalidate `roots` (for root
  create/rename/delete) and `contents(parentId)` (for child create / sibling rename / delete).

## 6. Validation & rules (where enforced)

| Rule | Enforced in | Surfaced in UI as |
|---|---|---|
| Name non-empty / ≤255 / not whitespace | Domain `FolderName` + Zod (client) | inline field error (RHF) |
| Sibling-name uniqueness (case-insensitive, NFC) | DB partial unique index + Application check | 409 → `catalog.folder.duplicate_name` field/toast |
| Nesting depth ≤ 10 | Domain `Folder.CreateChild` + DB CHECK | 400 → `catalog.folder.depth_exceeded` message |
| Soft-delete cascade (folder + contents, recoverable) | Repository recursive CTE | confirmation copy + node removed from tree |
| Permission (owner full; otherwise granted/inherited) | Application/endpoint (owner = current user this sprint) | action hidden/disabled or 403 → `catalog.access.denied` |
| Durable round-trip (reload/later session) | PostgreSQL persistence | tree correct after reload (E2E asserts) |

No new state machine is introduced (file status transitions remain Sprint 10).
</content>
