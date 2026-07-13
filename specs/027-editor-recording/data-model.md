# Phase 1 Data Model: Editor Recording (Sprint 19)

Covers the persisted **EDL envelope v5** change, the **back-end** media-attach, and the **runtime** recording state. Time values are integer **sample frames** throughout (sample-accurate, Sprints 15–18).

## 1. EDL envelope v4 → v5 (persisted, client-owned)

The EDL is an opaque `jsonb` envelope the server never parses (`editor.edits`, V10; 32 KB cap). v5 adds **segment-relative markers** and nothing else. See `contracts/edl-envelope-v5.md` for the full schema + upgrade.

### 1.1 `Segment` (extended)

```jsonc
{
  "id": "seg-…",
  "sourceFileId": "…",          // the catalog file id (a recorded file is just a source, like an import)
  "sourceInFrames": 0,
  "sourceOutFrames": 480000,
  "positionFrames": 0,
  "polarityInverted": false,     // v2
  "name": "Take 1",              // v4 (optional)
  "color": "clip-blue",          // v4 (optional)
  "locked": false,               // v4 (optional)
  "markers": [                    // NEW v5 (optional; absent ⇒ [])
    { "frameInSource": 24000, "name": "flub" }
  ]
}
```

- **`markers`** — optional array of **segment-relative** cue points. Each: `frameInSource` (integer ≥ 0, a point within the SOURCE's frames) and optional `name` (≤ `SEGMENT_NAME_MAX` = 120). A marker is *in* the segment iff `sourceInFrames ≤ frameInSource < sourceOutFrames`. Absent ⇒ no markers.
- Storing markers in **source frames** (not timeline frames, not segment-start offsets) makes them travel with the audio: move is a no-op, split partitions, trim drops out-of-range — see §1.3.

### 1.2 `Track` — unchanged

No new persisted track field. `inputLevelDb` (v3, Sprint 17) is now **consumed** by capture (§3) but its shape is unchanged. The per-track **record-destination assignment is runtime-only** (§4), NOT stored on the track.

### 1.3 Marker geometry (pure `edlModel`)

| Op | Effect on a segment's markers |
| --- | --- |
| **place (record)** | live buffer offsets `o` → `{ frameInSource: sourceInFrames + o }` |
| **move** (S17) | unchanged (source frames don't move) |
| **split** at source frame `S` (S18) | markers `frameInSource < S` → left half; `≥ S` → right half |
| **trim silence / set bounds** (S18) | markers outside the new `[sourceInFrames, sourceOutFrames)` are dropped |
| **copy/paste** (S18) | markers carried with the segment (pasted copy keeps them) |

### 1.4 Version & compatibility

- `EDL_VERSION`: **5**. `parse` upgrades v1/v2/v3/v4 → v5 by defaulting `markers` to `[]` (absent). `serialize`/`parse` is identity for v5.
- `editorSchemas.ts`: `segmentSchema` gains optional `markers: z.array(markerSchema)`; `markerSchema = { frameInSource: int ≥ 0, name?: string ≤ 120 }`; the version union accepts `1|2|3|4|5`.
- Envelope stays well under 32 KB (a handful of markers per take).

## 2. Back-end: attach recorded media to a `FileEntry` (no migration)

### 2.1 Domain — `FileEntry` (Catalog aggregate)

- `Media` changes from `{ get; }` to `{ get; private set; }`.
- NEW method **`AttachRecordedMedia(MediaInfo media)`**:
  - Guard: throws `DomainException` if `IsDeleted` (trashed) OR `Media is not null` (already has media — set exactly once).
  - Effect: `Media = media`.
- Invariant preserved: media is still set **once** and **never overwritten**; recording only fills a previously-empty entry. `CreateImported` (set-at-birth) is unchanged.

### 2.2 Application — `AttachRecording` use case

`AttachRecordingCommand(Guid FileId, Guid OwnerId, string SourceFileName, Stream Content)` → `AttachRecordingHandler` (ports: `IFileEntryRepository`, `IFolderRepository`, `IFolderAccessEvaluator`, `IMediaStore`, `IAudioFormatReader`, `IFileMediaRepository`, `MediaLimits`, `IFileHistoryRepository`, `IUnitOfWork`, `TimeProvider`). Flow mirrors `ImportFileHandler`:

1. Load the file; 404 if missing/trashed. Resolve its folder; require **Browse+Write** (403 without write).
2. Reject if the file **already has media** (`catalog.media.already_has_media`, 409/400).
3. `StageAsync(content, MaxUploadBytes)` → `ReadAsync` (must be PCM WAV; non-audio/corrupt ⇒ `unsupported_format`/`corrupt_content`; over-size ⇒ `too_large` 413).
4. `MediaInfo.Create(...)`; `entry.AttachRecordedMedia(media)`; `fileMedia.AddAsync(entry.Id, media, owner)`; append a history entry (media added); `mediaStore.CommitAsync(handle, entry.Id)`; `SaveChangesAsync` with blob-compensation on failure; `DiscardAsync` staging on any throw.

Returns the updated `FileDto` (now media-bearing). **Atomicity/compensation identical to import.**

### 2.3 Infrastructure

EF persists the file update (media now set) + the `catalog.file_media` insert. `FileEntryRepository` already tracks the aggregate; add the media-row insert via the existing `IFileMediaRepository` (as import does). **No schema/migration** — `catalog.file_media` (V5) exists.

## 3. Capture pipeline (front-end)

- **Input**: `getUserMedia({ audio: { deviceId? } })` → `MediaStreamAudioSourceNode` → **input `GainNode`** (`dbToGain(track.inputLevelDb)`, S17) → **capture `AudioWorkletNode`** (ScriptProcessor fallback) collecting Float32 per channel; channel count follows the stream.
- **Monitoring**: the Sprint-16 engine plays existing tracks from `recordStartFrame`; the input path is **not** connected to `destination`.
- **On stop**: assemble `Float32Array[]` per channel → **`encodeWav(channels, sampleRate)`** (pure) → `Blob`. Bounded by the 2 GiB cap (warn/stop as approached).
- **On keep**: POST the blob (§2 attach for reserved, import for new) → `FileDto` → register as an EDL source → `editorStore` places a segment at `recordStartFrame` (no-overlap snap) with markers `sourceInFrames + bufferedOffset` → `commit()` (undoable).

## 4. Runtime state — `recordingStore` (Zustand, never persisted)

```ts
interface RecordingState {
  armedTrackIndex: number | null;                 // exactly one (arming another disarms)
  destinations: Record<number, RecordDestination>; // per-track assignment
  status: 'idle' | 'recording';
  recordStartFrame: number;                        // where the take began (playhead at start)
  markerBuffer: number[];                          // elapsed-frame offsets dropped during the take
  inputDeviceId: string | null;                    // null ⇒ browser/OS default
}
type RecordDestination =
  | { kind: 'reserved'; fileId: string }           // an existing empty catalog file
  | { kind: 'new'; folderId: string };             // create a new file in this folder on keep
```

- **Never persisted, never on the undo stack.** Reset on New edit / load (like `selectionStore`/`transportStore`).
- `arm(trackIndex)` sets `armedTrackIndex` (single); `assignDestination(trackIndex, dest)`; `start()`/`stop()`; `dropMarker()` pushes an offset; keep/discard resolve via `editorStore`.

## 5. Entity relationships

- **Recorded file** — a normal catalog `FileEntry` with `MediaInfo` (PCM WAV). Reserved: pre-existing empty entry, now media-bearing. New: created by import.
- **EDL source** — the FE resolves a segment's `sourceFileId` to the recorded file's media (Sprint 15 bring-in), identical to an imported source.
- **Segment (recorded)** — references the recorded file; carries optional markers (v5). Editable by every S17/S18 op.
- **Marker** — belongs to a segment (segment-relative source-frame point); no independent identity beyond its position + optional name.
