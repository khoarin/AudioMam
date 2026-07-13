# Phase 1 Data Model: Editor Level & Time Processing (Sprint 21, spec 031)

Front-end only. All state is the **client-owned EDL envelope** (`engine/edlModel.ts`, mirrored by Zod
in `editorSchemas.ts`) — bumped **v5 → v6**. **No server-side model, no migration** (the envelope is
opaque `jsonb` the server never parses — see `contracts/edl-envelope-v6.md`). All time values are
integer **sample frames**; levels are **dB**; pan is a unitless **−1…+1**; stretch is a **ratio**.

## 1. New per-segment fields (envelope v6)

Added to `Segment` (all **optional**; absent ⇒ default; **non-geometric except `stretch`**):

| Field | Type | Range / rule | Default (absent) | Meaning |
| --- | --- | --- | --- | --- |
| `gainDb` | number | −60 … +24 dB | 0 (unity) | Per-segment level; the single source of truth for US1 gain, US4 volume, and US3 normalize's result. |
| `pan` | number | −1 … +1 | 0 (center) | Stereo placement; equal-power on playback; −1 = hard L, +1 = hard R. |
| `fadeInFrames` | integer | 0 … timelineLength; `fadeIn + fadeOut ≤ timelineLength` | 0 (no fade-in) | Linear fade-in length on the head. |
| `fadeOutFrames` | integer | 0 … timelineLength; mutually clamped with `fadeInFrames` | 0 (no fade-out) | Linear fade-out length on the tail. |
| `stretch` | number | 0.5 … 2.0 | 1.0 (no stretch) | Timeline-length multiplier; **geometric** — changes on-timeline duration, pitch preserved, source window unchanged. |

Existing v1–v5 segment fields (`id`, `sourceFileId`, `sourceInFrames`, `sourceOutFrames`,
`positionFrames`, `polarityInverted?`, `name?`, `color?`, `locked?`, `markers?`) are unchanged.
Track fields (`outputLevelDb?` −60…+6, `inputLevelDb?`) are unchanged; **track gain** reuses
`outputLevelDb`; a **track fade** is not a track field — it writes `fadeInFrames` on the track's
earliest segment and `fadeOutFrames` on its latest.

## 2. Timeline length vs. source-window length (the one invasive change)

Since Sprint 15, a segment's timeline length equalled its source window. v6 decouples them via
`stretch`:

- `sourceWindowLength(seg) = sourceOutFrames − sourceInFrames` — frames read from the source (**new helper**).
- `segmentLength(seg) = round(sourceWindowLength(seg) × (stretch ?? 1))` — **timeline** length (redefined).

Consequences (all preserve behavior when `stretch = 1`):

- **Overlap / placement** (`overlaps`, `earliestFreePosition`, `nearestFreePosition`, move, paste,
  punch): use `segmentLength` (timeline) — correct once it returns timeline length.
- **Scheduling** (`buildSchedule`): entry placement + duration use timeline length; decode offsets
  use source frames; `stretch` is passed to the engine to pick the pre-stretched buffer.
- **Split at timeline frame `at`**: local timeline offset `L = at − positionFrames`; source cut
  `sourceCut = sourceInFrames + round(L / stretch)`; both halves inherit the same `stretch`,
  `gainDb`, `pan`; the head keeps `fadeInFrames` (clamped to its new length, `fadeOutFrames` dropped),
  the tail keeps `fadeOutFrames` (clamped, `fadeInFrames` dropped); markers partition at `sourceCut`.
- **Trim** (`applyTrimSilence`): adjusts source in/out; timeline length follows via the ratio; fades
  re-clamp to the new length.

An explicit **identity test** asserts `stretch` absent/1.0 is byte-identical to the pre-v6 model
across the existing edlModel suites (Principle III guard).

## 3. Pure operations (new/changed in `engine/edlModel.ts`)

All return a new `Edl` (structural sharing); all **skip/refuse locked** segments; all clamp inputs.

