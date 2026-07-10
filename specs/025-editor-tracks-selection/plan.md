# Implementation Plan: Editor Tracks & Segment Selection

**Branch**: `feat/025-editor-tracks-selection` (spec directory `025-editor-tracks-selection`) | **Date**: 2026-07-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/025-editor-tracks-selection/spec.md`

## Summary

Sprint 17 makes the Sprint-15/16 editor **multitrack** and gives it **direct segment manipulation**. Across five prioritized stories: **(US1) track management** — add an empty track, place/arrange segments onto a chosen track, delete a track (with its segments) as one undoable operation, and **mix multiple tracks on playback** (Sprint-16 transport) so time-overlapping segments on different lanes sound together; **(US2) segment selection & move** — click to select (distinct selected color from theme tokens), modifier-click to build a multi-selection, clear on empty-timeline click, and **move** selected segments within a track and across tracks by dragging, snapping to the nearest legal position on overlap; **(US3) lasso** — a rubber-band rectangle spanning tracks selects exactly the intersected segments; **(US4) keyboard** — documented shortcuts for add/delete track, select-all, clear, and move/nudge (fine ≈10 ms / coarse ≈1 s), fully keyboard-operable and screen-reader labeled; **(US5) per-track levels** — set a per-track default **output** (playback) level and **input** (record) level in **decibels** (0 dB = unity, clamped −60…+6 dB), persisted in the non-destructive edit; output affects playback now, input is a stored default consumed by recording (S19).

Technical approach — **extend the pure EDL engine to envelope v3; add multitrack model operations and a pure selection/lasso module; keep runtime selection out of the EDL; reuse Sprint-16 history and playback.** The `tracks` array has been multitrack-ready since Sprint 15 and `buildSchedule` already iterates every track, so this sprint is largely additive: `edlModel.ts` bumps to **envelope v3** (each `Track` gains optional `inputLevelDb`/`outputLevelDb`, default 0) and grows pure operations — `addTrack`, `removeTrack` (re-index; never leaves zero tracks), `nearestFreePosition` + snapping `moveSegmentSnapped`/`moveSegmentToTrack`, rigid-group `moveSelection`, and `setTrackInputLevel`/`setTrackOutputLevel` (clamped). A new pure `engine/selection.ts` does lasso hit-testing (rect ∩ segment geometry across lanes) and selection-set algebra; runtime segment-selection + lasso rectangle live in a new **`selectionStore`** (Zustand, view-only — never persisted, never on the undo stack). A runtime **active (focused) track** (`transportStore.activeTrackIndex`, FR-025) designates the target lane for keyboard add/delete and non-drag "Open in editor" bring-in (dragging a file onto a lane targets that lane directly). Every EDL-mutating operation routes through the existing `editorStore` `commit()` so it lands on **Sprint-16 undo/redo** (exact-prior-state restore, Principle IV). Playback mixing gains a **per-track `GainNode`** from `outputLevelDb`; the schedule computer attaches `trackIndex` + gain. **This is a front-end-only sprint**: no database migration, no new/changed HTTP endpoint, no Domain/Application/Infrastructure change — the server continues to store the EDL as an opaque, size-capped JSON envelope (Search/Workspaces pattern), so `editor.edits` (V10), `/api/editor/edits`, and its OpenAPI contract are unchanged. All work sits behind the existing `Editor` flag and stays fault-contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. **No back-end change this sprint.** Unchanged from features 002–024.

**Primary Dependencies**: Existing only — the **Web Audio API** + **`mpg123-decoder`** (Sprint-9 preview / Sprint-15 waveform / Sprint-16 playback), Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react. **No new application dependency.** Multitrack model ops, selection/lasso geometry, and the level dB↔gain math are hand-rolled pure TS; undo/redo reuses the Sprint-16 pure `history.ts`; per-track gain reuses the Web Audio `GainNode`.

**Storage**: **No schema change.** The EDL persists exactly as in Sprint 15/16 — a client-owned, validated, size-capped (`EditDocument`, 32 KB) opaque `jsonb` envelope in `editor.edits` (V10). The envelope evolves to **v3** (each `Track` gains optional `inputLevelDb`/`outputLevelDb`); the server never parses it, so the 32 KB cap and the `/api/editor/edits` contract are untouched. A realistic 8-track edit of a handful of segments each stays far under 32 KB. Segment selection, lasso rectangle, and all Sprint-16 transport/zoom/track-height state remain **runtime-only** and are never persisted (data-model §5).

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** pure modules first — `edlModel` v3 (`addTrack`; `removeTrack` re-index + never-zero; `nearestFreePosition` snapping; `moveSegmentSnapped`/`moveSegmentToTrack`; rigid-group `moveSelection`; `setTrackInputLevel`/`setTrackOutputLevel` clamp to [−60,+6]; `dbToGain`; v2→v3 upgrade; round-trip) and `selection` (lasso rect ∩ segment across tracks; select-all; add/toggle/clear set algebra). Then component tests (RTL, Web-Audio engine mocked): add/delete track + multitrack playback mix + undo; single/multi select with selected color + clear; move within/across track (snap) + rigid group move; lasso across lanes; keyboard shortcuts (add/delete/select-all/clear/nudge fine+coarse) + flag-off/focus-guard; per-track output level → playback gain, input level stored, save/reopen preserves both, undo restores. **Back end:** unchanged — no new tests; existing suites (incl. `EditorEndpointTests`, architecture test) stay green (zero regression).

**Target Platform**: Evergreen browsers (Web Audio API + Web Worker + Canvas/DOM). Unchanged.

**Project Type**: Web application monorepo — this sprint touches **`apps/web/` only** (plus `docs/architecture/` and this feature's specs). No `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change.

