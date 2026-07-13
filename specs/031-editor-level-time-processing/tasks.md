---

description: "Task list for feature 031 — Editor Level & Time Processing (Fade / Gain / Normalize / Time-stretch / Pan-Volume)"
---

# Tasks: Editor Level & Time Processing — Fade, Gain, Normalize, Time-stretch & Pan/Volume

**Input**: Design documents from `specs/031-editor-level-time-processing/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (user stories), [research.md](research.md), [data-model.md](data-model.md), [contracts/edl-envelope-v6.md](contracts/edl-envelope-v6.md), [contracts/README.md](contracts/README.md), [quickstart.md](quickstart.md)

**Tests**: Included — the constitution mandates **Test-First / TDD (Principle VIII)**. Every pure module and component behavior is written **red before green**.

**Organization**: Tasks are grouped by user story (P1–P3) so each story is an independently testable increment. **This is a front-end-only sprint** — all code under `apps/web/`; no `src/`, `infrastructure/`, back-end `tests/`, `docs/api/`, or DB migration change (envelope v6 is client-owned and **opaque to the server** — contracts/README). The one genuinely new engine risk is **pitch-preserving time-stretch** (US5), isolated behind a Principle-V spike.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1–US5 (user-story phases only)
- Paths are repo-relative; `web/` = `apps/web/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the (unchanged) toolchain and fixtures. No new dependencies this sprint.

- [X] T001 Stay on the editor working branch `026-editor-segment-editing` (reused for the editor block, as in specs 027–030); no new branch or dependency this sprint
- [X] T002 Confirm the front-end test harness runs green as a baseline: `cd apps/web && pnpm test` (Sprint-15–20 editor suites pass before any change)
- [X] T003 Prepare the sample fixture plan (quickstart Prerequisites): standard PCM/BWF/MPEG-1 Layer II arranged across **≥8 lanes** (perf gate); a **quiet** segment (peak well below 0 dBFS, for normalize); a **stereo** and a **mono** source (for pan); a segment with a following neighbour (for the stretch overlap-refusal check)

