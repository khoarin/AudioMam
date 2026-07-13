# Quickstart & Validation: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Feature**: 026-editor-segment-editing | **Date**: 2026-07-10

Runnable validation for each user story, over the **standard sample media** (PCM WAV, BWF, MPEG-1 Layer II) — including a take with **leading/trailing silence** for the trim check — arranged across **≥8 tracks** for the editing and performance checks. See [spec.md](spec.md) for FR/SC references, [data-model.md](data-model.md) for envelope v4 + runtime clipboard state, and [contracts/edl-envelope-v4.md](contracts/edl-envelope-v4.md).

## Prerequisites

1. **No migration this sprint** — the DB schema is unchanged (envelope v4 is client-side + opaque to the server). Your existing `editor.edits` (V10) is sufficient.
2. **`Editor` feature flag on** — already `true` in `src/AudioMam.Api/appsettings.json`. (Toggling it off drives the flag-off checks.)
3. Standard sample files imported; enough to populate **≥8 tracks** for the perf checks, plus a take with head/tail silence for trim.
4. Sign in as the standard test user. Build a multitrack edit with a few segments (Sprint-15 bring-in, Sprint-16 transport, Sprint-17 tracks/selection available) to manipulate.

## Build & test

```text
# Front end (pure engine + component tests) — this is a front-end-only sprint
cd apps/web && pnpm test

# Back end — no changes this sprint; run to confirm zero regression
dotnet test
```

All new tests are written **red first** (Principle VIII) and must fail before their implementation exists.

---

## US1 — Cut, copy, paste & delete segments (P1)

**Automated**: `apps/web/tests/editor/edlModelV4.test.ts` (removeSegments, pasteSegments) + `apps/web/tests/editor/clipboard.test.tsx`.

**Manual**:
1. Select a segment, **Copy**, move the playhead later on a target lane, **Paste**.
   - ✅ A new segment with identical content/length appears anchored at the playhead, on its original lane, referencing the same source; pasting again yields an independent copy (**SC-001**, FR-003/004).
2. Select a segment, **Cut**, move the playhead, **Paste**.
   - ✅ The segment is removed on cut and pastes back with identical content/length; **Undo** cut → it returns; copy alone changed nothing (**SC-002**, FR-002).
3. Select a segment, **Delete**.
   - ✅ It is removed **without** changing the clipboard — a segment copied earlier still pastes; **Undo** → it returns (**SC-002**, FR-026).
4. Multi-select segments across two lanes, **Copy**, **Paste** at the playhead.
   - ✅ The group pastes preserving relative time/track arrangement, snapping so none overlaps (FR-003).
5. Inspect the source files after cut/paste/delete.
   - ✅ Source bytes/metadata are byte-for-byte unchanged; the clipboard is never persisted (**SC-002**, FR-005/FR-018).

---

## US2 — Split a segment (P2)

**Automated**: `apps/web/tests/editor/edlModelV4.test.ts` (splitSegment) + `apps/web/tests/editor/split.test.tsx`.

**Manual**:
1. Position the playhead strictly inside a segment on the active lane; **Split**.
   - ✅ One segment becomes two adjacent segments that together cover exactly the original span/source range, no gap/overlap (**SC-003**, FR-006).
2. **Play** across the split boundary (Sprint 16).
   - ✅ Audio is identical to before the split — seamless (FR-007).
3. Select/move/recolor one half.
   - ✅ It behaves as a fully independent segment; the other is unaffected (FR-006).
4. **Undo** the split; try splitting at a segment edge / on empty timeline.
   - ✅ Undo restores the single original; edge/empty split is a no-op (no zero-length segment) (**SC-003**, FR-008).

---

## US3 — Trim silence from a segment (P3)

**Automated**: `apps/web/tests/editor/silence.test.ts` (scanSilenceBounds) + `apps/web/tests/editor/trimSilence.test.tsx`.

