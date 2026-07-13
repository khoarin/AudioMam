# Implementation Plan: Editor Recording — Single-track, Multitrack Overdub & Preview

**Branch**: `026-editor-segment-editing` (spec directory `027-editor-recording`) | **Date**: 2026-07-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/027-editor-recording/spec.md`

## Summary

Sprint 19 makes the Sprint-15/16/17/18 editor **record**. Across five prioritized stories: **(US1) arm & record onto a track** — assign a track a record destination, arm it (exactly one at a time), Record auto-engages capture from the playhead and Stop auto-releases, then **keep or discard**; a kept take is saved durably and placed as a **new source-referencing segment** at the record position (undoable), a discarded take writes nothing; **(US2) multitrack overdub** — record a track while existing tracks **play back in sync** (no live-input monitoring), applying the track's Sprint-17 input level, aligned within the real-time latency budget; **(US3) record into a newly-created file** — a per-track "new file in a chosen folder" destination, auto-named; **(US4) markers while recording** — drop **segment-relative** cue points during a take that travel with the segment on move/split/trim; **(US5) head/tail preview** — audition a short window at the start/end of a take, reusing Sprint-16 audition. Captured audio is **uncompressed PCM WAV at the input device's sample rate and channel count** (mono/stereo follows the device), bounded by the existing **2 GiB** media limit; recording is **non-destructive** (it creates a new source and references it — never mutates existing media) and every placement is undoable to exact prior state (Principle IV, undo binding since Sprint 16).

Technical approach — **a runtime-heavy front-end capture pipeline plus a minimal, focused back-end delta; no database migration.** This is the first editor sprint to touch the **back end** since the editor began: recording into a **reserved named empty file** requires attaching media to an existing empty `FileEntry`, which is impossible today (`FileEntry.Media` is get-only, set only by `CreateImported`). We add one guarded domain operation (`FileEntry.AttachRecordedMedia`, allowed only when the entry is empty + live), one Application use case (`AttachRecording`, mirroring `ImportFileHandler`'s stage → format-read → media-row + blob-commit atomic pattern), and **one new endpoint** `POST /api/files/{id}/media` (multipart, streamed, `Media`-flag-gated). **No schema change** — the `catalog.file_media` table (V5) already exists; attaching media inserts a row for a file that had none. **New-file recording reuses the existing `POST /api/folders/{id}/files/import` endpoint unchanged.** On the front end, capture is a glue module (`engine/recorder.ts`: `getUserMedia` → per-track input gain → PCM collection, overdub playback via the untouched Sprint-16 engine) feeding a **pure** `engine/wavEncoder.ts` (Float32 PCM → 16-bit PCM WAV bytes, unit-tested without a DOM). Recording runtime state lives in a new **`recordingStore`** (Zustand, view-only — armed track, per-track destination assignment, status, record-start frame, marker buffer, input device — never persisted, never on the undo stack), exactly like Sprint-17's `selectionStore`. The **EDL bumps to envelope v5** (each `Segment` gains optional segment-relative **markers**); on keep, the captured file's id becomes an EDL source and a segment (with its markers) is placed via the existing `editorStore.commit()` so placement lands on **Sprint-16 undo/redo**. The per-track record-destination assignment is **runtime-only** (not persisted in the EDL). Behind the existing `Editor` flag; persistence rides the accepted `Media` flag; faults contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. Back end C# / .NET 10 (DDD onion) under `src` — a **minimal** change this sprint (one domain op, one use case, one endpoint). Unchanged stack from features 002–026.

**Primary Dependencies**: Existing only. Front end — **Web Audio API** (`AudioContext`, `MediaStreamAudioSourceNode`, an `AudioWorkletNode` capture worklet with a `ScriptProcessorNode` fallback), **`navigator.mediaDevices.getUserMedia`/`enumerateDevices`** for input capture/device pick, the Sprint-16 playback engine for overdub monitoring, `mpg123-decoder`/`decodeToChannels` (only for previewing the recorded WAV like any source), Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react. **No new dependency** — WAV encoding is hand-rolled pure TS. Back end — existing `IMediaStore`, `IAudioFormatReader` (`RiffWaveFormatReader` already reads PCM WAV), `IFileMediaRepository`, EF Core; **no new package**.

**Storage**: **No schema migration.** Captured audio persists exactly as imported media — original bytes in `IMediaStore` (`{root}/{2-hex}/{id}.bin`) + a `catalog.file_media` row (V5) + the `catalog.files` row (already present for a reserved empty file, or created by import for a new file). The **EDL** persists as before — the client-owned, size-capped (`EditDocument`, 32 KB) opaque `jsonb` envelope in `editor.edits` (V10); it evolves to **v5** (each `Segment` gains optional `markers`), the server still never parses it, so the 32 KB cap and `/api/editor/edits` contract are untouched. Per-track record-destination assignment, arming, capture buffers, the input-device choice, and the in-flight take/markers are **runtime-only** (never persisted).

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** pure modules first — `wavEncoder` (Float32→16-bit PCM WAV: header fields, mono/stereo interleave, clipping, round-trip re-decode) and `edlModel` v5 (`addRecordedSegment` placement + no-overlap snap; `addMarker`/`removeMarker` segment-relative; markers partitioned by `splitSegment`, dropped by out-of-range `applyTrimSilence`, preserved by move; v4→v5 upgrade; round-trip). Then component tests (RTL, Web-Audio + `getUserMedia` mocked): arm exactly-one + auto-engage/release + recording state; keep→places segment + discard→nothing + undo/redo; overdub plays existing in sync + no input monitor + input level applied; new-file destination pick + auto-name + import call; markers drop-during-record + travel-on-split/trim + persist + undo; head/tail preview reuses audition; device-denied graceful; flag-off/focus guard. **Back end (xUnit/FluentAssertions/NSubstitute + Testcontainers):** `FileEntry.AttachRecordedMedia` (empty→media once; rejects when already has media; rejects when trashed); `AttachRecordingHandler` (write-right gate; stage→format-read→media-row+blob-commit atomicity; discard on failure; non-WAV/corrupt/too-large errors); an `AttachRecordingEndpointTests` WebApplicationFactory contract test (multipart happy path, 404 flag-off, 403 no-write, 409/400 already-has-media, 413 too-large); architecture test stays green.

**Target Platform**: Evergreen browsers (Web Audio API + `getUserMedia` + AudioWorklet + Canvas/DOM). Secure context (HTTPS/localhost) required for microphone access. Back-end targets unchanged.

**Project Type**: Web application monorepo — this sprint touches **`apps/web/`** (substantial), **`src/`** (minimal: Domain + Application + Api + Infrastructure wiring), **`docs/api/`** (one new endpoint), and **`docs/architecture/`**. **No `infrastructure/` migration.**

**Performance Goals**: FR-026 / SC-011 — real-time record/playback meets the agreed latency threshold (**Principle V go/no-go gate**, set by the record/playback PoC spike, research §1): a captured take plays back **gap-free with no dropped samples**, and an overdub aligns with its reference **within the latency budget** on the **≥8-populated-track** Sprint-17 load target with no perceptible UI freeze. Capture runs on the audio thread (worklet); WAV encoding is O(frames) done once on stop.

**Constraints**: Non-destructive (Principle IV) — recording only creates a new source + places a segment; it never mutates existing media (FR-006); the `FileEntry` media-attach sets media **exactly once** on a previously-empty entry (the entry was created empty, so no existing media is overwritten — the "media never mutates once set" invariant holds). Undo binding since Sprint 16 — placement is undoable to exact prior state; a discarded take was never persisted (FR-018). Sample-accurate throughout (record-start frame, marker source-frame points). Overdub sync within the spike-confirmed threshold. Capture ≤ 2 GiB (import limit reused). Behind the `Editor` flag (FR-020) with persistence under `Media`; faults contained (FR-021). Visual fidelity to the approved mockup, theme-token-driven (armed indicator, recording state, marker glyphs), DPR-crisp, dark+light (FR-025). Microphone consent + graceful denial (FR-019); en+vi i18n (FR-023).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MPEG1L2) for existing tracks; recording captures a live (or, in tests, synthetic) input stream; edits arranged across **≥8 tracks** for overdub/perf checks; a handful of takes; ≥10 concurrent users unaffected (client-side capture; server does one streamed media write per kept take, like import).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 arm+record; US2 overdub; US3 new-file; US4 markers; US5 head/tail); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Existing tracks use the fixed PCM/BWF/MP2 set; recorded takes are captured live (synthetic stream in tests) and verified by playback against what was captured (SC-001/002); overdub sync checked against a sample reference track | PASS |
| III | Feature Flags & Zero Regression | Reuses the `Editor` flag for the whole recording surface (FR-020); persistence endpoints ride the accepted `Media` flag; no surface leaks when off; faults contained to the panel (FR-021); the one new endpoint + domain op are additive (existing import/edits contracts unchanged) so existing suites stay green (SC-009) | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — recording creates a **new** source and references it; it never mutates existing media (FR-006). The media-attach sets media once on an entry that was **created empty**, so no media is overwritten. **Undo clause (binding since Sprint 16)**: segment placement routes through Sprint-16 history for exact-prior-state restore (FR-018, SC-006); a discarded take was never persisted; clipboard/selection/arming/recording runtime state stays off the undo stack. Auto-save/crash-recovery stays deferred to S24 | PASS |
| V | Performance Budgets | **This is the gated sprint.** FR-026/SC-011 re-test real-time record/playback latency against the PoC go/no-go threshold; a **latency-compensation spike** (research §1) fixes the overdub-sync offset and the quantitative threshold BEFORE the feature is done; capture on the worklet thread, WAV encode O(frames) once | PASS (gate carried; spike scheduled) |
| VI | Repository Architecture & API-First | **One new HTTP endpoint** `POST /api/files/{id}/media` documented in `docs/api/audiomam-api.openapi.yaml` + `contracts/recording-media.openapi.yaml` in the same change set; new-file recording reuses the unchanged import endpoint; the EDL **envelope v5** documented in data-model + `contracts/edl-envelope-v5.md`. **No schema migration** (table exists). Back-end code under `src/` by layer; front-end under `apps/` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for recording + envelope v5 + the media-attach endpoint; manual UI checklist before done; the "attach media to an existing entry" domain-invariant note recorded | PASS |
| VIII | Test-First | Pure modules (`wavEncoder`, `edlModel` v5) and both back-end (`FileEntry`/handler/endpoint) and FE component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: A **small, layered** change. Domain: `FileEntry` gains `AttachRecordedMedia(MediaInfo)` — a guarded aggregate operation (requires `Media is null` and live; throws otherwise), and `Media` becomes `{ get; private set; }`; business rule stays in the Domain. Application: `AttachRecordingHandler` orchestrates ports (`IFolderAccessEvaluator`, `IMediaStore`, `IAudioFormatReader`, `IFileEntryRepository`, `IFileMediaRepository`, `IUnitOfWork`) exactly like `ImportFileHandler`, with the same staging/compensation discipline; no logic in the endpoint. Infrastructure: EF persists the now-set media (an update to the file + an insert into `file_media`); repositories already expose the needed operations. Presentation: a thin endpoint translating multipart→command→problem-details. **No violation** — dependencies point inward, persistence ignorance preserved, one aggregate mutated through a domain method.

**Front-end (constitution-frontend.md + §XV)**: Recording fills the existing `EditorPanel`, extending the Sprint-17 track lane with an **arm** toggle + **record-destination** assignment (`RecordDestinationControl`), the **transport Record** control going live, a **keep/discard** review (`TakeReviewDialog`), **marker** glyphs on `SegmentBlock`, an **input-device** picker, and **head/tail** preview controls — all reusing shared editor blocks and design-system theme tokens (armed indicator, recording/`state-record` token, marker glyph), DPR-crisp, dark+light (FR-025). Capture DSP + WAV encoding live in **pure/glue engine modules** (`engine/recorder.ts` glue, `engine/wavEncoder.ts` pure) unit-tested without a DOM; runtime lives in a small **Zustand** `recordingStore` separate from `editorStore`/`selectionStore`/`clipboardStore`/`transportStore`. Keyboard-operable controls, accessible labels, en+vi i18n, microphone consent handled. **No violations.**

**Result**: No violations pre-design. Deliberate choices (attach-media domain op with a once-only guard; runtime-only per-track destination; markers as segment-relative source-frame points; capture glue + pure WAV encoder split) are recorded in Complexity Tracking, consistent with research §1–§6.

## Project Structure

### Documentation (this feature)

```text
specs/027-editor-recording/
├── plan.md              # This file
├── research.md          # Phase 0 output (latency spike, capture pipeline, persistence path)
├── data-model.md        # Phase 1 output (EDL envelope v5 + FileEntry media-attach + runtime state)
├── quickstart.md        # Phase 1 output (manual validation per story)
├── contracts/
│   ├── recording-media.openapi.yaml   # NEW: POST /api/files/{id}/media (attach recorded media)
│   └── edl-envelope-v5.md             # Client-owned EDL envelope v5 (markers) + v4→v5 upgrade
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/
├── engine/wavEncoder.ts              # NEW pure TS: encodeWav(channels: Float32Array[], sampleRate) →
│                                      #   Uint8Array (16-bit PCM WAV; mono/stereo interleave; clip guard)
├── engine/recorder.ts                # NEW glue: getUserMedia + AudioWorklet capture (ScriptProcessor
│                                      #   fallback); per-track input gain; overdub playback via S16 engine;
│                                      #   start(atFrame)/stop() → { channels, sampleRate, startFrame, markers }
├── engine/edlModel.ts                # EDIT: EDL_VERSION 4→5; Segment.markers (optional, segment-relative
│                                      #   source-frame points); addRecordedSegment (place + no-overlap snap);
│                                      #   addMarker/removeMarker; markers partitioned by splitSegment,
│                                      #   dropped by applyTrimSilence out-of-range; parse v1..v4 → v5
├── editorSchemas.ts                  # EDIT: segmentSchema + optional markers[] ({frameInSource, name?});
│                                      #   version union 1|2|3|4|5 (accept older stored docs)
├── editorStore.ts                    # EDIT: commit recorded-segment placement (+markers) onto S16 history;
│                                      #   addMarker/removeMarker actions; register source on keep
├── recordingStore.ts                 # NEW Zustand: armed trackIndex; per-track destination assignment
│                                      #   (reserved fileId | new-file folderId); status idle|recording;
│                                      #   recordStartFrame; live marker buffer; inputDeviceId — runtime only
├── recording/recordingApi.ts         # NEW: POST recorded WAV — attachRecordedMedia(fileId, blob) and
│                                      #   reuse importFile(folderId, blob) for new-file; returns FileDto
├── useEditorShortcuts.ts             # EDIT: add record/stop + drop-marker shortcuts; flag+focus guarded
├── TransportBar.tsx                  # EDIT: Record control becomes live (wire to recordingStore); recording state
├── TrackControls.tsx                 # EDIT: per-lane ARM toggle + record-destination assignment entry
├── RecordDestinationControl.tsx      # NEW: assign a reserved empty file OR "new file in folder" to a track
├── TakeReviewDialog.tsx              # NEW: keep/discard the just-captured take (+ head/tail preview hooks)
├── InputDevicePicker.tsx             # NEW: optional input-device selection (default device otherwise)
├── SegmentBlock.tsx                  # EDIT: render segment-relative marker glyphs; head/tail preview affordance
├── SegmentActions.tsx                # EDIT: drop-marker action; head/tail preview entries
└── platform.ts                       # EDIT (S18): add media-device access helpers (getUserMedia/enumerate)

