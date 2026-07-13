# Implementation Plan: Editor Level & Time Processing — Fade, Gain, Normalize, Time-stretch & Pan/Volume

**Branch**: `026-editor-segment-editing` (spec directory `031-editor-level-time-processing`) | **Date**: 2026-07-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/031-editor-level-time-processing/spec.md`

## Summary

Give the editor its first **level & time processing**, all as **non-destructive EDL/segment state** (Principle IV, which names "fade, gain, effects"). Across five prioritized stories: **(US1 / P1) gain** — set a per-segment level in dB (e.g. +6 dB), on one segment, a multi-segment selection, or a track (the Sprint-17 per-track output level); a gain over a **selection range** splits the segment at the range bounds so it lands on exactly that span; **(US2 / P1) fade in/out** — a per-segment fade-in on the head and/or fade-out on the tail with an adjustable duration, clamped to the segment and mutually clamped; a **track** fade sets a fade-in on the track's earliest segment and a fade-out on its latest; linear this sprint; **(US3 / P2) normalize** — analyse a segment's (or selection's) peak and write the computed gain that lifts it to the 0 dBFS ceiling, clamped to the +24 dB segment-gain max; **(US4 / P2) pan & volume** — a per-segment stereo pan (equal-power, center default) plus volume (the same level attribute as US1, surfaced inline); **(US5 / P3) time-stretch** — change a segment's **timeline length** (0.5×…2×) while **preserving pitch**, referencing the same source window; an overlap-causing stretch is refused (no ripple). Locked segments refuse every op; each user gesture is one undo step; everything saves/reopens.

Technical approach — **front-end only; zero endpoints, zero migrations.** The EDL envelope is a **client-owned opaque `jsonb` the server never parses** (contract edl-envelope-v5 §1), so five new **optional per-segment fields** — `gainDb`, `pan`, `fadeInFrames`, `fadeOutFrames`, `stretch` — bump the envelope to **v6** with only a Zod + `edlModel` upgrade path and a new contract doc (no HTTP/DB change; same class of change as v3→v4→v5). The correctness burden lives in the **pure `edlModel`**: new setter functions (`setSegmentGain`, `setSegmentPan`, `setSegmentFade`, `setSegmentStretch`, batch variants, all locked-guarded) plus the one genuinely invasive change — **decoupling a segment's timeline length from its source-window length** so time-stretch can change duration without moving the source in/out. Today `segmentLength = sourceOut − sourceIn` conflates the two; v6 makes `segmentLength` the **timeline** length (`round((sourceOut − sourceIn) × stretch)`) with a new `sourceWindowLength` helper, and every call site (overlap, split, trim, move, schedule, punch, waveform-map) is audited — with `stretch` absent/1.0 the arithmetic is byte-identical, so all Sprints 15–20 behavior is unchanged. Playback extends the **pure `playbackSchedule`** (each `ScheduleEntry` gains `gainDb`/`pan`/fade offsets/`stretch`) and the **glue `playbackEngine`** inserts a per-segment `GainNode` (level) + `StereoPannerNode` (equal-power) + scheduled `linearRampToValueAtTime` fade automation between each `AudioBufferSourceNode` and its lane gain, so the existing per-track gain → metered master bus is untouched. **Normalize** reuses the decoded-samples resolver pattern from `trimSilence` (a pure `peakDbOf(channels, in, out)` scan → gain). **Time-stretch is the sole Principle V risk**: pitch-preserving DSP produces an **offline, cached stretched buffer** keyed by `(sourceId,in,out,stretch)`; a spike (research §1) sets the DSP approach and proves 0.5×…2× stays artifact-controlled on the load target before the story is done. Behind the `Editor` flag; faults contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web` — this feature is **entirely front-end**. Back end C# / .NET 10 untouched (no new endpoints, handlers, or migrations); only `docs/architecture` updates. Unchanged stack from features 002–030.

