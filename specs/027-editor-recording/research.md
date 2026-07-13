# Phase 0 Research: Editor Recording (Sprint 19)

All Technical Context unknowns resolved below. Decisions are recorded as **Decision / Rationale / Alternatives**. This sprint is the constitution's **Principle V go/no-go gate** (real-time record/playback), so §1 is a scheduled spike, not a fixed number.

## §1 — Real-time record/playback latency & overdub sync (SPIKE, Principle V gate)

**Decision**: Begin the sprint with a short (~0.5–1 day) latency-compensation **spike** that (a) fixes the quantitative overdub-sync threshold and (b) determines the record-start compensation offset. Capture on an **`AudioWorkletNode`** (audio-thread, glitch-free) with a **`ScriptProcessorNode` fallback**; timestamp the take against `AudioContext.currentTime` at capture start; compensate the placed segment's `positionFrames` by the measured round-trip offset ≈ `(AudioContext.baseLatency + AudioContext.outputLatency + inputHardwareLatency)`. Acceptance: a take recorded against a click/reference track plays back aligned within the spike-confirmed budget (target ≤ ~20 ms, refined by the spike), gap-free, no dropped samples, on the ≥8-track load.

**Rationale**: The plan and constitution name in-browser real-time record/playback as the single biggest risk and the Web-stream decision gate; the threshold "MUST be set via a spike BEFORE the feature is complete" (Principle V). A worklet keeps capture off the main thread so UI work (waveform, React) can't drop samples. Compensating placement is what turns raw capture into a *synchronised* overdub.

**Alternatives considered**: `MediaRecorder` (encodes to WebM/Opus, not PCM WAV, and gives coarse timing — rejected, violates the PCM-no-transcode format decision and the sync budget); `ScriptProcessorNode` as primary (deprecated, runs on the main thread → glitches under load — kept only as a fallback); no compensation (overdubs land late by the hardware latency → fails "2 tracks in sync").

## §2 — Capture format & channel layout

**Decision**: Encode captured Float32 PCM to **uncompressed 16-bit PCM WAV** at the input device's **sample rate and channel count** (mono in ⇒ mono file, stereo in ⇒ stereo, interleaved), in a hand-rolled pure `engine/wavEncoder.ts`. Clamp samples to [-1, 1] before quantizing.

**Rationale**: PCM WAV is first-class in the standard sample set and read by the existing `RiffWaveFormatReader`, so a recorded file validates and previews exactly like an imported one (Principle II). "Follow the device" honors the clarified channel decision and the "original bytes, no transcode" storage rule. 16-bit is the universal interchange depth and keeps files well under the 2 GiB cap.

**Alternatives considered**: 24-bit/32-float WAV (larger, no benefit at the sample tier — rejected for now); compressed capture (transcode, banned by Principle IV storage rule); a WAV library dependency (unnecessary — the header + interleave is ~40 lines of pure TS, better as a unit-tested module).

## §3 — Persistence path: reserved empty file vs new file

**Decision**: Two paths. **Reserved empty file (US1):** a NEW guarded domain op `FileEntry.AttachRecordedMedia(MediaInfo)` (allowed only when `Media is null` and the entry is live) + a NEW Application `AttachRecordingHandler` (mirrors `ImportFileHandler`: write-right gate → `IMediaStore.StageAsync` → `IAudioFormatReader.ReadAsync` → set media on the entry → `IFileMediaRepository.AddAsync` → `IMediaStore.CommitAsync` → `SaveChangesAsync` with blob-compensation on failure) + a NEW endpoint `POST /api/files/{id}/media` (multipart, streamed, `Media`-flag). **New file (US3):** reuse the existing `POST /api/folders/{id}/files/import` unchanged — a recorded WAV is just a streamed upload; import auto-names + creates file+media+blob.

**Rationale**: The reserved-file flow must populate *that* entry (keep its id/name/metadata), which is impossible today — `FileEntry.Media` is get-only and only `CreateImported` sets it. A guarded once-only attach on an entry that was created empty preserves the real invariant ("media set exactly once, never overwritten"). Import already solves the new-file case atomically; reusing it avoids a second create path.

**No migration**: `catalog.file_media` (V5) already exists; attaching inserts a row for a file that had none and updates the file row — pure EF, no schema change. Confirmed against `ImportFileHandler` (which writes the same table) and `FileEntry` (media 1:0..1).