apps/web/src/lib/apiClient.ts         # EDIT: attachRecordedMedia(fileId, blob) client (POST /files/{id}/media)

apps/web/src/i18n/locales/{en,vi}.json # EDIT: arm, record/stop, recording, keep/discard, marker, head/tail
                                       #   preview, destination assignment, device picker, permission/errors

apps/web/tests/editor/
├── wavEncoder.test.ts                # NEW: header/interleave/clip/round-trip
├── edlModelV5.test.ts                # NEW: addRecordedSegment snap; markers add/remove/split-partition/
│                                      #   trim-drop; move-preserve; v4→v5 upgrade; round-trip
├── record.test.tsx                   # NEW: arm one + auto-engage/release + recording state; keep places +
│                                      #   discard nothing + undo/redo; device-denied graceful; flag/focus
├── overdub.test.tsx                  # NEW: existing plays in sync + no input monitor + input level applied
├── recordDestination.test.tsx        # NEW: reserved-file attach vs new-file import; auto-name; write-right
├── markers.test.tsx                  # NEW: drop during record; travel on split/trim; persist; undo
└── headTailPreview.test.tsx          # NEW: head/tail reuse S16 audition; short window; a11y

src/AudioMam.Domain/Catalog/FileEntry.cs            # EDIT: Media { get; private set; };
│                                                    #   AttachRecordedMedia(MediaInfo) — guarded once-only
src/AudioMam.Application/Catalog/AttachRecording/
│   └── AttachRecording.cs                           # NEW: AttachRecordingCommand + AttachRecordingHandler
src/AudioMam.Api/Endpoints/CatalogEndpoints.cs      # EDIT: POST /api/files/{id}/media (multipart, Media flag)
src/AudioMam.Infrastructure/Persistence/FileEntryRepository.cs  # EDIT (if needed): persist attached-media update