**Primary Dependencies**: Existing only — **no new runtime dependency** (a pitch-preserving stretch is implemented in-repo as a pure module; a vetted MIT/BSD library is a fallback recorded in research §1 only if the spike requires it). Web Audio API (`AudioContext`, `AudioBufferSourceNode`, `GainNode`, **`StereoPannerNode`**, `AudioParam.linearRampToValueAtTime`), the pure `playbackSchedule`/`edlModel`, the pure `waveform.computePeaks`, the decoded-samples resolver used by `trimSilenceSelection`, Zustand (`editorStore`/`selectionStore`/`transportStore`), TanStack Query (edit save/load), Zod, react-i18next, shadcn/ui, lucide-react.

**Storage**: **None new.** The EDL envelope goes **v5 → v6** by adding five optional per-segment fields (`gainDb`, `pan`, `fadeInFrames`, `fadeOutFrames`, `stretch`); absent ⇒ defaults (unity / center / no fade / 1.0). It remains the client-owned, Zod-validated, 32 KB-capped opaque `jsonb` persisted verbatim in `editor.edits` — **the server never parses it**, so **no HTTP or schema change and no migration** (identical change class to v3/v4/v5). `editor.edits`, all catalog tables, and every server contract are untouched.

**Testing**: Test-first (Principle VIII), all Vitest/RTL under `apps/web/tests/editor/`. **Pure modules first**: `edlModel` v6 — `setSegmentGain`/`setSegmentPan`/`setSegmentFade`/`setSegmentStretch` (+ batch, + locked-guard + clamp: gain −60…+24, track −60…+6, fade ≤ len and mutually clamped, stretch 0.5–2, pan −1…+1); **`segmentLength` decoupling** (timeline length = `round(sourceWindow × stretch)`; `sourceWindowLength`; identity when stretch=1 — a regression test over the existing edlModel suites); split/trim/move/overlap of a **stretched** segment; `applyGainToRange` split-at-bounds; envelope **v5→v6 upgrade** + parse/serialize identity; `peakDbOf` + `normalizeGain` (silent ⇒ no gain; already-loud ⇒ ≤0; quiet-beyond-+24 ⇒ +24 clamp); `playbackSchedule` entries carry gain/pan/fade/stretch and fade offsets clamp when the playhead starts mid-fade. **Glue/DSP**: the time-stretch module against known-length inputs (output length within tolerance; pitch preserved by autocorrelation check on a sine fixture); `playbackEngine` node wiring is covered by the perf spike + quickstart (not unit-tested — needs a device). **Component/flow**: `gainFlow` (+6 dB → schedule gain + waveform scaled; selection; range-split; track; locked refusal), `fadeFlow` (fade-out ramp; clamps; track fade = first/last segment; locked), `normalizeFlow` (peak→ceiling; silent; already-loud; selection), `panVolume` (pan L/R schedule; mono placement; volume==gain; locked), `timeStretch` (length change; overlap refusal; ratio clamp; locked; save/reopen), envelope round-trip (v6 saves, v1–v5 reopen with defaults), shortcuts (flag/focus guards), i18n label guard. Back-end suites unchanged and stay green (zero regression).

**Target Platform**: Evergreen browsers (Web Audio, `StereoPannerNode` — universally supported), same as 024–030. No back-end target change.

**Project Type**: Web application monorepo — this feature touches **`apps/web/` only** (editor engine + stores + UI + tests) plus **`docs/architecture/`**. `docs/api/` unchanged (no contract delta — see contracts/README).

**Performance Goals**: SC-012 / Principle V — **gain/fade/pan/normalize** are cheap graph/param changes and MUST cause no perceptible glitch or dropout on the Sprint-17 ≥8-track load target (verified in the spike + quickstart). **Time-stretch is the gated risk**: the research §1 spike sets the DSP approach and the quantitative quality bar and proves **0.5×…2×** playback is artifact-controlled and does not stall the transport (offline stretch is computed off the render path and cached), on the load target, BEFORE US5 is done.