**Performance Goals**: SC-010 / FR-024 — a multitrack edit with **≥8 populated tracks** (clarification) stays responsive on selection, lasso, move, scroll, zoom, and playback at the sample-media tier with no perceptible UI freeze. The quantitative latency threshold is set by the Principle-V spike (research §7) using ≥8 tracks as the load target. Mitigations: pure model ops are O(segments); lasso hit-testing is O(segments) over rectangle geometry; per-track playback adds one `GainNode` per lane over the already-scheduled sources.

**Constraints**: Non-destructive (Principle IV) — track add/delete, moves, and level changes only change EDL state; nothing rewrites source bytes (FR-010/FR-017/FR-018). New EDL-mutating ops are undoable to exact prior state via Sprint-16 history (FR-018); selection/lasso are runtime and never on the undo stack (FR-009/FR-012). Sample-accurate throughout — positions, moves, and nudges stay in sample frames; nudge fine ≈10 ms / coarse ≈1 s convert to frames via the project rate (FR-013). Overlap on move snaps to nearest legal position (FR-007/FR-008). Levels in dB, 0 = unity, clamped −60…+6 (FR-015/FR-016). Behind the `Editor` flag; faults contained (FR-019/FR-020). Visual fidelity to the approved mockup, theme-token-driven, DPR-crisp, dark+light (FR-023).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MPEG1L2) arranged across **≥8 tracks** for the multitrack/selection/lasso/level and perf checks; edits of a handful of segments per track; per-track output gain on playback; ≥10 concurrent users unaffected (client-side feature).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 add/delete track + mix; US2 select + move; US3 lasso; US4 keyboard; US5 per-track levels) end-to-end in the panel; quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Multitrack arrangement, selection, lasso, and level changes verified against the fixed sample set (PCM/BWF/MP2) arranged across ≥8 tracks; output-level audibility and save/reopen use the standard samples (SC-006) | PASS |
| III | Feature Flags & Zero Regression | Reuses the existing `Editor` flag; no editor surface leaks when off (FR-019); faults contained to the panel and never block browse/import/metadata/search or the shipped S15/S16 surfaces (FR-020); no back-end change ⇒ existing suites stay green by construction (SC-008) | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — multitrack + levels live in the EDL, media untouched (FR-010/FR-017/FR-018). The **undo/redo clause is binding (since Sprint 16)**: every new EDL-mutating op (add/delete track, move within/across track, set level) routes through Sprint-16 history for exact-prior-state restore (FR-018, SC-001/003/006); selection/lasso excluded from the stack (FR-009/FR-012). Auto-save/crash-recovery clause stays deferred to S24 (no in-progress-session-loss capability introduced) | PASS |
| V | Performance Budgets | SC-010 acceptance-tested with a **≥8-track** load target; the spike proves responsive selection/lasso/move/scroll/zoom/playback and **sets the latency threshold** before "done"; model/selection ops O(segments), one GainNode per lane | PASS |
| VI | Repository Architecture & API-First | **No HTTP/API change** — `/api/editor/edits` and `docs/api/*.openapi.yaml` unchanged (envelope stays opaque). The EDL **envelope v3** schema is documented in data-model + `contracts/edl-envelope-v3.md`. All code under `apps/`; no `src/`/`infrastructure/` change. *(Resolves the clarify-deferred persistence question: extend the client-owned envelope, no migration.)* | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for multitrack/selection + envelope v3; manual UI checklist before done; explicit "no OpenAPI/schema change" note recorded | PASS |
| VIII | Test-First | Pure modules (edlModel v3, selection) and component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: **No back-end code changes this sprint.** The persisted contract is unchanged: the `Edit` aggregate still holds an opaque, size-capped `EditDocument`; the server never parses tracks/segments, so adding client-side per-track `inputLevelDb`/`outputLevelDb` inside the envelope needs no Domain/Application/Infrastructure/SQL change and no new test. The architecture test and `EditorEndpointTests` remain green unchanged (zero regression). **No violation.**

