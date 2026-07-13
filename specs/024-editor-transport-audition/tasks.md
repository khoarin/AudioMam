---
description: "Task list for feature 024 — Editor Transport & Audition"
---

# Tasks: Editor Transport & Audition

**Input**: Design documents from `specs/024-editor-transport-audition/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/edl-envelope-v2.md](contracts/edl-envelope-v2.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED — the constitution mandates Test-First (Principle VIII, NON-NEGOTIABLE). Every test task is written and seen to FAIL before its implementation task. Note: the Web-Audio *glue* (`playbackEngine.ts`) is not unit-tested (needs an audio device) — it is covered by the perf spike (T035) and the manual quickstart; everything testable is isolated into pure modules that are tested first.

**Organization**: Tasks are grouped by user story (US1 P1 → US2 P2 → US3 P3 → US4 P4 → US5 P5) so each is independently implementable and testable. **Front-end-only sprint** — all code under `apps/web/` (+ `docs/architecture/`); no `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change (data-model §5, plan). Playback (S16) builds on the Sprint-15 EDL model; tracks/selection of segments (S17), segment editing (S18), and recording (S19+) stay out of scope.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 / US5 (setup, foundational, polish carry no story label)
- Paths are repo-relative and exact.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: i18n and flag scaffolding so all five stories can begin.

- [X] T001 [P] Add `editor.*` i18n key stubs for the new surfaces (transport play/pause/stop/seek/speed, zoom in/out/fit-all, scrub, selection + play-around before/after/start/end, undo/redo, track focus/reset, phase detect/fix, and the "playback blocked — unresolved source" message) in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`
- [X] T002 Confirm the `Editor` feature flag is on in `src/AudioMam.Api/appsettings.json` (already `true`) and note the flag-off path used by the flag-off checks; confirm Vitest picks up new files under `apps/web/tests/editor/`; **provision the audition fixtures in the standard sample set — a phase-inverted stereo sample (out-of-phase L/R) and a long-duration sample — so T027 (manual phase check) and T035 (perf spike) have real inputs (Principle II).** Unit tests (T025) use synthetic buffers and need no fixture.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The shared runtime transport/view store that ALL stories read/write.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 Create the runtime transport/view Zustand store in `apps/web/src/features/editor/transportStore.ts` — state `{ status, playheadFrames, playStartFrames, rate (1|2), selection, pxPerSecond (default = EDITOR_PX_PER_SECOND), expandedTrackIndex }` with setters and derived selectors (`playheadSeconds`, `isPlaybackBlocked` from the editor store's `unresolvedSourceIds`); NONE of this is persisted (data-model §4). Consumed by US1–US5.

**Checkpoint**: The transport store exists; stories can wire their runtime state to it.

---

## Phase 3: User Story 1 — Play and seek the edit (Priority: P1) 🎯 MVP

**Goal**: Play/pause/stop the EDL as real audio with a synced playhead, click-to-seek, and 1×/2× speed; block playback on an unresolved source.

**Independent Test**: With the flag on and a multi-segment edit, Play → hear the arrangement, playhead advances in sync (PCM/BWF/MP2); Pause halts in place, Stop returns to the play-start point; click the ruler to seek; toggle 2×/1×; an unresolved-source edit blocks Play with a message.

### Tests for User Story 1 (write first, must FAIL)

- [X] T004 [P] [US1] FAILING unit tests for the pure schedule computer in `apps/web/tests/editor/playbackSchedule.test.ts` — `(Edl, startFrames, rate) → ScheduleEntry[]`; seek offset drops/trims segments before `startFrames`; gaps produce no entry (silence); `when`/`duration` scale by `1/rate`; edit-end clamp; an unresolved segment marks a hard-stop position (FR-001/FR-004/FR-005/FR-025)
- [X] T005 [P] [US1] FAILING component tests in `apps/web/tests/editor/transport.test.tsx` (Web-Audio engine mocked/injected) — Play/Pause/Stop drive `status` + playhead; Pause resumes in place; Stop returns playhead to `playStartFrames`; click-to-seek moves the playhead and sets the play-start point; 1×/2× toggle; an edit with `unresolvedSourceIds` disables Play and shows the localized message (SC-001/SC-002/SC-012)

### Implementation for User Story 1

- [X] T006 [US1] Implement the pure `apps/web/src/features/editor/engine/playbackSchedule.ts` (schedule entries, seek, gap→silence, rate scaling, edit-end clamp, unresolved hard-stop) to pass T004
- [X] T007 [US1] Implement the Web-Audio glue `apps/web/src/features/editor/engine/playbackEngine.ts` — decode + cache one `AudioBuffer` per source (reuse `engine/waveform.ts#decodeToChannels`), schedule `AudioBufferSourceNode`s from the schedule entries, drive the playhead clock via `AudioContext.currentTime` + `requestAnimationFrame`, and expose play/pause/stop/seek/setRate handles; `AudioContext`/decoder injectable for tests (research §1/§2)
- [X] T008 [US1] Wire `apps/web/src/features/editor/TransportBar.tsx` to the store + engine — make Play/Stop functional, **add a Pause control**, add a 1×/2× speed toggle, replace the inert `SkipBack`/`SkipForward` with seek-to-start/end; keep Record inert (S19). **Controls MUST be keyboard-operable (e.g. Space = play/pause) and screen-reader labeled; apply the same to the zoom (T014) and selection/play-around (T024) controls (FR-022).** (FR-003/FR-005/FR-022)
- [X] T009 [US1] Add `apps/web/src/features/editor/Playhead.tsx` (DPR-crisp playhead overlay positioned from `playheadFrames` × current `pxPerSecond`) and click-to-seek on `apps/web/src/features/editor/EditorRuler.tsx` / `EditTimeline.tsx` (FR-002/FR-004)
- [X] T010 [US1] Enforce the unresolved-source block — disable Play + surface the localized message when `isPlaybackBlocked`, and hard-stop at the unresolved position during playback (in `playbackEngine` + `TransportBar`) to pass T005 (FR-025)