**Constraints**: Non-destructive only (Principle IV) — every op is EDL/segment state; original source bytes never mutated; each gesture is one undoable snapshot restoring exact prior state (FR-001–FR-014). Segment gain/volume/normalize clamp **−60…+24 dB**; track level keeps **−60…+6 dB** (FR-001/FR-007). Fades linear, clamped to segment length and mutually clamped; track fade = first/last segment (FR-004/FR-005). Normalize is sample-peak to 0 dBFS, never past the ceiling, silent ⇒ no-op (FR-007/FR-008). Pan equal-power, mono placed not silenced, static (FR-009). Time-stretch 0.5–2×, pitch-preserved, same source window, overlap ⇒ refused (no ripple) (FR-011/FR-012). Locked ⇒ refuse; locked member of a selection skipped (all stories). Behind the `Editor` flag; faults contained (FR-016/FR-017). en+vi i18n; keyboard-operable; theme-token-driven fade/gain/pan visuals (FR-018/FR-019/FR-020, front-end constitution §XV).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MP2) as timeline sources; ≥8-track Sprint-17 load target for the spike; processing attributes bounded (one gain/pan/fade/stretch per segment); the 32 KB edit-document cap is unaffected (five small numeric fields per segment stay far under it).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 gain "+6 dB → amplitude"; US2 "fade out end"; US3 "normalize peak"; US4 "pan L/R"; US5 "stretch length"); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Processing applied to timelines built from the fixed PCM/BWF/MP2 set; amplitude (gain/normalize), channel balance (pan), ramp shape (fade), length+pitch (stretch) verified against those sources; Vietnamese labels exercised | PASS |
| III | Feature Flags & Zero Regression | Whole surface behind the existing `Editor` flag (FR-016); **no server change**; the `segmentLength` decoupling is identity when `stretch=1`, guarded by a regression test over the existing edlModel suites; editor 15–20, browse/import/metadata/search, export suites stay green; faults contained (FR-017) | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — every op is EDL/segment state (a dB level, fade length, pan, stretch ratio); sources immutable; each gesture is **one** undo/redo step to exact prior state (FR-014); saveable/reopenable/continuable (v6 envelope); auto-save/crash-recovery stays deferred to S24 | PASS |
| V | Performance Budgets | **Gated.** SC-012 + research §1 spike: time-stretch DSP approach + quality bar for 0.5×…2× proven artifact-controlled on the ≥8-track target, off the render path (cached), BEFORE US5 is done; gain/fade/pan/normalize proven glitch-free in the same spike/quickstart | PASS (gate carried; spike scheduled) |
| VI | Repository Architecture & API-First | **No new/changed HTTP API** (envelope is opaque client `jsonb`) ⇒ no OpenAPI delta (contracts/README + edl-envelope-v6 record this); **no migration**; all code under `apps/`, docs under `docs/` | PASS |
| VII | Living Documentation | research/data-model/quickstart + `contracts/edl-envelope-v6.md` produced; `docs/architecture/overview.md` updated (processing pipeline: per-segment gain/pan/fade nodes; offline cached time-stretch; timeline-vs-source length model); manual UI checklist before done | PASS |
| VIII | Test-First | Pure `edlModel` v6 setters + `segmentLength` decoupling + `peakDbOf`/`normalizeGain` + `playbackSchedule` entries written red first; then the stretch DSP module; then flow/component tests — ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: **No back-end change.** The v6 envelope is stored verbatim as today (opaque `jsonb`, 32 KB cap enforced server-side unchanged); no endpoint, handler, DTO, or migration is touched. Nothing to check beyond zero-regression.

