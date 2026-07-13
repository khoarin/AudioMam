# Phase 1 Data Model: Editor Tracks & Segment Selection

**Feature**: 025-editor-tracks-selection | **Date**: 2026-07-10

This sprint is **front-end-only**. There is **no persisted-schema change**: the `editor.edits` table (V10), the `Edit` aggregate, `EditName`/`EditDocument`, `IEditRepository`, the DTOs, and the `/api/editor/edits` contract are all **unchanged** (see feature 023 data-model §1–§5). The only persisted change is a minor, backward-compatible bump of the **client-owned EDL envelope** stored opaquely inside `document jsonb` (§1). Everything else this sprint adds is **runtime view state** that is never persisted (§4).

---

## 1. EDL envelope — v3 (client-owned, inside `document jsonb`)

Owned and versioned by the front-end engine (`features/editor/engine/edlModel.ts`); the server stores it opaquely (well-formed JSON within the unchanged 32 KB `EditDocument` cap). Time values remain integer **sample frames** (feature 023 §3). Multiple tracks were already representable in v1 (the `tracks` array); **v3 adds two optional per-track level fields**. Segments keep the v2 `polarityInverted` flag.

```jsonc
{
  "version": 3,                        // was 2; parse() upgrades v1/v2 → v3 (see §3)
  "timeline": { "sampleRate": 48000 },
  "tracks": [
    {
      "id": "track-0",
      "index": 0,                      // contiguous 0..n-1, insertion order (no reorder this sprint)
      "inputLevelDb": 0,               // NEW (optional): per-track default record level, dB (S19 consumes it)
      "outputLevelDb": 0,              // NEW (optional): per-track default playback level, dB (applied now)
      "segments": [
        {
          "id": "s1",
          "sourceFileId": "0b7c…",
          "sourceInFrames": 0,
          "sourceOutFrames": 1440000,
          "positionFrames": 0,
          "polarityInverted": false    // v2 (Sprint 16); unchanged
        }
      ]
    }
  ]
}
```

**New fields**
- **`Track.inputLevelDb?: number`** and **`Track.outputLevelDb?: number`** — per-track default **record** and **playback** levels in **decibels**, `0` = unity gain, clamped to `[LEVEL_MIN_DB = −60, LEVEL_MAX_DB = 6]` (`LEVEL_MIN_DB` is effectively silent). Absent ⇒ treated as `0` (unity). `outputLevelDb` scales the track's contribution to playback now (§ engine, FR-015); `inputLevelDb` is stored as the track's default and consumed when recording arrives in Sprint 19 (FR-016). These are the **only** persisted additions this sprint.

**Not stored** (unchanged from 023/024 + this sprint): waveform peaks, display colors, transport/zoom/track-height state, and now **segment selection + the lasso rectangle** (§4). The envelope stays the minimal recoverable arrangement.