**Checkpoint**: Baseline green; fixtures identified.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The **envelope v6 core** every story depends on — version bump, the five optional per-segment processing fields, the **timeline-vs-source length decoupling** (`segmentLength` redefinition + `sourceWindowLength`), the v1–v5→v6 upgrade, network-boundary schema — plus the **pure schedule + generic playback node-chain** (per-segment gain/fade/pan) that makes US1/US2/US4 audible. Nothing story-specific yet.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 [P] Write failing tests for envelope v6 core in `apps/web/tests/editor/edlModelV6.test.ts`: `EDL_VERSION === 6`; `parse` upgrades v1→…→v6, v5→v6 (new processing fields absent ⇒ defaults gain 0 / pan 0 / no fade / stretch 1; older defaults still applied); `serialize`/`parse` v6 round-trip is identical; unknown version rejected; `validateEdl` rejects `gainDb` outside −60…+24, `pan` outside −1…+1, negative fades, `fadeIn+fadeOut > timelineLength`, and `stretch` outside 0.5…2; **segment-gain conversion**: `segmentDbToGain(+24)` ≈ 15.85 (**NOT** capped at +6 like the track `dbToGain`), `segmentDbToGain(0) === 1`, `clampSegmentDb` clamps to −60…+24; **`segmentLength` decoupling**: `sourceWindowLength = sourceOut − sourceIn`; `segmentLength = round(sourceWindow × stretch)`; **identity** — with `stretch` absent/1.0 `segmentLength` equals `sourceOut − sourceIn` (regression guard for Sprints 15–20)
- [X] T005 Extend `apps/web/src/features/editor/engine/edlModel.ts`: bump `EDL_VERSION` 5→6; add optional `Segment.gainDb`/`pan`/`fadeInFrames`/`fadeOutFrames`/`stretch`; add **segment-scoped level** `SEGMENT_GAIN_MIN_DB = −60` / `SEGMENT_GAIN_MAX_DB = +24` + `clampSegmentDb(db)` + `segmentDbToGain(db)` (distinct from the track `clampDb`/`dbToGain`, which stay −60…+6 for `outputLevelDb`); add `sourceWindowLength(seg)`; **redefine `segmentLength(seg)` to the timeline length** `round(sourceWindowLength(seg) × (stretch ?? 1))`; add `upgradeV5ToV6` and chain it in `parse` (accept versions `1|2|3|4|5|6`); extend `validateEdl` with the new-field range checks (gain −60…+24, pan −1…+1, fades ≥0 & ≤ timelineLength & `in+out ≤ timelineLength`, stretch 0.5…2)
- [X] T006 Update `apps/web/src/features/editor/editorSchemas.ts`: `segmentSchema` gains optional `gainDb` (−60…24), `pan` (−1…1), `fadeInFrames` (int ≥0), `fadeOutFrames` (int ≥0), `stretch` (0.5…2); `edlDocumentSchema` version accepts `1|2|3|4|5|6`
- [X] T007 [P] Write failing tests for the v6 schedule in `apps/web/tests/editor/playbackScheduleV6.test.ts`: each `ScheduleEntry` carries `gainDb`, `pan`, `fadeInSeconds`, `fadeOutSeconds`, `stretch`; entry placement + duration use the **timeline** length (stretch-aware); when the playhead starts **inside a fade**, the remaining fade offset is clamped (no negative/oversized ramp); defaults (unity/center/no-fade/1.0) when fields absent
- [X] T008 Extend `apps/web/src/features/editor/engine/playbackSchedule.ts`: `ScheduleEntry` gains `gainDb`/`pan`/`fadeInSeconds`/`fadeOutSeconds`/`stretch`; `buildSchedule` emits them, derives durations from timeline length, and clamps fade offsets on a mid-fade start (`trackOutputGains` unchanged)
- [X] T009 Extend `apps/web/src/features/editor/engine/playbackEngine.ts`: insert a **generic per-segment chain** `AudioBufferSourceNode → GainNode(segment) → StereoPannerNode → laneGain → masterBus` — set the segment gain to **`segmentDbToGain(entry.gainDb)`** (the −60…+24 segment conversion — **NOT** `dbToGain`, which caps at +6), apply the **linear fade** ramps via `setValueAtTime`/`linearRampToValueAtTime` from `entry.fadeInSeconds`/`fadeOutSeconds`, set the panner to `entry.pan`; all fields default to a no-op so this is inert until stories write them (stretched-buffer pull is added in US5). The per-track gain → metered master bus is untouched (not unit-tested — covered by the perf spike + quickstart)

**Checkpoint**: v6 model + schema + schedule green; stored v1–v5 edits still load with defaults; the playback graph honors gain/fade/pan from entry fields. User stories can now begin.

---

## Phase 3: User Story 1 — Gain / level of a segment, selection, or track (Priority: P1) 🎯 MVP

**Goal**: Raise/lower a per-segment level in dB (e.g. +6 dB), on one segment, a multi-segment selection, a selection **range** (split at bounds), or a **track** (Sprint-17 output level) — non-destructive, undoable, audible, and reflected in the waveform.

**Independent Test**: +6 dB on a segment → plays ~2× louder + waveform taller; no source bytes changed; one undo restores; survives save/reopen; a selection changes together (locked skipped); a range splits and only that span changes; track gain scales the lane clamped −60…+6 (SC-001, FR-001–FR-003).

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T010 [US1] Add failing model tests in `apps/web/tests/editor/edlModelV6.test.ts` (shared file — not `[P]`): `setSegmentGain(edl, refs, db)` batch-sets `gainDb`, clamps −60…+24, **skips locked** members; `applyGainToRange(edl, trackIndex, id, rangeStart, rangeEnd, db, newId)` **splits at the range bounds** and sets `gainDb` on the middle span only (head/tail keep source+offsets and prior gain), no-op when locked; both survive `serialize`/`parse`
- [X] T011 [P] [US1] Write failing component test `apps/web/tests/editor/gainFlow.test.tsx`: +6 dB on a segment updates the schedule gain (mocked engine) and scales the rendered waveform; a multi-selection changes together as one undoable op with locked members skipped; a range-gain splits the segment; track gain routes through `setTrackOutputLevel` clamped −60…+6; **undo** restores; a **locked** segment refuses with feedback
- [X] T011a [P] [US1] Write failing shortcuts test `apps/web/tests/editor/shortcuts.test.tsx`: the gain-nudge shortcut fires the same store action as the pointer/field control and does **not** activate with the `Editor` flag off or focus outside the editor (FR-018)