**Checkpoint**: US1 is independently demoable — the edit plays with a synced playhead, seek, speed, and the unresolved-source guard. **This is the MVP.**

---

## Phase 4: User Story 2 — Zoom in for detail and scrub to audition (Priority: P2)

**Goal**: Zoom in/out/fit-all with anchor preservation; drag-to-audition scrub.

**Independent Test**: Zoom in/out/fit-all rescales the timeline consistently and preserves the anchored position; scrub follows the pointer audibly and leaves the edit unchanged.

### Tests for User Story 2 (write first, must FAIL)

- [X] T011 [P] [US2] FAILING unit tests for pure zoom math in `apps/web/tests/editor/zoom.test.ts` — `pxPerSecond` in/out steps; `fitAll(editSeconds, viewportWidth)`; anchor-preserving `scrollLeft` after rescale (FR-007/FR-008)
- [X] T012 [P] [US2] FAILING component tests in `apps/web/tests/editor/zoomScrub.test.tsx` — zoom rescales waveform/ruler/segments/playhead consistently and preserves the anchor; scrub pointer-drag follows the pointer (engine mocked) and does not mutate segments (SC-003/SC-004)

### Implementation for User Story 2

- [X] T013 [US2] Implement pure zoom helpers in `apps/web/src/features/editor/engine/zoom.ts` (step, `fitAll`, anchor `scrollLeft`) to pass T011
- [X] T014 [US2] Make horizontal scale come from `transportStore.pxPerSecond` — replace fixed-const usage in `apps/web/src/features/editor/SegmentBlock.tsx` (keep `EDITOR_PX_PER_SECOND` only as the default), `EditTimeline.tsx`, and `EditorRuler.tsx`; add `apps/web/src/features/editor/ZoomControls.tsx` (in/out/fit-all) with anchor preservation
- [X] T015 [US2] Implement audible scrub — grain playback at the pointer frame in `engine/playbackEngine.ts` + a pointer-drag gesture on `EditTimeline.tsx`/`EditorRuler.tsx` (reuses cached buffers; non-destructive) to pass T012 (FR-009)