**Front-end (constitution-frontend.md + §XV)**: Processing controls are **inline, non-modal** editor surfaces: a **level/gain input** (dB, nudge + type) and **normalize** action in the selection/segment context (`SelectionControls`/`SegmentActions`); per-segment **fade handles** and **pan/volume** controls on the segment (`SegmentBlock`, theme tokens, keyboard-operable); a **time-stretch** edge handle/field; track gain reuses the shipped `TrackControls` level, track fade a small action. Engine work stays **pure vs glue**: `edlModel` setters + `peakDbOf`/`normalizeGain` + `segmentLength` decoupling + `playbackSchedule` entries are pure; the one new side-effecting concern is the per-segment node wiring in `playbackEngine` and the offline stretch (injectable for tests). Every mutation is one `editorStore.commit`; processing state lives in the EDL (undoable), not a runtime store. Shared shadcn/ui primitives, en+vi, screen-reader labeled. **No violations.**

**Result**: No violations pre-design. Deliberate choices (envelope v6 with five optional fields; `segmentLength` timeline/source decoupling; per-segment gain/pan/fade nodes; offline cached pitch-preserving stretch; gain-as-single-source-of-truth for volume + normalize) are recorded in Complexity Tracking, consistent with research §1–§7.

## Project Structure

### Documentation (this feature)