### Implementation for User Story 1

- [X] T012 [US1] Implement `setSegmentGain` (batch, clamp via `clampSegmentDb` −60…+24, skip locked) and `applyGainToRange` (split-at-bounds via the split primitive, set gain on the middle span, locked no-op) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T013 [US1] Add `setSegmentGain`, `applyGainToRange`, and reuse `setTrackOutputLevel` store actions (each one `commit`) in `apps/web/src/features/editor/editorStore.ts`
- [X] T014 [US1] Update `apps/web/src/features/editor/SegmentBlock.tsx`: scale the drawn waveform peaks by `segmentDbToGain(gainDb)` (the −60…+24 conversion, not `dbToGain`; clamped to the lane's visual bounds), theme-token-driven, DPR-crisp, correct in dark+light
- [X] T015 [P] [US1] Add a gain/level control (dB nudge + type) and its wiring in `apps/web/src/features/editor/SelectionControls.tsx` / `SegmentActions.tsx` and the track gain in `apps/web/src/features/editor/TrackControls.tsx` — locked-aware, keyboard-operable, accessible labels
- [X] T016 [US1] Edit `apps/web/src/features/editor/useEditorShortcuts.ts`: add the gain-nudge shortcut → the `editorStore` gain action; `Editor`-flag + focus guarded; add its discoverable hint / accessible name (FR-018)
- [X] T017 [P] [US1] Add en+vi i18n keys for gain/level (dB, nudge, clamp feedback, locked refusal) + shortcut hint in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 fully functional — segment/selection/range/track gain, audible + visible, undoable. **MVP deliverable** ("+6 dB → amplitude").

---

## Phase 4: User Story 2 — Fade a segment (or track) in and out (Priority: P1)

**Goal**: A per-segment fade-in on the head and/or fade-out on the tail with an adjustable duration (linear), clamped to the segment and mutually clamped; a **track** fade sets fade-in on the earliest segment and fade-out on the latest.

**Independent Test**: Fade-out on a tail → ramps smoothly to silence + fade curve drawn; fade-in ramps up; a fade longer than the segment clamps; fade-in+out on a short segment meet at most at one point; track fade hits first/last segment; locked refuses; one undo; survives save/reopen (SC-002, FR-004–FR-006).

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T018 [US2] Add failing model tests in `apps/web/tests/editor/edlModelV6.test.ts` (shared file — not `[P]`): `setSegmentFade(edl, trackIndex, id, fadeInFrames?, fadeOutFrames?)` clamps each ≤ timeline length and `in+out ≤ timeline length` (meet at most at one point), no-op when locked; `setTrackFade(edl, trackIndex, fadeInFrames?, fadeOutFrames?)` writes fade-in on the **earliest** segment and fade-out on the **latest**; both survive `serialize`/`parse`
- [X] T019 [P] [US2] Write failing component test `apps/web/tests/editor/fadeFlow.test.tsx`: adding a fade-out sets `fadeOutSeconds` on the schedule (mocked engine) and renders a fade-curve overlay; the clamps hold on a short segment; a track fade lands on first/last segment; **undo** restores; a **locked** segment refuses with feedback

### Implementation for User Story 2

- [X] T020 [US2] Implement `setSegmentFade` (clamp ≤ len, mutual clamp, locked no-op) and `setTrackFade` (first/last segment via `setSegmentFade`) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T021 [US2] Add `setSegmentFade` and `setTrackFade` store actions (each one `commit`) in `apps/web/src/features/editor/editorStore.ts`
- [X] T022 [US2] Update `apps/web/src/features/editor/SegmentBlock.tsx` (shared file with T014 — sequential): draggable **fade handles** at head/tail + a **fade-curve overlay** sized from `fadeInFrames`/`fadeOutFrames`, theme tokens, DPR-crisp, dark+light
- [X] T023 [P] [US2] Add fade in/out actions to `apps/web/src/features/editor/SegmentActions.tsx` and a track Fade in/out action to `apps/web/src/features/editor/TrackControls.tsx` — locked-aware, keyboard-operable, accessible
- [X] T024 [P] [US2] Add en+vi i18n keys for fade in/out (segment + track), duration, clamp/locked feedback in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1 + US2 both work independently — gain + fades, audible and drawn.

---

## Phase 5: User Story 3 — Normalize a segment or selection to a peak target (Priority: P2)

**Goal**: Analyse a segment's (or selection's) sample **peak** and write the computed gain that lifts it to the 0 dBFS ceiling (clamped to +24 dB), expressed as `gainDb` — non-destructive, undoable.

