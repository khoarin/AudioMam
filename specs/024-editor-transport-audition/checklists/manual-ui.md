# Manual UI Test Checklist: Editor Transport & Audition

**Feature**: 024-editor-transport-audition | **Created**: 2026-07-10
**Purpose**: Validate Sprint 16 in the real UI (Constitution DoD). Prereqs: `Editor` flag on; sign in as the test user; sample media imported (PCM WAV, BWF, MPEG-1 Layer II) plus a **phase-inverted stereo** sample and a **long-duration** file. Open the Editor panel and bring a couple of files in (Sprint-15 "Open in editor" / drag).

## US1 — Play & seek

- [ ] Press **Play** → the arrangement is heard and the **playhead** advances across the ruler in sync (verify for WAV, BWF, and MP2 sources).
- [ ] Press **Pause** → audio halts in place; **Play** again resumes from the same spot.
- [ ] Press **Stop** → playback ends and the playhead returns to **where playback last started**.
- [ ] Click a point on the ruler → the playhead moves there; Play starts from that point.
- [ ] Toggle **2×** then Play → the edit plays at double speed; toggle **1×** → normal speed.
- [ ] Play across a gap between two segments → the gap is silence; timing stays accurate.
- [ ] Press **Space** with the transport focused → toggles play/pause.
- [ ] Reopen an edit whose source was deleted (flagged unresolved) → **Play is disabled** with a clear message; running playback stops at the unresolved segment.

## US2 — Zoom & scrub

- [ ] **Zoom in / out / fit-all** → waveform, ruler, segments, playhead, and selection stay consistent; the anchored position is preserved.
- [ ] Zoom-to-fit on the long file → the whole edit fits without freezing.
- [ ] **Drag on the ruler** → the playhead follows the pointer and the audio under it is auditioned (scrub); releasing leaves segments unchanged.

## US3 — Undo & redo

- [ ] Do ≥5 edits (bring in / move / remove / phase fix) → **Undo** each restores the exact prior arrangement; **Redo** returns to the final state.
- [ ] **New edit** (or open a saved edit) → undo history resets (no bleed).
- [ ] Play / seek / zoom / scrub / select, then Undo → these are **not** undone.
- [ ] Referenced source files are byte-identical before/after any undo/redo.

## US4 — Audition a selection

- [ ] Drag on the ruler to mark a **selection** → the range highlights; bounds are sample-accurate.
- [ ] **Play before / from start / to end / after** → each plays the correct range (~2 s pre/post-roll), clamped at the edit bounds.
- [ ] The edit is unchanged after any play-around.
- [ ] **Clear selection** removes the highlight.

## US5 — Track focus & phase fix

- [ ] **Expand track** → the active track grows taller, others shrink; **Reset** returns default heights; no segment data changes.
- [ ] Bring in the **phase-inverted stereo** sample → a **phase marker** appears on its segment; an in-phase / mono source shows **no** marker.
- [ ] Click the phase-fix marker → the segment auditions in phase; the source bytes are unchanged; **Undo** reverts the fix.

## Cross-cutting

- [ ] **Dark + light** editor themes: playhead, selection, zoom, scrub cursor, expanded track, and phase marker render correctly and crisply (FR-024/SC-011). *(→ T034 visual review)*
- [ ] Performance at the sample tier + long file: time-to-first-audio, playhead sync, scrub follow, zoom respond within budget, no freeze (SC-009). *(→ T035 perf spike sets the threshold)*
- [ ] **Flag off**: no transport/zoom/scrub/selection/undo/track surface is reachable; browse/import/metadata/search and the S15 bring-in/arrange/save-load keep working.
- [ ] Switch language to **Vietnamese** → all new labels/messages are translated.
- [ ] Force a decode/playback error → contained to the Editor panel; the rest of the app keeps working.