**Front-end (constitution-frontend.md + §XV)**: The editor continues to **fill the existing `EditorPanel`**, extending the Sprint-15/16 timeline to render **multiple lanes** with a per-track header (label, input/output level faders, delete-track button), an add-track control, a selected-segment color, a lasso overlay, cross-track drag, and a keyboard-shortcut layer — all reusing shared editor blocks and design-system **theme tokens** (no ad-hoc hex), DPR-crisp, correct in dark (default) + light (FR-023). New logic lives in **pure, framework-free engine modules** (`features/editor/engine/`) unit-tested without a DOM; runtime segment-selection + lasso live in a small **Zustand** `selectionStore` separate from the edit+history store and the Sprint-16 `transportStore`. Keyboard-operable track/selection actions, accessible labels, en+vi i18n for all new labels. **No violations.**

**Result**: No violations pre-design. Deliberate design choices (rigid-group whole-group snapping; never-zero-track delete; per-track `GainNode` mixing) are recorded in Complexity Tracking, consistent with research §1–§3.

## Project Structure

### Documentation (this feature)

```text
specs/025-editor-tracks-selection/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (EDL envelope v3 + runtime selection state)
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── edl-envelope-v3.md             # Client-owned EDL envelope v3 schema + v2→v3 upgrade (no HTTP change)
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits. **All under `apps/web/`** — no `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change this sprint.

```text
apps/web/src/features/editor/
├── engine/edlModel.ts                # EDIT: EDL_VERSION 2→3; Track.inputLevelDb/outputLevelDb (optional);
│                                      #   LEVEL_MIN_DB=-60/LEVEL_MAX_DB=6/LEVEL_DEFAULT_DB=0, clampDb, dbToGain;
│                                      #   addTrack, removeTrack (re-index + never-zero), nearestFreePosition,
│                                      #   moveSegmentSnapped, moveSegmentToTrack, moveSelection (rigid group),
│                                      #   setTrackInputLevel/setTrackOutputLevel; parse upgrades v1/v2 → v3
├── engine/selection.ts               # NEW pure TS: SegmentRef {trackIndex, segmentId}; lasso rect ∩ segment
│                                      #   geometry across tracks; selectAll; add/toggle/clear/replace set algebra
├── engine/playbackSchedule.ts        # EDIT: ScheduleEntry gains trackIndex; trackOutputGains(edl) → per-track
│                                      #   linear gain from outputLevelDb (dbToGain); buildSchedule attaches it
├── engine/playbackEngine.ts          # EDIT: build one GainNode per track from trackOutputGains; route each
│                                      #   segment's source through its track gain before the destination
├── editorSchemas.ts                  # EDIT: trackSchema + optional inputLevelDb/outputLevelDb (dB range);
│                                      #   version union 1|2|3 (accept v1/v2 stored docs)
├── editorStore.ts                    # EDIT: wire history-committed actions — addTrack, removeTrack,
│                                      #   moveSegmentToTrack, moveSelection (rigid), setTrackInputLevel,
│                                      #   setTrackOutputLevel; switch drag/nudge to snapping move
├── transportStore.ts                 # EDIT: add runtime `activeTrackIndex` (focused lane) — target for
│                                      #   keyboard add/delete + non-drag "Open in editor" bring-in (FR-025);
│                                      #   set on lane/segment click; not persisted, not on the undo stack
├── selectionStore.ts                 # NEW Zustand: runtime segment selection (SegmentRef[]) + lasso rect;
│                                      #   selectOnly/toggle/selectAll/clear/setLasso/commitLasso; reset on New/load
├── useEditorShortcuts.ts             # NEW hook: keyboard map → store actions (add/delete track, select-all,
│                                      #   clear, nudge fine ≈10 ms / coarse ≈1 s); guarded by Editor flag + focus
├── EditTimeline.tsx                  # EDIT: render N lanes; host TrackHeader per lane, AddTrackControl,
│                                      #   LassoOverlay; wire lasso gesture + cross-track drag + selection
├── SegmentBlock.tsx                  # EDIT: selected color (theme token) when selected; click/modifier-click
│                                      #   selection; draggable within + across tracks (snapping)
├── TrackHeader.tsx                   # NEW: per-track lane header — label, input/output dB faders, delete button
├── AddTrackControl.tsx               # NEW: add-track affordance
└── LassoOverlay.tsx                  # NEW: DPR-crisp rubber-band rectangle overlay during a lasso drag

apps/web/src/i18n/locales/{en,vi}.json # EDIT: add track / delete track, selection (select all / clear),
                                       #   lasso, move/nudge, input level / output level (dB), shortcut hints

apps/web/tests/editor/
├── edlModelV3.test.ts                # NEW: addTrack; removeTrack re-index + never-zero; nearestFreePosition
│                                      #   snapping; moveSegmentToTrack; moveSelection rigid group; level clamp;
│                                      #   dbToGain; v2→v3 upgrade; serialize/parse round-trip
├── selection.test.ts                 # NEW: lasso rect ∩ segment across tracks; select-all; add/toggle/clear
├── tracks.test.tsx                   # NEW: add/delete track; multitrack playback mix; delete-with-segments undo
├── segmentSelection.test.tsx         # NEW: click/multi select + selected color + clear; move within/across (snap);
│                                      #   rigid group move
├── lasso.test.tsx                    # NEW: rubber-band across lanes selects intersected segments; empty clears
├── shortcuts.test.tsx                # NEW: add/delete/select-all/clear/nudge (fine+coarse); flag-off/focus guard
└── trackLevels.test.tsx              # NEW: output level → playback gain; input stored; save/reopen preserves; undo

docs/architecture/overview.md          # EDIT: editor multitrack + segment selection/lasso + envelope v3 note;
                                       #   explicit "no OpenAPI/schema change this sprint"
```

