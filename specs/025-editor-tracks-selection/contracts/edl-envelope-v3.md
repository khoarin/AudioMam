# Contract: Client-owned EDL envelope — v3

**Feature**: 025-editor-tracks-selection | **Date**: 2026-07-10

This is a **client-owned data contract**, not an HTTP contract. The EDL envelope is stored opaquely inside `editor.edits.document jsonb` and is owned/versioned by the front-end engine (`features/editor/engine/edlModel.ts` + Zod `editorSchemas.ts`). The server validates only that `document` is well-formed JSON within the 32 KB `EditDocument` cap and never parses its contents — so this change requires **no HTTP/OpenAPI change and no database migration** (Constitution VI). It supersedes [feature 024's edl-envelope-v2](../../024-editor-transport-audition/contracts/edl-envelope-v2.md), which added `polarityInverted`.

## Version

`version: 3`. `parse()` accepts stored `1`, `2`, and `3`; it upgrades v1 and v2 on load (see Upgrade). Any other value ⇒ `InvalidEdlError`.

## Schema (v3)

```jsonc
{
  "version": 3,
  "timeline": {
    "sampleRate": 48000              // positive integer; project frames/sec (unchanged)
  },
  "tracks": [                        // ≥ 1 track always (never-zero invariant); insertion order
    {
      "id": "track-0",              // non-empty string, unique within the edit
      "index": 0,                    // integer ≥ 0; contiguous 0..n-1 (re-indexed on delete)
      "inputLevelDb": 0,             // NEW, optional number in [-60, 6]; absent ⇒ 0 (unity). Record default (S19)
      "outputLevelDb": 0,            // NEW, optional number in [-60, 6]; absent ⇒ 0 (unity). Playback level (now)
      "segments": [
        {
          "id": "s1",               // non-empty string, unique within the track
          "sourceFileId": "0b7c…",  // catalog.files id (unchanged)
          "sourceInFrames": 0,       // integer ≥ 0 (source frames)
          "sourceOutFrames": 1440000,// integer > sourceInFrames (source frames)
          "positionFrames": 0,       // integer ≥ 0 (project frames); non-overlapping per track
          "polarityInverted": false  // v2, optional boolean; absent ⇒ false (unchanged)
        }
      ]
    }
  ]
}
```

### Field additions vs v2

| Field | Type | Required | Rule |
|-------|------|----------|------|
| `tracks[].inputLevelDb` | number (dB) | optional | In `[-60, 6]`; absent ⇒ `0` (unity). Per-track default **record** level; stored only this sprint (consumed by Sprint 19). |
| `tracks[].outputLevelDb` | number (dB) | optional | In `[-60, 6]`; absent ⇒ `0` (unity). Per-track **playback** level; scales the lane's contribution to playback (`dbToGain = 10^(db/20)`). |

All other fields are unchanged from v1/v2. `-60 dB` is treated as effectively silent; `0 dB` is unity gain.

## Invariants (enforced client-side; unit-tested)

Carried forward from v1/v2 (sample-accurate integer frames; `sourceOutFrames > sourceInFrames`; no overlap per track; snap-to-legal placement; whole-file default; round-trip; `polarityInverted` boolean, geometry-neutral), plus:

1. **Level range** — `inputLevelDb`/`outputLevelDb` are numbers in `[-60, 6]`; setters clamp. Levels never change geometry.
2. **Contiguous, non-empty tracks** — `tracks[i].index === i`; at least one track always exists (`removeTrack` seeds an empty track if the last is deleted).
3. **Moves snap, never overlap** — snapping single/cross-track/group moves land at the nearest legal position; the per-track no-overlap invariant always holds afterward.
4. **Round-trip** — `serialize`/`parse` round-trips a v3 document to an identical value; unknown/oversized/malformed envelopes are rejected on parse.

## Upgrade (backward compatibility)

`edlModel.parse(json)`:
- **v3** → validate as-is (no field injection; round-trip stable).
- **v2** → set every track's `inputLevelDb = 0` and `outputLevelDb = 0`, set `version = 3`, validate.
- **v1** → the v2 upgrade (default each segment's `polarityInverted = false`) **and** default track levels to `0`, set `version = 3`, validate.
- otherwise → `InvalidEdlError`.

Stored v1 (Sprint 15) and v2 (Sprint 16) edits therefore reopen cleanly and become v3 on the next save. The Zod `edlDocumentSchema` accepts `version ∈ {1, 2, 3}` and the optional level fields so a stored older document still validates at the network boundary.

## Server impact

**None.** `editor.edits` (V10), the `Edit` aggregate / `EditDocument` (32 KB cap), `IEditRepository`, the `EditDto`/`EditSummaryDto`, and `/api/editor/edits` are unchanged. No migration, no OpenAPI edit, no back-end test change (zero regression).
