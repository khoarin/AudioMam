# Data Model — AM Form Metadata, File Status & History (018)

Phase 1 output. Extends the 014 catalog model (files, reference data, permissions) and the 017
operations. Vocabulary and conventions (value objects over bare primitives, `*_key` normalized
uniqueness columns, soft-delete semantics) carry forward unchanged.

## 1. Value objects & identifiers

| Type | Shape | Notes |
| --- | --- | --- |
| `LanguageId` | `readonly record struct (Guid Value)` | new id type, `Ids.cs` convention |
| `MetadataText` | validated string VO | shared shape for description / author / editor / source: trimmed, optional, max 2000 chars (description) / 200 chars (others); Vietnamese-safe |
| `Keyword` | validated string VO | trimmed, 1–100 chars, non-empty; equality on the normalized key (case-insensitive, Unicode-normalized — same rule as `FileName`) |
| `AirTime` | `DateTimeOffset` wrapper | exact air moment; stored UTC (`timestamptz`), rendered local |

Length bounds are the plan's defaults (spec left them to planning); adjust in review if the
item-12 document says otherwise.

## 2. FileEntry (aggregate root — extended) — `AudioMam.Domain/Catalog/FileEntry.cs`

New optional descriptive state, all mutable post-creation via the new operations:

| Field | Type | Notes |
| --- | --- | --- |
| `Title` | `FileTitle?` | **becomes mutable** (was read-only since 014) |
| `GroupId` / `CategoryId` | existing ids | **become mutable** via metadata save |
| `StatusId` | `StatusId` | **becomes mutable** via `ChangeStatus` only |
| `Description` | `MetadataText?` | NEW |
| `Author` | `MetadataText?` | NEW (reporter/creator) |
| `Editor` | `MetadataText?` | NEW (person) |
| `Source` | `MetadataText?` | NEW (agency) |
| `LanguageId` | `LanguageId?` | NEW, FK-validated reference |
| `AirAt` | `AirTime?` | NEW |
| `Keywords` | `IReadOnlyCollection<Keyword>` | NEW, per-file duplicates impossible |

New behavior (invariants enforced in the aggregate; reference existence is validated by the use
case against reader ports, per the 014 contract):

- `UpdateMetadata(title, group, category, description, author, editor, source, language, airAt, keywords)`
  — applies the full editable set; refused on a trashed entry (`IsDeleted`).
- `ChangeStatus(StatusId next)` — free-form transition; no-op when `next == StatusId`; refused on
  a trashed entry.
- Trash guard moves from the use case's rights check only to rights **+ protected status**:
  trashing is refused when the current status `IsProtected` (checked in `TrashFileEntry` via
  `IStatusReader`).

`Name` stays owned by `Rename` (017); `OwnerId` and `Media` remain immutable.

## 3. Language (reference value, NEW) — `AudioMam.Domain/Catalog/Language.cs`

| Field | Type | Notes |
| --- | --- | --- |
| `Id` | `LanguageId` | fixed seeded UUID |
| `Code` | `string` | `vi`, `en` — unique |
| `Name` | `string` | display name ("Tiếng Việt", "English") |

Fixed system-seeded set (clarification): read-only through a new `ILanguageReader`; no
create/update/delete surface this sprint. Seed: Vietnamese, English.

## 4. Status (reference value — extended)

| Field | Type | Notes |
| --- | --- | --- |
| `IsProtected` | `bool` | NEW — `true` blocks trashing; seeded `true` for `OnAir` only |

## 5. FileHistoryEntry (NEW, append-only) — `AudioMam.Domain/Catalog/FileHistoryEntry.cs`

| Field | Type | Notes |
| --- | --- | --- |
| `Id` | `Guid` | |
| `FileId` | `FileId` | the file the event belongs to (root file — link appearances have no own history) |
| `Kind` | enum `FileHistoryKind` | `Created`, `MetadataEdited`, `StatusChanged`, `Renamed`, `Moved`, `Trashed`, `Restored` |
| `ActorId` | `UserId` | acting user (for future migration events: the user whose action triggered it) |
| `OccurredAt` | `DateTimeOffset` | |
| `Detail` | kind-specific document | see below; serialized as JSONB |

Detail schemas (JSONB, all values verbatim incl. Vietnamese):

- `MetadataEdited`: `{ "changes": [ { "field": "title", "previous": "…", "new": "…" }, … ] }` —
  only fields that actually changed; keywords diffed as `{ "field": "keywords", "previous": [...], "new": [...] }`.
