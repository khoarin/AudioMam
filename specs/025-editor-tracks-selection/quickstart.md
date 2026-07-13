# Quickstart & Validation: Editor Tracks & Segment Selection

**Feature**: 025-editor-tracks-selection | **Date**: 2026-07-10

Runnable validation for each user story, over the **standard sample media** (PCM WAV, BWF, MPEG-1 Layer II) arranged across **≥8 tracks** for the multitrack/selection/lasso and performance checks. See [spec.md](spec.md) for FR/SC references, [data-model.md](data-model.md) for envelope v3 + runtime selection state, and [contracts/edl-envelope-v3.md](contracts/edl-envelope-v3.md).

## Prerequisites

1. **No migration this sprint** — the DB schema is unchanged (envelope v3 is client-side + opaque to the server). Your existing `editor.edits` (V10) is sufficient.
2. **`Editor` feature flag on** — already `true` in `src/AudioMam.Api/appsettings.json`. (Toggling it off drives the flag-off checks.)
3. Standard sample files imported into a folder the test user can see; enough to populate **≥8 tracks** for the multitrack + perf checks.
4. Sign in as the standard test user. Build an edit with a couple of segments (Sprint-15 bring-in / Sprint-16 transport available) to manipulate.

## Build & test

```text
# Front end (pure engine + component tests) — this is a front-end-only sprint
cd apps/web && pnpm test

# Back end — no changes this sprint; run to confirm zero regression
dotnet test
```

All new tests are written **red first** (Principle VIII) and must fail before their implementation exists.

---

## US1 — Add and delete tracks (P1)

**Automated**: `apps/web/tests/editor/edlModelV3.test.ts` (addTrack, removeTrack re-index + never-zero) + `apps/web/tests/editor/tracks.test.tsx`.

**Manual**:
1. Open an edit with one track; **Add track** (twice).
   - ✅ New empty lanes appear, aligned to the shared ruler/playhead; the EDL holds them (**SC-001**, FR-001).
2. Bring a file onto a chosen lane (Sprint-15 bring-in).
   - ✅ The segment lands on that track at a legal position; other lanes unaffected (FR-002).
3. **Delete** a populated track.
   - ✅ The track and its segments are removed; remaining lanes keep their segments/order (FR-003). **Undo** → the track and its segments return exactly; **redo** re-removes (**SC-001**, FR-018).
4. Delete lanes down to the last one, then delete it.
   - ✅ The editor keeps at least one (empty) lane — bring-in still works (never-zero edge case).
5. Arrange time-overlapping segments on two different lanes and **Play** (Sprint 16).
   - ✅ Both are heard simultaneously (tracks mixed); the playhead stays synced across lanes (**SC-007**, FR-004).

---

## US2 — Select and move segments (P2)

**Automated**: `apps/web/tests/editor/segmentSelection.test.tsx` (+ `edlModelV3.test.ts` for snapping/cross-track/group move).

**Manual**:
1. **Click** a segment.
   - ✅ It is shown in the distinct **selected color** (theme token); others are not (**SC-002**, FR-005).
2. **Modifier-click** more segments; then click empty timeline.
   - ✅ The selection grows/toggles; clicking empty clears it (FR-006).
3. **Drag** a selected segment to a later spot on the same track, dropping it so it would overlap a neighbor.
   - ✅ It **snaps** to the nearest legal position (butts the neighbor); positions stay sample-accurate (**SC-003**, FR-007).
4. **Drag** a segment onto a different track.
   - ✅ It relocates there (snapping if needed), preserving its source ref + in/out; removed from the old lane (FR-008).
5. Multi-select several segments and **drag the group**.
   - ✅ They move as a **rigid group** (relative spacing/track offsets preserved); the group snaps as a whole so none overlaps (FR-007, clarification).
6. Undo any move; inspect the source files.
   - ✅ Move is undone to exact prior state; source bytes/metadata unchanged (**SC-003**, FR-009/FR-010).

---

## US3 — Lasso-select across tracks (P3)

**Automated**: `apps/web/tests/editor/selection.test.ts` (rect ∩ segment across tracks) + `apps/web/tests/editor/lasso.test.tsx`.

