# Phase 0 Research: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Feature**: 026-editor-segment-editing | **Date**: 2026-07-10

All spec `[NEEDS CLARIFICATION]` were resolved across three `/speckit-clarify` sessions (spec §Clarifications): paste anchor = **playhead on the active track, preserve original tracks, whole-group snap**; trim-silence = **fixed −60 dBFS, leading/trailing only**, acting on **the current selection**; recolor = **fixed design-system palette**; lock vs track-delete = **require confirmation**; clipboard scope = **session-only**; split target = **segment under the playhead on the active track**; lock/recolor = **batch over the selection**, rename = **single-segment**. Plus a post-clarify scope addition: **delete segment** (remove without touching the clipboard). This document records the technical decisions the plan rests on. It builds on feature 023/024/025 research (decode-in-browser, sample-accurate frames, client-owned envelope, pure engine + thin Web-Audio glue, pure snapshot history, runtime selection store).

---

## §1 — Persistence: extend the client-owned envelope to v4 (no migration)

**Decision**: Add per-segment editing metadata by **bumping the client-owned EDL envelope to v4** — each `Segment` gains optional `name` (label), `color` (a palette-token id), and `locked` (boolean). No structural change is needed because the persisted contract already stores the envelope opaquely in `editor.edits.document jsonb` (32 KB cap), so there is **no migration, no endpoint, and no Domain/back-end change** — identical to how Sprint 16 added `polarityInverted` (v2) and Sprint 17 added track levels (v3).

**Rationale**: The persisted contract (`Edit` aggregate + `EditDocument` opaque JSON) already accommodates arbitrary envelope growth within the size cap; three optional scalar fields per segment stay well under 32 KB. Keeping the attributes in the envelope makes them save/reopen automatically (FR-017) and undoable via the existing history (they are part of the snapshotted `Edl`). **`color` is stored as a design-system palette-token id, not a hex string** (front-end constitution §XV), so the value is theme-correct in dark/light and bounded/validatable.

**Alternatives rejected**: (a) a dedicated `segments`/`segment_meta` table — would add a migration, DTOs, repository work, and API surface for data the server never reasons about; (b) storing labels/colors in a separate per-user settings blob — splits the edit's state across two stores, breaking atomic save/undo; (c) free-form hex color — violates §XV and risks poor dark/light contrast.

---

## §2 — Segment-editing operations: extend the pure `edlModel`

**Decision**: Grow `engine/edlModel.ts` (pure, immutable, structural-sharing) with:
- **`splitSegment(edl, trackIndex, segmentId, atPositionFrames)`** → replace one segment with two adjacent segments over the same source: left `[sourceIn, sourceIn + (at − position))` at the original position, right `[sourceIn + (at − position), sourceOut)` at `at`. No-op when `at` is at/outside the segment's edges (never a zero-length segment); **blocked if the segment is locked**.
- **`removeSegments(edl, refs)`** → batch delete (extends the existing single `removeSegment`), **skipping locked members**; used by both cut and delete.
- **`pasteSegments(edl, payload, playheadFrames, newId)`** → place a normalized clipboard payload as **new** segments: each keeps its **original track index** (clamped to the current track count), anchored so the payload's earliest segment starts at `playheadFrames`, then **whole-group snapped** per target track (no member overlaps); `name`/`color` carried, `locked` reset to `false`, fresh ids.
- **`applyTrimSilence(edl, trackIndex, segmentId, firstAudibleFrame, lastAudibleFrame)`** (a.k.a. `setSegmentBounds`) → adjust the segment's `sourceInFrames`/`sourceOutFrames` to the audible window (offsets only; position unchanged); no-op if already tight; **blocked if locked**.
- **`setSegmentName(edl, trackIndex, segmentId, name)`** (single); **`setSegmentColor(edl, refs, color)`** and **`setSegmentLocked(edl, refs, locked)`** (batch over the selection).
- A shared **lock guard**: `move*`/`split`/`trim`/`remove`/`setSegmentName`/`setSegmentColor` treat a locked segment as immutable (skip in batch, no-op/throw for a single locked target) so FR-013 holds in the model.

**Rationale**: Every risky rule (split offset division, whole-group paste snap, batch delete, lock enforcement) becomes a pure function unit-tested without a DOM (Principle VIII), mirroring the Sprint-15/16/17 pure-engine split. Reuses the existing `nearestFreePosition`/`overlaps` primitives and the group-clamp approach from `moveSelection`.