**Engine invariants (v3 — unit-tested, client-side)** — all v1/v2 invariants (023 §3.1–3.6 sample-accurate, non-degenerate, no-overlap, snap-to-0 placement, whole-file default, round-trip; 024 §1.7–1.8 polarity flag) hold unchanged, plus:
9. **Track levels** are numbers in `[−60, 6]` dB; absent ⇒ `0`. `setTrackInputLevel`/`setTrackOutputLevel` clamp to this range. Levels never affect geometry (positions/lengths) — only playback (`outputLevelDb`) and stored defaults (`inputLevelDb`).
10. **Contiguous indices**: `tracks[i].index === i` after `addTrack`/`removeTrack` (re-indexed on delete). At least **one track always exists** — `removeTrack` on the last track seeds a fresh empty track (never-zero invariant).
11. **Move snaps, never overlaps**: `moveSegmentSnapped`/`moveSegmentToTrack`/`moveSelection` place segments at the nearest legal position (butting against a neighbor's edge); the no-overlap invariant (3) still holds after any move. A rigid-group move applies a uniform delta clamped so no member overlaps a stationary segment.
12. **Round-trip across versions**: `parse(serialize(v3)) === v3`; `parse(v1Doc)`/`parse(v2Doc)` yield a valid v3 (track levels defaulted, `version` set to 3; v1 also defaults segment `polarityInverted`). Re-saving then stores v3.

---

## 2. Pure model operations (`engine/edlModel.ts`, additive)

All return a new `Edl` (structural sharing) so Sprint-16 history snapshots stay cheap and exact.

| Operation | Signature (conceptual) | Rule |
|-----------|------------------------|------|
| `addTrack` | `(edl) → Edl` | Append empty `Track` at next index; levels default 0 dB (FR-001). |
| `removeTrack` | `(edl, trackIndex) → Edl` | Remove track + its segments; re-index remaining; seed empty track if none remain (FR-003, never-zero). |
| `nearestFreePosition` | `(track, length, desired, excludeId?) → frames` | Legal position closest to `desired`, butting neighbors (snap primitive). |
| `moveSegmentSnapped` | `(edl, trackIndex, id, desired) → Edl` | Within-track move; snap on overlap (FR-007). |
| `moveSegmentToTrack` | `(edl, fromIndex, id, toIndex, desired) → Edl` | Cross-track move; snap on target lane (FR-008); preserve source ref + in/out. |
| `moveSelection` | `(edl, refs, frameDelta, trackDelta) → Edl` | Rigid group: uniform delta, whole-group snap (FR-007, clarification). |
| `setTrackInputLevel` | `(edl, trackIndex, db) → Edl` | Clamp to [−60,6]; store `inputLevelDb` (FR-016). |
| `setTrackOutputLevel` | `(edl, trackIndex, db) → Edl` | Clamp to [−60,6]; store `outputLevelDb` (FR-015). |
| `dbToGain` / `clampDb` | `(db) → number` | `10^(db/20)` linear gain; clamp helper (playback + validation). |

---

## 3. v1/v2 → v3 upgrade (client `parse`)

`edlModel.parse(json)` accepts **all** shipped versions:
- `version === 3` → validate as v3.
- `version === 2` → **upgrade**: default every track's `inputLevelDb`/`outputLevelDb` to `0`, set `version = 3`, then validate.
- `version === 1` → **upgrade**: default segment `polarityInverted = false` (v2 step) **and** track levels to `0`, set `version = 3`, then validate.
- any other value → `InvalidEdlError` (unchanged behavior).

The Zod schema in `editorSchemas.ts` mirrors this: `inputLevelDb`/`outputLevelDb` are `.optional()` numbers within the dB range, and the version field accepts `1 | 2 | 3`, so stored v1/v2 documents still validate. No server change is needed because the server never parses the envelope.

---

## 4. Runtime selection state (`selectionStore`, not persisted)

A new Zustand store, separate from the edit + history (`editorStore`) and the transport/view (`transportStore`) stores, so selection churn never dirties the edit or touches the undo stack (FR-009/FR-012).

| Field | Type | Notes |
|-------|------|-------|
| `selected` | `SegmentRef[]` | Currently selected segments, `SegmentRef = { trackIndex: number; segmentId: string }` (FR-005/006). |
| `lasso` | `{ x0, y0, x1, y1 } \| null` | In-progress rubber-band rectangle in timeline px; `null` when not lassoing (FR-011). |

Actions: `selectOnly(ref)` (click), `toggle(ref)` (modifier-click), `selectAll(edl)`, `clear()` (empty-timeline click / shortcut), `setLasso(rect)` / `commitLasso(edl, pxPerSecond, laneGeometry)` (computes intersected refs via `engine/selection.ts`), and `reset()` (New edit / load, alongside `transportStore.reset()`). Selectors expose `isSelected(ref)` for the selected color. None of this is serialized (§1 "Not stored"). Selection stays coherent after mutations: a removed segment leaves the set; a moved segment stays selected (edge case).

**Distinct from the Sprint-16 time-range selection**: `transportStore.selection` (`{ inFrames, outFrames }`) is the *play-around* time-range; this store's `selected` is the *segment* selection. The two coexist and never collide (spec Assumptions).

**Active (focused) track** — a runtime field added to `transportStore` (not `selectionStore`, since it is a view/transport concern alongside `expandedTrackIndex`):

| Field | Type | Notes |
|-------|------|-------|
| `activeTrackIndex` | `number` | The focused lane targeted by keyboard add/delete and non-drag "Open in editor" bring-in (FR-025). Set on lane/header/segment click; a new track becomes active; deleting the active track focuses the nearest remaining lane. Always references an existing lane (never-zero); not persisted, not on the undo stack. Reset to 0 on New edit / load. |

---

## 5. Playback schedule additions (`engine/playbackSchedule.ts` / `playbackEngine.ts`)

Runtime only; no persistence.
- **`ScheduleEntry.trackIndex: number`** — which lane the entry belongs to (added), so the engine can route it through the lane's gain.
- **`trackOutputGains(edl): Map<number, number>`** — `trackIndex → dbToGain(outputLevelDb ?? 0)`. The `playbackEngine` builds one `GainNode` per track (gain = the linear value) between the segment sources and the destination, mixing lanes and applying per-track output level (FR-004/FR-015). Input level is **not** in the schedule (record = S19).

---

## 6. Referenced existing schema & contracts (read-only; unchanged)

- **`catalog.files`** (V2) / **`catalog.file_media`** (V5) — read exactly as in Sprint 15/16 (id, `format`, `duration_ms`, `sample_rate_hz`, `channels`); media bytes stream from `GET /api/files/{id}/media`. No new columns.
- **`editor.edits`** (V10) and **`/api/editor/edits`** — unchanged; the envelope-v3 change is opaque to the server. **No migration, no OpenAPI change** this sprint.

---

## 7. State transitions

**Working edit (client, `editorStore` + history)**: unchanged shape from Sprint 15/16, with the new EDL-mutating actions (`addTrack`, `removeTrack`, `moveSegmentToTrack`, `moveSelection`, `setTrackInputLevel`, `setTrackOutputLevel`) each routed through `commit()` → a history snapshot → undoable/redoable to exact prior state (FR-018). `New edit` / `Open saved` reset the history **and** `selectionStore`/`transportStore`.

**Selection (client, `selectionStore`)**: `empty → (select/toggle/lasso)* → non-empty`; `clear → empty`; `New edit / load → empty (reset)`; mutation of the edit prunes stale refs (removed segments drop out).