**Independent Test**: Quiet segment → Normalize → peak reaches the ceiling via a computed gain; silent → no change; already-loud → ≤0 dB; selection normalizes each member (locked skipped); one undo; survives save/reopen (SC-003, FR-007–FR-008).

### Tests for User Story 3 ⚠️ (write first, must fail)

- [X] T025 [P] [US3] Write failing tests `apps/web/tests/editor/audioAnalysis.test.ts`: `peakDbOf(channels, inFrames, outFrames)` returns the window's max-abs sample in dBFS (full-scale ⇒ 0, half-scale ⇒ ~−6), and `−Infinity` for pure silence; stereo uses the per-frame channel peak
- [X] T026 [US3] Add failing model tests in `apps/web/tests/editor/edlModelV6.test.ts` (shared file — not `[P]`): `normalizeGain(peakDb, ceilingDb = 0, maxGainDb = +24)` = `clamp(ceiling − peak, −60, +24)`; **silent** (`peakDb = −Infinity`) ⇒ 0 (no-op); **already at/above ceiling** ⇒ ≤ 0; a peak so low it would need > +24 dB ⇒ clamps to +24
- [X] T027 [P] [US3] Write failing component test `apps/web/tests/editor/normalizeFlow.test.tsx`: Normalize a quiet segment writes `gainDb` bringing its peak to the ceiling (decoded samples mocked, via the same resolver `trimSilenceSelection` uses); a silent segment is unchanged with feedback; an already-loud segment barely changes; a selection normalizes each unlocked member as **one** undoable op; **undo** restores

### Implementation for User Story 3

- [X] T028 [P] [US3] Create pure `apps/web/src/features/editor/engine/audioAnalysis.ts`: `peakDbOf(channels, inFrames, outFrames) → number` (dBFS; `−Infinity` for silence)
- [X] T029 [US3] Implement `normalizeGain(peakDb, ceilingDb = 0, maxGainDb = +24)` in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T030 [US3] Add a `normalizeSelection` store action in `apps/web/src/features/editor/editorStore.ts`: for each selected **unlocked** segment obtain decoded samples via the existing resolver, `peakDbOf` its `[sourceIn, sourceOut)` window, compute `normalizeGain`, and write via `setSegmentGain` as **one** `commit`; feedback on all-silent
- [X] T031 [US3] Add a Normalize action to `apps/web/src/features/editor/SegmentActions.tsx` (shared file — sequential; locked-aware, feedback)
- [X] T032 [P] [US3] Add en+vi i18n keys for normalize + silent/already-loud feedback in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US3 independently functional — gain, fades, normalize.

---

## Phase 6: User Story 4 — Pan and set the volume of a segment (Priority: P2)

**Goal**: A per-segment stereo **pan** (equal-power, center default) plus **volume** (the same `gainDb` attribute as US1, surfaced inline) — non-destructive, undoable; a mono source is placed, not silenced. (The playback panner is already wired in Foundational T009.)

**Independent Test**: Pan hard-L → left channel only; center default; volume == gain; mono placed not silenced; locked refuses; one undo; survives save/reopen (SC-004, FR-009–FR-010).

### Tests for User Story 4 ⚠️ (write first, must fail)