- `StatusChanged`: `{ "previousStatusId": "…", "newStatusId": "…" }` (origin field reserved for
  S12 migration: absent ⇒ manual).
- `Renamed`: `{ "previous": "…", "new": "…" }`.
- `Moved`: `{ "fromFolderId": "…", "toFolderId": "…", "fromFolderName": "…", "toFolderName": "…" }`
  — names are **snapshots at move time** (history is a record of what happened, so a later folder
  rename or purge never rewrites or breaks the displayed entry).
- `Created` / `Trashed` / `Restored`: `{}` (creation via copy records `{ "copiedFromFileId": "…" }`).

Invariants: append-only (no update/delete code path, FR-009); one entry per effective operation
(no-ops append nothing); a copy starts fresh — only its own `Created` entry (FR-012).

## 6. Ports (Domain)

| Port | Change |
| --- | --- |
| `IFileHistoryRepository` | NEW: `AppendAsync(FileHistoryEntry)`, `ListByFileAsync(FileId)` (newest first) |
| `ILanguageReader` | NEW: `ListAsync()`, `ExistsAsync(LanguageId)` |
| `IStatusReader` | + `IsProtectedAsync(StatusId)` (or return model gains `IsProtected`) |
| `IFileEntryRepository` | + `UpdateMetadataAsync(FileEntry)` persisting the new fields + keyword set atomically |

## 7. Relationships

```text
FileEntry ─LanguageId──▶ Language          (fixed set, NEW)
FileEntry ─StatusId────▶ Status            (now carries IsProtected)
FileEntry ◀─FileId───── FileHistoryEntry   (1:N, append-only, NEW)
FileEntry ◀─FileId───── Keyword rows       (1:N, part of the aggregate, NEW)
```

## 8. Migration `V7__file_metadata_history.sql`

```sql
-- Language reference set (fixed seed, clarification)
CREATE TABLE catalog.languages (
    id   uuid PRIMARY KEY,
    code text NOT NULL UNIQUE,
    name text NOT NULL
);
INSERT INTO catalog.languages (id, code, name) VALUES
    ('44444444-4444-4444-4444-444444444401', 'vi', 'Tiếng Việt'),
    ('44444444-4444-4444-4444-444444444402', 'en', 'English');

-- Protected statuses (OnAir blocks trashing)
ALTER TABLE catalog.statuses ADD COLUMN is_protected boolean NOT NULL DEFAULT false;
UPDATE catalog.statuses SET is_protected = true WHERE code = 'OnAir';

-- New AM fields on files
ALTER TABLE catalog.files
    ADD COLUMN description text,
    ADD COLUMN author      text,
    ADD COLUMN editor      text,
    ADD COLUMN source      text,
    ADD COLUMN language_id uuid REFERENCES catalog.languages (id),
    ADD COLUMN air_at      timestamptz;

-- Keyword tags (per-file uniqueness on the normalized key)
CREATE TABLE catalog.file_keywords (
    file_id     uuid NOT NULL REFERENCES catalog.files (id) ON DELETE CASCADE,
    keyword     text NOT NULL,
    keyword_key text NOT NULL,
    PRIMARY KEY (file_id, keyword_key)
);

-- Append-only history
CREATE TABLE catalog.file_history (
    id          uuid PRIMARY KEY,
    file_id     uuid NOT NULL REFERENCES catalog.files (id) ON DELETE CASCADE,
    kind        text NOT NULL,
    actor_id    uuid NOT NULL,
    occurred_at timestamptz NOT NULL,
    detail      jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ix_file_history_file ON catalog.file_history (file_id, occurred_at DESC);
```

`ON DELETE CASCADE` fires only on hard deletes (folder-cascade purges, 017 semantics); soft
deletes (trash) keep history intact, satisfying the trash-round-trip edge case.

## 9. Spec traceability

| Rule | FR |
| --- | --- |
| AM form shows full record; name/owner/technical read-only | FR-001 |
| Editable set incl. keywords-as-tags, language pick-list, air date-time | FR-002 |
| Persistence fidelity + Vietnamese round-trip | FR-003 |
| Whole-save rejection on invalid value/reference | FR-004 |
| Free-form manual status change over the defined set | FR-005 |
| Protected status blocks trash | FR-006 |
| Status-change history entry (prev/new/actor/time); no-op records nothing | FR-007 |
| One entry per save with per-field previous/new values | FR-008 |
| Chronological, immutable history; read right | FR-009, FR-010 |
| Link resolves root; trashed files immutable | FR-011 |
| Copy starts its own history | FR-012 |
| Move keeps status, is recorded | FR-013 |
