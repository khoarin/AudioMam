# Contract: Client-owned EDL envelope — v4

**Feature**: 026-editor-segment-editing | **Date**: 2026-07-10

This is a **client-owned data contract**, not an HTTP contract. The EDL envelope is stored opaquely inside `editor.edits.document jsonb` and is owned/versioned by the front-end engine (`features/editor/engine/edlModel.ts` + Zod `editorSchemas.ts`). The server validates only that `document` is well-formed JSON within the 32 KB `EditDocument` cap and never parses its contents — so this change requires **no HTTP/OpenAPI change and no database migration** (Constitution VI). It supersedes [feature 025's edl-envelope-v3](../../025-editor-tracks-selection/contracts/edl-envelope-v3.md), which added per-track levels.

## Version

`version: 4`. `parse()` accepts stored `1`, `2`, `3`, and `4`; it upgrades v1/v2/v3 on load (see Upgrade). Any other value ⇒ `InvalidEdlError`.

## Schema (v4)

```jsonc
{
  "version": 4,
  "timeline": {
    "sampleRate": 48000              // positive integer; project frames/sec (unchanged)
  },
  "tracks": [                        // ≥ 1 track always (never-zero invariant); insertion order
    {
      "id": "track-0",              // non-empty string, unique within the edit
      "index": 0,                    // integer ≥ 0; contiguous 0..n-1
      "inputLevelDb": 0,             // v3, optional number in [-60, 6]; absent ⇒ 0 (unchanged)
      "outputLevelDb": 0,            // v3, optional number in [-60, 6]; absent ⇒ 0 (unchanged)
      "segments": [
        {
          "id": "s1",               // non-empty string, unique within the track
          "sourceFileId": "0b7c…",  // catalog.files id (unchanged)
          "sourceInFrames": 0,       // integer ≥ 0 (source frames)
          "sourceOutFrames": 1440000,// integer > sourceInFrames (source frames)
          "positionFrames": 0,       // integer ≥ 0 (project frames); non-overlapping per track
          "polarityInverted": false, // v2, optional boolean; absent ⇒ false (unchanged)
          "name": "Intro",           // NEW, optional string ≤120; absent ⇒ default display
          "color": "clip-amber",     // NEW, optional palette-token id (NOT hex); absent ⇒ default clip color
          "locked": false            // NEW, optional boolean; absent ⇒ false (unlocked)
        }
      ]
    }
  ]
}
```

### Field additions vs v3

| Field | Type | Required | Rule |
|-------|------|----------|------|
| `segments[].name` | string | optional | ≤ 120 chars; a display label, not an identifier; empty/absent ⇒ default display; duplicates allowed. |
| `segments[].color` | string | optional | One of the fixed design-system segment-color palette-token ids (never an ad-hoc hex, §XV); absent ⇒ default clip color. |
| `segments[].locked` | boolean | optional | `true` ⇒ protected from move/cut/delete/split/trim/rename/recolor; absent ⇒ `false`. |

All other fields are unchanged from v1/v2/v3.

## Invariants (enforced client-side; unit-tested)

Carried forward from v1/v2/v3 (sample-accurate integer frames; `sourceOutFrames > sourceInFrames`; no overlap per track; snap-to-legal placement; whole-file default; round-trip; `polarityInverted` boolean; track-level range `[-60,6]`; contiguous non-empty tracks), plus:

1. **Split divides, never gaps/overlaps** — `splitSegment` at a frame strictly inside a segment yields two adjacent segments covering exactly the original span and source range; at/outside the edges ⇒ no-op (no zero-length segment).
2. **Trim adjusts offsets only** — `applyTrimSilence` changes `sourceInFrames`/`sourceOutFrames` to the audible window (`> ` still holds), never `positionFrames` or source bytes; all-silent ⇒ no-op.
3. **Paste creates new, unlocked segments** — fresh ids; original `trackIndex` (clamped); earliest anchored at the playhead; `name`/`color` carried; `locked = false`; whole-group snap so no member overlaps.
4. **Lock is honored** — move/split/trim/remove/rename/recolor leave a `locked` segment unchanged (batch ops skip locked members); only unlock re-enables editing.
5. **Round-trip** — `serialize`/`parse` round-trips a v4 document to an identical value; unknown/oversized/malformed envelopes are rejected on parse.

## Upgrade (backward compatibility)

`edlModel.parse(json)`:
- **v4** → validate as-is (no field injection; round-trip stable).
- **v3** → set `version = 4` (new per-segment fields remain absent ⇒ defaults), validate.
- **v2** → the v3 upgrade (default track `inputLevelDb`/`outputLevelDb = 0`) **and** set `version = 4`, validate.
- **v1** → the v2 upgrade (default each segment's `polarityInverted = false`) + v3 + v4, set `version = 4`, validate.
- otherwise → `InvalidEdlError`.

Stored v1 (Sprint 15), v2 (Sprint 16), and v3 (Sprint 17) edits therefore reopen cleanly and become v4 on the next save. The Zod `edlDocumentSchema` accepts `version ∈ {1, 2, 3, 4}` and the optional `name`/`color`/`locked` fields so a stored older document still validates at the network boundary.

## Server impact

**None.** `editor.edits` (V10), the `Edit` aggregate / `EditDocument` (32 KB cap), `IEditRepository`, the `EditDto`/`EditSummaryDto`, and `/api/editor/edits` are unchanged. No migration, no OpenAPI edit, no back-end test change (zero regression).