- [X] T033 [US4] Add failing model tests in `apps/web/tests/editor/edlModelV6.test.ts` (shared file — not `[P]`): `setSegmentPan(edl, refs, pan)` batch-sets `pan`, clamps −1…+1, **skips locked**; survives `serialize`/`parse`; default (absent) reads as center
- [X] T034 [P] [US4] Write failing component test `apps/web/tests/editor/panVolumeFlow.test.tsx`: panning a segment sets `pan` on the schedule (mocked engine); the inline **volume** control routes through `setSegmentGain` (same attribute as US1); center is the default; **undo** restores; a **locked** segment refuses; a mono-source segment still receives a pan value (placement asserted at the schedule level)

### Implementation for User Story 4

- [X] T035 [US4] Implement `setSegmentPan` (batch, clamp −1…+1, skip locked) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T036 [US4] Add a `setSegmentPan` store action (one `commit`); volume reuses `setSegmentGain` in `apps/web/src/features/editor/editorStore.ts`
- [X] T037 [US4] Update `apps/web/src/features/editor/SegmentBlock.tsx` (shared file — sequential): inline **pan** (L↔R) and **volume** controls on the segment, theme tokens, keyboard-operable, accessible, dark+light
- [X] T038 [P] [US4] Add en+vi i18n keys for pan (L/C/R) + volume + locked feedback in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: US1–US4 independently functional — gain, fades, normalize, pan/volume.

---

## Phase 7: User Story 5 — Time-stretch a segment to a new length (Priority: P3)

**Goal**: Change a segment's **timeline length** (0.5×…2×) while **preserving pitch**, referencing the same source window — non-destructive, undoable; a stretch that would overlap the next segment is refused (no ripple); extreme ratios clamp; highest DSP risk (Principle V spike).

**Independent Test**: Stretch to 1.5× → 50% longer, pitch preserved, same source window; 0.75× shorter; overlap refused; extreme ratio clamps; locked refuses; one undo; survives save/reopen; playback never blocked while a stretch computes (SC-005, SC-012, FR-011–FR-013).

### Tests for User Story 5 ⚠️ (write first, must fail)

- [X] T039 [US5] Add failing model tests in `apps/web/tests/editor/edlModelV6.test.ts` (shared file — not `[P]`): `setSegmentStretch(edl, trackIndex, id, ratio)` clamps 0.5…2, sets `stretch`, **refuses (returns edl) if the new timeline length overlaps the next segment** (no ripple), no-op when locked; **split** of a stretched segment maps the cut through the ratio (`sourceCut = sourceIn + round(localTimeline / stretch)`), both halves keep `stretch`; **trim** re-derives timeline length; survives `serialize`/`parse`
- [X] T040 [P] [US5] Write failing tests `apps/web/tests/editor/timeStretch.test.ts`: `stretch(decoded, in, out, ratio)` output length ≈ `sourceWindow × ratio` within tolerance for 0.5×/0.75×/1.25×/1.5×/2×; **pitch preserved** — an autocorrelation/zero-crossing check on a sine fixture shows the fundamental unchanged; result is cached by `(sourceId,in,out,ratio)` (same key ⇒ same buffer, no recompute)
- [X] T041 [P] [US5] Write failing component test `apps/web/tests/editor/timeStretchFlow.test.tsx`: stretching a segment changes its **timeline width** (stretch-aware) and schedule duration (mocked engine); an overlap-causing stretch is **refused** with feedback; an extreme ratio **clamps** to 0.5…2 with feedback; a **locked** segment refuses; **undo** restores; **save/reopen** preserves `stretch`; a pending indicator shows while a stretch computes and playback is not blocked

### Implementation for User Story 5

