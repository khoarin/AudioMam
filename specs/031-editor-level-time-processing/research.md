# Phase 0 Research: Editor Level & Time Processing (Sprint 21, spec 031)

All decisions resolve the spec's clarified defaults into an implementation shape on the **existing**
front-end engine. Format per item: **Decision / Rationale / Alternatives**. No `NEEDS CLARIFICATION`
remained after `/speckit-clarify` (segment gain range −60…+24 dB, stretch 0.5–2×, overlap-refuse,
track-fade = first/last segment). The one open quantity — the time-stretch quality bar — is a
Principle-V **spike** (§1), which the constitution mandates be set before the story is done.

## §1 — Time-stretch DSP: approach, range, and the Principle-V spike (HIGHEST RISK)

- **Decision**: Implement pitch-preserving time-stretch as an **offline, cached** transform in a new
  pure/glue module `engine/timeStretch.ts`: `stretch(decoded, sourceInFrames, sourceOutFrames, ratio)
  → AudioBuffer/channels`, memoized by `(sourceFileId, in, out, ratio)`. The algorithm is **WSOLA**
  (waveform-similarity overlap-add) hand-rolled in TypeScript over the decoded `Float32Array`
  channels — a well-understood, dependency-free, mono/stereo-correlated time-domain stretch that is
  the standard fit for speech/broadcast at moderate ratios. Supported **ratio range 0.5×…2×**
  (clarified); requests beyond clamp. Playback pulls the pre-computed buffer and schedules it at the
  transport rate (1 or 2), so **no stretching happens on the render thread**. A **spike**
  (extending the Sprint-19/20 latency harness) sets the quantitative quality bar — a target
  signal-to-artifact judgement on a voice fixture across 0.5×/0.75×/1.25×/1.5×/2× — and proves the
  offline compute for a full-length segment does not stall the UI (it runs off the audio path, with a
  pending/spinner state on the segment while a stretch computes), on the ≥8-track load target, BEFORE
  US5 is accepted.
- **Rationale**: Time-stretch is the roadmap/constitution's single biggest risk (real-time
  pitch-preserving DSP). Making it **offline + cached** removes it from the latency budget entirely —
  the render thread only ever plays a normal buffer — so the gate becomes "quality within tolerance
  + compute doesn't freeze the UI", both measurable. WSOLA at 0.5–2× is the classic
  speech-appropriate choice and needs no library, keeping "no new dependency" true. Caching by the
  exact key means re-playing or nudging other params never recomputes.
- **Alternatives**:
  - **Live varispeed via `AudioBufferSourceNode.playbackRate`** — rejected: changes pitch (the
    explicit non-goal); it is transport 2× audition, not time-stretch.
  - **Real-time phase-vocoder on an `AudioWorklet`** — rejected for this sprint: higher quality
    ceiling but exactly the unproven on-thread latency risk the constitution warns against; offline
    WSOLA meets 0.5–2× speech needs at far lower risk. (Recorded as the future upgrade path if a
    later sprint needs extreme ratios or musical material.)
  - **A vetted MIT/BSD stretch library (e.g. a SoundTouch/Rubberband WASM port)** — held as the
    **fallback** only if the spike shows hand-rolled WSOLA misses the quality bar; adding a runtime
    dependency is the lesser evil to shipping audible artifacts, but is not the default.

## §2 — Decoupling timeline length from source-window length

- **Decision**: Redefine `segmentLength(seg)` to return the **timeline** length
  `round((sourceOutFrames − sourceInFrames) × (seg.stretch ?? 1))`, and add a new
  `sourceWindowLength(seg) = sourceOutFrames − sourceInFrames`. Audit all 13 call sites: overlap /
  `nearestFreePosition` / `earliestFreePosition` / move / paste / punch use **timeline** length
  (correct as-is once `segmentLength` returns it); `buildSchedule` uses timeline length for
  placement/duration and source frames for decode offsets; **split** at a timeline frame maps back to
  the source via the stretch ratio (`sourceCut = sourceIn + round(localTimelineFrames / stretch)`)
  and both halves keep the same `stretch`; **trim** adjusts source in/out and the timeline length
  follows through the ratio. A regression test asserts **`stretch=1` (or absent) is byte-identical**
  to today across the existing edlModel suites.
- **Rationale**: Since Sprint 15 the two lengths have been the same value; time-stretch is precisely
  the operation that makes them differ. One derived definition (`timeline = sourceWindow × stretch`)
  keeps a single degree of freedom, so there is nothing to keep in sync and validation stays simple.
  Guarding with an identity test means Sprints 15–20 cannot regress.
- **Alternatives**: An independent `timelineLengthFrames` field — rejected: two lengths that can
  disagree open drift and validation gaps; deriving one from the other is exact and self-consistent.

## §3 — Per-segment gain / pan / fade in the playback graph

