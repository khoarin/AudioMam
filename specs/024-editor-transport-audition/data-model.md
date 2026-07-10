# Phase 1 Data Model: Editor Transport & Audition

**Feature**: 024-editor-transport-audition | **Date**: 2026-07-09

This sprint is **front-end-only**. There is **no persisted-schema change**: the `editor.edits` table (V10), the `Edit` aggregate, `EditName`/`EditDocument`, `IEditRepository`, the DTOs, and the `/api/editor/edits` contract are all **unchanged** (see feature 023 data-model §1–§5). The only persisted change is a minor, backward-compatible bump of the **client-owned EDL envelope** stored opaquely inside `document jsonb` (§1 below). Everything else this sprint adds is **runtime view state** that is never persisted (§5).

---

## 1. EDL envelope — v2 (client-owned, inside `document jsonb`)

Owned and versioned by the front-end engine (`features/editor/engine/edlModel.ts`); the server stores it opaquely (well-formed JSON within the unchanged 32 KB `EditDocument` cap). Time values remain integer **sample frames** (feature 023 §2). v2 adds exactly one optional field.

```jsonc
{
  "version": 2,                    // was 1; parse() upgrades v1 → v2 (see §3)
  "timeline": { "sampleRate": 48000 },
  "tracks": [
    {
      "id": "track-0",
      "index": 0,
      "segments": [
        {
          "id": "s1",
          "sourceFileId": "0b7c…",   // catalog.files id (unchanged)
          "sourceInFrames": 0,
          "sourceOutFrames": 1440000,
          "positionFrames": 0,
          "polarityInverted": false  // NEW (optional): the reversible stereo phase fix (FR-019)
        }
      ]
    }
  ]
}
```

**New field**
- **`Segment.polarityInverted?: boolean`** — when `true`, one channel is inverted on playback so a stereo source's out-of-phase L/R play in phase (FR-019). Reversible via undo (FR-010), persisted so the fix survives save/reopen (Principle IV). Absent/`false` ⇒ no fix. This is the **only** persisted addition this sprint.

**Not stored** (unchanged from 023 + this sprint's additions): waveform peaks, display colors, and now **all transport/audition/view state** — playhead position, playback status, playback rate (1×/2×), selection in/out, zoom `pxPerSecond`, and `expandedTrackIndex` (§5). The envelope stays the minimal recoverable arrangement.

**Engine invariants (v2 — unit-tested, client-side)** — all v1 invariants (feature 023 §3.1–3.6: sample-accurate, non-degenerate, no-overlap, snap-to-0 placement, whole-file default, round-trip) hold unchanged, plus:
7. **Polarity flag** is a boolean; absent is treated as `false`. It does not affect geometry (position/length) — only playback and the fix marker.
8. **Round-trip across versions**: `parse(serialize(v2)) === v2`; `parse(v1Doc)` yields a valid v2 (`polarityInverted` defaulted to `false` on every segment, `version` set to 2). Re-saving then stores v2.

---

## 2. Undo/redo snapshot (runtime, `engine/history.ts`)

Pure, not persisted. Restores exact prior state (Principle IV, FR-010).

| Field | Type | Notes |
|-------|------|-------|
| `past` | `Snapshot[]` | Older states, most-recent last. **Unlimited within session** (clarification Q4). |
| `present` | `Snapshot` | Current editable state. |
| `future` | `Snapshot[]` | States undone-from, for redo; cleared on any new `push`. |

`Snapshot` = the editable `Edl` (which now includes `polarityInverted`). Operations: `push(next)` (append `present`→`past`, set `present=next`, clear `future`), `undo()`, `redo()`, `reset(present)` (New edit / load — FR-012). **Excluded from snapshots**: everything in §5 (transport/view state) — undo never moves the playhead, zoom, selection, or track height (FR-013).

---

## 3. v1 → v2 upgrade (client `parse`)

`edlModel.parse(json)` accepts **both** versions:
- `version === 2` → validate as v2.
- `version === 1` → **upgrade**: set every segment's `polarityInverted = false`, set `version = 2`, then validate. (v1 saved edits from Sprint 15 reopen cleanly and become v2 on next save.)
- any other value → `InvalidEdlError` (unchanged behavior).

The Zod schema in `editorSchemas.ts` mirrors this: `polarityInverted` is `.optional().default(false)`, and the version field accepts `1 | 2`, so a stored v1 document still validates. No server change is needed because the server never parses the envelope.

---

## 4. Runtime view/transport state (`transportStore`, not persisted)

Held in a new Zustand store, separate from the edit + history store, so view churn never dirties the edit or touches the undo stack (§2, FR-013).

| Field | Type | Notes |
|-------|------|-------|
| `status` | `'stopped' \| 'playing' \| 'paused'` | Transport state (FR-003). |
| `playheadFrames` | `number` | Current position (sample frames); advanced by the audio clock, set on seek (FR-002/FR-004). |
| `playStartFrames` | `number` | Where the current playback began — Stop returns the playhead here (clarification Q2). |
| `rate` | `1 \| 2` | Playback speed (FR-005). |
| `selection` | `{ inFrames: number; outFrames: number } \| null` | Sample-accurate selection for play-around (FR-014); `null` when none. |
| `pxPerSecond` | `number` | Zoom scale (default = `EDITOR_PX_PER_SECOND`); in/out/fit-all adjust it (FR-007). |
| `expandedTrackIndex` | `number \| null` | The focused/expanded track; `null` = default equal heights (FR-017). |

Selectors expose derived values (e.g. `playheadSeconds`, `isPlaybackBlocked = unresolvedSourceIds.length > 0`, FR-025). None of this is serialized (§1 "Not stored").

---

## 5. Referenced existing schema & contracts (read-only; unchanged)

- **`catalog.files`** (V2) / **`catalog.file_media`** (V5) — read exactly as in Sprint 15 (id, `format`, `duration_ms`, `sample_rate_hz`, `channels`); media bytes stream from `GET /api/files/{id}/media`. **`channels`** is what phase analysis uses to decide stereo eligibility (§ research 5). No new columns.
- **`editor.edits`** (V10) and **`/api/editor/edits`** — unchanged; the envelope-v2 change is opaque to the server. **No migration, no OpenAPI change** this sprint.