- [X] T042 [P] [US5] Create `apps/web/src/features/editor/engine/timeStretch.ts`: offline pitch-preserving `stretch(decoded, sourceInFrames, sourceOutFrames, ratio) → channels`, **WSOLA** over the decoded Float32 channels (research §1), memoized by `(sourceFileId, in, out, ratio)`; injectable for tests
- [X] T043 [US5] Implement `setSegmentStretch` (clamp 0.5…2, overlap-refusal, locked no-op) and make `splitSegment`/`applyTrimSilence` **stretch-aware** (map cut through the ratio; re-derive timeline length) in `apps/web/src/features/editor/engine/edlModel.ts`
- [X] T044 [US5] Add a `setSegmentStretch` store action (one `commit`) in `apps/web/src/features/editor/editorStore.ts`; extend `apps/web/src/features/editor/engine/playbackEngine.ts` to pull the pre-stretched buffer from `engine/timeStretch` when `entry.stretch ≠ 1` (with a runtime "computing" flag), leaving `stretch = 1` on the original decode path
- [X] T045 [US5] Update `apps/web/src/features/editor/SegmentBlock.tsx` (shared file — sequential): a **time-stretch edge handle** + a **pending indicator**; confirm the segment **width comes from the timeline length** (stretch-aware), and that `apps/web/src/features/editor/EditTimeline.tsx` / `EditorTimeline.tsx` place/overlap by timeline length
- [X] T046 [P] [US5] Add en+vi i18n keys for time-stretch/length, ratio, overlap-refusal, clamp, computing/pending, locked feedback in `apps/web/src/i18n/locales/en.json` and `vi.json`
- [X] T046a [P] [US5] Write failing tests `apps/web/tests/editor/renderEditV6.test.ts` (FR-011 export consistency): rendering an edit whose segments carry `gainDb`/`pan`/`fadeInFrames`/`fadeOutFrames`/`stretch` produces a master where the amplitude reflects **`segmentDbToGain`** (a +24 dB segment is NOT capped at +6), pan places the segment, fades ramp, and a **stretched** segment occupies its **timeline** length (not the source-window length); the 2 GiB cap + channel-layout logic still hold; a plain (all-default) edit renders **byte-identical** to the pre-v6 renderer (regression guard)
- [X] T046b [US5] Extend `apps/web/src/features/editor/engine/renderEdit.ts` to **mirror the playback graph for v6** (it does not call `playbackEngine`, so v6 processing must be applied here too or exported masters silently drop it): per-segment `GainNode(segmentDbToGain(entry.gainDb))` + `StereoPannerNode(entry.pan)` + linear fade ramps in the `OfflineAudioContext`, and render the **pre-stretched buffer** (via `engine/timeStretch`) using the **timeline** duration when `entry.stretch ≠ 1`; leave the 2 GiB cap, channel layout, and phase-fix baking unchanged (FR-011)
- [ ] T047 [US5] **Principle-V spike** (extend the Sprint-19/20 latency harness `specs/027-editor-recording/`): set the quantitative time-stretch **quality bar** across 0.5×/0.75×/1.25×/1.5×/2× on a voice fixture and prove the offline compute runs **off the render path** (cached; pending indicator, never a transport stall) on the ≥8-track load target — recorded before US5 is accepted (SC-012)

**Checkpoint**: All five user stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Round-trip, documentation, performance, visual fidelity, and zero-regression verification (constitution DoD).

- [X] T048 [P] Write `apps/web/tests/editor/envelopeV6RoundTrip.test.ts`: an edit using gain/fade/pan/stretch saves as **v6** and reloads with every value restored; a stored **v1–v5** edit reopens with defaults (unity/center/no-fade/1.0) and becomes v6 on next save; no data loss
- [X] T049 [P] Update `docs/architecture/overview.md`: the processing pipeline (per-segment gain/fade/pan nodes; offline cached pitch-preserving time-stretch; **timeline-vs-source length decoupling**; gain = volume = normalize target) + **envelope v6**; explicit "no OpenAPI/schema change, no migration — envelope opaque to the server" (Principle VII)
- [ ] T050 Confirm performance at **≥8 populated tracks** (gain/fade/pan/normalize cause no perceptible glitch or dropout; model ops O(segments); peak scan O(frames/segment)) within the SC-012 budget (Principle V) — with the time-stretch gate from T047
- [ ] T051 Visual review vs `docs/mockup/edit-page.html` — boosted-amplitude waveform, fade curves, pan/volume controls, stretched width + pending indicator: theme-token-driven, DPR-crisp, correct in **dark and light** (SC-011)
- [~] T052 Verify flag-off + fault-containment + zero-regression (SC-010): with `Editor` off no gain/fade/normalize/pan/stretch surface is reachable and prior-sprint editor stays as-is; a forced processing error stays caught by the existing `EditorErrorBoundary` (panel-scoped); run `cd apps/web && pnpm test` (all green, incl. the `segmentLength` identity regression) — back end unchanged, so `dotnet test` is green by construction
- [ ] T053 Generate the manual UI test checklist via `/speckit-checklist` and run `quickstart.md` validation for US1–US5 over the standard sample media (quiet segment for normalize; stereo + mono for pan; neighbour for stretch overlap)