- **Decision**: Extend the **pure** `ScheduleEntry` with `gainDb`, `pan` (−1…+1), `fadeInSeconds`,
  `fadeOutSeconds`, and `stretch`. In the **glue** `playbackEngine.scheduleEntry`, build a small
  per-segment chain: `AudioBufferSourceNode → GainNode(segment) → StereoPannerNode → laneGain(track)
  → masterBus`. Set the segment `GainNode.gain` via a **segment-scoped** conversion
  `segmentDbToGain(gainDb)` — **NOT** the existing `dbToGain`, which routes through `clampDb` and caps
  at the track bound `LEVEL_MAX_DB = +6 dB`; the segment range is **−60…+24 dB** (`SEGMENT_GAIN_MIN_DB
  = −60`, `SEGMENT_GAIN_MAX_DB = +24`), so reusing `dbToGain` here would silently cap a +24 dB (or
  normalize-computed) gain at +6. Apply the **fade** as `AudioParam` automation on that node —
  `setValueAtTime(0, tStart); linearRampToValueAtTime(gain, tStart+fadeIn)` and `setValueAtTime(gain,
  tEnd−fadeOut); linearRampToValueAtTime(0, tEnd)` (where `gain = segmentDbToGain(gainDb)`). Set
  `StereoPannerNode.pan` to the entry `pan`. When the playhead starts **mid-fade**, the pure schedule
  clamps the remaining fade offset so the ramp starts partway (no negative/oversized ramp).
- **`dbToGain` reuse caveat (applies everywhere segment gain → linear)**: `clampDb`/`dbToGain` stay as
  the **track-level** trim (−60…+6). Segment gain, per-segment volume, normalize's applied gain, and
  the waveform amplitude scale (§6) all use the new `segmentDbToGain` / `clampSegmentDb` (−60…+24). The
  **export renderer** (`engine/renderEdit.ts`, §8) must use the same segment-scoped conversion.
- **Rationale**: Native nodes give sample-accurate, cheap gain/pan/fade that composes with the
  untouched per-track gain and metered master bus; keeping the *math* (which fade offsets, clamped to
  the entry) in the pure schedule keeps it unit-testable while the glue only wires nodes.
- **Alternatives**: Pre-multiplying gain/fade into the buffer — rejected: destructive, defeats undo /
  re-edit (Principle IV). A single shared gain node — rejected: per-segment automation needs
  per-segment nodes.

## §4 — Fade shape and clamping

- **Decision**: **Linear** fades this sprint (`linearRampToValueAtTime`), stored as
  `fadeInFrames`/`fadeOutFrames` (sample frames). Pure clamps in `setSegmentFade`: each fade ≤ the
  segment's **timeline** length; `fadeIn + fadeOut ≤ timelineLength` (mutually clamped so they meet at
  most at one point). Curve-shape selection (linear/log/sinus) is deferred to Sprint 22 crossfades.
- **Rationale**: Matches the clarified default; linear is the correct, simplest ramp and the exact
  primitive Web Audio offers; deferring curves avoids pre-building Sprint-22 surface.
- **Alternatives**: Equal-power/log fades now — rejected: Sprint 22 owns curve selection; shipping it
  here would duplicate/pre-empt that work.

## §5 — Peak normalize

- **Decision**: New pure `engine/audioAnalysis.ts`: `peakDbOf(channels, inFrames, outFrames)` scans
  the decoded source window for the max abs sample and returns dBFS (`−Infinity` for pure silence).
  `edlModel.normalizeGain(peakDb, ceilingDb=0, maxGainDb=+24)` returns
  `clamp(ceilingDb − peakDb, −60, +24)`, and `≈0` when already at/above the ceiling, and **no-op**
  when `peakDb === −Infinity` (silence). The store's `normalizeSelection` obtains decoded samples via
  the **same resolver `trimSilenceSelection` already uses**, computes each segment's gain, and writes
  it through `setSegmentGain` as **one** commit.
- **Rationale**: Normalize *is* a computed gain — reusing `gainDb` makes it non-destructive and
  undoable for free, and the peak scan reuses an existing decoded-samples path. Clamping to +24 dB
  matches the clarified range; silence/already-loud edge cases fall out of the formula.
- **Alternatives**: Loudness/LUFS normalize — rejected: out of scope (sample-peak per the roadmap).
  True-peak/inter-sample — rejected: sample-peak to 0 dBFS is the stated default; a headroom target
  is a later refinement.

## §6 — Waveform amplitude & fade/stretch rendering

- **Decision**: `SegmentBlock` scales its drawn waveform peaks by `segmentDbToGain(gainDb)` (the
  segment-scoped −60…+24 conversion, §3 — **not** `dbToGain`; clamped to the lane's visual bounds so a
  boosted clip reads louder without overflowing its row), overlays a **fade-curve** triangle at
  head/tail sized from `fadeInFrames`/`fadeOutFrames`, and sizes segment **width** from the
  **timeline** length (so a stretched clip is visibly longer/shorter). All via design-system theme
  tokens (front-end constitution §XV), crisp on high-DPI, correct in dark/light.
