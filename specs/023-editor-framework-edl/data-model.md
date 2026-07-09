# Phase 1 Data Model: Editor Framework & EDL Model

**Feature**: 023-editor-framework-edl | **Date**: 2026-07-09

Two layers: **(A)** the persisted `Editor` bounded context (one PostgreSQL table + Domain aggregate), and **(B)** the **client-owned EDL envelope** stored inside it as opaque `jsonb` (documented here for the front-end engine; the server treats it as validated-but-opaque JSON — research §3).

---

## 1. Domain aggregate — `Edit` (bounded context `Editor`)

Mirrors the shipped `SearchProfile` (V9) and `Workspace` (V3) aggregates.

| Field | Type | Rules |
|-------|------|-------|
| `Id` | `EditId` (uuid) | Generated on create. |
| `OwnerId` | `UserId` (uuid) | The owning user; edits are private to the owner (FR-016). |
| `Name` | `EditName` (value object) | 1–80 chars; `NameKey = lower(trim(NFC(name)))`; unique per owner (FR-012 upsert). |
| `Document` | `EditDocument` (value object) | Validated opaque JSON envelope (§3); well-formed JSON within size cap. |
| `CreatedAt` | `DateTimeOffset` | Set on create. |
| `UpdatedAt` | `DateTimeOffset` | Bumped on rename and on document replace (re-save). |

