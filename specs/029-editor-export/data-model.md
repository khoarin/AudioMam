# Phase 1 Data Model: Editor Export

**Feature**: 029-editor-export | **Date**: 2026-07-11 | **Spec**: [spec.md](spec.md)

Export is mostly **transient** data flowing client → server → out. The only **persisted** new entity is the edit-history audit surface (US2). The EDL and its envelope are **read-only** here — no change.

---

## 1. Transient entities (not persisted)

### 1.1 Rendered master (client, in-memory)

The flattened mixdown of the whole edit, produced by `engine/renderEdit.ts`.

| Field | Type | Rule |
|---|---|---|
| `channels` | `Float32Array[]` | 1 (mono) or 2 (stereo) — **stereo iff any contributing source is stereo or any placed segment has `polarityInverted`**, else mono (FR-013). |
| `sampleRate` | `number` | `edl.timeline.sampleRate` (project rate). |
| `lengthFrames` | `number` | `editEndFrames(edl)` — frame 0 → end of last segment; leading/inter-segment silence included, no trailing silence. |

- Mix rule (FR-002): per-segment source at `playbackRate 1` → per-track `dbToGain(outputLevelDb)` gain → summed at destination; phase-fix inverts the right channel only (`channels.length >= 2`); **no master limiter/normalizer**; sum overflow **hard-clips** at `encodeWav`'s `toInt16` clamp.
- Encoded to **PCM WAV** bytes via `wavEncoder.encodeWav(channels, sampleRate)`.
- **Size guard (FR-014)**: refuse before rendering when `wavByteLength(lengthFrames, numChannels) > 2 GiB` (`MAX_TAKE_BYTES`).
- Lifetime: exists only for the duration of one export; discarded on completion, cancel, or failure. Never a catalog entry.

### 1.2 Export request (client → server, multipart)

| Field | Type | Rule |
|---|---|---|
| `master` | file part (`audio/wav`) | the rendered PCM WAV master. |
| `format` | `"mp3" \| "bwf"` | chosen delivery rendition (→ `TranscodeFormat.Mp3` / `.BroadcastWav`). |
| `name` | string (1–80) | the edit's name; basis for the download filename / drop-folder base name. |
| `editId` | GUID (optional) | watch-folder only; present ⇒ audit target when the actor owns that edit. |

### 1.3 Delivery rendition (server, transient)

Reuses `TranscodedAudio(Stream Content, string ContentType, string FileExtension)` from `IAudioTranscoder`. `Content` is a `DeleteOnClose` temp stream; the HTTP layer disposes it after streaming (download) or after `WritePairAsync` copies it (watch folder). Never persisted server-side.

---

## 2. Persisted entity (US2 only) — Edit history

New append-only audit in the **Editor** bounded context, mirroring the Catalog `FileHistoryEntry` pattern. **US1 (download) does not touch this.**

### 2.1 Domain — `EditHistoryEntry` (immutable)

| Field | Type | Rule |
|---|---|---|
| `Id` | `EditHistoryId` (GUID) | identity. |
| `EditId` | `EditId` | FK → the saved `Edit`; owner-scoped reads. |
| `Actor` | `UserId` | the exporting user. |
| `Kind` | `EditHistoryKind` | `Exported` (only member this feature; extensible). |
| `At` | `DateTimeOffset` | server clock (`TimeProvider`). |
| `Detail` | opaque object | `{ exportedAs: string, format: "mp3"\|"bwf", destination: "watch-folder" }`, serialized `jsonb`. |

- Factory: `EditHistoryEntry.Exported(EditId, UserId actor, DateTimeOffset at, string exportedAs, string format)`.
- Wire mapping `"exported"` (mirrors `FileHistoryEntry.ToWire/FromWire`).
- Immutable; append-only (no update/delete of entries).

### 2.2 Port — `IEditHistoryRepository`

- `Task AppendAsync(EditHistoryEntry entry, CancellationToken ct)`
- `Task<IReadOnlyList<EditHistoryEntry>> ListAsync(EditId editId, UserId owner, CancellationToken ct)` (owner-scoped; newest first)

### 2.3 Schema — migration `V11__editor_edit_history.sql`

```text
schema  editor        (exists)
table   editor.edit_history
  id          uuid  primary key
  edit_id     uuid  not null references editor.edits(id) on delete cascade
  actor_id    uuid  not null
  kind        text  not null          -- 'exported'
  detail      jsonb not null          -- { exportedAs, format, destination }
  created_at  timestamptz not null default now()
  index (edit_id, created_at desc)
```

- `on delete cascade`: deleting an edit removes its export history (no orphan audit).
- No change to `editor.edits` (V10) or the opaque `EditDocument`.

---

## 3. Read-only reused entities (no change)

- **`Edl` / `Track` / `Segment` / `SegmentMarker`** (`engine/edlModel.ts`, envelope **v5**) — the render's input. Not modified, not versioned, not re-serialized by export. `EDL_VERSION` unchanged.
- **`Edit` aggregate + `EditDocument`** (`src/AudioMam.Domain/Editor/`) — the saved edit; export reads its `name`/`id` for the download name and audit target only.
- **Catalog `FileEntry` / `MediaInfo`** — the edit's *sources*; export decodes their media (read right enforced, FR-010) but writes nothing back.
- **Delivery ports** — `IAudioTranscoder`, `IWatchFolderExportStore`, `IMediaStore` (only for reading source bytes to decode, unchanged).

---

## 4. State & lifecycle

Export is a **stateless operation** — no entity transitions through states. Its only observable persistent effect is a **new append-only `edit_history` row on a successful watch-folder export of a saved edit**. Downloads, unsaved-edit watch-folder exports, and all failures/cancellations leave **zero** persistent change (SC-006). The in-flight export (progress, cancel token) is **dialog-local client state**, never persisted and never on the undo stack.