- **Rationale**: Users must *see* +6 dB (SC-001), the fade (SC-002), and the new length (SC-005);
  reusing the existing peak render + timeline-length width keeps it cheap and consistent.
- **Alternatives**: Re-decode/re-peak per gain change — rejected: gain is a display scale on the same
  peaks, no recompute needed.

## §7 — Envelope v6 (client-owned; no server change)

- **Decision**: Bump `EDL_VERSION` 5 → 6. Add optional segment fields `gainDb` (−60…+24),
  `pan` (−1…+1), `fadeInFrames` (≥0), `fadeOutFrames` (≥0), `stretch` (0.5…2); absent ⇒ unity /
  center / no-fade / 1.0. `upgradeV5ToV6` sets `version=6` and injects nothing (fields stay absent →
  defaults). Zod `segmentSchema` gains the ranged optional fields; the version union accepts
  `1|2|3|4|5|6`. `parse`/`serialize` is identity for a v6 document. **The server never parses the
  envelope**, so there is **no HTTP or DB change** and **no migration** — the 32 KB `EditDocument`
  cap is unaffected (five small numeric fields per segment). Contract: `contracts/edl-envelope-v6.md`.
- **Rationale**: Identical change class to v3/v4/v5 — a client-only additive, back-compatible bump;
  older edits reopen with defaults and become v6 on next save.
- **Alternatives**: A server-validated envelope — rejected: the envelope has always been opaque
  client `jsonb`; parsing it server-side would add a contract and migration for no benefit.

## §8 — Export/render consistency (FR-011 render)

- **Decision**: The shipped export renderer `engine/renderEdit.ts` (spec 029) **replicates the
  playback node graph independently** — it does not call `playbackEngine` — applying today only
  per-track `outputLevelDb` and the segment `polarityInverted`. Because it consumes the **same pure
  `buildSchedule`**, the v6 `ScheduleEntry` fields (gain/pan/fade/stretch) reach it automatically, but
  it must be extended to **honor** them so an exported master matches what the transport plays
  (FR-002/FR-011): add a per-segment `GainNode` (`segmentDbToGain(entry.gainDb)`) + `StereoPannerNode`
  (`entry.pan`) + linear fade ramps in the `OfflineAudioContext` graph, and — critically for
  time-stretch — render the **pre-stretched buffer** (via `engine/timeStretch`) and use the
  **timeline** duration when `entry.stretch ≠ 1`, else a stretched segment would export at its
  original length and misalign. The 2 GiB cap and channel-layout logic are unchanged.
- **Rationale**: Without this, gain/fade/pan/stretch would be audible in the editor but silently
  **dropped from the delivered file** — a correctness gap, since FR-011 requires render to apply
  processing consistently and export already shipped. Reusing the shared schedule keeps the two graphs
  in lock-step.
- **Alternatives**: Have `renderEdit` delegate to a shared "apply entry → node chain" helper also used
  by `playbackEngine` (DRY) — attractive but a larger refactor of two working modules; kept as a
  follow-up. For this sprint, mirror the small chain in both, covered by tests in each.

## Cross-cutting

- **Test-first order (Principle VIII)**: pure `edlModel` v6 (setters, clamps, locked-guard,
  `segmentLength` decoupling + identity, `applyGainToRange`, `normalizeGain`, split/trim under
  stretch, v5→v6 upgrade) and `audioAnalysis.peakDbOf` and `playbackScheduleV6` → `timeStretch`
  module → flow/component tests, each red before code, ordered US1→US5.
- **Zero regression (Principle III)**: the `segmentLength` identity test and the `Editor` flag gate
  protect Sprints 15–20; no back-end suite is touched.
- **Performance (Principle V)**: gain/fade/pan/normalize are graph/param work proven glitch-free in
  the quickstart; time-stretch quality + non-blocking compute is the scheduled §1 spike gate.

## Spike status (T047 — updated at implementation time)

The **mechanics** of the §1 decision are implemented and automated: WSOLA output length is exact,
pitch preservation is asserted by a zero-crossing check on a sine fixture across
0.5×/0.75×/1.25×/1.5×/2× (`tests/editor/timeStretch.test.ts`), the cache returns identical buffers
per key, the compute runs off-task with a pending indicator (`timeStretchFlow`), and playback/export
consume only pre-computed buffers (nothing stretches on the render path). **Still open — the
quantitative gate**: the perceptual artifact-control judgement on a real voice fixture at the
≥8-track load target, run via the latency-harness pattern of Sprints 19/20; record the accepted
quality bar here when the harness run is done, before US5 is signed off (SC-012).
