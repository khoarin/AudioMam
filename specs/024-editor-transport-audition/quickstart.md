# Quickstart & Validation: Editor Transport & Audition

**Feature**: 024-editor-transport-audition | **Date**: 2026-07-09

Runnable validation for each user story, over the **standard sample media** (PCM WAV, BWF, MPEG-1 Layer II) plus a **phase-inverted stereo** sample and a **long-duration** file for the performance spike. See [spec.md](spec.md) for FR/SC references, [data-model.md](data-model.md) for envelope v2, and [contracts/edl-envelope-v2.md](contracts/edl-envelope-v2.md).

## Prerequisites

1. **No migration this sprint** — the DB schema is unchanged (envelope v2 is client-side + opaque to the server). Your existing `editor.edits` (V10) is sufficient.
2. **`Editor` feature flag on** — already `true` in `src/AudioMam.Api/appsettings.json`. (Toggling it off drives the flag-off checks.)
3. Standard sample files imported into a folder the test user can see; a **phase-inverted stereo** sample; a **long-duration** sample for the spike.
4. Sign in as the standard test user. Build an edit of a few segments (Sprint-15 bring-in) to audition.

## Build & test

```text
# Front end (pure engine + component tests) — this is a front-end-only sprint
cd apps/web && pnpm test

# Back end — no changes this sprint; run to confirm zero regression
dotnet test
```

All new tests are written **red first** (Principle VIII) and must fail before their implementation exists.

---

## US1 — Play and seek the edit (P1)

**Automated**: `apps/web/tests/editor/playbackSchedule.test.ts` + `apps/web/tests/editor/transport.test.tsx`.

**Manual**:
1. With a multi-segment edit loaded, press **Play**.
   - ✅ The arrangement is heard (segments at their positions, honoring in/out); the **playhead** advances across the ruler in sync with the audio (**SC-001**, FR-001/FR-002). Verify for **PCM WAV, BWF, and MP2** sources (the MP2 path decodes in-browser and plays like the others).
2. Press **Pause**, then **Play**.
   - ✅ Playback halts in place and resumes from the same position (FR-003).
3. Press **Stop**.
   - ✅ Playback ends and the playhead returns to the **position where playback last started** (clarification Q2, FR-003).
4. Click a point on the ruler to **seek**, then Play.
   - ✅ Playback starts from the sought point; the playhead moves there (FR-004).
5. Toggle **2×**, Play; toggle **1×**, Play.
   - ✅ The edit plays at double / normal speed (**SC-002**, FR-005).
6. Play across a **gap** between two segments.
   - ✅ The gap is silence; timing stays accurate on both sides.
7. Reopen an edit whose source was deleted (a flagged **unresolved** segment).
   - ✅ **Play is blocked** with a clear localized message until the source is resolved or the segment removed; running playback hard-stops at the unresolved segment (**SC-012**, FR-025).

---

## US2 — Zoom in for detail and scrub to audition (P2)

**Automated**: `apps/web/tests/editor/zoom.test.ts` + `apps/web/tests/editor/zoomScrub.test.tsx`.

**Manual**:
1. **Zoom in**, **zoom out**, **zoom-to-fit-all**.
   - ✅ Time resolution changes; waveform, ruler, segments, playhead, and selection stay mutually consistent (FR-007); the anchored position (playhead/pointer) is preserved across the rescale (**SC-003**, FR-008).
2. On a **long** edit, zoom-to-fit-all.
   - ✅ The whole edit fits without freezing the UI.
3. **Scrub** — drag along the timeline.
   - ✅ Audio under the pointer is auditioned and follows the pointer with no perceptible lag; releasing leaves segments/positions unchanged (**SC-004**, FR-009).

---

## US3 — Undo and redo edit operations (P3)

**Automated**: `apps/web/tests/editor/history.test.ts` + `apps/web/tests/editor/undoRedo.test.tsx`.

