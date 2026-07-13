# Phase 1 Data Model: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Feature**: 026-editor-segment-editing | **Date**: 2026-07-10

This sprint is **front-end-only**. There is **no persisted-schema change**: the `editor.edits` table (V10), the `Edit` aggregate, `EditName`/`EditDocument`, `IEditRepository`, the DTOs, and the `/api/editor/edits` contract are all **unchanged** (see feature 023 data-model §1–§5). The only persisted change is a minor, backward-compatible bump of the **client-owned EDL envelope** stored opaquely inside `document jsonb` (§1). Everything else this sprint adds is **runtime view state** that is never persisted (§4).

---

## 1. EDL envelope — v4 (client-owned, inside `document jsonb`)

Owned and versioned by the front-end engine (`features/editor/engine/edlModel.ts`); the server stores it opaquely (well-formed JSON within the unchanged 32 KB `EditDocument` cap). Time values remain integer **sample frames** (feature 023 §3). **v4 adds three optional per-segment fields** — `name`, `color`, `locked`; tracks keep the v3 `inputLevelDb`/`outputLevelDb`, segments keep the v2 `polarityInverted`.

```jsonc
{
  "version": 4,                        // was 3; parse() upgrades v1/v2/v3 → v4 (see §3)
  "timeline": { "sampleRate": 48000 },
  "tracks": [
    {
      "id": "track-0",
      "index": 0,
      "inputLevelDb": 0,               // v3 (Sprint 17); unchanged
      "outputLevelDb": 0,              // v3 (Sprint 17); unchanged
      "segments": [
        {
          "id": "s1",
          "sourceFileId": "0b7c…",
          "sourceInFrames": 0,
          "sourceOutFrames": 1440000,
          "positionFrames": 0,
          "polarityInverted": false,   // v2 (Sprint 16); unchanged
          "name": "Intro",             // NEW (optional): display label; absent ⇒ default display (source name/id)
          "color": "clip-amber",       // NEW (optional): design-system palette-token id (NOT hex); absent ⇒ default
          "locked": false              // NEW (optional): edit-protection flag; absent ⇒ false (unlocked)
        }
      ]
    }
  ]
}
```

**New fields**
- **`Segment.name?: string`** — a display label, ≤ 120 chars, not an identifier. Empty/absent ⇒ default display; duplicates allowed (FR-015).
- **`Segment.color?: string`** — a **design-system segment-color palette-token id** (one of a fixed set, e.g. `clip-default | clip-amber | clip-blue | clip-green | clip-rose | clip-violet | …`), never an ad-hoc hex string (§XV). Absent ⇒ the default clip color (FR-016).
- **`Segment.locked?: boolean`** — when `true` the segment is protected from move/cut/delete/split/trim/rename/recolor (FR-012/FR-013). Absent ⇒ `false`. These are the **only** persisted additions this sprint.

**Not stored** (unchanged from 023/024/025 + this sprint): waveform peaks, transport/zoom/track-height state, segment selection + the lasso rectangle (S17), and now **the clipboard** (§4). The envelope stays the minimal recoverable arrangement.

**Engine invariants (v4 — unit-tested, client-side)** — all v1/v2/v3 invariants hold unchanged (sample-accurate, non-degenerate, no-overlap, snap-to-legal placement, whole-file default, round-trip, polarity flag, track-level range, contiguous non-empty tracks), plus:
13. **Split divides, never gaps/overlaps**: `splitSegment` at project frame `at` (strictly inside a segment) yields two adjacent segments — left `[position, at)` over source `[sourceIn, sourceIn+(at−position))`, right `[at, position+len)` over source `[sourceIn+(at−position), sourceOut)` — together covering exactly the original span and source range with no gap/overlap; `at` at/outside the edges ⇒ no-op (no zero-length segment).
14. **Trim adjusts offsets only**: `applyTrimSilence` changes `sourceInFrames`/`sourceOutFrames` to the audible window and never `positionFrames` or source bytes; `sourceOutFrames > sourceInFrames` still holds (all-silent ⇒ no-op).
15. **Paste creates new, unlocked segments**: `pasteSegments` yields fresh ids, keeps each segment's original `trackIndex` (clamped to the current track count) and its relative position (earliest anchored at the playhead), carries `name`/`color`, sets `locked = false`, and whole-group-snaps so no member overlaps.
16. **Lock is honored**: `move*`/`split`/`trim`/`remove`/`setSegmentName`/`setSegmentColor` leave a `locked` segment unchanged (batch ops skip locked members); only `setSegmentLocked(false)` (unlock) can re-enable editing.
17. **Round-trip across versions**: `parse(serialize(v4)) === v4`; `parse(v1/v2/v3 doc)` yields a valid v4 (new fields defaulted/absent, `version` set to 4). Re-saving then stores v4.

---

## 2. Pure model operations (`engine/edlModel.ts`, additive)

All return a new `Edl` (structural sharing) so Sprint-16 history snapshots stay cheap and exact. `SegmentRef = { trackIndex, segmentId }` (from S17) is reused.

| Operation | Signature (conceptual) | Rule |
|-----------|------------------------|------|
| `splitSegment` | `(edl, trackIndex, segmentId, atPositionFrames) → Edl` | Divide into two adjacent segments over the same source (invariant 13); no-op at edges; blocked if locked (FR-006/007/008). |
| `removeSegments` | `(edl, refs) → Edl` | Batch delete; skip locked members (FR-026/FR-002 removal path). |
| `pasteSegments` | `(edl, payload, playheadFrames, newId) → Edl` | New ids; original tracks (clamped); anchor earliest at playhead; whole-group snap; carry name/color; `locked=false` (FR-003/004, invariant 15). |
| `applyTrimSilence` | `(edl, trackIndex, segmentId, firstAudibleFrame, lastAudibleFrame) → Edl` | Set source in/out to the audible window; offsets only; no-op if tight; blocked if locked (FR-009/010, invariant 14). |
| `setSegmentName` | `(edl, trackIndex, segmentId, name) → Edl` | Single-segment label (≤120); blocked if locked (FR-015). |
| `setSegmentColor` | `(edl, refs, color) → Edl` | Batch palette-token color over the selection; skip locked (FR-016). |
| `setSegmentLocked` | `(edl, refs, locked) → Edl` | Batch lock/unlock over the selection (FR-012). |