**Manual**:
1. With segments on two or more lanes, **drag a lasso** rectangle spanning them.
   - ✅ A rubber-band overlay follows the pointer; on release, exactly the intersected segments across every spanned lane are selected (selected color) and no others (**SC-004**, FR-011).
2. Lasso over **empty** timeline.
   - ✅ Nothing is selected and any prior selection is cleared (FR-012).
3. After a lasso, modifier-click / lasso again.
   - ✅ Selection composes/replaces per the US2 rules; the edit is unchanged by lassoing (FR-012).

---

## US4 — Operate selection and tracks from the keyboard (P4)

**Automated**: `apps/web/tests/editor/shortcuts.test.tsx`.

**Manual** (keyboard only, editor focused):
1. Press the documented shortcuts: **add track**, **delete track**, **select all**, **clear selection**.
   - ✅ Each performs the identical action to its pointer equivalent (**SC-005**, FR-013).
2. **Nudge** a selection: fine (per press ≈10 ms) and coarse (modifier held ≈1 s).
   - ✅ The selection moves by the fixed increment, sample-accurate, honoring no-overlap (snap); the move is undoable (FR-013).
3. Screen-reader pass + flag/focus guard.
   - ✅ Each control has an accessible name and its shortcut is discoverable; with the `Editor` flag off, or focus outside the editor, the shortcuts **do not** fire (**SC-005**, FR-014).

---

## US5 — Set per-track input and output levels (P5)

**Automated**: `apps/web/tests/editor/trackLevels.test.tsx` (+ `edlModelV3.test.ts` for clamp/dbToGain/round-trip).

**Manual**:
1. Set a lane's **output level** (e.g. −6 dB) and **Play** (Sprint 16).
   - ✅ That lane plays quieter relative to the others; source media unchanged (**SC-006**, FR-015).
2. Set a lane's **input level**.
   - ✅ The value is stored on the track as its default and shown; playback is unaffected (record consumes it in S19) (FR-016).
3. **Save** the edit and **reopen** it (Sprint 15).
   - ✅ Both per-track level defaults are preserved (**SC-006**, FR-017).
4. Push a level to its extremes (−60 dB / +6 dB), then **Undo** a level change.
   - ✅ −60 dB is effectively silent, +6 dB is honored (clamped); undo restores the prior level exactly; source bytes unchanged (FR-017).

---

## Performance spike (Principle V — gate + set the threshold before "done")

Populate **≥8 tracks** at the sample tier (clarification) and measure:
- ✅ **selection / lasso** responsiveness across 8 lanes; **move/drag** latency + snap; **group move** over a multi-selection; **multitrack playback** (time-to-first-audio, playhead sync, per-track gain applied live); **scroll/zoom** over the dense arrangement — within the agreed budget, no perceptible UI freeze (**SC-010**).
- **Set the SC-010 latency threshold** from the measured numbers and record them in the PR / architecture note.

## Zero-regression & flag-off (FR-019 / FR-020)

- ✅ With the `Editor` flag off: no track-management / selection / lasso / shortcut / level surface is reachable; existing browse/import/metadata/search suites **and** the Sprint-15/16 editor suites stay green (**SC-008**).
- ✅ Force a track/selection error: it is contained to the Editor panel; the rest of the app keeps working (FR-020).
- ✅ `dotnet test` green (no back-end change).

## Definition of Done checklist (per constitution)

- [ ] All new front-end tests green (edlModel v3, selection, and the component suites).
- [ ] Back-end suite green — zero regression, no back-end change.
- [ ] Perf spike recorded, SC-010 threshold set and met at ≥8 tracks.
- [ ] Visual review vs `docs/mockup/edit-page.html` — lanes, selected color, lasso overlay, per-track level controls; theme-token-driven, DPR-crisp, dark **and** light (SC-009/FR-023).
- [ ] `docs/architecture/overview.md` updated (multitrack + selection/lasso + envelope v3); explicit "no OpenAPI/schema change" recorded.
- [ ] Manual UI test checklist produced (`/speckit-checklist`).
- [ ] Reviewed and merged.
