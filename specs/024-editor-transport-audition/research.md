# Phase 0 Research: Editor Transport & Audition

**Feature**: 024-editor-transport-audition | **Date**: 2026-07-09

All spec `[NEEDS CLARIFICATION]` were resolved across the `/speckit-clarify` sessions (spec §Clarifications): seek = **playback rate 1×/2×**; Stop returns to the **play-start point**; phase = **stereo L/R inversion**; undo = **unlimited within session**; unresolved source = **block playback**. This document records the technical decisions the plan rests on. It builds on feature 023's research (decode-in-browser, sample-accurate frames, client-owned envelope, reuse the shared editor blocks).

---

## §1 — Playback engine: client-side Web Audio, reuse the Sprint-9/15 decode path

**Decision**: Play the EDL entirely in the browser via the **Web Audio API**. Reuse the shipped `engine/waveform.ts#decodeToChannels` (native `decodeAudioData` for PCM WAV/BWF; `mpg123-decoder` WASM for MP2) to produce, **and cache**, one `AudioBuffer` per referenced source; then schedule an `AudioBufferSourceNode` per segment at its timeline position with the segment's `sourceIn/out` as `start(when, offset, duration)`. A playhead clock is derived from `AudioContext.currentTime`. **No server-side audio render** this sprint.

**Rationale**: The decode path is already proven twice (preview S9, waveform S15) and the decoded PCM is exactly what Web Audio needs — decode once, use for both peaks and playback. Only the client knows the runtime arrangement/selection/rate, and a server render could not lower interaction latency. Consistent with feature 023 research §1 (decode-in-browser) and the constitution's "Web is the primary editing surface".

**Alternatives rejected**: (a) a server "render EDL → stream" endpoint — a whole API/streaming surface unused until export (S22/S26), and can't make scrub/seek real-time; (b) chaining `<audio>` elements per segment — no sample-accurate scheduling, no gap/offset control, no polarity node. The single-file `previewEngine.startPlayback` is **not** reused directly (it is not EDL/multi-segment aware) but its MP2-decode approach is the template.

**Risk / Principle V**: this is the sprint's latency gate — see §7.

---

## §2 — Scheduling model: a pure schedule computer + thin Web-Audio glue

**Decision**: Split playback into a **pure** `engine/playbackSchedule.ts` and a **side-effecting** `engine/playbackEngine.ts`. The pure computer maps `(Edl, startFrames, rate) → ScheduleEntry[]`, each `{ sourceFileId, whenSeconds, offsetSeconds, durationSeconds }` where `when` is relative to playback start, computed from sample-accurate frames and scaled by `rate` (1× or 2×). It handles **seek** (drop/adjust segments before `startFrames`), **gaps** (no entry ⇒ silence), and **edit-end clamp**. The glue module consumes entries, calls `source.start(t0 + when, offset, duration)`, runs the playhead via `requestAnimationFrame` reading `AudioContext.currentTime`, and owns play/pause/stop/seek/scrub handles. The glue is **injectable** (accepts a decode/`AudioContext` factory) so component tests mock it.

**Rationale**: Isolating the arithmetic makes the risky part (timing math, seek, clamp, play-around) unit-testable without an audio device (Principle VIII), leaving only ~un-testable Web-Audio wiring for the spike/manual pass. Mirrors feature 023's pure-engine-vs-glue split (`computePeaks` vs `decodeToChannels`).

**2× speed**: set `AudioBufferSourceNode.playbackRate.value = rate` and scale `whenSeconds`/`durationSeconds` by `1/rate` in the schedule; pitch shifts up (acceptable for review — pitch-preserving stretch is S21, see plan Complexity Tracking).

**Alternatives rejected**: one monolithic engine (couples timing math to Web Audio, untestable); an `OfflineAudioContext` pre-render (adds latency, wrong for interactive transport).

---

## §3 — Playhead, seek & scrub

**Decision**: The **playhead** is runtime state (`transportStore.playheadFrames`), advanced during playback by the rAF clock (`startFrames + (ctx.currentTime − t0) × rate × sampleRate`) and set directly on seek. **Seek** = click/drag on the ruler → convert pixel x → frames (via current `pxPerSecond`) → set playhead; if playing, restart the schedule from there (the new position becomes the play-start point, so Stop returns there — clarification Q2). **Scrub** = pointer drag auditions the audio under the pointer: play a very short grain (e.g. a ~60–120 ms window) at the pointer frame, re-triggered as the pointer moves, following it in real time; releasing leaves the edit untouched (FR-009). Scrub reuses cached buffers (no re-decode).