Guard helper `isLocked(edl, ref)` and a shared lock check back invariant 16. Existing `moveSegmentSnapped`/`moveSegmentToTrack`/`moveSelection` gain the same guard (a locked segment does not move).

---

## 3. v1/v2/v3 → v4 upgrade (client `parse`)

`edlModel.parse(json)` accepts **all** shipped versions:
- `version === 4` → validate as v4 (no field injection; round-trip stable).
- `version === 3` → **upgrade**: set `version = 4` (new per-segment fields remain absent ⇒ defaults), validate.
- `version === 2` → the v3 upgrade (default track levels to 0) **and** set `version = 4`, validate.
- `version === 1` → the v2 upgrade (default segment `polarityInverted = false`) + v3 + v4, set `version = 4`, validate.
- any other value → `InvalidEdlError` (unchanged behavior).

The Zod schema in `editorSchemas.ts` mirrors this: `name` (optional string ≤120), `color` (optional palette-token enum), `locked` (optional boolean), and the version field accepts `1 | 2 | 3 | 4`, so stored v1/v2/v3 documents still validate. No server change is needed because the server never parses the envelope.

---

## 4. Runtime clipboard state (`clipboardStore`, not persisted)

A new Zustand store, separate from the edit + history (`editorStore`), the selection (`selectionStore`), and the transport/view (`transportStore`) stores, so clipboard churn never dirties the edit or touches the undo stack (FR-005).

| Field | Type | Notes |
|-------|------|-------|
| `payload` | `ClipboardPayload \| null` | The normalized copied segments, or `null` when empty. |

`ClipboardPayload = { items: ClipboardItem[] }`, `ClipboardItem = { trackIndex, relativePositionFrames, sourceFileId, sourceInFrames, sourceOutFrames, name?, color? }` — `relativePositionFrames` is measured from the earliest copied segment (so paste can anchor the group at the playhead). `polarityInverted` may be carried; `locked` is **not** carried (pasted copies are unlocked).

Actions: `copy(edl, refs)` (build the payload via `engine/clipboard.ts` `toClipboard`), `clear()`, `hasContent()`, and `reset()` (New edit / load, alongside `selectionStore.reset()`). None of this is serialized (§1 "Not stored"). **Session-only** — not shared across separate edits.

**Distinct from the S17 selection**: `selectionStore.selected` is *what is chosen*; `clipboardStore.payload` is *what was copied*. Cut/copy read the selection to fill the clipboard; delete reads the selection but never touches the clipboard.

---

## 5. Store wiring (`editorStore`, history-committed)

New EDL-mutating actions each route through `commit()` → a Sprint-16 history snapshot → undoable/redoable to exact prior state (FR-018), then `selectionStore.prune(edl)` where segments were removed:

| Action | Effect |
|--------|--------|
| `copySelection()` | `clipboardStore.copy(edl, selection)` — **no** edit change, **no** undo entry (FR-001). |
| `cutSelection()` | `clipboardStore.copy(...)` **and** `commit(removeSegments(edl, selection))` (FR-002). |
| `deleteSelection()` | `commit(removeSegments(edl, selection))` — clipboard untouched (FR-026). |
| `paste()` | `commit(pasteSegments(edl, clipboard.payload, playheadFrames, newId))`; select the pasted segments (FR-003). |
| `splitAtPlayhead()` | find the segment under the playhead on the active track; `commit(splitSegment(...))` (FR-006). |
| `trimSilenceSelection()` | for each selected (unlocked) segment: scan decoded samples (`engine/silence.ts`) → `commit(applyTrimSilence(...))` as one op (FR-009). |
| `renameSegment(ref, name)` | `commit(setSegmentName(...))` (FR-015). |
| `recolorSelection(color)` | `commit(setSegmentColor(edl, selection, color))` (FR-016). |
| `setSelectionLocked(locked)` | `commit(setSegmentLocked(edl, selection, locked))` (FR-012). |

Deleting a whole **track** (S17 `removeTrack`) that contains locked segments requires explicit confirmation in the UI before the existing undoable removal runs (FR-013).

---

## 6. Referenced existing schema & contracts (read-only; unchanged)

- **`catalog.files`** (V2) / **`catalog.file_media`** (V5) — read exactly as in Sprint 15–17; decoded channel data for trim-silence comes from the existing client-side decode/buffer cache (no new columns, no new endpoint).
- **`editor.edits`** (V10) and **`/api/editor/edits`** — unchanged; the envelope-v4 change is opaque to the server. **No migration, no OpenAPI change** this sprint.

---

## 7. State transitions

**Working edit (client, `editorStore` + history)**: unchanged shape from Sprint 15–17, with the new EDL-mutating actions (§5) each routed through `commit()` → a history snapshot → undoable/redoable to exact prior state (FR-018). `New edit` / `Open saved` reset the history **and** `selectionStore`/`transportStore`/`clipboardStore`.

**Clipboard (client, `clipboardStore`)**: `null → (copy/cut) → payload`; `clear → null`; `New edit / load → null (reset)`. Delete never changes it; copy replaces it. Session-only.
