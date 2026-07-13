# Contract: EDL Envelope v5 (client-owned) — Sprint 19

The EDL is a client-owned, Zod-validated, size-capped (`EditDocument`, 32 KB) opaque `jsonb`
envelope persisted verbatim in `editor.edits` (V10). **The server never parses it** — there is **no
HTTP or schema change** for this bump. v5 adds **segment-relative markers** and nothing else.

## Version

`version: 5`. Parsing accepts stored `1 | 2 | 3 | 4 | 5` and upgrades to v5.

## Segment (v5)

```jsonc
{
  "id": "seg-1",
  "sourceFileId": "…",          // catalog file id (recorded file = a source, like an import)
  "sourceInFrames": 0,          // int ≥ 0
  "sourceOutFrames": 480000,    // int > sourceInFrames
  "positionFrames": 0,          // int ≥ 0; non-overlapping per track
  "polarityInverted": false,    // v2, optional
  "name": "Take 1",             // v4, optional (≤ 120)
  "color": "clip-blue",         // v4, optional (palette token)
  "locked": false,              // v4, optional
  "markers": [                  // v5 NEW, optional; absent ⇒ []
    { "frameInSource": 24000, "name": "flub" }
  ]
}
```

### `markers[]` (new)

| Field | Type | Rules |
| --- | --- | --- |
| `frameInSource` | integer | ≥ 0; a point in the SOURCE's frames. In-segment iff `sourceInFrames ≤ frameInSource < sourceOutFrames`. |
| `name` | string (optional) | ≤ 120 chars; absent ⇒ unnamed. |

- **Segment-relative by construction**: stored in source frames, so a marker travels with the audio.
- Geometry (pure `edlModel`): **move** → unchanged; **split** at source frame `S` → `< S` left, `≥ S` right; **trim/set-bounds** → markers outside the new `[in, out)` dropped; **copy/paste** → carried.

## Track (v5) — unchanged

No new track field. `inputLevelDb` (v3) is unchanged in shape but is now **consumed** by capture
(Sprint 19). The per-track **record-destination assignment is runtime-only** and is **NOT** part of
the envelope.

## Upgrade v4 → v5

- Add `markers` (default absent/`[]`) to every segment. All other fields identical.
- `parse(v1..v4)` → v5: prior upgrades run, then `markers` defaults to `[]`.
- `serialize`/`parse` is identity for a v5 document.

## Zod (editorSchemas.ts)

- `markerSchema = z.object({ frameInSource: z.number().int().nonnegative(), name: z.string().max(120).optional() })`
- `segmentSchema` gains `markers: z.array(markerSchema).optional()`.
- `versionSchema` accepts `z.union([1,2,3,4,5])` literals (accept older stored docs; write v5).

## Size

A realistic multi-take edit with a handful of markers per segment stays far under the 32 KB
`EditDocument` cap; no cap change.