**Rationale**: Deriving the playhead from the audio clock (not a wall-clock timer) keeps it in sync with what is heard (SC-001/FR-002). Grain-based scrub is the simplest audible-follow approach over Web Audio and needs no new decode.

**Alternatives rejected**: a `setInterval` playhead (drifts from the audio); full-resolution scrub playback (re-decoding/among-buffer seeking per pointer move — unnecessary for audition).

---

## §4 — Undo/redo: pure snapshot history over the immutable EDL

**Decision**: A pure `engine/history.ts` holding `{ past: Snapshot[], present: Snapshot, future: Snapshot[] }`, where `Snapshot` is the editable state that must restore exactly — the `Edl` (which now carries the `polarityInverted` flag) plus the fields a user expects undo to move (segment set/positions/offsets/flags). `push(next)` clears `future`; `undo`/`redo` move between stacks; `reset(present)` on New edit / load. **Unlimited within session** (clarification Q4) — snapshots are cheap because transitions structurally share (research 023 §10). Wired in `editorStore`: every EDL-mutating action (add, move, remove, New-within? no — New resets, phase-toggle) pushes a snapshot; `undo()/redo()` swap the present `Edl`.

**Rationale**: The EDL is already immutable and each transition returns a new value, so snapshotting is O(1) references and restores exact prior state (Principle IV, FR-010) — provable in a unit test. No dependency (plan Complexity Tracking). Transport/zoom/selection/track-height are **not** snapshotted (FR-013) — they live in `transportStore`, never on the undo stack.

**Alternatives rejected**: `zundo`+`immer` (two dependencies + middleware for what the immutable model already gives); command/inverse-op pattern (more code, and inverse of "snap-forward add" is fiddly vs a whole-state snapshot).

---

## §5 — Phase inversion: stereo L/R correlation + reversible polarity flag

**Decision**: `engine/phaseAnalysis.ts` (pure) computes the normalized **cross-correlation** of the decoded left/right channels over the segment's source window (or a bounded sample of it); a strongly **negative** correlation (below a threshold, default ≈ −0.5, spike-tunable) ⇒ **out of phase** ⇒ raise a display marker (FR-018). Mono sources produce no marker. The **fix** sets `Segment.polarityInverted = true` (envelope v2, data-model §2) — a reversible, persisted flag; on playback the engine inverts **one** channel (a `GainNode(-1)` on the right channel via `ChannelSplitter`→`ChannelMerger`, or negating that channel in a copied buffer) so L/R play in phase (FR-019). The marker (detection result) is **recomputed on open** like peaks — not persisted; only the fix flag persists.

**Rationale**: Absolute/mono polarity is inaudible and undetectable without a reference (spec assumption), so inter-channel correlation is the meaningful, testable target — a pure function over two `Float32Array`s, unit-tested with synthetic in-phase/inverted buffers. Persisting only the fix flag keeps the envelope minimal and the fix undoable/saveable (Principle IV).

**Alternatives rejected**: FFT phase analysis (overkill for L/R polarity); persisting the detection marker (it is derivable — recompute, like peaks, per data-model 023 §3).

---

## §6 — Zoom, selection & track focus: runtime view state (not persisted)

**Decision**: All three are runtime `transportStore` state, never in the EDL (data-model §5). **Zoom** = `pxPerSecond` (replacing the fixed `SegmentBlock.EDITOR_PX_PER_SECOND`, kept only as the default): in/out multiply it by a step; **fit-all** computes `pxPerSecond = viewportWidth / editEndSeconds`. **Anchor preservation** (FR-008): keep the time at the playhead (or pointer) fixed by adjusting `scrollLeft` after rescaling — `newScrollLeft = anchorTime × newPxPerSecond − anchorViewportOffset`; the arithmetic is a pure helper in `engine/... zoom` and unit-tested. **Selection** = `{ inFrames, outFrames }`, sample-accurate, set by drag on the ruler; play-around ranges computed by `playbackSchedule` (before/after/start/end, ±2 s default, clamped to edit bounds — FR-015/FR-016). **Track focus** = `expandedTrackIndex`; the expanded lane gets a larger CSS height and others shrink; reset clears it — a view-only change (FR-017), correct with the single track this sprint and forward-compatible with S17 multitrack.

**Rationale**: These are view concerns; excluding them from the EDL keeps save/reopen minimal and undo clean (they never dirty the edit or hit the undo stack). Pure zoom math is unit-tested; the DOM effect is a component test.

**Alternatives rejected**: persisting zoom/selection in the envelope (churns the document, pollutes undo, no user value this sprint); a canvas-scaled zoom (the timeline is DOM/flex today — recomputing `pxPerSecond` reuses the existing layout).

