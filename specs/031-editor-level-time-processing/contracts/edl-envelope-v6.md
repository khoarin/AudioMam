# Contract: EDL Envelope v6 (client-owned) — Sprint 21

The EDL is a client-owned, Zod-validated, size-capped (`EditDocument`, 32 KB) opaque `jsonb`
envelope persisted verbatim in `editor.edits`. **The server never parses it** — there is **no HTTP or
schema change** for this bump. v6 adds **five optional per-segment processing fields** and nothing
else.

## Version

`version: 6`. Parsing accepts stored `1 | 2 | 3 | 4 | 5 | 6` and upgrades to v6.

## Segment (v6)

```jsonc
{
  "id": "seg-1",
  "sourceFileId": "…",          // catalog file id
  "sourceInFrames": 0,          // int ≥ 0
  "sourceOutFrames": 480000,    // int > sourceInFrames  (SOURCE window; unchanged by stretch)
  "positionFrames": 0,          // int ≥ 0; non-overlapping per track (by TIMELINE length)
  "polarityInverted": false,    // v2, optional
  "name": "Take 1",             // v4, optional (≤ 120)
  "color": "clip-blue",         // v4, optional (palette token)
  "locked": false,              // v4, optional
  "markers": [ … ],             // v5, optional
  "gainDb": 6,                  // v6 NEW, optional; absent ⇒ 0 (unity)
  "pan": -1,                    // v6 NEW, optional; absent ⇒ 0 (center)
  "fadeInFrames": 24000,        // v6 NEW, optional; absent ⇒ 0
  "fadeOutFrames": 48000,       // v6 NEW, optional; absent ⇒ 0
  "stretch": 1.5                // v6 NEW, optional; absent ⇒ 1.0 (no stretch)
}
```

### New fields (v6)

| Field | Type | Rules |
| --- | --- | --- |
| `gainDb` | number (optional) | −60 … +24 dB. Per-segment level; single source of truth for gain (US1), volume (US4), and normalize's result (US3). Absent ⇒ 0. |
| `pan` | number (optional) | −1 … +1. Equal-power stereo placement; −1 = hard L, +1 = hard R. Absent ⇒ 0 (center). |
| `fadeInFrames` | integer (optional) | ≥ 0; ≤ timeline length; `fadeInFrames + fadeOutFrames ≤ timeline length`. Linear fade-in. Absent ⇒ 0. |
| `fadeOutFrames` | integer (optional) | ≥ 0; ≤ timeline length; mutually clamped with `fadeInFrames`. Linear fade-out. Absent ⇒ 0. |
| `stretch` | number (optional) | 0.5 … 2.0. Timeline-length multiplier (pitch preserved, source window unchanged). Absent ⇒ 1.0. |

### Timeline length (important)

- **Source window** = `sourceOutFrames − sourceInFrames` (frames read from the source).
- **Timeline length** = `round(sourceWindow × (stretch ?? 1))` — the on-timeline duration used for
  overlap, placement, and rendered width. With `stretch` absent/1.0 these are equal (identical to
  v1–v5). Fades clamp against **timeline length**.

## Track (v6) — unchanged

No new track field. `outputLevelDb` (v3, −60…+6) is reused as **track gain**; a **track fade** is not
a track field — it sets `fadeInFrames` on the track's earliest segment and `fadeOutFrames` on its
latest.

## Upgrade v5 → v6

- `version` becomes `6`; the five new fields default to **absent** (⇒ unity / center / no-fade / 1.0).
- `parse(v1..v5)` → v6: prior upgrades run, then the new fields remain absent.
- `serialize`/`parse` is identity for a v6 document (no field injection).

## Zod (editorSchemas.ts)

- `segmentSchema` gains:
  - `gainDb: z.number().min(-60).max(24).optional()`
  - `pan: z.number().min(-1).max(1).optional()`
  - `fadeInFrames: z.number().int().nonnegative().optional()`
  - `fadeOutFrames: z.number().int().nonnegative().optional()`
  - `stretch: z.number().min(0.5).max(2).optional()`
- `edlDocumentSchema.version` accepts `z.union([1,2,3,4,5,6])` literals (accept older stored docs;
  write v6). The `fadeIn+fadeOut ≤ timeline length` cross-field rule is enforced by the pure
  `edlModel` (setters clamp; `validateEdl` checks), consistent with how geometry invariants live in
  the engine rather than Zod.

## Size

Five small numeric fields per segment add a few dozen bytes per segment; a realistic multi-segment
edit stays far under the 32 KB `EditDocument` cap. No server-side change to the cap.
