# Phase 0 Research: Editor Tracks & Segment Selection

**Feature**: 025-editor-tracks-selection | **Date**: 2026-07-10

All spec `[NEEDS CLARIFICATION]` were resolved across the `/speckit-clarify` sessions (spec §Clarifications): per-track levels = **dB, 0 = unity, clamped −60…+6**; overlap on move = **snap to nearest legal position**; track reordering = **out of scope**; multi-move = **rigid group**; keyboard nudge = **fixed ≈10 ms / ≈1 s**; perf load target = **≥8 populated tracks**. This document records the technical decisions the plan rests on. It builds on feature 023/024 research (decode-in-browser, sample-accurate frames, client-owned envelope, pure engine + thin Web-Audio glue, pure snapshot history).

---

## §1 — Persistence: extend the client-owned envelope to v3 (no migration) — resolves the clarify Deferred item

**Decision**: Add multitrack level data by **bumping the client-owned EDL envelope to v3** — each `Track` gains optional `inputLevelDb` and `outputLevelDb` (default 0). Multiple tracks need **no** schema change because `tracks` has been an array since Sprint 15 (v1). The server stores the envelope opaquely in `editor.edits.document jsonb` (32 KB cap), so there is **no migration, no endpoint, and no Domain/back-end change** — identical to how Sprint 16 added `polarityInverted` in v2.

**Rationale**: This was the only item left "Deferred (→ plan)" by clarify. The persisted contract (`Edit` aggregate + `EditDocument` opaque JSON) already accommodates arbitrary envelope growth within the size cap; an 8-track edit of a few segments each is well under 32 KB. Keeping levels in the envelope makes them save/reopen automatically (FR-017) and undoable via the existing history (they are part of the snapshotted `Edl`).

**Alternatives rejected**: (a) a dedicated `tracks` table / relational columns — would add a migration, DTOs, repository work, and API surface for data the server never reasons about; (b) storing levels in a separate per-user settings blob — splits the edit's state across two stores, breaking atomic save/undo. Both violate "the server never parses the EDL" without buying anything.

---

## §2 — Multitrack model operations: extend the pure `edlModel`