```text
specs/031-editor-level-time-processing/
├── plan.md              # This file
├── research.md          # Phase 0 output (time-stretch DSP spike, per-segment node graph, length decoupling,
│                         #   peak-normalize, fade automation, pan law, envelope v6)
├── data-model.md        # Phase 1 output (v6 per-segment fields; timeline-vs-source length; setters; no server change)
├── quickstart.md        # Phase 1 output (manual validation per story + performance gate)
├── contracts/
│   ├── README.md            # No API delta — envelope is opaque client jsonb (recorded per Principle VI)
│   └── edl-envelope-v6.md   # Client-owned envelope v6 (five new optional per-segment fields)
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify, clarified ×4)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/
├── engine/edlModel.ts                # EDIT: v6 — Segment gains gainDb?/pan?/fadeInFrames?/fadeOutFrames?/stretch?;
│                                      #   SEGMENT_GAIN_MIN/MAX_DB (−60…+24) + clampSegmentDb + segmentDbToGain
│                                      #   (DISTINCT from track clampDb/dbToGain which stay −60…+6);
│                                      #   segmentLength → TIMELINE length round(sourceWindow×stretch) + NEW
│                                      #   sourceWindowLength(); setSegmentGain/Pan/Fade/Stretch (+ batch, locked-
│                                      #   guarded, clamped); applyGainToRange (split-at-bounds); normalizeGain;
│                                      #   split/trim proportional under stretch; validate + upgradeV5ToV6; EDL_VERSION=6
├── engine/audioAnalysis.ts           # NEW pure: peakDbOf(channels, inFrames, outFrames) → dBFS; used by normalize
├── engine/timeStretch.ts             # NEW glue/DSP: pitch-preserving stretch(decoded, in, out, ratio) → buffer;
│                                      #   offline, cached by (sourceId,in,out,ratio); approach set by research §1 spike
├── engine/playbackSchedule.ts        # EDIT: ScheduleEntry gains gainDb, pan, fadeInSeconds, fadeOutSeconds,
│                                      #   stretch; duration uses timeline length; fade offsets clamp on mid-fade start
├── engine/playbackEngine.ts          # EDIT: per-entry GainNode (level via segmentDbToGain + fade ramps via
│                                      #   linearRampToValueAtTime) + StereoPannerNode (equal-power) between source
│                                      #   and lane gain; pulls the stretched buffer from engine/timeStretch when
│                                      #   entry.stretch ≠ 1
├── engine/renderEdit.ts              # EDIT (FR-011): export master mirrors the playback graph — per-segment
│                                      #   gain (segmentDbToGain) + pan + fade ramps in the OfflineAudioContext, and
│                                      #   the pre-stretched buffer at TIMELINE duration when stretch ≠ 1; 2 GiB cap
│                                      #   + channel layout unchanged
├── editorStore.ts                    # EDIT: setSegmentGain/Pan/Fade/Stretch, applyGainToRange, normalizeSelection
│                                      #   (async peak scan via decoded-samples resolver), track gain/fade — each one commit
├── SegmentBlock.tsx                  # EDIT: fade handles + fade-curve overlay; pan/volume inline controls;
│                                      #   waveform amplitude scaled by segmentDbToGain(gainDb); stretched width; theme tokens
├── SelectionControls.tsx / SegmentActions.tsx  # EDIT: gain nudge/field, Normalize, Fade in/out, Pan/Volume,
│                                      #   Time-stretch actions (locked-aware, en+vi, a11y)
├── TrackControls.tsx                 # EDIT: track gain reuses output-level; track Fade in/out action (first/last segment)
├── useEditorShortcuts.ts             # EDIT: gain nudge / fade / normalize shortcuts (flag+focus guarded)
└── EditTimeline.tsx / EditorTimeline.tsx  # EDIT: segment widths from TIMELINE length (stretch-aware); overlap use timeline len

apps/web/src/features/editor/editorSchemas.ts   # EDIT: segmentSchema += gainDb/pan/fadeInFrames/fadeOutFrames/stretch
                                                 #   (optional, ranged); version union accepts 1..6

apps/web/src/i18n/locales/{en,vi}.json           # EDIT: gain/level, fade in/out, normalize, pan L/C/R, volume,
                                                 #   time-stretch/length, clamp/refusal/lock feedback

apps/web/tests/editor/
├── edlModelV6.test.ts                # NEW: v6 setters + clamps + locked-guard; segmentLength decoupling + identity;
│                                      #   applyGainToRange split; normalizeGain; stretched split/trim/overlap; v5→v6 upgrade
├── audioAnalysis.test.ts             # NEW: peakDbOf (silence, full-scale, partial window)
├── timeStretch.test.ts               # NEW: output length within tolerance; pitch-preserved (autocorrelation on sine)
├── playbackScheduleV6.test.ts        # NEW: entries carry gain/pan/fade/stretch; mid-fade start clamp; timeline durations
├── gainFlow.test.tsx                 # NEW: US1 — +6 dB → schedule+waveform; selection; range-split; track; locked
├── fadeFlow.test.tsx                 # NEW: US2 — fade-out ramp; clamps; track fade first/last; locked
├── normalizeFlow.test.tsx           # NEW: US3 — peak→ceiling; silent; already-loud; selection; locked
├── panVolumeFlow.test.tsx            # NEW: US4 — pan L/R; mono placement; volume==gain; locked
├── timeStretchFlow.test.tsx          # NEW: US5 — length change; overlap refusal; ratio clamp; save/reopen; locked
├── renderEditV6.test.ts              # NEW: export master applies gain(segmentDbToGain)/pan/fade + stretched
│                                      #   buffer at timeline duration; within 2 GiB cap (FR-011)
└── envelopeV6RoundTrip.test.ts       # NEW: v6 saves; v1–v5 reopen with defaults; parse/serialize identity

docs/architecture/overview.md          # EDIT: processing pipeline (per-segment gain/pan/fade nodes; offline cached
                                       #   time-stretch; timeline-vs-source length decoupling; gain=volume=normalize target)
```

**Structure Decision**: The pure `edlModel` carries the correctness burden — five clamped, locked-guarded setters plus the one invasive change, **decoupling timeline length from source-window length** so `segmentLength` (used in 13 files) means *timeline* length and time-stretch can change duration without touching source in/out; with `stretch=1` the arithmetic is identical, so an explicit identity/regression test protects Sprints 15–20. Playback stays **pure schedule → thin glue**: `playbackSchedule` entries gain the processing fields and the glue `playbackEngine` inserts one `GainNode` (level + scheduled fade ramps) and one `StereoPannerNode` (equal-power) per segment, leaving the per-track gain → metered master bus intact. **Normalize** is a pure `peakDbOf` scan over decoded samples (reusing the `trimSilence` resolver) → a clamped gain, so it is fully non-destructive and undoable like any gain. **Time-stretch** is the only real risk and is isolated in `engine/timeStretch.ts` as an **offline, cached** pitch-preserving transform proven by the Principle-V spike — the MVP risk is concentrated exactly there, while gain/fade/normalize/pan are low-risk graph/param work.

