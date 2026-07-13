# UI Contract: Two-Step Recorder

Feature: `specs/028-record-dialog-waveform` · Front-end only. **No HTTP API contract** — persistence reuses Sprint-19 endpoints unchanged (`POST /api/files/{id}/media`, `POST /api/folders/{id}/files/import`); see `specs/027-editor-recording/contracts/`. This documents the **component contract** for the two-step recorder.

## Orchestrator: `RecordFlow`

**Purpose**: The sole entry point for recording (FR-001/FR-018). Mounted only while open; on mount it **acquires the input** (permission up front) via a `RecordingSession`, and disposes it on unmount. Renders the setup dialog, then the recording dialog; persists on Save.

**Props**: `{ onClose: () => void }` — invoked to close the recorder (Continue never closes; Cancel/Discard/Save/dismiss do).

**Owns**: the single `RecordingSession` (ref), the capture status, the destination `RecordConfig`, and the rolling waveform peaks (ref, fed by the session `onFrame` tap).

## Step 1 — `RecordSetupDialog`

Blocking modal (shadcn `Dialog`) sized `max-w-lg`, scrolls within `max-h-[85vh]`.

**Props**: `{ open, onCancel, level, deviceId, onDeviceChange, ready, error, onContinue(config) }`.

**Renders**:
- **Input device** selector (`DeviceSelect`, re-enumerates on `refreshKey={ready}`).
- Permission state: "requesting…" until `ready`; then a live **`InputLevelIndicator`**; or a localized error (denied / no-device / insecure / unavailable, FR-019).
- **`RecordFolderPicker`** (in-dialog folders-only tree) → selected folder, and a **file-name** input for the new file (FR-004/005). (No empty-file / attach-to-existing option.)
- **Cancel** / **Continue** (Continue enabled only when `ready`, a folder is selected, and the name is non-empty; FR-006).

**Behavior**: Dismiss / Cancel → `onCancel` (nothing created). Continue → `onContinue({ destination })`.

## Step 2 — `RecordingDialog`

Blocking modal sized `max-w-4xl` (`w-[95vw]` on phones), scrolls within `max-h-[90vh]` (FR-020). Opens **idle**.

**Props**: `{ open, fileName, level, peaks, elapsedSeconds, status, hasCapture, isPlaying, deviceId, onDeviceChange, error, onRecord, onPause, onResume, onPlay, onStopPlay, onSave, onDiscard }`.

**Renders**:
- **Elapsed time** (`formatElapsed`), with a pulsing dot while recording (FR-009).
- Full-width **`LiveCaptureWaveform`** + horizontal **`StereoVuMeter`** (L/R), live (FR-010).
- Footer transport (FR-008), enabled per `status`:
  - **Record** (idle) → **Pause** (recording) → **Resume** (paused).
  - **Play** / **Stop playback** — enabled when `hasCapture && status !== 'recording'`.
  - **Save** — enabled when `hasCapture`.
  - **Discard** — always.
  - **`DeviceSelect`** — enabled only when idle.
- Localized error (save-failed, FR-012).

**Behavior**: Record → `onRecord` (capture starts only now, FR-007). Save → `onSave` records a **new file** (import), refreshes the folder's contents query, then closes (FR-011); a failed save shows `save-failed` and keeps the take (FR-012). Discard / dismiss → `onDiscard` (nothing persisted, FR-013).

## Accessibility (§VI, non-negotiable)
- Both dialogs have accessible titles, trap focus, block the background, and return focus to the Record button on close.
- Every icon button has a tooltip + accessible name; the input indicator and each VU channel expose `role="meter"` with `aria-valuenow`; the waveform canvas has an `aria-label`.
- Fully keyboard operable; visible focus; en + vi i18n for every string (FR-017).

## Engine contract — `engine/recordingSession.ts`
`createRecordingSession(deviceId, { onFrame? }?, AudioContextCtor?) → Promise<RecordingSession>`:
`{ sampleRate, levels(): {left,right}, beginCapture(), pause(), resume(), isCapturing(), isPaused(), hasCapture(), capturedFrames(), stopCapture(): {channels, sampleRate}, play(onEnded?), stopPlay(), isPlaying(), dispose() }`. The `onFrame(block)` tap feeds the scrolling waveform. Rejects with `InputAccessException` if access is refused.
