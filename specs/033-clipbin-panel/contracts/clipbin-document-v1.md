# Contract: Clipbin Document v1 (client-owned)

**Feature**: 033-clipbin-panel | **Version**: 1 | **Date**: 2026-07-14

The Clipbin document is **owned by the web client** and stored **verbatim** by the server (`editor.clipbin.document jsonb`), which never parses it — the same boundary the EDL envelope holds since Sprint 15. This file is the source of truth for its shape; the Zod `clipbinDocumentSchema` (`apps/web/src/features/editor/clipbin/clipbinSchema.ts`) is the executable version. Serialized size MUST stay ≤ **256 KB** (server VO cap; client guards before PUT).

## Shape

```jsonc
{
  "version": 1,
  "collapsed": false,          // whole Clipbin section collapsed in the Folder panel
  "activeBinId": "b-uuid-1",   // new clips land here; MUST reference an existing bin
  "bins": [                    // MUST be non-empty (default-bin invariant)
    {
      "id": "b-uuid-1",
      "name": "Clips",         // ≤ 60 chars
      "open": true,            // accordion sub-section open/closed
      "clips": [
        {
          "id": "c-uuid-1",
          "name": "Intro sting",       // ≤ 80 chars
          "color": "clip-amber",       // SegmentColor token (clip-default|clip-amber|clip-blue|clip-green|clip-rose|clip-violet|clip-cyan)
          "origin": "editor-segment",  // editor-selection | editor-segment | folder-file | search-result
          "sourceFileId": "f-uuid",
          "mediaSourceKind": "file",   // file (catalog) | asset (edit bounce)
          "sourceInFrames": 0,
          "sourceOutFrames": 132300,
          // optional Sprint-21 processing carried from a captured segment:
          "gainDb": -3.0,
          "pan": 0,
          "fadeInFrames": 0,
          "fadeOutFrames": 2205,
          "fadeInCurve": "linear",
          "fadeOutCurve": "sinusoidal",
          "stretch": 1.0,
          "polarityInverted": false
        }
      ]
    }
  ]
}
```

## Rules & invariants

1. **`version`** — currently `1`. `upgrade(raw)` accepts any `version ≤ 1` and fills defaults; unknown/absent → `emptyClipbin()`.
2. **Default-bin invariant** — `bins` is never empty. Deleting the last bin recreates an empty default. `activeBinId` always references an existing bin.
3. **A clip is a single audio lane, never rendered media.** `sourceFileId` + `mediaSourceKind` + `[sourceInFrames, sourceOutFrames)` (half-open) fully identify the referenced audio. There is no timeline position (chosen at drop) and no baked audio.
4. **Processing is optional** and mirrors the segment fields it was captured from (`gainDb`, `pan`, `fade*` + curves, `stretch`, `polarityInverted`); absent ⇒ defaults (0 dB, centre, no fade, 1.0 stretch, non-inverted).
5. **Duplicates allowed** — the same source may appear as multiple clips (no dedupe).
6. **Dangling references tolerated** — a `sourceFileId` that no longer resolves marks the clip *unavailable* on load; it is not dropped, and preview/insert report the missing source rather than failing silently. The server never validates references (no delete-constraints).
7. **Opaque to the server** — the server validates only *well-formed JSON* and *≤ 256 KB*; it assigns meaning to nothing here.

## Consumers

- `clipbinModel.ts` — pure ops over this shape.
- `clipbinSchema.ts` — Zod validation on load.
- `clipToNewSegment` → `pasteSegments`/`commitPlacement` (insert, US2).
- `previewClip` — uses `sourceFileId`/`mediaSourceKind`/in-out/processing (US3).