**Alternatives considered**: a single unified `/record` endpoint (duplicates or branches import's create path — rejected); recording a new file always then re-pointing the reserved entry (loses reservation semantics); a raw `Media` setter (bypasses the aggregate guard — rejected, violates DDD encapsulation).

## §4 — Overdub monitoring (what plays / no live input)

**Decision**: On record start, drive the **untouched Sprint-16 playback engine** from the record-start frame so existing tracks play in sync (honoring per-track output levels), and do **not** connect the input node to the destination (no live monitoring). Apply the armed track's **Sprint-17 `inputLevelDb`** as a `GainNode` on the capture path before encoding.

**Rationale**: Reusing the real playback engine guarantees the monitored reference is bit-identical to normal playback and inherently in sync — no second code path (Principle III zero-regression, DRY). Not monitoring the input avoids feedback/latency echo (clarified). Consuming `inputLevelDb` finally uses the value Sprint 17 stored for this exact purpose.

**Alternatives considered**: routing input→output for live monitoring (feedback risk, out of scope per clarification); a dedicated monitor mixer (unneeded duplication).

## §5 — Markers: anchoring & geometry

**Decision**: A marker is a **segment-relative source-frame point** `{ frameInSource: number, name?: string }` stored on the `Segment` (envelope v5). "In the segment" ⇔ `sourceInFrames ≤ frameInSource < sourceOutFrames`. Geometry in pure `edlModel`: **move** leaves markers unchanged (source frames don't move); **split** at source frame S partitions markers (`< S` → left half, `≥ S` → right half); **trim** (`applyTrimSilence`/`setSegmentBounds`) **drops** markers now outside `[in, out)`. During capture, the live marker buffer holds elapsed-frame offsets; on keep they convert to `sourceInFrames + offset`.

**Rationale**: Source-frame anchoring makes every geometric op a pure, total, testable function and matches the clarified "travels with the segment" behavior without bespoke re-mapping. It composes cleanly with the Sprint-18 split/trim ops already in `edlModel`.

**Alternatives considered**: timeline-absolute markers (detach on move — rejected by clarification); offset-from-segment-start (breaks when the head is trimmed); a separate marker collection keyed by segment id (needs manual GC on delete/split — more error-prone than co-locating on the segment).

## §6 — Runtime state boundary (recordingStore)

**Decision**: A new Zustand **`recordingStore`** holds all recording *runtime* state — armed `trackIndex` (exactly one), per-track destination assignment (`{kind:'reserved', fileId} | {kind:'new', folderId}`), `status` (`idle|recording`), `recordStartFrame`, the live marker buffer, and the selected `inputDeviceId`. Never persisted, never on the undo stack. Only the **keep** action mutates the edit — via `editorStore.commit()` (source registration + segment placement + markers), which lands on Sprint-16 history.

**Rationale**: Mirrors Sprint-17 `selectionStore` and Sprint-16 `transportStore`: transient view/setup state stays out of the document and off undo, so arming/assigning/aborting never dirties the edit; only the durable outcome (a kept take) is undoable. Keeps the four existing stores' responsibilities crisp.

**Alternatives considered**: putting recording state in `editorStore` (couples setup churn to dirty/undo state — rejected); persisting the destination assignment in the EDL (bloat + reopen coupling — see plan Complexity Tracking).

## §7 — Feature flags

**Decision**: The whole recording **surface** is gated by the existing **`Editor`** flag (FR-020); the **persistence** endpoints ride the accepted **`Media`** flag (import is already `Media`-gated, and the new attach endpoint joins it). Both must be on for end-to-end recording; with `Editor` off, no arm/record/marker/preview control or shortcut is reachable and the Record control stays inert.

**Rationale**: Consistent with the established pattern — editor UI behind `Editor`, media writes behind `Media`. No new flag needed; avoids dead configuration (Principle III).

**Alternatives considered**: a new `Recording` flag (extra config with no independent rollout need — rejected).

## §8 — Testing strategy (test-first)

**Decision**: Pure-first. FE: `wavEncoder` and `edlModel` v5 unit tests (synthetic buffers, no DOM) precede component tests that mock `getUserMedia`/AudioWorklet and the Sprint-16 engine. BE: `FileEntry.AttachRecordedMedia` domain tests, then `AttachRecordingHandler` with substituted ports (NSubstitute) for atomicity/rights/error paths, then a Testcontainers-backed `AttachRecordingEndpointTests` contract test. Every red test precedes its implementation (Principle VIII); the architecture test and existing import/edits suites stay green (zero regression).

**Rationale**: Isolating the byte math and the EDL geometry as pure modules keeps the risky DSP/glue thin and the invariants provable without a browser or a DB; the back-end mirrors the proven `ImportFileHandler` test shape.

**Alternatives considered**: end-to-end-only tests for capture (slow, flaky, can't assert the WAV bytes or marker geometry — rejected as the primary guard).
