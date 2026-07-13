# Contract: EDL Envelope v7 (client-owned) — Sprint 22

The EDL remains a client-owned, Zod-validated, size-capped (32 KB) opaque `jsonb` envelope. **The
server never parses it.** It is persisted verbatim in two places: `editor.edits.document` (private
edits, unchanged contract) and — new this sprint — `catalog.file_edl.document` (virtual EDL catalog
files; see `catalog-save-and-edl.openapi.yaml`). v7 adds **four optional per-segment fields** and one
**invariant change**; nothing else.

## Version

`version: 7`. Parsing accepts stored `1 | 2 | 3 | 4 | 5 | 6 | 7` and upgrades to v7.

## Segment (v7)

```jsonc
{
  "id": "seg-2",
  "sourceFileId": "…",           // catalog file id — OR edit-asset id when sourceKind = "asset"
  "sourceInFrames": 0,
  "sourceOutFrames": 480000,
  "positionFrames": 216000,      // MAY overlap the PREVIOUS segment iff crossfadeCurve is set
  "polarityInverted": false,     // v2
  "name": "Take 2",              // v4
  "color": "clip-blue",          // v4
  "locked": false,               // v4
  "markers": [ … ],              // v5
  "gainDb": 0,                   // v6
  "pan": 0,                      // v6
  "fadeInFrames": 0,             // v6
  "fadeOutFrames": 48000,        // v6
  "stretch": 1,                  // v6
  "crossfadeCurve": "sinusoidal",// v7 NEW, optional — crossfade with the PREVIOUS segment
  "fadeInCurve": "linear",       // v7 NEW, optional; absent ⇒ linear
  "fadeOutCurve": "logarithmic", // v7 NEW, optional; absent ⇒ linear
  "sourceKind": "file"           // v7 NEW, optional; "file" (default) | "asset"
}
```

### New fields (v7)

| Field | Type | Rules |
| --- | --- | --- |
| `crossfadeCurve` | `"linear"│"logarithmic"│"sinusoidal"` (optional) | Present ⇒ this (incoming) segment crossfades with its **predecessor** on the track. **Duration = the geometric overlap** `prevEnd − positionFrames` (no stored length; zero overlap ⇒ inert, canonicalized away on serialize). |
| `fadeInCurve` | same enum (optional) | Shape of the v6 `fadeInFrames` ramp. Absent ⇒ `linear` (v6 behavior). |
| `fadeOutCurve` | same enum (optional) | Shape of the v6 `fadeOutFrames` ramp. Absent ⇒ `linear`. |
| `sourceKind` | `"file"│"asset"` (optional) | `"asset"` ⇒ `sourceFileId` holds an **edit-asset id** (owner-scoped merge bounce), media at `GET /api/editor/assets/{id}/media`. Absent ⇒ `"file"` (catalog file, as v1–v6). |

### Invariant change (the only semantic delta)

Since v1, segments on a track were strictly non-overlapping. v7: two **consecutive** segments may
overlap **iff** the later carries `crossfadeCurve`, and the overlap must not exceed the shorter
segment's timeline length. Non-consecutive overlap remains invalid. At a crossfaded join the incoming
segment's `fadeInFrames` and the outgoing segment's `fadeOutFrames` must be 0 (the crossfade *is* the
fade there); a segment crossfaded on both ends must satisfy `overlapIn + overlapOut ≤ timeline
length`. **A document containing no `crossfadeCurve` validates and behaves exactly as v6.**

### Curve semantics (playback & render)

- `linear` — straight amplitude ramp (v6-identical).
- `logarithmic` — normalized exponential amplitude ramp (slow→fast perceptual).
- `sinusoidal` — **equal-power**: fade-out `cos(t·π/2)`, fade-in `sin(t·π/2)`; through a crossfade the
  two sides sum to constant power (no mid-fade dip). A crossfade compiles to complementary curved
  fades on the two segments over the overlap.

## Track (v7) — unchanged

No new track field.

## Upgrade v6 → v7

- `version` becomes `7`; the four new fields default to **absent** (⇒ linear / no crossfade / file).
- `parse(v1..v6)` → v7: prior upgrades run, then the new fields remain absent.
- `serialize`/`parse` is identity for a v7 document (after canonicalization of zero-overlap curves).

## Zod (editorSchemas.ts)

- `segmentSchema` gains:
  - `crossfadeCurve: z.enum(['linear','logarithmic','sinusoidal']).optional()`
  - `fadeInCurve: z.enum(['linear','logarithmic','sinusoidal']).optional()`
  - `fadeOutCurve: z.enum(['linear','logarithmic','sinusoidal']).optional()`
  - `sourceKind: z.enum(['file','asset']).optional()`
- `edlDocumentSchema.version` accepts literals `1..7` (write v7). The overlap-iff-crossfade and
  fade-exclusivity rules are enforced by the pure `edlModel` (`validateEdl`), not Zod — consistent
  with how geometry invariants live in the engine.

## Size

Four short optional string fields per segment; realistic edits stay far under the 32 KB cap. No
server-side change to the cap (the same limit applies to `catalog.file_edl.document` via the
Catalog-owned `EdlDocument` VO).
