# Spike Plan — Real-time Record/Playback Latency (T001, Principle V gate)

**Feature**: 027 Editor Recording · **Task**: T001 · **Type**: time-boxed spike (~0.5–1 day)
**Owner**: _tbd_ · **Status**: not started · **Blocks**: US2 overdub (T030–T032), and the FR-026 / SC-011
"done" criteria for the whole sprint.

> **Why this is a gate, not a task.** The constitution (Principle V) names in-browser real-time
> record/playback as the single biggest risk and the **go/no-go decision for the Web stream**, and
> requires the quantitative threshold to be **fixed by a spike before the feature is considered
> complete**. Everything else in Sprint 19 is built and green; this spike sets the number those
> results are judged against and produces the compensation offset overdub needs.

## Objective

Answer three questions with measured numbers, then record them in `research.md §1` and wire the
result into the code:

1. **What is the round-trip latency** (input path + output path) of the in-browser capture pipeline
   on the target environment(s)?
2. **What compensation offset** makes a recorded overdub align with the reference it was performed
   against, and does applying it bring residual alignment error within budget?
3. **Is capture glitch-free** (no dropped samples) under the Sprint-17 load (≥8 populated tracks
   playing during an overdub) — and does that require the AudioWorklet upgrade, or does the current
   `ScriptProcessorNode` first-cut hold?

The **exit** of the spike is a **go/no-go** on real-time record/playback plus a fixed
`RECORD_COMPENSATION` value (or a runtime formula) and a fixed `OVERDUB_SYNC_BUDGET_MS`.

## Background & the compensation model

- **Output path**: `AudioContext.outputLatency` (total, incl. hardware) and `AudioContext.baseLatency`
  (buffering only) are readable directly. The performer *hears* the reference at
  `scheduledTime + outputLatency`.
- **Input path**: not exposed by the platform. The mic sample that the worklet timestamps against
  `AudioContext.currentTime` actually occurred `inputLatency` earlier.
- **Net (the classic DAW record offset)**: a captured take is late on the timeline by the **full
  round-trip** ≈ `inputLatency + outputLatency`. To align an overdub with the reference the performer
  followed, **shift the placed segment earlier** by that round-trip. So:

  ```
  RECORD_COMPENSATION_FRAMES ≈ round(roundTripSeconds * sampleRate)
  placedPositionFrames = max(0, recordStartFrame - RECORD_COMPENSATION_FRAMES)
  ```

  This is the value the spike measures and T032 applies (currently a stub of 0).

## Method

### Setup

- **Browsers**: Chrome + Edge + Firefox (the evergreen targets); note any Safari intent separately.
- **Devices**: at least (a) a built-in mic/speakers laptop and (b) a USB audio interface, since input
  latency varies wildly by device.
- **Secure context**: run over `https`/`localhost` (getUserMedia requirement).
- **Loopback rig** (pick one, physical preferred for precision):
  - **Wired**: a cable from headphone-out to line-in (cleanest — removes acoustic/room variance).
  - **Acoustic**: speaker → mic in a quiet room (realistic for the actual overdub use case; noisier).

### Experiment E1 — read the exposed latency numbers (5 min)

In a throwaway page (or a dev-only debug panel), start an `AudioContext`, `getUserMedia`, and log:
`sampleRate`, `baseLatency`, `outputLatency`. Record per browser/device. These bound the expectation
and let us sanity-check E2.

### Experiment E2 — measure round-trip via impulse loopback (core)

1. Schedule a **short impulse/click** on the output at a known `AudioContext.currentTime` T_out.
2. Capture the input; in the capture callback, find the impulse's arrival sample and convert to a
   timestamp T_in (against the same `AudioContext.currentTime` clock).
3. `roundTrip = T_in − T_out`. Repeat ~20× and take the **median** (reject outliers).
4. Record `roundTrip` per browser/device. Derive `RECORD_COMPENSATION_FRAMES`.