| Function | Signature (sketch) | Rules |
| --- | --- | --- |
| `setSegmentGain` | `(edl, refs, db) → Edl` | Batch; clamp −60…+24; locked members skipped. Volume (US4) calls this. |
| `applyGainToRange` | `(edl, trackIndex, segmentId, rangeStart, rangeEnd, db, newId) → Edl` | Split at range bounds (§2), set `gainDb` on the middle span only; locked ⇒ no-op. |
| `setSegmentPan` | `(edl, refs, pan) → Edl` | Batch; clamp −1…+1; locked skipped. |
| `setSegmentFade` | `(edl, trackIndex, segmentId, fadeInFrames?, fadeOutFrames?) → Edl` | Clamp each ≤ timelineLength and `in+out ≤ timelineLength`; locked ⇒ no-op. |
| `setTrackFade` | `(edl, trackIndex, fadeInFrames?, fadeOutFrames?) → Edl` | Writes fade-in on earliest segment, fade-out on latest (via `setSegmentFade`). |
| `setSegmentStretch` | `(edl, trackIndex, segmentId, ratio) → Edl` | Clamp 0.5…2; **refuse (return edl) if the new timeline length overlaps the next segment**; locked ⇒ no-op. |
| `normalizeGain` | `(peakDb, ceilingDb=0, maxGainDb=+24) → number` | `−Infinity peak ⇒ 0` (no-op); else `clamp(ceilingDb − peakDb, −60, +24)`. |
| `sourceWindowLength` | `(seg) → number` | `sourceOut − sourceIn`. |
| `segmentLength` | `(seg) → number` | **Redefined**: `round(sourceWindowLength × (stretch ?? 1))`. |
| `upgradeV5ToV6` | `(raw) → Edl` | `version = 6`; new fields stay absent ⇒ defaults. |
| `validateEdl` | — | New-field range checks (gain −60…+24, pan −1…+1, fades ≥0 and `≤ len` and `in+out ≤ len`, stretch 0.5…2). |

New pure `engine/audioAnalysis.ts`: `peakDbOf(channels, inFrames, outFrames) → number` (dBFS;
`−Infinity` for silence).

**Segment-gain conversion (distinct from track levels).** The existing `clampDb`/`dbToGain` clamp to
the **track** range `LEVEL_MIN_DB…LEVEL_MAX_DB` (−60…+6) and stay unchanged for `outputLevelDb`. v6
adds `SEGMENT_GAIN_MIN_DB = −60`, `SEGMENT_GAIN_MAX_DB = +24`, `clampSegmentDb(db)`, and
`segmentDbToGain(db)` (= `10 ** (clampSegmentDb(db)/20)`, silent at the floor). **Segment gain, volume,
normalize's applied gain, the waveform amplitude scale, and the export renderer all use
`segmentDbToGain`/`clampSegmentDb`** — never `dbToGain`/`clampDb`, which would cap a +24 dB or
normalize-computed gain at +6.

## 4. Runtime / non-persisted state

- **Decoded-samples resolver** (already used by `trimSilenceSelection`) — feeds `peakDbOf` for
  normalize; not persisted.
- **Stretched-buffer cache** (`engine/timeStretch.ts`) — memoized by `(sourceFileId, sourceInFrames,
  sourceOutFrames, stretch)`; a runtime compute cache, not part of the EDL; a "computing" flag drives
  a per-segment pending indicator.
- **Undo/redo history** — unchanged `History<Edl>`; each processing gesture is one `commit` push.

## 5. Persistence & contracts

- **Envelope**: v6, client-owned, Zod-validated, 32 KB-capped opaque `jsonb` in `editor.edits` —
  persisted verbatim, **server never parses**. `parse` accepts stored `1|2|3|4|5|6` and upgrades to
  v6; `serialize`/`parse` is identity for v6. Full shape in `contracts/edl-envelope-v6.md`.
- **HTTP / DB**: **none** — no endpoint, DTO, or migration (`contracts/README.md`). Zero back-end
  delta (Principle VI).

## 6. Export/render (FR-011)

The shipped export renderer `engine/renderEdit.ts` (spec 029) consumes the same pure `buildSchedule`
but builds its own `OfflineAudioContext` graph (per-track `outputLevelDb` + `polarityInverted` only).
For v6 it MUST also apply per-segment **gain** (`segmentDbToGain`), **pan** (equal-power), **fade**
ramps, and — for **stretch** — render the pre-stretched buffer at the **timeline** duration, so a
delivered master matches transport playback. No new schema; the 2 GiB cap and channel-layout logic are
unchanged.
