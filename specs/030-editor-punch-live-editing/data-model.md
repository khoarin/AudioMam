# Phase 1 Data Model: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Feature**: 030-editor-punch-live-editing | **Date**: 2026-07-12 | **Spec**: [spec.md](spec.md)

Everything new in this feature is **runtime state or a pure EDL transformation** — there is **no new persisted schema**: the EDL envelope stays **v5**, no migration, no server contract change. The only durable artifacts a punch produces are (a) one ordinary catalog file (the take) created through the existing import path and (b) an updated EDL document saved through the existing edits API.

---

## 1. Runtime state (never persisted, off the undo stack)

### 1.1 Punch region + arming (`transportStore` extension)

| Field | Type | Rule |
|---|---|---|
| `armedTrackIndex` | `number \| null` | **Exactly one** track armed at a time; arming another disarms the previous (FR-001/FR-012). Cleared on `reset`. |
| `punchRegion` | `{ inFrames: number; outFrames: number } \| null` | Integer sample frames. Set via `setPunchIn()`/`setPunchOut()` at the current playhead (re-invoke ⇒ re-set); **normalized** so `inFrames < outFrames`; zero-length ⇒ region invalid (punch disabled, FR-001). US2 derives it from the selection (segment span or transport range) and auto-arms the selection's track. |
| `punchStatus` | `'idle' \| 'preroll' \| 'recording' \| 'postroll' \| 'review'` | The punch state machine's public state (drives transport/track indication, FR-003-equivalent recording state). |

- **Arm gate** (`armPunch`): requires both points set, non-zero span, and no locked segment overlapping `[in, out)` on the armed track (pre-check; re-checked at keep — FR-006).
- Like selection/lasso/transport, none of this participates in undo history (Sprint 16/17 pattern).

### 1.2 Punch program (pure value from `punchSchedule.punchProgram`)

| Field | Type | Rule |
|---|---|---|
| `prerollStartFrames` | `number` | `max(0, inFrames − 2 s·rate)` — clamps when <2 s of material precedes (FR-002). Reuses `PLAY_AROUND_ROLL_SECONDS = 2`. |
| `inFrames` / `outFrames` | `number` | The region bounds; capture engages/auto-releases here. |
| `postrollEndFrames` | `number` | `outFrames + 2 s·rate`, clamped at content end (post-roll plays whatever exists, possibly nothing). |
| `entries` | `ScheduleEntry[]` | `buildSchedule` output with **armed-track segments trimmed/excluded inside `[in, out)`** (mute-by-omission); a straddling segment plays up to `in` and again after `out`. Other tracks untouched. |

### 1.3 Punch take (in-memory, `punchSession`)

| Field | Type | Rule |
|---|---|---|
| `channels` | `Float32Array[]` | Follows the input device (mono/stereo, no up/down-mix — Sprint-19 rule). |
| `sampleRate` | `number` | The capture context's rate. |
| `recordedSpan` | `{ inFrames, endFrames }` | `end = outFrames` (full punch) or the early-stop position (FR-007). The take is **trimmed** to this span with the measured latency offset (research §1) before encode. |

- Lifetime: exists only between in-point and keep/discard. **Discard ⇒ dropped, nothing written** (no file, no segment, no history entry). 2 GiB cap enforced during capture (`exceedsTakeLimit`).

### 1.4 Capture guard (pure predicate, `captureGuard`)

While `punchStatus ∈ {preroll, recording, postroll}`: mutations/drops targeting the **armed track** are refused with localized feedback (delete/move/trim/split/paste-onto/drop-onto — FR-011/FR-012); everything else (copy anywhere, other-track edits, save, search, drag-in to non-armed tracks, undo/redo of committed history) is allowed (FR-010).

### 1.5 Punch-monitor feed (module-level, `punchMonitor`) — live monitoring (FR-025/FR-026)

A singleton feed registered by `PunchControls` for the duration of a ride and cleared when it ends — **mutable-ref plumbing, not store state**, so rAF-rate audio telemetry never churns Zustand subscribers (§V):