**Checkpoint**: US1 + US2 both work — the edit is playable, navigable by zoom, and scrubbable.

---

## Phase 5: User Story 3 — Undo and redo edit operations (Priority: P3)

**Goal**: Unlimited-within-session undo/redo restoring exact prior EDL state; view/transport actions excluded. *(Makes Constitution Principle IV's undo/redo clause binding — FR-010, SC-005.)*

**Independent Test**: Do ≥5 edit ops, undo each to the exact prior arrangement, redo to the final state; New edit / load resets history; play/zoom/seek/select are not on the undo stack; sources unchanged throughout.

### Tests for User Story 3 (write first, must FAIL)

- [X] T016 [P] [US3] FAILING unit tests for the pure history in `apps/web/tests/editor/history.test.ts` — `push`/`undo`/`redo`; 5+ ops undo restores exact prior snapshot and redo returns the final; unlimited depth; `reset` clears; `push` clears `future` (FR-010/FR-011/FR-012)
- [X] T017 [P] [US3] FAILING component tests in `apps/web/tests/editor/undoRedo.test.tsx` — toolbar undo/redo across bring-in / move / remove / New edit; transport & view actions (play/seek/zoom/scrub/selection) are NOT undone (FR-013)

### Implementation for User Story 3

- [X] T018 [US3] Implement the pure snapshot history in `apps/web/src/features/editor/engine/history.ts` (`{ past, present, future }` over the immutable `Edl`) to pass T016
- [X] T019 [US3] Wire history into `apps/web/src/features/editor/editorStore.ts` — snapshot on each EDL-mutating action (add / move / remove; and the US5 phase toggle), add `undo()`/`redo()`, and `reset` on `newEdit`/`loadDocument` (FR-010/FR-011/FR-012)
- [X] T020 [US3] Add `apps/web/src/features/editor/UndoRedoControls.tsx` (buttons + keyboard shortcuts) reading/driving the store; ensure only EDL-mutating actions are on the stack to pass T017 (FR-013)

**Checkpoint**: US1–US3 work — playback, navigation, and reversible editing.

---

## Phase 6: User Story 4 — Audition a selection (Priority: P4)

**Goal**: A sample-accurate selection and the four play-around modes (≈2 s before/after, from start, to end), clamped to bounds, non-destructive.

**Independent Test**: Mark a selection on the ruler; each of the four play-around modes plays the correct range; near the edit's start/end it clamps; the edit is unchanged after.

### Tests for User Story 4 (write first, must FAIL)

- [X] T021 [P] [US4] FAILING unit tests for play-around ranges in `apps/web/tests/editor/playbackSchedule.test.ts` (extend) — before (≈2 s up to `in`), after (≈2 s from `out`), from-start, to-end; ±2 s default; clamp to edit bounds; zero-length selection degrades gracefully (FR-015/FR-016)
- [X] T022 [P] [US4] FAILING component tests in `apps/web/tests/editor/transport.test.tsx` (extend) — dragging on the ruler sets a sample-accurate selection; the four play-around actions invoke the correct ranges (engine mocked); edit unchanged (SC-006)

### Implementation for User Story 4

- [X] T023 [US4] Add the play-around range functions (before/after/start/end + clamp) to `apps/web/src/features/editor/engine/playbackSchedule.ts` to pass T021
- [X] T024 [US4] Add selection wiring to `transportStore` + `apps/web/src/features/editor/SelectionOverlay.tsx` — ruler drag sets sample-accurate in/out, render the region, and the four play-around action buttons invoke the engine to pass T022 (FR-014/FR-015)

**Checkpoint**: US1–US4 work — full audition including selection.

---

## Phase 7: User Story 5 — Focus a track and fix phase inversion (Priority: P5)

**Goal**: Expand the active track / shrink others / reset (view-only); detect stereo L/R phase inversion and apply a reversible, non-destructive polarity fix (envelope v2).

**Independent Test**: Expand the edited track → others shrink → reset restores default heights (no EDL change); a phase-inverted stereo sample is detected and marked; applying the fix auditions in phase, is reversible via undo, and leaves source bytes unchanged; an in-phase/mono source shows no marker.

### Tests for User Story 5 (write first, must FAIL)

- [X] T025 [P] [US5] FAILING unit tests for phase analysis in `apps/web/tests/editor/phaseAnalysis.test.ts` — normalized L/R correlation over synthetic stereo buffers: in-phase → not inverted; polarity-inverted → inverted; mono → no detection (FR-018)
- [X] T026 [P] [US5] FAILING unit tests for envelope v2 in `apps/web/tests/editor/edlModelV2.test.ts` — `setSegmentPolarity` transition; `parse` upgrades a v1 document to v2 (`polarityInverted` defaulted `false`, `version = 2`); `serialize`/`parse` round-trip for v2; Zod accepts v1 and v2 (data-model §1–§3, contracts/edl-envelope-v2.md)
- [X] T027 [P] [US5] FAILING component tests in `apps/web/tests/editor/trackFocusPhase.test.tsx` — expand active track → others shrink → reset; detect + mark a phase-inverted stereo source; apply the fix; undo the fix (SC-007/SC-008)

### Implementation for User Story 5

- [X] T028 [US5] Bump the EDL to v2 in `apps/web/src/features/editor/engine/edlModel.ts` (`EDL_VERSION = 2`, optional `Segment.polarityInverted`, `setSegmentPolarity` transition, `parse` upgrades v1→v2) and update the Zod schema in `apps/web/src/features/editor/editorSchemas.ts` (accept version `1|2`, `polarityInverted` optional). **Zero-regression guard (Principle III): keep the existing Sprint-15 `apps/web/tests/editor/edlModel.test.ts` green** — it uses `EDL_VERSION` symbolically and `version: 99` for the unknown case, so preserve `serialize(parse(x)) === x` *identity* for v2 by **only** defaulting `polarityInverted` when upgrading a v1 document (do not inject it into a v2 document that omits it). Touch that test only where v2 genuinely changes an assertion. Pass T026.
- [X] T029 [P] [US5] Implement the pure `apps/web/src/features/editor/engine/phaseAnalysis.ts` (stereo L/R correlation → inverted?) to pass T025
- [X] T030 [US5] Implement track focus — `expandedTrackIndex` wiring + `apps/web/src/features/editor/TrackFocusControls.tsx` (expand/reset), applying lane heights in `EditTimeline.tsx` (view-only, no EDL change) (FR-017)
- [X] T031 [US5] Implement the phase fix — `apps/web/src/features/editor/PhaseFixAction.tsx` (marker + apply → `setSegmentPolarity` via the store so it is undoable) and one-channel polarity invert for flagged segments in `engine/playbackEngine.ts` to pass T027 (FR-018/FR-019)

**Checkpoint**: All five stories are independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Finalize i18n, containment, visual fidelity, the performance gate, and docs across all stories.

- [X] T032 [P] Finalize en/vi translations for every new label/message in `apps/web/src/i18n/locales/{en,vi}.json`; confirm no hardcoded user-facing strings in the new components (FR-022)
- [X] T033 Verify fault containment and flag-off — transport/audition/undo/track-view faults stay inside `apps/web/src/features/editor/EditorErrorBoundary.tsx` and never block browse/import/metadata/search or the S15 bring-in/arrange/save-load; with the flag off no new surface is reachable; add/adjust the covering tests (FR-020/FR-021, SC-010)
- [ ] T034 Visual-fidelity pass vs `docs/mockup/edit-page.html` — playhead, selection, zoom, scrub cursor, expanded-track layout, and phase marker are theme-token-driven (no ad-hoc hex), DPR-crisp, and correct in dark (default) + light editor themes (FR-024/SC-011)
- [ ] T035 Performance spike (Constitution Principle V, gate before "done") — measure time-to-first-audio, playhead sync drift, scrub follow-lag, and zoom/fit-all responsiveness on the standard samples + the long-duration file across all three formats; **set and record the SC-009 latency threshold** in the PR / architecture note (SC-009)
- [X] T036 [P] Update `docs/architecture/overview.md` — editor transport/playback engine + EDL envelope v2; explicitly record "no OpenAPI/schema/back-end change this sprint" (Principle VII)
- [X] T037 Run [quickstart.md](quickstart.md) end-to-end, produce the manual UI test checklist (`/speckit-checklist`), and run `dotnet test` to confirm zero back-end regression

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately.
- **Foundational (Phase 2)**: Depends on Setup — `transportStore` (T003) BLOCKS all user stories.
- **User Stories (Phase 3–7)**: All depend on Foundational. In priority order P1 → P5; can also proceed in parallel by different developers once T003 lands (they touch mostly different files).
- **Polish (Phase 8)**: Depends on the desired user stories being complete (T035 needs playback = US1 at minimum; T034 needs the visual surfaces from US1–US5).

### User Story Dependencies

- **US1 (P1)**: Only depends on Foundational. The MVP — playback + playhead + seek + speed + unresolved guard.
- **US2 (P2)**: Depends on Foundational; touches the shared timeline scale — coordinate with US1's `Playhead` (both read `pxPerSecond`). Scrub (T015) extends `playbackEngine` (created in US1) — sequence T015 after T007 if the same person; otherwise independent enough.
- **US3 (P3)**: Depends on Foundational; wires into `editorStore` (independent of US1/US2 files).
- **US4 (P4)**: Extends `playbackSchedule.ts` (US1) and `playbackEngine` — sequence after US1; selection state is additive to `transportStore`.
- **US5 (P5)**: Bumps `edlModel`/`editorSchemas` (v2) and extends `playbackEngine` (channel invert) — sequence after US1 for the engine touch; `phaseAnalysis` and `TrackFocusControls` are independent.

### Within Each User Story

- Test tasks (T004/T005, T011/T012, T016/T017, T021/T022, T025–T027) are written and MUST FAIL before their implementation tasks.
- Pure modules before the glue/UI that consume them; store wiring before the controls that drive it.

### Parallel Opportunities

- Setup: T001 ∥ (T002).
- Across stories after T003: US1, US3, and the independent parts of US5 (T029) can proceed in parallel; US2/US4 share timeline/engine files with US1 so coordinate those.
- All `[P]` test tasks within a story run in parallel (different files).
- Polish: T032 ∥ T036 (different files); T033/T034/T035/T037 are validation-heavy and best done after the stories they cover.

---

## Parallel Example: User Story 1

```bash
# Write the failing tests together (different files):
Task: "T004 [US1] FAILING playbackSchedule.test.ts — schedule/seek/gap/rate/clamp/unresolved"
Task: "T005 [US1] FAILING transport.test.tsx — play/pause/stop/playhead/speed/blocked"

# Then implement in dependency order (pure module → glue → UI):
# T006 (playbackSchedule) → T007 (playbackEngine) → T008 (TransportBar) → T009 (Playhead/seek) → T010 (unresolved block)
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (Setup) + Phase 2 (Foundational — `transportStore`).
2. Complete Phase 3 (US1): pure schedule → Web-Audio engine → transport wiring (with Pause) → playhead/seek → unresolved guard.
3. **STOP and VALIDATE**: the edit plays with a synced playhead, seek, and 1×/2× — demo the MVP.

### Incremental Delivery

1. Setup + Foundational → transport store ready.
2. US1 → play/seek (MVP) → demo.
3. US2 → zoom/scrub → demo.
4. US3 → undo/redo (satisfies Principle IV undo clause) → demo.
5. US4 → play-around selection → demo.
6. US5 → track focus + phase fix → demo.
7. Polish → containment, visual review, **perf spike sets the SC-009 threshold**, docs, quickstart.

### Notes

- `[P]` tasks = different files, no dependency on an incomplete task.
- The only untestable-by-unit piece is `playbackEngine.ts` (Web Audio) — every decision it relies on (schedule, ranges, phase, history, zoom) is a pure module tested first; the engine is proven by the spike (T035) + manual quickstart.
- No back-end/migration/OpenAPI change — keep the change set inside `apps/web/` (+ `docs/architecture/`); `dotnet test` must stay green (T037).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