---

## §7 — Performance spike (Principle V — gate + threshold before "done")

**Decision**: Before the sprint is "done", run a spike measuring, at the sample tier and on the long-duration file across all three formats:
- **time-to-first-audio** after pressing Play (decode-to-buffer may dominate the first time; buffers are cached so replay is instant);
- **playhead sync drift** vs the audio over a long play;
- **scrub responsiveness** (audible follow with no perceptible lag);
- **zoom/fit-all responsiveness** on a long edit.

Record the measured numbers and **set the SC-009 latency threshold** from them (the plan/roadmap leaves the real-time latency target open — feature 001/023 deferred TODO). Mitigations already designed in: decode off the main thread (reuse the worker path), O(n) schedule, rAF playhead, cached buffers.

**Rationale**: Latency is the constitution's headline risk and the go/no-go for the Web editor stream; treating it as a gate with a spike-set threshold satisfies Principle V.

**Alternatives rejected**: fixing an arbitrary ms threshold up front (no measured basis); deferring the spike to S17 (playback ships now, so its budget must be proven now).

---

## §8 — Feature flag, fault containment & unresolved sources

**Decision**: Reuse the existing **`Editor`** flag; no new surface leaks when off (FR-020). Transport/audition/undo/track-view faults are caught within the panel (extend the existing `EditorErrorBoundary` + localized messages) and never bubble to browse/import/metadata/search or the S15 bring-in/arrange/save-load (FR-021). A reopened edit with a **Sprint-15 unresolved segment** (already flagged by the S15 open flow) **blocks playback**: Play is disabled with a localized message, and playback already running hard-stops when the schedule reaches the unresolved segment's position (FR-025) — implemented in `playbackSchedule` (mark/stop at the unresolved span) + the store (disable Play when any segment is unresolved).

**Rationale**: The flag and containment patterns exist; blocking at the schedule level keeps the guarantee testable (a pure check) and avoids emitting silence that could be mistaken for a gap.

**Alternatives rejected**: playing silence over the unresolved span (indistinguishable from an intentional gap; the clarification chose block); skipping the span (collapses timeline positions — rejected in clarification).

---

## §9 — Testing strategy (test-first, Principle VIII)

**Decision**: Pure modules first, red before green — `playbackSchedule` (entries, seek, gap, rate, play-around+clamp, unresolved-stop), `phaseAnalysis` (synthetic stereo in-phase vs inverted), `history` (5+ ops exact restore, unlimited, reset), `zoom` (px math, fit-all, anchor), `edlModel` v2 (polarity transition, v1→v2 upgrade, round-trip). Then component tests (RTL) with the **Web-Audio engine mocked** (injected): transport buttons/state/playhead/speed, unresolved-blocks-play, zoom rescale+anchor, scrub follows pointer, selection + 4 play-around modes, undo/redo toolbar, track expand/shrink/reset, phase marker+fix+undo, flag-off. The **Web-Audio glue itself is not unit-tested** (needs an audio device) — it is covered by the perf spike (§7) and the manual quickstart. **No back-end tests change.**

**Rationale**: Pushing every decision into pure modules keeps red-green cheap (constitution VIII rationale) and confines the untestable surface to one thin, mockable module.

---

## Summary of decisions

| # | Area | Decision |
|---|------|----------|
| 1 | Playback | Client-side Web Audio; reuse `decodeToChannels`, cache buffers, schedule per-segment nodes; no server render |
| 2 | Scheduling | Pure `playbackSchedule` (entries/seek/gap/rate/clamp/play-around) + thin injectable Web-Audio glue |
| 3 | Playhead/seek/scrub | Playhead from `AudioContext.currentTime` via rAF; seek sets play-start point; grain-based audible scrub |
| 4 | Undo/redo | Pure snapshot history over the immutable EDL; unlimited within session; reset on New/load; no dependency |
| 5 | Phase | Stereo L/R correlation (pure) → marker; reversible persisted `polarityInverted` flag; invert one channel on playback |
| 6 | Zoom/selection/track focus | Runtime `transportStore` view state; pure zoom math (fit-all, anchor); selection frames; expandedTrackIndex; not persisted |
| 7 | Performance | Spike sets the SC-009 latency threshold; decode off-thread, O(n) schedule, rAF playhead, cached buffers |
| 8 | Flag/containment | Reuse `Editor` flag; faults contained; unresolved segment blocks playback (schedule-level) |
| 9 | Testing | Pure modules first (schedule/phase/history/zoom/edlModel-v2); RTL components with mocked engine; glue via spike/manual; no back-end test change |
