# Phase 0 Research: Record Dialog & Live Capture Waveform

Feature: `specs/028-record-dialog-waveform` · Updated to the two-step recorder rework · Front-end only (builds on Sprint 19 / spec 027).

These notes record the design decisions behind the implemented two-step recorder.

## 1. Two dialogs, not one — a mount-scoped orchestrator

- **Decision**: A **setup dialog** (device + destination) then a **recording dialog** (capture surface), coordinated by **`RecordFlow`**, which is **mounted only while the recorder is open**. Both dialogs are the vendored shadcn **`Dialog`** (Radix — focus trap, inert background, Esc dismiss = blocking modal, a11y for free).
- **Rationale**: The setup vs. capture concerns are distinct; splitting them keeps each dialog simple. Mounting `RecordFlow` only while open gives a clean lifecycle — **acquire the input on mount, dispose on unmount** — and resets all flow state per open **without** reset-on-open effects (which the `react-hooks/set-state-in-effect` rule forbids).
- **Alternatives considered**: One dialog with phases (the earlier iteration) — rejected: it crowds setup + capture and needs reset-in-effect. A persistent component gated by an `open` prop — rejected: needs manual reset/dispose plumbing.

## 2. Permission up front + live mic indicator

- **Decision**: `getUserMedia` is called when the **setup dialog opens** (via `createRecordingSession`). Until it resolves the dialog shows "requesting…"; on grant it shows a live **`InputLevelIndicator`** (a segmented "mic-working" bar). The **device list re-enumerates on grant** (labels only exist post-permission) and on `devicechange`.
- **Rationale**: Users want to confirm the mic works before committing (a video-call join screen). `enumerateDevices` returns empty labels before permission, so the selector must refresh once granted.
- **Alternatives considered**: Requesting permission on Record — rejected: blank device list, no pre-commit confidence.

## 3. Unified Web-Audio session

- **Decision**: One **`engine/recordingSession.ts`** over a single acquired stream: a `ChannelSplitter` → two `AnalyserNode`s give live **L/R levels**; a gated `ScriptProcessorNode` captures PCM with **begin / pause / resume / stop**; an `AudioBufferSourceNode` **plays** the captured take; an **`onFrame` tap** feeds the scrolling waveform. Pure `frameLevel` (peak/RMS) and `mergeChunks`/`exceedsTakeLimit` are reused.
- **Rationale**: One graph has all the samples — metering, capture, and playback stay consistent (no drift) and there's a single teardown. Mono input mirrors channel 0 to the right meter.
- **Alternatives considered**: Separate recorder + analyser + player graphs — rejected: duplicated input, drift risk, more teardown. `MediaRecorder` — rejected: no per-sample access, heavier than the existing PCM path. The `ScriptProcessor`→`AudioWorklet` upgrade remains deferred (unchanged interface).

## 4. Destination chosen in the popup — new file only

- **Decision**: The setup dialog embeds a compact folders-only tree (**`RecordFolderPicker`** over `useFolderRoots`/`useFolderContents`) plus a **file-name** input; the recorder records into a **new file** only. Empty-file / attach-to-existing support was **removed** at the user's request. The browser panel's folder selection is no longer used.
- **Rationale**: The user found relying on the browser-panel selection inconvenient and did not need the empty-file path; a single "record to a new file in a folder" flow is simpler.
- **Alternatives considered**: Empty-file + new-file (the earlier build) — dropped. Nesting the existing `DestinationPickerDialog` — rejected: dialog-in-dialog is awkward.

## 5. Idle-until-Record + professional transport

- **Decision**: The recording dialog opens **idle**; capture begins only on **Record**. The footer is **Record / Pause / Resume / Play / Save / Discard** + an input-device selector, each enabled per state, with an elapsed-time readout.
- **Rationale**: Opening idle prevents accidental captures; pause/resume/audition-then-keep is the essential recorder loop.
- **Alternatives considered**: Auto-recording on open — rejected: accidental takes. A single Stop that both saves — rejected: Save/Discard/Play give clearer control.

## 6. Save = new file, panel refresh, and no auto-play

- **Decision**: Save records a **new file** via the import endpoint (capture-only — **no EDL change**), then **invalidates `catalogKeys.contents(folderId)`** so the browser panel shows the file immediately. A failed save shows `save-failed` and keeps the take for retry. Starting a capture **stops any playback and does not auto-play** the existing tracks (records in silence).
- **Rationale**: The recorder is now a pure capture-to-library tool. The panel refresh removes the stale-time delay the user noticed after Save. The user explicitly did not want the existing tracks to play on record.
- **Alternatives considered**: Attaching to an empty file + appending a segment (the earlier build) — removed with empty-file support. Relying on query stale-time to refresh the panel — rejected (visible delay). Overdub monitoring playback — rejected by the user.

## 7. Waveform sizing — browser-default input

- **Decision**: Keep the browser's default input processing (auto-gain, echo/noise handling); draw the waveform's true (auto-gained) amplitude with **no display normalization**.
- **Rationale**: With auto-gain on, the signal is boosted so the waveform reads at a natural size. The user preferred keeping browser support and a naturally-sized waveform over raw capture.
- **Alternatives considered**: Raw capture (AGC/NS/EC off) — rejected: quieter signal → tiny waveform, which then needs a display normalizer the user rejected. A display normalizer (`normalizePeaks`) — implemented then removed at the user's request.

## 8. Back end & contracts — unchanged (reuse)

- **Decision**: No back-end change. Reuse **`POST /api/files/{id}/media`** (attach) and **`POST /api/folders/{id}/files/import`** (new file); EDL stays **envelope v5** (only the client placement rule changed). The only contract is the **UI contract** for the two dialogs (`contracts/record-dialog.md`).
- **Implication**: No `docs/api/` change, no migration, no new back-end tests; existing suites stay green.