| Field | Type | Rule |
|---|---|---|
| `peaksRef` | `{ current: LivePeaks }` | Rolling scrolling-peaks window of the **take** (grown by `appendColumn` from `punchSession.onFrame`, which forwards only `recording`-phase blocks). Drives `PunchRegionOverlay`'s live waveform band. |
| `levels()` | `() => StereoLevel` | The capture session's live input L/R peak (0..1). Drives the meter bridge while capturing. |

The **input device** for a ride is `PunchControls`-local `deviceId` state (null = OS default, FR-024) passed to `createPunchSession`; not part of any persisted state.

---

## 2. Durable artifacts (existing shapes, reused)

### 2.1 The take file (ordinary catalog file)

Created on **keep** via the existing streamed import (`POST /api/folders/{id}/files/import`) into the client find-or-create **"Recordings"** root folder (research §4):

| Property | Value |
|---|---|
| Media | Uncompressed PCM WAV (pure `encodeWav`), device sample rate + channel count, ≤ 2 GiB — identical rules to 027/028 recordings. |
| Name | Generated date/time name; server auto-uniquifies on collision; no prompt (FR-004). Renameable/movable later via normal catalog ops. |
| Lifecycle | Immutable media once saved (like any import); **not deleted by editor undo** (undo removes only the EDL placement). |

### 2.2 The re-spliced EDL (envelope v5, unchanged schema)

`replaceRegionWithRecording(edl, trackIndex, {inFrames, endFrames}, take)` — pure, one `editorStore.commit` (⇒ **one undo step**, FR-005/FR-014):

1. Refuse on locked overlap (`regionHasLockedSegment`).
2. Split segments straddling `in` and `end` (existing `splitSegment` — source-relative **markers partition** to the correct half; markers inside the replaced span leave with it, recoverable by undo).
3. Remove armed-track segments fully inside `[in, end)`.
4. Place `{ sourceFileId: takeFileId, sourceInFrames: 0, sourceOutFrames: lengthFrames, positionFrames: in }`.

Resulting segments are **plain v5 segments** — head/tail keep their original `sourceFileId` + offsets (audio outside the region byte-identical, SC-001); the take segment is selectable/movable/editable by every prior-sprint operation. **No new fields, no version bump, no Zod change, no migration.**

### 2.3 Metered master bus (`playbackEngine`, runtime graph) — output metering (FR-026)

Not persisted — a graph change so the meter bridge can read what the listener hears. Lanes now sum into a **master `GainNode`** (unity — no gain change, playback sounds identical) → `destination`, with a stereo splitter + two `AnalyserNode`s tapped off it exposed as `playbackEngine.levels(): StereoLevel` (pure `frameLevel` peak per channel). Forced explicit-stereo speaker up-mix so a mono mix meters on both channels. Nulled on `dispose()`; returns silence when idle. (A small slice of Sprint-24 "meters move" pulled forward; the full mixer stays Sprint 24.)

### State transitions (punch lifecycle)

```text
idle ──setIn/setOut──▶ idle(points) ──armPunch(valid)──▶ armed
armed ──Record──▶ preroll ──playhead=in──▶ recording
recording ──playhead=out──▶ postroll          (auto-punch-out)
recording ──Stop──▶ postroll-skipped → review (early stop: span=in→stop)
postroll ──2s or Stop──▶ review
review ──Keep──▶ import take → replaceRegionWithRecording → commit → idle
review ──Discard──▶ drop take → idle (points retained for retry)
any capture state ──device lost / save fail──▶ error → idle (EDL untouched, FR-015/FR-016)
```

---

## 3. Explicit non-changes

- **No migration** (`infrastructure/postgres/migration/` untouched); **no OpenAPI delta** (`docs/api/` untouched — see [contracts/README.md](contracts/README.md)).
- `editor.edits` save/load, the 32 KB opaque envelope rule, and `EDL_VERSION = 5` unchanged.
- The dormant Sprint-19 reserved-file attach endpoint (`POST /api/files/{id}/media`) stays dormant — punch never targets reserved files (clarified).
- The 028 modal `RecordFlow` (capture-to-library) is untouched and coexists with the non-modal punch surface.