## Complexity Tracking

> Five deliberate design choices, each consistent with the clarified spec and the existing engine (research §1–§7).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Envelope v6 adds five optional per-segment fields** (`gainDb`, `pan`, `fadeInFrames`, `fadeOutFrames`, `stretch`). | The spec's operations are, per Principle IV, EDL/segment state; the envelope is opaque client `jsonb` the server never parses, so this is a pure client bump (Zod + `edlModel` upgrade, like v3→v4→v5) with zero server delta. | Storing processing outside the EDL (a side table / runtime-only) — rejected: it would not save/reopen/undo as the constitution demands, and it fragments the single source of truth for an edit. |
| **Decouple `segmentLength` (timeline) from source-window length** via `stretch`; add `sourceWindowLength()`. | Time-stretch changes on-timeline duration while the source window is fixed — the two lengths, identical since Sprint 15, must diverge; making `segmentLength` the timeline length keeps overlap/schedule/render correct with one definition. | A separate `timelineLengthFrames` field independent of source in/out — rejected: two lengths that can disagree invite drift and validation holes; deriving timeline length as `sourceWindow × stretch` keeps one degree of freedom and stays exact at `stretch=1`. |
| **One `GainNode` + one `StereoPannerNode` per segment**, with fade as scheduled `AudioParam` ramps. | Per-segment level, pan, and fade are independent and compose; native nodes + param automation give sample-accurate ramps and equal-power pan for free, downstream of which the per-track gain → metered master bus is unchanged. | Pre-multiplying gain/fade into the decoded buffer — rejected: that is a *destructive* render (mutating samples), the opposite of Principle IV, and would defeat undo and re-editing. |
| **Offline, cached, pitch-preserving time-stretch** in `engine/timeStretch.ts`, gated by a spike. | Real-time pitch-preserving stretch on the render thread is the constitution's single biggest risk; computing the stretched buffer offline and caching it by `(sourceId,in,out,ratio)` moves the cost off playback and makes quality measurable before the story is accepted. | Live varispeed via `playbackRate` — rejected: it changes pitch (chipmunk), which is explicitly NOT time-stretch; a live phase-vocoder on the audio thread — rejected: unproven latency risk the spike would have to disprove anyway, so pre-compute + cache. |
| **Gain is the single source of truth for volume and normalize.** | US1 gain, US4 per-segment "volume", and US3 normalize all read/write one `gainDb`; one attribute, three UIs — no conflicting level notions, and normalize is undoable "for free" as a gain write. | A separate `volumeDb` or a stored normalize offset — rejected: two level fields that can disagree, and normalize would need its own undo/serialize path instead of riding the gain attribute. |
| **Segment gain uses a distinct −60…+24 dB clamp (`segmentDbToGain`), not the track `dbToGain` (+6).** | Reusing the Sprint-17 `dbToGain`/`clampDb` (capped at `LEVEL_MAX_DB = +6`) would silently cap a +24 dB or normalize-computed gain at +6 — normalize would appear broken on quiet clips. A segment-scoped conversion keeps the track trim unchanged. | Widening `LEVEL_MAX_DB` to +24 for everything — rejected: it would loosen the per-track mixer trim the Sprint-17 UI and tests assume; the two ranges are genuinely different. |
| **Export renderer mirrors the playback graph for v6 (per-segment gain/pan/fade + stretched buffer).** | `renderEdit.ts` replicates the graph independently (it doesn't call `playbackEngine`), so v6 processing must be applied there too or exported masters silently drop gain/fade/pan and mis-length stretched segments (FR-011). Both consume the same pure `buildSchedule`, so they stay in lock-step. | A shared "entry → node chain" helper used by both — attractive (DRY) but a larger refactor of two working modules; deferred, with tests covering both graphs this sprint. |