*(Implementation note: a tiny standalone HTML+JS harness is fine — this is a spike, not shipped code.
Reuse `engine/recorder.ts`'s capture path if convenient, but a throwaway is acceptable.)*

### Experiment E3 — validate overdub alignment against a click track (the real test)

1. Load a **click/reference track** at a known tempo into the editor (or the harness).
2. Record an overdub tapping/clicking *in time* with the reference (via the loopback rig so the
   "performance" is deterministic — e.g. feed the same click back in slightly offset).
3. Place the take with **no** compensation, then **with** `RECORD_COMPENSATION_FRAMES`.
4. Measure residual alignment error = distance between reference beats and captured beats
   (cross-correlate, or eyeball on the sample-accurate timeline).
5. **Pass** if compensated residual error ≤ the budget set below.

### Experiment E4 — capture integrity under load (worklet decision)

1. Arrange **≥8 populated tracks** (Sprint-17 load target) and play them while recording an overdub.
2. Inspect the captured buffer for **dropped/duplicated samples** (gaps, discontinuities) and watch
   for main-thread jank.
3. If `ScriptProcessorNode` drops samples under load → **implement the AudioWorklet path** (inline
   worklet via a Blob-URL module, per research §1) and re-run. The `Recorder` interface is unchanged
   by the swap.

### Experiment E5 — variance & worst case

Repeat E2/E3 across the browser/device matrix; record the **spread**. The shipped compensation should
handle the common case; document the worst case and whether a per-session re-measure (E2 at record
start) is warranted.

## Thresholds to fix (fill in from results)

| Symbol | Meaning | Proposed default (confirm/adjust from data) |
|---|---|---|
| `RECORD_COMPENSATION_FRAMES` | Timeline shift applied to a placed take | `round(median roundTrip × sampleRate)` |
| `OVERDUB_SYNC_BUDGET_MS` | Max acceptable residual alignment error after compensation | **≤ 5 ms** tight / **≤ ~10 ms** acceptable (perceptual floor for overdub) |
| `CAPTURE_GLITCH_TOLERANCE` | Dropped samples permitted under the ≥8-track load | **0** (any drop ⇒ worklet required) |

## Go / No-Go criteria (Principle V)

- **GO** if, on the primary target (Chrome + built-in device): capture is **gap-free** (no dropped
  samples) and a compensated overdub aligns within `OVERDUB_SYNC_BUDGET_MS`, with `RECORD_COMPENSATION`
  stable enough (low variance) to apply as a fixed/derived offset.
- **NO-GO / escalate** if drops can't be eliminated even with the worklet, or residual sync exceeds
  the budget and can't be compensated — then reduce scope (e.g. capped tracks during overdub) or
  raise the risk to the plan's high-risk buffer before proceeding with US2.

## Deliverables (what "spike done" produces)

1. **`research.md §1` updated** with the measured numbers, the browser/device matrix, the chosen
   `RECORD_COMPENSATION` model, `OVERDUB_SYNC_BUDGET_MS`, and the go/no-go outcome (replaces the
   current "target ≤ ~20 ms, refine" placeholder).
2. **Code wiring — already implemented and tested; only the value/worklet remain:**
   - The offset is **wired end-to-end** (T032 done): `RECORD_COMPENSATION_SECONDS` +
     `recordCompensationFrames(sampleRate)` in `engine/recorder.ts` → `useRecording` puts it on the
     take → `editorStore.keepRecording` places the segment `max(0, startFrame − compensationFrames)`.
     Covered by `recorder.test` (seconds→frames) and `recordingKeep.test` (placement shift + clamp).
     **The spike's only code change is setting `RECORD_COMPENSATION_SECONDS` to the measured value.**
   - If E4 fails: implement the **AudioWorklet capture** in `engine/recorder.ts` (the `Recorder`
     interface and its tests are unchanged; `mergeChunks`/size-guard stay). Use the E2 harness
     (`spike-latency-harness.html`) for the measurement.
3. **A regression check** on the sync: an automated assertion where feasible (e.g. a deterministic
   loopback fixture placed and its offset asserted), or a documented manual step in `quickstart.md`
   under US2, since true latency can't be unit-tested headless.
4. **Unblocks** T030–T033 (US2 overdub) — overdub can then be built against a known, applied offset.

## Time-box & risks

- **Time-box**: 0.5–1 day (constitution's spike guidance). If E2/E3 are clean on the primary target,
  stop early and record numbers; only expand the E5 matrix if variance looks problematic.
- **Risks**: acoustic loopback noise (prefer wired); device/driver variance (hence E5); Firefox's
  `outputLatency` support differs from Chromium (measure, don't assume); worklet module loading under
  Vite (use the inline Blob-URL approach from research §1 to avoid build-config coupling).

## Definition of done

- [ ] E1–E4 run on the primary target; E5 run if variance warrants.
- [ ] `RECORD_COMPENSATION` and `OVERDUB_SYNC_BUDGET_MS` fixed and recorded in `research.md §1`.
- [ ] Go/no-go decision recorded; if go, the offset is wired into T032 and (if needed) the worklet
      is implemented.
- [ ] US2 (T030–T033) unblocked; the sync check is captured as an automated fixture or a documented
      manual step.
