# Phase 1 Data Model: Record Dialog & Live Capture Waveform

Feature: `specs/028-record-dialog-waveform` · Updated to the two-step recorder rework. Front-end only. **No persisted-shape change** — no DB migration, no EDL envelope change (stays v5), no server DTO change. This describes the **runtime (client) state**, the session engine, and the pure helpers.

## 1. Runtime state (`RecordFlow`, mount-scoped React state)

`RecordFlow` is mounted only while the recorder is open; its state resets naturally each open and is never persisted.

| Field | Type | Notes |
|-------|------|-------|
| `step` | `'setup' \| 'recording'` | Which dialog is shown. |
| `deviceId` | `string \| null` | Selected input device; `null` ⇒ OS default. Changing it re-acquires the session. |
| `ready` | `boolean` | Input acquired (permission granted, session live). |
| `acquireError` | `InputAccessError \| null` | denied / no-device / insecure / unavailable (localized by code). |
| `config` | `RecordConfig \| null` | The chosen destination (from the setup dialog). |
| `captureStatus` | `'idle' \| 'recording' \| 'paused'` | Recording-dialog capture state. |
| `captured` | `boolean` | Any audio recorded this session (enables Play / Save). |
| `isPlaying` | `boolean` | Take playback in progress. |
| `saveError` | `RecordingError \| null` | save-failed (localized by code). |

Refs (not state): `sessionRef` (the live session), `deviceIdRef` (latest device for the mount effect), `peaksRef` (rolling scrolling-waveform accumulator, fed by the session tap).

### 1.1 Setup-dialog local state (`RecordSetupDialog`)

| Field | Type | Notes |
|-------|------|-------|
| `folder` | `Folder \| null` | Chosen in the in-dialog folder tree. |
| `fileName` | `string` | Entered name for the new file. |

### 1.2 `RecordConfig` (`recordConfig.ts`)

```
interface RecordConfig { folderId: string; fileName: string }   // a new file (capture-only)
type RecordingError = InputAccessError | 'save-failed'
```

## 2. Recording session (`engine/recordingSession.ts`, DOM glue)

`createRecordingSession(deviceId, { onFrame? }, AudioContextCtor?): Promise<RecordingSession>` — acquires the input (permission prompt) and builds the graph. Interface:

| Member | Purpose |
|--------|---------|
| `sampleRate` | Capture sample rate. |
| `levels(): { left, right }` | Live per-channel peak (0..1) from the analysers (mono mirrors L→R). |
| `beginCapture / pause / resume` | Start / pause / resume PCM collection (records only while capturing and not paused). |
| `stopCapture(): { channels, sampleRate }` | Stop and return the assembled take. |
| `isCapturing / isPaused / hasCapture / capturedFrames` | State queries for the UI (elapsed time, enablement). |
| `play(onEnded?) / stopPlay / isPlaying` | Audition the captured take via an `AudioBufferSourceNode`. |
| `dispose` | Release the graph + input stream (idempotent). |
| tap `onFrame(block)` | Per captured block → the rolling scrolling-waveform accumulator. |

## 3. Persisted entities — unchanged (reference only)

- **`FileEntry` / `catalog.file_media`**: a saved take creates a new file with media via the **import** endpoint. **Exactly as Sprint 9/19** — no domain/schema change. After Save the client invalidates `catalogKeys.contents(folderId)` so the browser panel refreshes at once.
- **EDL envelope (v5)**: **unchanged and untouched by the recorder** — a saved take is capture-only and adds nothing to the EDL. (The store primitives `editorStore.keepRecording` / `trackEndFrames` remain as latent, tested capabilities but are no longer invoked by the recorder.)

## 4. Pure helpers (unit-tested without a DOM)

- **`trackEndFrames(edl, trackIndex)`** (`edlModel.ts`) — end (position + length) of a track's last segment, or 0 if empty; used by `keepRecording` to append.
- **`frameLevel(block)`** (`liveMeter.ts`) — `{ peak, rms }` (0..1) for a channel's samples; drives the meter/indicator.
- **Rolling scrolling-peaks accumulator** (`liveMeter.ts`) — `blockColumn` / `appendColumn` (bounded window) / `toPeaks`; drives the live waveform via the shared `drawWaveform`.
- **`formatElapsed(seconds)`** (`useElapsedSeconds.ts`) — whole seconds → `m:ss`.

## 5. State transitions

### 5.1 Flow lifecycle
```
closed ──Record / 'R'──▶ mount RecordFlow → acquire input (permission) → step: setup
setup ──dismiss──▶ close (nothing created)
setup ──Continue (folder + name set)──▶ step: recording  (session kept; idle)
recording ──Record──▶ capturing → Pause ⇄ Resume ; Play auditions the take
recording ──Save (captured)──▶ record new file → refresh folder → close
recording ──Discard / dismiss──▶ close (nothing persisted)
save fails ──▶ 'save-failed' message; stays open to retry Save / discard
unmount RecordFlow ──▶ dispose session
```

### 5.2 Save
```
take = stopCapture() → recordIntoNewFile(folderId, wav, fileName) → new FileEntry
     → queryClient.invalidateQueries(catalogKeys.contents(file.folderId)) → close
```
No EDL mutation — the recorder is capture-to-file only.