**Manual**:
1. Perform **≥5** edit operations (bring in, move, remove segments, apply a phase fix).
2. **Undo** them one at a time.
   - ✅ Each undo restores the exact prior arrangement — segments, references, in/out offsets, positions, and the polarity flag (**SC-005**, FR-010/FR-011).
3. **Redo** them all.
   - ✅ The edit returns to the final state identically (FR-010).
4. **New edit** (or open a saved edit), then try undo.
   - ✅ History is reset — no undo bleed from the previous edit (FR-012).
5. Play/pause/seek/zoom/scrub/select, then undo.
   - ✅ These navigation/view actions are **not** undone (FR-013).
6. Inspect referenced sources before/after.
   - ✅ Bytes and metadata identical throughout (FR-013).

---

## US4 — Audition a selection (P4)

**Automated**: `apps/web/tests/editor/playbackSchedule.test.ts` (play-around ranges) + `transport.test.tsx`.

**Manual**:
1. Mark a **selection** (in/out) on the ruler.
   - ✅ The range shows on the ruler; bounds are sample-accurate (FR-014).
2. Invoke **play before / after / from start / to end**.
   - ✅ Each plays the correct range: ≈2 s up to the selection start; ≈2 s from the selection end; from the start; ending at the end (**SC-006**, FR-015).
3. Selection near the edit's very start/end.
   - ✅ Play-around **clamps** to available audio without error (FR-016).
4. Edit unchanged after all play-around actions (audition is non-destructive).

---

## US5 — Focus a track and fix phase inversion (P5)

**Automated**: `apps/web/tests/editor/phaseAnalysis.test.ts` + `apps/web/tests/editor/trackFocusPhase.test.tsx`.

**Manual**:
1. **Expand** the edited/active track.
   - ✅ It grows taller; the other track(s) shrink; no segment data changes (**SC-007**, FR-017).
2. **Reset**.
   - ✅ All tracks return to default heights.
3. Bring in the **phase-inverted stereo** sample.
   - ✅ The editor detects and **marks** it (FR-018). Bring in an in-phase stereo / a mono sample → **no** marker.
4. **Apply** the phase fix, then Play.
   - ✅ The channels audition in phase; the fix is a reversible, non-destructive flag; the source bytes are unchanged (**SC-008**, FR-019).
5. **Undo** the fix.
   - ✅ The flag/marker state reverts and prior audition returns (FR-010).

---

## Performance spike (Principle V — gate + set the threshold before "done")

Measure at the sample tier and on the long-duration file, all three formats:
- ✅ **time-to-first-audio** after Play, **playhead sync drift**, **scrub follow lag**, **zoom/fit-all** responsiveness — within the agreed budget, no perceptible UI freeze (**SC-009**).
- **Set the SC-009 latency threshold** from the measured numbers and record them in the PR / architecture note. Decode runs off-thread; buffers are cached (replay is instant).

## Zero-regression & flag-off (FR-020 / FR-021)

- ✅ With the `Editor` flag off: no transport/zoom/scrub/selection/undo/track-view surface is reachable; existing browse/import/metadata/search suites **and** the Sprint-15 editor suites stay green.
- ✅ Force a decode/playback error: it is contained to the Editor panel; the rest of the app keeps working.
- ✅ `dotnet test` green (no back-end change).

## Definition of Done checklist (per constitution)

- [ ] All new front-end tests green (schedule, phase, history, zoom, edlModel-v2, and the component suites).
- [ ] Back-end suite green — zero regression, no back-end change.
- [ ] Perf spike recorded, SC-009 threshold set and met.
- [ ] Visual review vs `docs/mockup/edit-page.html` — playhead, selection, zoom, scrub, expanded track, phase marker; theme-token-driven, DPR-crisp, dark **and** light (SC-011/FR-024).
- [ ] `docs/architecture/overview.md` updated (transport/playback + envelope v2); explicit "no OpenAPI/schema change" recorded.
- [ ] Manual UI test checklist produced (`/speckit-checklist`).
- [ ] Reviewed and merged.