**Value objects**
- **`EditName`** — mirrors `WorkspaceName`/`ProfileName`. Trim + reject empty; length 1–80; `NameKey` = `lower(trim(NFC))` for case/diacritic-insensitive per-owner uniqueness.
- **`EditDocument`** — mirrors `SearchDefinition`: required, non-empty, **`MaxBytes` cap (32 KB)** (larger than `SearchDefinition`'s 8 KB to hold a handful of segments comfortably; a hygiene cap, not a functional limit this sprint), and must parse as JSON (`JsonDocument.Parse`). The Domain does **not** inspect its contents.

**Aggregate behavior**
- `Create(name, owner, document, now)` → new `Edit` (`CreatedAt = UpdatedAt = now`).
- `Rename(newName, now)` → set `Name`, bump `UpdatedAt`.
- `ReplaceDocument(document, now)` → set `Document`, bump `UpdatedAt` (the upsert path — re-saving an existing name replaces its stored EDL, FR-012).
- `MaxPerUser = 50` — per-user cap (matches `SearchProfile.MaxPerUser`); enforced in the `SaveEdit` use case before insert.

**Repository port** `IEditRepository` (Domain/Editor/Ports):
`ListByOwner(ownerId, ct)`, `Get(ownerId, id, ct)`, `FindByOwnerAndNameKey(ownerId, nameKey, ct)`, `CountByOwner(ownerId, ct)`, `Add(edit, ct)`, `Update(edit, ct)`, `Delete(ownerId, id, ct)`. All owner-scoped (defense in depth against cross-owner access).

---

## 2. Persistence — `V10__editor_edits.sql`

New `editor` schema, one table (mirrors `search.profiles`). **No catalog columns added.**

```text
CREATE SCHEMA editor;

editor.edits
  id          uuid        PRIMARY KEY
  owner_id    uuid        NOT NULL
  name        text        NOT NULL  CHECK (char_length(name) BETWEEN 1 AND 80)
  name_key    text        NOT NULL             -- lower(trim(NFC(name))); uniqueness key (FR-012)
  document    jsonb       NOT NULL             -- client-owned EDL envelope (§3); size-capped in app
  created_at  timestamptz NOT NULL
  updated_at  timestamptz NOT NULL

  UNIQUE INDEX ux_editor_edits_owner_namekey  ON editor.edits (owner_id, name_key)  -- upsert key
        INDEX ix_editor_edits_owner           ON editor.edits (owner_id, updated_at DESC)  -- list order
```

**Application-layer defaults / caps**: per-user cap 50 (`Edit.MaxPerUser`); document ≤ 32 KB (`EditDocument.MaxBytes`).

---

## 3. Client-owned EDL envelope (inside `document jsonb`)

Owned and versioned by the **front-end engine** (`features/editor/engine/edlModel.ts`); the server stores it opaquely. All time values are **sample frames** (integers) — research §2.

```jsonc
{
  "version": 1,
  "timeline": {
    "sampleRate": 48000          // project rate (frames/sec) for timeline positions; default = first source's rate
  },
  "tracks": [
    {
      "id": "t1",
      "index": 0,                // single track (index 0) this sprint; array is multitrack-ready (S17)
      "segments": [
        {
          "id": "s1",
          "sourceFileId": "0b7c…",   // catalog.files id (research §4)
          "sourceInFrames": 0,        // start offset within the source (source's own frames)
          "sourceOutFrames": 1440000, // end offset within the source (exclusive); whole file by default
          "positionFrames": 0         // start on the timeline (project frames); ≥ 0, non-overlapping
        }
      ]
    }
  ]
}
```

**Engine invariants (unit-tested; enforced client-side)**
1. **Sample-accurate**: `sourceInFrames`, `sourceOutFrames`, `positionFrames` are non-negative integers.
2. **Non-degenerate**: `sourceOutFrames > sourceInFrames` (segment length = `out − in` > 0) — degenerate segments rejected/normalized (FR-011).
3. **No overlap** on a track: for any two segments A, B, `[A.pos, A.pos+lenA)` and `[B.pos, B.pos+lenB)` do not intersect (FR-009). Gaps are allowed.
4. **Default placement**: a newly added segment gets `positionFrames = 0`, then snaps forward to the earliest position on the track where invariant 3 holds (FR-008 / clarification Q6).
5. **Whole-file default**: bring-in creates a segment with `sourceInFrames = 0`, `sourceOutFrames = sourceFrames` where `sourceFrames = round(durationMs/1000 × sampleRateHz)` from the source `MediaInfo`.
6. **Round-trip**: `serialize(parse(x)) === x` for any valid envelope; `parse` rejects malformed/oversized envelopes and unknown `version`.

**Not stored in the envelope**: waveform peaks (recomputed on open from the source), track/segment display colors, transport/zoom state (Sprint 16). The envelope is the minimal recoverable arrangement.

---

## 4. Referenced existing schema (read-only; unchanged)

The editor reads but never writes these:
- **`catalog.files`** (V2) — `id` (segment `sourceFileId`), permission scoping at read.
- **`catalog.file_media`** (V5) — `format`, `duration_ms`, `sample_rate_hz`, `channels` (drive frame math and decode-path selection). Media **bytes** stream from the filesystem store over `GET /api/files/{id}/media` (Range-capable).

No new columns or indexes on catalog tables (unlike V9): segments only need the file id and properties that already exist.

---

## 5. DTOs (Application → Api → client)

- **`EditSummaryDto`** `{ id, name, updatedAt }` — for the saved-edits list (no document, keeps the list light).
- **`EditDto`** `{ id, name, document, createdAt, updatedAt }` — for get/save/rename responses (`document` is the raw envelope JSON, passed through untouched).

Client Zod schemas (`editorSchemas.ts`) validate: the edit summary/detail response shapes and the EDL envelope on parse (defense against a corrupt stored envelope → surfaced as a load error, FR-015-adjacent).

---

## 6. State transitions

**Working edit (client, `editorStore`)**: `empty → (bring-in/append)* → dirty`; `New edit → empty`; `Save(name) → persisted (clears dirty)`; `Open saved → replaces working edit (resolving sources; unresolved flagged)`.

**Saved edit (server, `editor.edits`)**: `absent → Save(new name) → present`; `Save(existing name) → ReplaceDocument (upsert)`; `Rename`; `Delete → absent`. No soft-delete (an edit is per-user derived state; hard delete is fine, mirrors profiles).