**Manual**:
1. Select a segment whose source has head/tail silence; **Trim silence**.
   - ✅ Its start/end move inward to the first/last audible sample (below −60 dBFS treated as silence); leading/trailing silence excluded (**SC-004**, FR-009).
2. Inspect the source file.
   - ✅ Source bytes/metadata unchanged — only the segment's offsets changed; **Undo** restores the untrimmed segment (FR-010).
3. Trim an already-tight and a fully-silent segment.
   - ✅ Handled predictably — a no-op / clear feedback, never a zero/negative-length segment (FR-011).
4. Multi-select several silent-padded segments; **Trim silence** once.
   - ✅ Every selected segment is trimmed as a single undoable op; locked members are skipped (FR-009).

---

## US4 — Lock a segment against editing (P4)

**Automated**: `apps/web/tests/editor/lock.test.tsx` (+ `edlModelV4.test.ts` lock guard).

**Manual**:
1. Select a segment (or several); **Lock**.
   - ✅ Each shows a clear locked indicator (theme token); a multi-lock is one undoable op (**SC-005**, FR-012).
2. Attempt to move, cut, split, trim, delete, rename, recolor a locked segment.
   - ✅ Each is prevented with clear feedback; a mixed-selection group op leaves locked members untouched (FR-013).
3. **Unlock**; retry the operations.
   - ✅ They now apply as normal (FR-013).
4. **Undo** a lock; **Save** and reopen (Sprint 15).
   - ✅ Undo restores the prior locked state; the locked state persists across save/reopen (**SC-005**, FR-014).
5. Delete a **track** that contains a locked segment.
   - ✅ The editor asks for explicit confirmation before removing it (FR-013).

---

## US5 — Rename and recolor segments (P5)

**Automated**: `apps/web/tests/editor/renameRecolor.test.tsx`.

**Manual**:
1. **Rename** a segment.
   - ✅ The label shows on the block; empty falls back to a default display, long names truncate, duplicates allowed (**SC-006**, FR-015).
2. Select several segments; **Recolor** from the palette.
   - ✅ Every selected block adopts the palette color (theme token, not hex), correct in dark **and** light, DPR-crisp; one undoable op; rename stays single-segment (**SC-006**, FR-016).
3. **Save** and reopen (Sprint 15); **Undo** a rename/recolor.
   - ✅ Name and color persist; undo restores the prior name/color; source media unchanged (FR-017).

---

## Performance (Principle V — reuse the Sprint-17 ≥8-track target)

Populate **≥8 tracks** at the sample tier and confirm every editing operation — cut, copy, paste, delete, split, trim-silence, lock, rename, recolor — stays responsive within the agreed latency budget with no perceptible UI freeze (**SC-010**, FR-025). No new playback load (engine unchanged); model ops are O(segments), the silence scan is O(frames) over one segment's window.

## Zero-regression & flag-off (FR-019 / FR-020)

- ✅ With the `Editor` flag off: no cut/copy/paste/delete/split/trim/lock/rename/recolor surface is reachable; existing browse/import/metadata/search suites **and** the Sprint-15/16/17 editor suites stay green (**SC-008**).
- ✅ Force an editing error: it is contained to the Editor panel; the rest of the app keeps working (FR-020).
- ✅ `dotnet test` green (no back-end change).

## Definition of Done checklist (per constitution)

- [ ] All new front-end tests green (edlModel v4, silence, and the component suites).
- [ ] Back-end suite green — zero regression, no back-end change.
- [ ] Perf confirmed responsive at ≥8 tracks (SC-010).
- [ ] Visual review vs `docs/mockup/edit-page.html` — segment label, fixed color palette, locked indicator, split marker, paste placement; theme-token-driven, DPR-crisp, dark **and** light (SC-009/FR-024).
- [ ] `docs/architecture/overview.md` updated (segment editing + envelope v4); explicit "no OpenAPI/schema change" recorded.
- [ ] Manual UI test checklist produced (`/speckit-checklist`).
- [ ] Reviewed and merged.