**Alternatives rejected**: threading split/paste/lock logic through React components (untestable, couples math to the DOM); mutating the `Edl` in place (breaks the immutable snapshot that makes undo exact — feature 024 §4); enforcing lock only in the UI (unprovable invariant, duplicable per call site — Complexity Tracking).

---

## §3 — Trim-silence: a pure scanner fed by decoded samples

**Decision**: Split trim into (a) a pure **`engine/silence.ts`** — `scanSilenceBounds(samples: Float32Array, thresholdDb = −60, frames, channels)` → `{ firstAudibleFrame, lastAudibleFrame }`, returning the first/last frame whose per-frame peak magnitude ≥ `10^(thresholdDb/20)` (≈0.001 at −60 dBFS); and (b) the pure `applyTrimSilence` offset op in §2. The **store** obtains the segment's source channel data from the **already-decoded buffer cache** (the same decode path used for the Sprint-15 waveform and Sprint-16 playback), slices the segment's current `[sourceIn, sourceOut)` window, runs the scan, and applies the resulting bounds. Trim acts on **every selected segment** (clarified) as one undoable op, skipping locked members. All-silent ⇒ no-op with feedback; already-tight ⇒ no-op.

**Rationale**: Silence detection is amplitude math; isolating it as a pure scanner makes the −60 dBFS threshold, edge handling, all-silent, and stereo-peak logic unit-testable with synthetic buffers, while `applyTrimSilence` stays a frame-only pure op. The decoded buffers already exist (no new decode), so trim only reads what playback/waveform already produced.

**Alternatives rejected**: analyzing inside the component (ties DSP to the DOM/Web-Audio, untestable); a Web-Audio `AnalyserNode` (real-time-oriented, not needed for an offline scan of a cached buffer); collapsing internal silence or splitting on silence gaps (out of scope — spec).

---

## §4 — Clipboard: a runtime `clipboardStore` + cut/copy/delete/paste wiring

**Decision**: The clipboard is **runtime view state**, never persisted and never on the undo stack (like Sprint-17 selection). A new small **`clipboardStore`** (Zustand) holds a normalized payload from `engine/clipboard.ts` `toClipboard(edl, refs)` — for each copied segment: its fields (`sourceFileId`, in/out, `name`, `color`), its **original `trackIndex`**, and its position **relative** to the payload's earliest segment. `editorStore` wires the mutations: `copySelection` → `clipboardStore.copy(edl, selection)` (no edit change, no undo entry); `cutSelection` → copy **and** `commit(removeSegments(...))`; `deleteSelection` → `commit(removeSegments(...))` **without** touching the clipboard; `paste` → `commit(pasteSegments(edl, clipboard, playheadFrames, newId))`. The clipboard `reset`s on New edit / load (alongside `selectionStore`/`transportStore`); it is not shared across separate edits (session-only, clarified).

**Rationale**: Keeping the clipboard out of the EDL means copy never dirties the edit or pollutes undo, and delete leaves the clipboard intact (FR-005, clarified) — exactly the Sprint-17 rationale for selection/lasso being runtime. A **separate** store (not `selectionStore`) avoids conflating "what's selected" with "what's on the clipboard". Cut/delete/paste are undoable because they route through the existing `commit()` → Sprint-16 history.

**Alternatives rejected**: storing the clipboard in the EDL (churns the document, pollutes undo, no persistence value); persisting the clipboard across sessions (out of scope — session-only clarification; adds serialization + source-availability concerns); the native OS clipboard API (cross-app paste is out of scope and unreliable for structured segment data).

---

## §5 — Split & paste placement at the playhead on the active track

**Decision**: **Split** and **paste** both use the Sprint-16 playhead position (`transportStore`) and the Sprint-17 **active track** (`transportStore.activeTrackIndex`). Split finds the segment under the playhead on the active track and calls `splitSegment` (no-op if none / at an edge). Paste anchors the clipboard's earliest segment at the playhead in time while each segment keeps its original track index (§2). Both route through `commit()` → Sprint-16 history (undoable). The pasted segments become the new selection; a split leaves a sensible selection; cut/delete prune the removed segments from the selection (`selectionStore.prune`).

**Rationale**: Reusing the existing playhead + active-track runtime state gives split and paste a single, predictable target consistent with Sprint-17's active-track model (FR-025) and the clarified paste/split semantics, with no new runtime state.

**Alternatives rejected**: split/paste at the pointer location (ambiguous for keyboard, harder to make sample-accurate — rejected in clarification); a dedicated "paste cursor" separate from the playhead (redundant runtime state).

---

## §6 — Playback engine unchanged this sprint