> **Implementation status (Sprint 21).** All engine, store, schema, i18n, and UI code for US1–US5 is
> implemented and **all automated tests are green** — full front-end suite **161 files / 852 tests**
> (baseline 150/753), including envelope v6 + `segmentLength`-identity regression, gain/fade/
> normalize/pan/stretch flows, WSOLA length+pitch checks, the export-consistency suite
> (`renderEditV6`, incl. the plain-edit pre-v6-graph guard), the v6 round-trip (which caught and fixed
> a real bug: the Zod version union initially rejected stored v5 documents), extended shortcuts, and
> zero regression across the S15–S20 editor suites. Typecheck clean; ESLint adds **zero** new issues
> (7 pre-existing errors on the branch remain untouched). Remaining items are **manual/human
> verification by design**: **T047** (the Principle-V time-stretch quality bar on the ≥8-track load
> target — the automated pitch/length/cache tests cover the mechanics; the quantitative
> artifact-control judgement needs the harness run and its number recorded in research §1), **T050**
> (perf confirmation at ≥8 tracks), **T051** (dark/light visual review vs the mockup), **T053**
> (manual UI checklist run), and the `dotnet test` half of **T052** (back end unchanged — green by
> construction; front-end flag-off + fault-containment suites are green). One integration note: the
> new `engine/sampleCache.ts` also closes Sprint 18's open follow-up — trim-silence, normalize, and
> the stretch pre-compute now share a live decoded-samples provider wired in `EditTimeline`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories** (envelope v6 + length decoupling + schedule/engine node-chain).
- **User Stories (Phase 3–7)**: all depend on Foundational. In priority order P1→P3; each is an independently testable increment.
- **Polish (Phase 8)**: depends on the desired user stories being complete.

### User Story Dependencies

- **US1 Gain (P1)**: after Foundational. No dependency on other stories. Delivers the MVP ("+6 dB → amplitude").
- **US2 Fade (P1)**: after Foundational. Independent of US1 (own `edlModel` ops + fade overlay); the engine fade ramps are already wired in T009. Testable alone.
- **US3 Normalize (P2)**: after Foundational. Writes `gainDb` via `setSegmentGain` — reuses US1's setter but is testable alone (its own peak scan + store action); if US1 ships first, `setSegmentGain` already exists, else T012 is a shared prerequisite.
- **US4 Pan/Volume (P2)**: after Foundational (panner wired in T009). Volume reuses `setSegmentGain` (US1/T012). Testable alone.
- **US5 Time-stretch (P3)**: after Foundational. The highest-risk story; independent DSP module + `setSegmentStretch` + the engine buffer pull. Also carries the **export-consistency** work (T046a/T046b — `renderEdit.ts` mirrors the v6 graph for gain/pan/fade/stretch, FR-011) because the stretched-buffer path is the trickiest attribute to render; gain/pan/fade land there too since all attributes exist by this phase. Carries the Principle-V spike.

### Within Each User Story

- Tests written and failing **before** implementation (Principle VIII).
- Pure engine ops (`edlModel`, `audioAnalysis`, `timeStretch`) before store wiring; store before components; components before i18n polish.

### Parallel Opportunities