**Structure Decision**: One seam, on the front end — the same seam as Sprint 16. **Multitrack management, selection/lasso, moving, and per-track levels are all client-side**, isolated as **pure engine modules** (`edlModel` v3 ops, `selection` geometry) that unit-test without a DOM, plus edits to the existing Sprint-16 playback glue for per-track gain. Runtime **segment selection + lasso** live in a new **`selectionStore`** distinct from the edit+history (`editorStore`) and the transport/view (`transportStore`) stores, so selection churn never dirties the edit or touches the undo stack. Because nothing on the server interprets the EDL and `tracks` is already an array, adding tracks and the persisted per-track levels is a **client-only envelope v3** change — **no migration, no endpoint, no Domain/back-end code, no OpenAPI change** — which is why the whole sprint lands under `apps/web/`.

## Complexity Tracking

> Three deliberate design choices, each consistent with the clarified spec and the pure-engine mandate (research §2–§3).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Rigid-group move with whole-group snapping** (uniform time/track delta; the group snaps as a unit so no member overlaps a stationary segment). | Clarification chose rigid-group semantics — a multi-selection must preserve its relative spacing/track offsets when moved (predictable DAW behavior); snapping the group as a whole keeps the no-overlap invariant without silently deforming the arrangement. | Per-segment independent snapping changes relative spacing (rejected in clarification). Rejecting the whole move on any overlap is more predictable but blocks common group nudges against a neighbor. The group-delta clamp is a bounded, unit-testable computation over the selected set. |
| **`removeTrack` never leaves zero tracks** (re-indexes remaining lanes; if the last track is deleted, a fresh empty track seeds index 0). | The spec requires the editor never enters an invalid zero-track state that would block bring-in (edge case). Guaranteeing ≥1 track in the pure model makes the invariant testable and keeps the timeline/bring-in code free of null-track branches. | Allowing zero tracks pushes a "no lane to drop onto" special case into every consumer. Disabling delete of the last track is viable but the edge case also covers the empty edit; a single always-≥1-track guarantee covers both cleanly. |
| **Per-track playback via one `GainNode` per lane** (route each segment's source through its track's output gain from `outputLevelDb`). | The Sprint-16 engine already schedules per-segment sources; adding a per-track gain node is the native Web-Audio way to apply a track output level and mixes lanes for free at the destination. Input level does not touch playback (record is S19) so it is stored only. | Re-scaling decoded buffers per level would invalidate the cached buffers on every fader move and duplicate memory. A full mixer graph (per-segment pan/volume, sends) is S21+ scope; one gain node per lane is the minimal audible-now slice. |
