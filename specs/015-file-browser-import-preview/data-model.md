# Data Model — File Browser, Import, Preview & Format Reading (Sprint 9)

**Feature**: `015-file-browser-import-preview` | **Date**: 2026-07-06

Extends the Sprint 8 Catalog model. Nothing existing changes shape; media attaches to
`FileEntry` optionally and additively.

## Domain (Catalog bounded context)

### FileEntry (existing aggregate — extended)

| Field | Type | Notes |
| --- | --- | --- |
| *(all Sprint 8 fields)* | — | unchanged (id, folder, name, title, owner, group, category, status, soft-delete) |
| `Media` | `MediaInfo?` | **NEW**, optional. `null` ⇒ "empty" entry (named empty file or Sprint 8 catalog-only record). Set exactly once, at import-time creation — never mutated afterwards this sprint. |

New factory: `FileEntry.CreateImported(folder, name, owner, title, group, category, status,
MediaInfo)` — same defaulting rules as `Create` (Sprint 8); `Create` continues to serve the
named-empty-file flow. `Reconstitute` gains the optional `MediaInfo`.

Invariants (new):
- `MediaInfo`, once present, is immutable (no setter, no update path this sprint).
- An entry's media state is observable: browse/read DTOs must expose it (FR-004).

### MediaInfo (new value object)

| Field | Type | Constraints |
| --- | --- | --- |
| `Format` | `MediaFormat` | closed set — see below |
| `DurationMs` | `long` | > 0 |
| `SampleRateHz` | `int` | > 0 (samples/sec from header) |
| `Channels` | `short` | ≥ 1 |
| `BitDepth` | `short?` | PCM/BWF only; `null` for MP2 |
| `BitRateKbps` | `int?` | MP2 only; `null` for PCM/BWF |
| `SizeBytes` | `long` | > 0, ≤ 2 GiB (FR-013) |
| `SourceFileName` | `string` | original OS file name as dropped (Unicode, bounded 255) |

Equality by value; constructed only by `IAudioFormatReader` results + upload facts.

### MediaFormat (new value object / closed enumeration)

`PcmWav` | `Bwf` | `Mpeg1Layer2`. Serialized to the contract as
`pcm_wav` / `bwf` / `mpeg1_layer2`. Adding a format is a spec-level change (clarified codec
scope), not a data change.

### Ports (Domain/Application boundary)

| Port | Responsibility |
| --- | --- |
| `IAudioFormatReader` | Sniff content (extension ignored), return `MediaInfo` facts + optional embedded BWF description, or a typed rejection (unsupported / corrupt) |
| `IMediaStore` | `StageAsync(stream) → StagingHandle`; `Commit(handle, fileId)` (atomic move); `OpenRead(fileId, range?) → stream`; `Discard(handle)`; startup orphan sweep |
| `IFileMediaRepository` | Persist/load the `file_media` row inside the same `CatalogSession`/`UnitOfWork` transaction as the `FileEntry` insert |

### Import name-uniquification policy (domain rule)

Given source name `N` colliding in folder `F` (case-insensitive, NFC-normalized — Sprint 8
comparison): try `N`, then `N (2)`, `N (3)`, … (suffix before nothing — names have no extension
semantics in the catalog; the source name is stored verbatim in `MediaInfo.SourceFileName`).
Bounded at 100 attempts (then `media.name_exhausted` — practically unreachable). DB unique index
is the arbiter; retry on unique-violation, never pre-check-only. Applies **only** to import;
explicit creation (empty file) still rejects with `files.duplicate_name` (Sprint 8 behavior).

## Persistence (PostgreSQL — `V5__file_media.sql`)

### `catalog.file_media` (new)

| Column | Type | Constraints |
| --- | --- | --- |
| `file_id` | `uuid` | PK; FK → `catalog.files(id)` ON DELETE RESTRICT |
| `format` | `text` | CHECK IN (`'pcm_wav'`,`'bwf'`,`'mpeg1_layer2'`) |
| `duration_ms` | `bigint` | CHECK > 0 |
| `sample_rate_hz` | `integer` | CHECK > 0 |
| `channels` | `smallint` | CHECK ≥ 1 |
| `bit_depth` | `smallint` | NULL for MP2 |
| `bit_rate_kbps` | `integer` | NULL for PCM/BWF |
| `size_bytes` | `bigint` | CHECK > 0 AND ≤ 2147483648 |
| `source_file_name` | `text` | NOT NULL, length ≤ 255 |
| `imported_at` | `timestamptz` | NOT NULL DEFAULT now() |
| `imported_by` | `uuid` | NOT NULL, FK → `identity.users(id)` |

1:0..1 with `catalog.files` (absence of row = empty entry). Soft-delete rides the file entry
(no flag here); blob retention follows the entry's recoverable soft-delete (purge policy is
Sprint 10 trash scope).

### Collation & ordering (new in V5)

```sql
CREATE COLLATION catalog.vietnamese (provider = icu, locale = 'vi');
```

Browse listing orders `ORDER BY name COLLATE catalog.vietnamese, id`. No stored column change —
collation applied at query time (index option deferred; ≤100 rows/folder makes it unnecessary).

### Blob layout (filesystem, outside the database)

`{Media:StorageRoot}/{first-2-hex-of-file-id}/{file_id}.bin` — original bytes, written via
`{Media:StorageRoot}/tmp/{staging-uuid}` + atomic rename. One blob per `file_media` row; sweep
job deletes `tmp/` orphans older than 24 h at startup.

## Preference state (existing mechanism — no schema change)

Display mode persisted through the feature-013 workspaces UI-state store under key
`catalog.browser.displayMode` ∈ `detail` | `mosaic` | `snippet` (default `detail`). No new
table; no migration.

## State transitions

```text
FileEntry.media:  (created empty) ──[never this sprint]──> with-media   ✗ (recording is S19)
                  (created via import, media set at birth)              ✓
FileEntry:        live ──folder-cascade──> soft-deleted (blob retained) ✓ (Sprint 8 rule)
Upload:           staging ──parse ok──> rows inserted ──blob moved──> tx committed = stored ✓
                  staging ──any failure before commit──> discarded (no rows, no blob)       ✓
                  blob moved but tx commit fails ──compensating blob delete──> nothing      ✓
```

> Implementation note: the blob promotes (atomic move) BEFORE the DB commit; a failed commit
> compensates by deleting the blob. This ordering can never leave committed rows without a
> blob — the reverse could. (Refines the original "move after commit" sketch.)

No other lifecycle changes; status transitions remain Sprint 11 scope.