**Decision**: Grow `engine/edlModel.ts` (pure, immutable, structural-sharing) with:
- **`addTrack(edl)`** → append an empty `Track` with the next contiguous `index`, a generated `id`, and default levels (0 dB).
- **`removeTrack(edl, trackIndex)`** → drop the track and its segments, **re-index** the remaining lanes to stay contiguous, and **seed a fresh empty track** if that removed the last one (never-zero invariant — plan Complexity Tracking).
- **`nearestFreePosition(track, length, desired, excludeId?)`** → the legal position closest to `desired` (butting against the adjacent segment's edge) — the snapping primitive (clarification: snap on overlap).
- **`moveSegmentSnapped(edl, trackIndex, id, desired)`** and **`moveSegmentToTrack(edl, fromIndex, id, toIndex, desired)`** → single-segment moves that snap instead of throwing.
- **`moveSelection(edl, refs, frameDelta, trackDelta)`** → rigid-group move: shift every selected segment by the same delta, then clamp the whole-group delta so no member overlaps a stationary segment (clarification: rigid group snaps as a whole).
- **`setTrackInputLevel`/`setTrackOutputLevel(edl, trackIndex, db)`** → clamp to `[LEVEL_MIN_DB=-60, LEVEL_MAX_DB=6]`, store on the track. Plus `dbToGain(db) = 10^(db/20)` and `clampDb`.

**Rationale**: Every risky rule (snapping, group-delta clamp, re-index, never-zero, level clamp) becomes a pure function unit-tested without a DOM (Principle VIII), mirroring the Sprint-15/16 pure-engine split. The existing `moveSegment` (throw-on-overlap) is retained for back-compat but the store's drag/nudge paths switch to the snapping variants (spec FR-007/008 chose snap).

**Alternatives rejected**: threading level/track logic through React components (untestable, couples math to the DOM); mutating the `Edl` in place (breaks the immutable snapshot that makes undo exact — feature 024 §4).

---

## §3 — Segment selection & lasso: pure geometry + a runtime `selectionStore`

**Decision**: Selection is **runtime view state**, never persisted and never on the undo stack (like the Sprint-16 transport state). A new **`selectionStore`** (Zustand) holds `selected: SegmentRef[]` (`{ trackIndex, segmentId }`) and the in-progress `lasso` rectangle; actions `selectOnly` (click), `toggle` (modifier-click), `selectAll`, `clear` (empty-timeline click / shortcut), `setLasso`/`commitLasso`. A pure **`engine/selection.ts`** does the math: given lane/segment geometry (position→px via the Sprint-16 `pxPerSecond`, lane heights) and a lasso rectangle, return the `SegmentRef[]` it **intersects across every spanned track**; plus set algebra (`add`, `toggle`, `replace`, `selectAll`). The store is `reset` on New edit / load alongside `transportStore`.

**Rationale**: Keeping selection out of the EDL means selecting never dirties the edit or pollutes undo (FR-009/FR-012), exactly as the Sprint-16 rationale for transport/view state. Isolating hit-testing in a pure module makes lasso-across-tracks unit-testable with plain rectangle inputs. A **separate** store (not `transportStore`) avoids overloading Sprint-16's `selection` field, which already means the time-range selection for play-around — the two "selections" are distinct concepts (spec Assumptions) and must not collide.

**Alternatives rejected**: storing selection in the EDL (churns the document, pollutes undo, no persistence value); reusing `transportStore.selection` (name/type collision with the play-around time-range); computing hit-testing inside the component (not unit-testable, ties geometry to the DOM).

---

## §4 — Moving: drag & nudge, within and across tracks (snap; rigid group)

**Decision**: A drag on a `SegmentBlock` converts pointer delta → frame delta (via `pxPerSecond`) and lane delta (via lane geometry); on drop it calls `moveSelection` (rigid group) when >1 segment is selected, else the single-segment snapping move. Keyboard **nudge** (`useEditorShortcuts`) applies a fixed frame delta — fine = `round(0.010 × sampleRate)` (≈10 ms), coarse (modifier held) = `round(1.0 × sampleRate)` (≈1 s) — through the same `moveSelection` path so pointer and keyboard share one code path and one snap rule. Every move routes through `editorStore.commit()` → Sprint-16 history (undoable, FR-018).

**Rationale**: One move path for pointer and keyboard guarantees identical semantics (spec FR-013 "identical action to its pointer equivalent") and one place to enforce snap + no-overlap. Frame-based nudges keep positions sample-accurate regardless of zoom (clarification).

**Alternatives rejected**: zoom-relative nudge (rejected in clarification — non-deterministic increment); separate within-track vs cross-track code paths (duplicates the snap/undo logic).

---

## §5 — Multitrack playback: per-track output gain over the Sprint-16 engine

**Decision**: `buildSchedule` already iterates all tracks; extend `ScheduleEntry` with `trackIndex` and expose `trackOutputGains(edl)` (`trackIndex → dbToGain(outputLevelDb)`). The Sprint-16 `playbackEngine` builds **one `GainNode` per track** (gain = the track's linear output gain) between the segment sources and the destination, so lanes mix at the destination and each lane's level is applied. Time-overlapping segments on different tracks therefore sound simultaneously (FR-004), and the playhead clock is unchanged. **Input level does not affect playback** (record is Sprint 19) — it is stored only.

**Rationale**: A per-lane gain node is the native Web-Audio mixing primitive and reuses the cached buffers untouched (a fader move only sets `gain.value`, no re-decode). Consistent with feature 024 §1–§2 (client-side Web-Audio playback).

**Alternatives rejected**: re-scaling decoded buffers per level (invalidates the buffer cache on every fader move; duplicates memory); a full per-segment pan/volume mixer graph (S21+ scope).

---

## §6 — Track focus & layout with real multitrack

**Decision**: The Sprint-16 `expandedTrackIndex` track-focus (expand active / shrink others / reset) now operates over the **real** lanes this sprint adds — no model change, purely the existing view concern applied to N lanes. The per-track header (label, faders, delete) renders in each lane; lane order is insertion order (reorder out of scope — clarification).

**Rationale**: Sprint 16 already built track-focus to be "correct with one track now and forward-compatible with S17 multitrack" (feature 024 §6); this sprint is where that forward-compatibility is exercised, with no rework.

**Alternatives rejected**: a new layout system (unnecessary — the flex lane layout scales); drag-to-reorder lanes (out of scope this sprint).

---

## §7 — Performance spike (Principle V — gate + threshold before "done")

**Decision**: Before the sprint is "done", run a spike at the sample tier with a **≥8-track** populated edit (clarification), measuring:
- **selection / lasso responsiveness** across 8 lanes (hit-testing + highlight repaint);
- **move/drag latency** (pointer follow + snap compute) and **group move** over a multi-selection;
- **multitrack playback** — time-to-first-audio and playhead sync with 8 lanes mixed, plus per-track gain applied live;
- **scroll/zoom** over the dense multitrack arrangement.

Record the numbers and **set the SC-010 latency threshold** from them (the roadmap leaves the real-time latency target open — inherited from feature 024 §7 / the deferred TODO). Mitigations designed in: O(segments) model + hit-testing, one GainNode per lane, cached buffers, rAF playhead.

**Rationale**: Multitrack raises the playback/interaction load meaningfully over Sprint 16's single track, so the budget must be proven at the ≥8-track target now that it ships.

**Alternatives rejected**: reusing Sprint-16's single-track numbers (understates the multitrack load); fixing an arbitrary ms threshold up front (no measured basis).

---

## §8 — Feature flag, fault containment & i18n/a11y

**Decision**: Reuse the existing **`Editor`** flag; no track/selection/lasso/level surface leaks when off (FR-019). Faults stay caught within the panel (existing `EditorErrorBoundary` + localized messages) and never bubble to browse/import/metadata/search or the S15/S16 surfaces (FR-020). Keyboard shortcuts are guarded by the flag **and** editor focus so they never fire globally (FR-014). All new labels (add/delete track, select all / clear, lasso, input/output level, nudge hints) are localized en + vi; controls are keyboard-operable and screen-reader labeled.

**Rationale**: The flag, containment, and i18n patterns already exist from S15/S16; the only new a11y surface is the shortcut layer, which must be focus-scoped to avoid hijacking global keys.

**Alternatives rejected**: global key listeners (would fire outside the editor — rejected by FR-014); a new flag (the `Editor` flag already gates the panel).

---

## §9 — Testing strategy (test-first, Principle VIII)

**Decision**: Pure modules first, red before green — `edlModel` v3 (add/remove track + re-index + never-zero; `nearestFreePosition` snapping; cross-track move; rigid-group `moveSelection`; level clamp; `dbToGain`; v2→v3 upgrade; round-trip) and `selection` (lasso rect ∩ segment across tracks; select-all; set algebra). Then component tests (RTL) with the **Web-Audio engine mocked**: add/delete track + multitrack mix + undo; single/multi select + selected color + clear; move within/across (snap) + rigid group; lasso across lanes; keyboard shortcuts + flag-off/focus guard; per-track output level → gain, input stored, save/reopen, undo. The Web-Audio glue (per-track gain wiring) is covered by the perf spike + manual quickstart. **No back-end tests change.**

**Rationale**: Same discipline as S15/S16 — push every decision into pure modules so red-green is cheap and the untestable surface stays confined to the mockable engine glue.

---

## Summary of decisions

| # | Area | Decision |
|---|------|----------|
| 1 | Persistence | Client-owned **envelope v3** (per-track `inputLevelDb`/`outputLevelDb`); no migration, no endpoint, opaque to the server (resolves clarify Deferred) |
| 2 | Multitrack model | Pure `edlModel` ops: add/remove track (re-index, never-zero), snapping moves, rigid-group move, level clamp + `dbToGain` |
| 3 | Selection/lasso | Runtime `selectionStore` + pure `engine/selection.ts` hit-testing across tracks; never persisted, never on undo |
| 4 | Moving | One drag+nudge path (snap; rigid group); fixed nudge (≈10 ms / ≈1 s in frames); routes through Sprint-16 history |
| 5 | Playback | Per-track `GainNode` from `outputLevelDb` over the Sprint-16 engine; input level stored only (record = S19) |
| 6 | Track focus | Sprint-16 `expandedTrackIndex` now over real lanes; insertion order (no reorder this sprint) |
| 7 | Performance | Spike at **≥8 tracks** sets the SC-010 threshold; O(n) ops, one GainNode/lane, cached buffers |
| 8 | Flag/containment/a11y | Reuse `Editor` flag; faults contained; shortcuts focus-scoped; en+vi + screen-reader labels |
| 9 | Testing | Pure modules first (edlModel v3, selection); RTL components with mocked engine; glue via spike/manual; no back-end test change |