tests/AudioMam.Tests/
├── Domain/Catalog/FileEntryRecordingTests.cs        # NEW: attach once; reject non-empty; reject trashed
├── Application/Catalog/AttachRecordingTests.cs       # NEW: rights, atomicity, discard-on-failure, errors
└── Catalog/AttachRecordingEndpointTests.cs           # NEW: multipart contract; flag-off 404; 403/409/413

docs/api/audiomam-api.openapi.yaml     # EDIT: add POST /files/{fileId}/media (recorded-media attach)
docs/architecture/overview.md          # EDIT: recording (arm/record/overdub/markers/preview) + envelope v5
                                       #   + the media-attach endpoint; "no migration" note
```

**Structure Decision**: Two seams. **On the front end** (the bulk): a capture glue module + a pure WAV encoder, a runtime `recordingStore` distinct from the edit/history, selection, clipboard, and transport stores, and timeline/track/segment component edits for the arm/record/destination/marker/preview surface; placement routes through the existing `editorStore.commit()` so it lands on Sprint-16 undo. **On the back end** (minimal, layered): one guarded domain operation, one Application use case mirroring import, one thin `Media`-flag-gated endpoint, and EF persistence of the attached media — **no migration** because `catalog.file_media` already exists. **New-file recording reuses the unchanged import endpoint.** The Sprint-16 playback engine is reused untouched for overdub monitoring; markers are the only new persisted EDL data (envelope v5).

## Complexity Tracking

> Five deliberate design choices, each consistent with the clarified spec and the layered architecture (research §1–§6).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Attach media to an existing empty `FileEntry`** via a guarded domain op (`AttachRecordedMedia`, allowed only when `Media is null` + live), relaxing "media is set only at creation". | Recording into a **reserved** empty file (US1, clarified) must populate *that* entry — preserving its id, name, and metadata so any existing references stay valid. The entry was created empty, so media is still set **exactly once** and no media is ever overwritten (the real invariant survives). | Creating a *new* file for a reserved-file recording defeats the reservation (loses the chosen name/metadata and orphans the empty entry); a raw `Media` setter bypasses the aggregate's once-only/liveness guard. |
| **New-file recording reuses the import endpoint; only reserved-file recording adds an endpoint.** | Import already does stage→format-read→file+media+blob atomically from a stream; a recorded WAV is just another streamed upload. Reserved-file attach is the one genuinely new server capability. | A single unified "record" endpoint would duplicate import's create path or force import through an awkward attach-or-create branch; two focused paths keep each atomic and independently tested. |
| **Per-track record-destination assignment is runtime-only** (in `recordingStore`), not persisted in the EDL. | The assignment is transient recording *setup* (like arming), not part of the saved arrangement; keeping it out of the envelope avoids coupling a catalog file to a track across save/reopen and needs no envelope field. | Persisting it in the EDL bloats the envelope, ties a saved edit to a specific catalog entry, and raises reopen-time resolution questions for no user benefit this sprint. |
| **Markers are segment-relative, stored as source-frame points** (`{frameInSource, name?}` on the segment), not timeline-absolute. | Clarified: markers annotate the take and must travel with it (move/split/trim). Storing them in source frames makes move a no-op, split a clean partition at the cut's source frame, and trim a natural drop of out-of-range points — all pure, testable in `edlModel`. | Timeline-absolute markers detach from the audio on move and need bespoke re-mapping on every geometric op; storing offsets from the segment start breaks under trim of the head. |
| **Capture split into a glue `recorder.ts` + a pure `wavEncoder.ts`**, with overdub monitoring reusing the Sprint-16 engine. | The DSP/`getUserMedia`/worklet glue is inherently DOM/Web-Audio-bound, but WAV encoding is pure byte math — isolating it lets the format (header, interleave, clipping, round-trip) be unit-tested with synthetic buffers (Principle VIII), and reusing the S16 engine for monitoring means **no new playback code** and inherent sync. | Encoding inside the capture glue ties the format to the DOM (untestable); a second playback path for monitoring would duplicate the engine and risk drift from the real playback. |