- Setup: T003 alongside T001/T002.
- Foundational: T004/T007 (tests, different files) before T005/T008; T005→T006 (edlModel then schema); T008→T009 (schedule then engine).
- Within a story, `[P]` tasks touch different files (e.g. US1 T011/T011a/T015/T017; US3 T025/T027/T028/T032; US5 T040/T041/T042/T046).
- Cross-story: after Foundational, **US2/US5 can proceed in parallel with US1** by a second developer; US3 and US4 both lean on US1's `setSegmentGain` (T012), so sequence them after US1's model task (or land T012 in Foundational if fully parallel staffing is needed).
- **Shared files are NOT `[P]` across tasks** — order these sequentially: `edlModel.ts` (T005/T012/T020/T029/T035/T043), `edlModelV6.test.ts` (T004/T010/T018/T026/T033/T039 — append), `editorStore.ts` (T013/T021/T030/T036/T044), `playbackEngine.ts` (T009/T044), `SegmentBlock.tsx` (T014/T022/T037/T045), `SegmentActions.tsx` (T015/T023/T031), `SelectionControls.tsx`/`TrackControls.tsx` (T015/T023), `useEditorShortcuts.ts` (T016), `shortcuts.test.tsx` (T011a), and the i18n files (T017/T024/T032/T038/T046).

---

## Parallel Example: User Story 1

```bash
# Tests first (different files) — write red:
Task: "T010 model tests (setSegmentGain / applyGainToRange) in apps/web/tests/editor/edlModelV6.test.ts"
Task: "T011 component test in apps/web/tests/editor/gainFlow.test.tsx"
Task: "T011a shortcuts test in apps/web/tests/editor/shortcuts.test.tsx"

# Then independent controls + i18n in parallel (after T012/T013 land the model + store):
Task: "T015 gain control in SelectionControls.tsx / SegmentActions.tsx / TrackControls.tsx"
Task: "T017 gain/level i18n (en.json + vi.json)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → Phase 2 Foundational (envelope v6 + length decoupling + schedule/engine chain) → Phase 3 US1.
2. **STOP and VALIDATE**: +6 dB → louder + taller waveform, selection/range/track, undo, save/reopen — over the sample media.
3. Demo the MVP.

### Incremental Delivery

1. Setup + Foundational → v6 model + audible graph ready.
2. US1 (gain) → test → demo (MVP).
3. US2 (fade) → US3 (normalize) → US4 (pan/volume) → US5 (time-stretch + spike), each tested independently.
4. Polish: envelope round-trip, perf gate, visual review, zero-regression, docs, manual checklist.

### Parallel Team Strategy

After Foundational: one developer takes US1→US3→US4 (shared `setSegmentGain`/store/segment files), another takes **US2** (fade) and then **US5** (time-stretch DSP + spike — its own module) in parallel; converge in Polish.

---

## Notes

- `[P]` = different files, no dependency on incomplete tasks.
- Every EDL-mutating store action routes through `commit()` → Sprint-16 `history.ts` (undoable; Principle IV). Decoded-samples for normalize and the stretched-buffer cache are runtime-only — neither is persisted or on the undo stack.
- **Gain is the single source of truth**: US1 gain, US4 volume, and US3 normalize all read/write `gainDb` (`setSegmentGain`) — one attribute, three UIs.
- **Segment gain uses `segmentDbToGain`/`clampSegmentDb` (−60…+24), NOT the track `dbToGain`/`clampDb` (+6)** — everywhere segment gain → linear (playback T009, waveform T014, export T046b). Reusing `dbToGain` would silently cap +24 dB and normalize at +6.
- **Export mirrors playback (FR-011)**: `renderEdit.ts` (spec 029) applies v6 gain/pan/fade/stretch in its own `OfflineAudioContext` graph (T046b) — both graphs consume the same pure `buildSchedule`, so they stay in lock-step; a plain edit stays byte-identical.
- **The one invasive change** is decoupling `segmentLength` (timeline) from source-window length; the identity test (T004) + `Editor` flag protect Sprints 15–20 (zero regression, Principle III).
- **Time-stretch is the sole Principle-V risk** — isolated in `engine/timeStretch.ts`, offline + cached, gated by the T047 spike before US5 is accepted.
- Front-end-only: no `src/`, `infrastructure/`, back-end `tests/`, `docs/api/`, or migration change (envelope opaque to the server). Verify tests fail before implementing; commit after each task or logical group.