**Decision**: **No change to `playbackSchedule.ts` / `playbackEngine.ts`.** `name`/`color`/`locked` are non-audio; split, paste, and delete only change *which* segments exist, and `buildSchedule` already iterates every segment on every track. Trim-silence changes a segment's in/out window, which the schedule already reads from the segment. So all editing operations are audible immediately through the unchanged Sprint-16/17 engine.

**Rationale**: This sprint adds structure/metadata, not new audio routing (per-track gain and mixing already shipped in S17). Keeping the engine untouched avoids re-testing the Web-Audio glue and means **no new playback performance load** (Principle V).

**Alternatives rejected**: re-deriving the schedule for a "clipboard preview" playback (out of scope — paste is placement, not preview); muting locked segments (lock protects editing, not audibility — spec).

---

## §7 — Feature flag, fault containment & i18n/a11y

**Decision**: Reuse the existing **`Editor`** flag; no cut/copy/paste/delete/split/trim/lock/rename/recolor surface leaks when off (FR-019). Faults stay caught within the panel (existing `EditorErrorBoundary` + localized messages) and never bubble to browse/import/metadata/search or the S15/S16/S17 surfaces (FR-020). New keyboard shortcuts (cut/copy/paste/delete/split) are guarded by the flag **and** editor focus so they never fire globally (FR-021). All new labels (cut/copy/paste/delete, split, trim silence, lock/unlock, rename, recolor, palette color names, locked feedback) are localized en + vi; controls are keyboard-operable and screen-reader labeled; the segment color palette is theme-token-driven (§XV) and correct in dark + light.

**Rationale**: The flag, containment, and i18n patterns already exist from S15–S17; the only new a11y surface is the segment-action layer and the added shortcuts, which must be focus-scoped to avoid hijacking global keys.

**Alternatives rejected**: global key listeners (would fire outside the editor — rejected by FR-021); free-form color input (fails §XV and dark/light contrast).

---

## §8 — Testing strategy (test-first, Principle VIII)

**Decision**: Pure modules first, red before green — `edlModel` v4 (split divide + guards + locked-blocked; `removeSegments` batch + skip-locked; `pasteSegments` ids/tracks/anchor/snap/attrs/unlock; `setSegmentName`/`setSegmentColor`/`setSegmentLocked` batch; lock guard on move/trim; v3→v4 upgrade; round-trip) and `silence` (`scanSilenceBounds`: leading/trailing at −60 dBFS, all-silent, already-tight, stereo peak). Then component tests (RTL) with the **Web-Audio engine + decoded-buffer source mocked**: cut/copy/paste + delete-keeps-clipboard + undo; split at playhead + seamless + undo; trim over a selection + source unchanged + batch + undo; lock blocks each op + batch lock + persist + undo; rename single + recolor batch + palette token + persist + undo; shortcuts + flag-off/focus guard. **No back-end tests change.**

**Rationale**: Same discipline as S15–S17 — push every decision into pure modules so red-green is cheap and the untestable surface stays confined to the mockable engine/decoder glue.

---

## Summary of decisions

| # | Area | Decision |
|---|------|----------|
| 1 | Persistence | Client-owned **envelope v4** (per-segment `name`/`color`/`locked`); no migration, no endpoint, opaque to the server; `color` = palette-token id (§XV) |
| 2 | Editing model | Pure `edlModel` ops: `splitSegment`, `removeSegments` (batch, skip locked), `pasteSegments` (new ids, original tracks, playhead anchor, whole-group snap), `applyTrimSilence`, `setSegmentName`/`setSegmentColor`/`setSegmentLocked`; lock guard in the model |
| 3 | Trim-silence | Pure `engine/silence.ts` `scanSilenceBounds` at −60 dBFS, fed decoded samples by the store; applies offset-only bounds; batch over the selection |
| 4 | Clipboard | Runtime `clipboardStore` + pure `engine/clipboard.ts`; cut/paste undoable, copy/delete leave the clipboard rule intact; session-only, never persisted/undone |
| 5 | Split/paste target | Playhead + Sprint-17 active track; split the segment under the playhead; paste anchored at the playhead; both undoable |
| 6 | Playback | **Unchanged** — attributes non-audio; split/paste/delete only change the segment set the schedule already iterates; no new load |
| 7 | Flag/containment/a11y | Reuse `Editor` flag; faults contained; shortcuts focus-scoped; en+vi + screen-reader labels; theme-token color palette |
| 8 | Testing | Pure modules first (edlModel v4, silence); RTL components with mocked engine/decoder; no back-end test change |
