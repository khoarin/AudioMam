# Data Model — File Operations (017)

Phase 1 output. Entities, schema delta (V6), invariants, and state transitions. Builds on the
Sprint 8 model (`catalog.files`, permissions) and Sprint 9 media (`catalog.file_media`).

## Entities

### FileEntry *(existing aggregate, extended)*

No new fields. New behavior on the aggregate (Domain layer):

| Member | Semantics |
|---|---|
| `Rename(FileName newName)` | Replaces `Name` (unique-per-folder among live entries and link shown-names — checked by the use case, D2). Title untouched (clarification). |
| `MoveTo(FolderId target)` | Re-parents the entry; identity, metadata, media unchanged. |
| `MarkDeleted(now)` *(existing)* | Soft-delete → trashed state. Reused by the per-file trash use case. |
| `Restore()` | Clears `IsDeleted`/`DeletedAt`. Only valid from trashed state; folder-live + name checks in the use case. |
| `static CopyFrom(source, targetFolder, FileName freeName, UserId actor, StatusId initialStatus)` | New entry: new id; source `Title`, `GroupId`, `CategoryId`; `StatusId` = initial; `OwnerId` = actor; `Media` = source's (full mode) or null (metadata-only). |

Validation carried forward: `FileName` ≤ 255, NFC-normalized, `ComparisonKey` = lower-invariant;
title free-form; media facts immutable.

### FileLink *(new entity)*

An appearance of a root file in an additional folder. Carries no descriptive or media data.

| Field | Type | Rules |
|---|---|---|
| `Id` | `LinkId` (guid) | Identity of the appearance itself. |
| `FileId` | `FileId` | The root file. Must reference a **live** file at creation. |
| `FolderId` | `FolderId` | The containing folder. Must differ from the root's own folder (`catalog.link.same_folder`). |
| `CreatedAt` | timestamptz | Audit only. |
| `CreatedBy` | `UserId` | Audit only. |

Constraints: one appearance per (file, folder) — `UNIQUE (file_id, folder_id)`; shown name =
root's current name, reserved in `FolderId` for uniqueness (D2). Links are hard-deleted (no soft
state): by explicit remove, by auto-replace on the root's arrival (move/restore), or by the
folder-subtree cascade.

### Trash *(read model over existing state — no new table)*

`TrashEntryDto` per soft-deleted file the actor may see (delete right on original folder,
owner bypass):

| Field | Source |
|---|---|
| `fileId`, `name`, `title` | `catalog.files` |
| `originalFolderId`, `originalFolderName` | join `catalog.folders` (folder may itself be deleted — name still shown) |
| `deletedAt` | `catalog.files.deleted_at` |
| `hasMedia` | exists in `catalog.file_media` |

Ordering: `deleted_at DESC, id` (most recently trashed first).

## Schema delta — `V6__file_links.sql`

```sql
CREATE TABLE catalog.file_links (
    id          uuid PRIMARY KEY,
    file_id     uuid        NOT NULL REFERENCES catalog.files(id),
    folder_id   uuid        NOT NULL REFERENCES catalog.folders(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid        NOT NULL REFERENCES identity.users(id),
    CONSTRAINT ux_file_links_file_folder UNIQUE (file_id, folder_id)
);

CREATE INDEX ix_file_links_folder ON catalog.file_links (folder_id);
CREATE INDEX ix_file_links_file   ON catalog.file_links (file_id);
```

No changes to `catalog.files` (soft-delete columns already exist), `catalog.file_media`, or the
permission tables. Existing partial unique index `ux_files_folder_namekey` continues to guard
file↔file collisions; file↔link reservation is application-enforced in-transaction (D2).

## Invariants

1. **Single source of truth**: a link never stores name/metadata/media — every read resolves the
   root row at query time (browse UNION, D7).
2. **No broken links**: a live link always references a live root. Guaranteed by: trash of a
   linked root refused (`catalog.file.linked`); folder delete refused when subtree files are
   linked outside the subtree (`catalog.folder.contains_linked_files`); links inside a deleted
   subtree are removed in the same transaction; restore never resurrects links.
3. **Name reservation**: within a folder, live file names and link shown-names form one uniqueness
   domain (case-insensitive, NFC, `name_key` semantics). Sole exception: a **moved** file that IS
   a colliding link's root auto-replaces that link (atomic: delete link + move in one
   transaction, `replacedLink: true` reported). Restore has no such branch — a trashed file can
   never have a link to itself (links require a live root), so restore collisions are always
   refused.
4. **Trash recoverability**: trashed entries retain all fields and media bytes; restore returns
   the identical entry (same id) to its original folder.
5. **Permission mapping** (clarified): rename = write(folder); move = write(source)+write(dest);
   copy/link-create = read(source)+write(dest); remove-link = write(link's folder);
   trash/restore = delete(original folder). Owner bypass everywhere (existing evaluator).
6. **Copy independence**: a copy shares no row and no blob with its source (fresh id, duplicated
   `file_media` row, `File.Copy`-ed blob); subsequent operations on either never affect the other.

## State transitions — FileEntry

```text
                 (create / import / copy)
                          │
                          ▼
   ┌─────────────────── LIVE ────────────────────┐
   │  Rename / MoveTo / source-of-Copy / link ops │
   └──────────────┬───────────────▲───────────────┘
                  │ TrashFileEntry│ RestoreFileEntry
                  │ (delete right,│ (delete right, folder live,
                  │  no links)    │  name free)
                  ▼               │
               TRASHED ───────────┘
        (listed in Trash; no other operations;
         no purge this sprint — terminal only via
         out-of-scope future permanent delete)
```

FileLink lifecycle: `created → removed` (explicit, auto-replace, or folder cascade). No other
states.

## Consistency & transactions

Each use case runs its reservation checks and writes in one Npgsql transaction (existing
savepoint pattern for unique-violation mapping). Move's auto-replace deletes the link and updates
the file in the same transaction. Copy commits the DB row only after the blob copy succeeds
(mirror of import's stage→commit ordering); a failed blob copy leaves no catalog row, and the
orphan-sweep behavior remains applicable to stray blobs.
