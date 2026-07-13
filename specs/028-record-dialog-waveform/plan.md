# Implementation Plan: Record Dialog & Live Capture Waveform

**Branch**: `026-editor-segment-editing` (spec directory `028-record-dialog-waveform`) | **Date**: 2026-07-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/028-record-dialog-waveform/spec.md`

## Summary

Spec 028 **reworks the Sprint-19 recording entry point** into a professional **two-step recorder** launched from the transport Record button, and fixes the multitrack **track-header height**. Four prioritized stories: **(US1)** Record opens a **setup dialog** that requests microphone access **up front** (with a live "mic-working" input indicator), lets the user pick the **input device** and the destination for a **new file** — choosing the **folder** from an in-dialog folder tree and typing a **file name** — then **Continue** opens the recording dialog; **(US2)** the **recording dialog** opens **idle** and captures only when **Record** is pressed, with a professional footer transport — **Record / Pause / Resume / Play / Save / Discard** plus an **input-device selector** — and an elapsed-time readout; **(US3)** while capturing it shows **both** a full-width **scrolling waveform** and a **stereo (L/R) VU meter**, live; **(US4)** every **track header renders at a single fixed height** so headers never grow to fit their controls or overrun the lane.

Behavior settled during the rework: microphone permission is requested when the setup dialog opens (so the device list gets real labels and the indicator is live before committing); the destination is chosen **inside the popup** (folder tree + a **file name**), not from the browser panel; the recorder records into a **new file only** (capture-only — the timeline is untouched) and **refreshes the folder's contents query** on Save so the file appears at once (empty-file/attach-to-existing was removed at the user's request); starting a capture **stops any playback and does not auto-play** the existing tracks (records in silence); the captured input keeps the browser's default processing (auto-gain), so the waveform reads at a natural size.

Technical approach — **front-end only; no back-end delta, no migration, no EDL change.** Persistence reuses the **import** endpoint **unchanged** (`POST /api/folders/{id}/files/import`, with the user's file name); after Save the client **invalidates `catalogKeys.contents(folderId)`** so the browser panel refreshes immediately. The recorder is capture-to-file only — the **EDL is untouched** (the `keepRecording`/`trackEndFrames` primitives remain latent but unused). The capture core is a **unified Web-Audio `engine/recordingSession.ts`**: one acquired `getUserMedia` stream feeds per-channel **analysers** (live L/R levels) and a gated **ScriptProcessor** capture (begin / pause / resume / stop) plus **AudioBuffer playback** of the take; a live-sample **tap** feeds the scrolling waveform (via the pure `engine/liveMeter.ts` rolling-peaks accumulator + the shared `drawWaveform`). The UI is built from vendored shadcn **`Dialog`** (Radix — focus trap + inert background, a11y for free): **`RecordSetupDialog`** (device + in-dialog `RecordFolderPicker` + empty/new destination + file name + `InputLevelIndicator`) and **`RecordingDialog`** (footer transport, `StereoVuMeter`, `LiveCaptureWaveform`, elapsed time). **`RecordFlow`** orchestrates the two steps and the single session (mounted only while open → acquire on mount, dispose on unmount) and, on Save, imports the new file and invalidates its folder query. The Sprint-19 **inline arm toggle, per-track destination popover, the single-dialog `RecordDialog`, and the `recordingStore`/`useRecording` are removed** (FR-018); `TrackControls` is back to levels + delete. The whole surface stays behind the existing **`Editor`** flag; persistence rides the accepted **`Media`** flag; faults stay contained to the Editor panel.

## Technical Context

**Language/Version**: Front end **React 19 + TypeScript (strict)** under `apps/web` (Vite). **No back-end change** this spec. Unchanged stack from features 002–027.

**Primary Dependencies**: Existing only — **no new dependency**. Web Audio API (`AudioContext`, `MediaStreamAudioSourceNode`, `ScriptProcessorNode` capture — same as Sprint 19), `navigator.mediaDevices.getUserMedia`/`enumerateDevices`, vendored **shadcn `Dialog`** (Radix Dialog primitive, already in `@components/ui/dialog`), **lucide-react**, Zustand, TanStack Query (folder tree via `useFolderRoots`/`useFolderContents`), Zod (`editorSchemas`, unchanged), react-i18next. Live visualization reuses in-repo pure code (`engine/waveform.ts`, `WaveformView` draw routine) and the `LevelMeter` component.

**Storage**: **No schema migration, no envelope change.** A saved take is a new file (**import**) — PCM WAV bytes in `IMediaStore` + a new `catalog.files` + `catalog.file_media` row, exactly as Sprint 9. The **EDL** is **untouched** by the recorder (capture-only) and stays envelope **v5**. After Save the client **invalidates the folder's contents query** so the panel refreshes. Dialog selections, capture buffers, live level/peaks, and the in-flight take are **runtime-only**.

**Testing**: Test-first (Principle VIII), **front-end only (Vitest/RTL)**. Pure modules first: the **live-level/peaks helpers** (`frameLevel` peak+RMS; rolling scrolling-peaks accumulator — no DOM), the **append placement** (`trackEndFrames` + `keepRecording` lands the take after the active track's content, snaps to no-overlap, undoable), and **`formatElapsed`**. Then component/flow tests with the **`recordingSession` engine, `recordingApi`, folder hooks and `getUserMedia`/`enumerateDevices` mocked**: **`RecordingDialog`** (presentational) — footer transport shows/enables the right controls per status (idle/recording/paused), Play/Stop-play, Save/Discard invoke handlers, elapsed renders, waveform + stereo L/R VU present; **`RecordFlow`** (integration via `TransportBar`) — Record opens the setup dialog and **acquires input up front** (permission), the mic indicator is live, the **destination is chosen in-popup** (folder tree + file name), Continue opens the recording dialog **idle**, Record starts capture, **Save records a new file** (capture-only — no track change) and refreshes the folder. **US4**: RTL/geometry assertion that every track header has the fixed lane-row height regardless of control count and does not overlap the lane. **Back end: no new tests** — the reused endpoints/handlers are unchanged and already covered by Sprint-19 suites (must stay green).

**Target Platform**: Evergreen browsers (Web Audio + `getUserMedia` + Canvas/DOM). Secure context (HTTPS/localhost) required for microphone access. No back-end target change.

**Project Type**: Web-application monorepo — this spec touches **`apps/web/`** only (editor feature + i18n + tests), plus **`docs/architecture/`**. **No `src/`, no `infrastructure/`, no `docs/api/` change.**

**Performance Goals**: Live visualization is smooth and cheap — the meter + scrolling waveform update at most once per animation frame (rAF-coalesced), each redraw O(capture-block) for the level and O(canvas-width) for the waveform draw (the same pure routine already used for static clips). Capture path is unchanged from Sprint 19 (the Principle V latency budget was that sprint's gate and is not re-opened here). No perceptible UI jank while a take runs; the modal blocks editor interaction so no background re-render competes.

**Constraints**: Non-destructive (Principle IV) — a saved take only creates a **new file** (import); it never mutates existing media and never touches the EDL/timeline; a discarded take persists nothing. FR-020 blocking modal via Radix Dialog (focus trap, `aria-modal`, inert background, Esc-to-dismiss). Capture ≤ 2 GiB (existing limit). Behind the `Editor` flag (persistence under `Media`); faults contained. Visual fidelity to §XV.a (dense functional canvas): the meter keeps the justified green→amber→red exception; the waveform uses the `--waveform` token; DPR-crisp; dark + light. Microphone consent + graceful denial; keyboard-operable + accessible labels + tooltips (§VI); en + vi i18n (§VII).

**Scale/Scope**: Small tier carried forward — one modal, one in-flight take, a folder tree, ≥8-track edits for the US4 header-height check. Client-side capture; the server does one streamed media write per kept take (as import), so ≥10 concurrent users are unaffected.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Four prioritized stories, each demoable alone: US1 setup dialog (device + new-file destination); US2 recording transport; US3 live waveform + stereo VU; US4 fixed header height (ships independently — pure layout fix) | PASS |
| II | Standard Sample Media | Existing tracks use the fixed sample set; a recorded take is captured live (synthetic stream in tests) and verified by placement/playback of what was captured | PASS |
| III | Feature Flags & Zero Regression | Reuses the `Editor` flag for the whole surface; persistence rides the accepted `Media` flag; the reused endpoints are byte-for-byte unchanged so back-end suites stay green; removed inline controls + rewired tests keep the FE suite green (SC on zero misrouted takes) | PASS |
| IV | Non-Destructive Editing by Default | A saved take only creates a new file (import); it never mutates existing media and never touches the EDL/timeline; a discarded take writes nothing; dialog/device/capture state stays off the undo stack | PASS |
| V | Performance Budgets | Capture path unchanged from Sprint 19 (its latency gate is not re-opened); the only new runtime cost is the live meter+waveform, rAF-coalesced and O(block)/O(width) per frame — measured-not-premature, no new budget risk | PASS |
| VI | Repository Architecture & API-First | **No new endpoint, no contract change** — reuses `POST /api/files/{id}/media` and the import endpoint unchanged; EDL stays envelope v5 (no field change). Front-end-only change under `apps/`; a **UI contract** for the dialog is documented in `contracts/record-dialog.md` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for the two-step recorder, new-file-only capture + folder-query refresh, and fixed header height; manual UI checklist before done | PASS |
| VIII | Test-First | Pure helpers (live level/peaks, `trackEndFrames` placement) and the RecordDialog/US4 component tests written red before implementation, ordered per story | PASS |

**Front-end (constitution-frontend.md + §XV / §XV.a)**: **Reuse before building** (§I) — the blocking modals are the vendored shadcn **`Dialog`** (Radix); the waveform reuses the pure `drawWaveform`; the folder picker reuses `useFolderRoots`/`useFolderContents`. Capture is a **glue** engine (`recordingSession.ts`) over **pure** helpers (`liveMeter.ts`, `edlModel.ts`), unit-tested without a DOM. Flow/session state is **mount-scoped local state** in `RecordFlow` — no store (kept as local as possible, §III); folder data stays in **TanStack Query** (§III), and Save **invalidates** the affected folder's contents query (§III write-then-invalidate). Typed props, no `any` (§II). Keyboard-operable + accessible modals with focus management (§VI), tooltips on icon buttons, en + vi i18n (§VII), theme tokens only (§VIII), flat dense canvas per §XV.a. **Deleting** the Sprint-19 inline controls + the single-dialog build is refactor-toward-standards (§XI), done with tests green. **No violations.**

**Back-end**: **No change.** No domain, application, infrastructure, or API edit; the reused import endpoint and its handlers/tests are untouched. Nothing to gate against `constitution-csharp-backend.md`.

**Result**: No violations pre-design. The deliberate choices (unified session, mount-scoped `RecordFlow`, permission-up-front, new-file-only, browser-default input) are recorded in Complexity Tracking, consistent with research §1–§7.

## Project Structure

### Documentation (this feature)

```text
specs/028-record-dialog-waveform/
├── plan.md              # This file
├── research.md          # Phase 0 output (modal, live-visualization tap, placement, control removal)
├── data-model.md        # Phase 1 output (runtime state: dialog session + simplified recordingStore)
├── quickstart.md        # Phase 1 output (manual validation per story)
├── contracts/
│   └── record-dialog.md # UI contract for the RecordDialog (states, props, a11y) — no API contract (reuse 027)
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify, clarified ×2)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits; ~~struck~~ = deleted.

```text
apps/web/src/features/editor/
├── RecordFlow.tsx                    # NEW: orchestrates the two-step recorder + the single session
│                                      #   (mounted only while open → acquire on mount, dispose on unmount);
│                                      #   holds capture status, feeds the waveform tap, persists on Save
├── RecordSetupDialog.tsx             # NEW: step 1 — device select, in-dialog folder tree + new-file name,
│                                      #   live mic indicator, Continue (US1)
├── RecordingDialog.tsx               # NEW: step 2 — idle-until-Record; footer transport (Record/Pause/
│                                      #   Resume/Play/Save/Discard + device select); waveform + stereo VU;
│                                      #   elapsed time (US2/US3)
├── RecordFolderPicker.tsx            # NEW: compact in-dialog folders-only tree (useFolderRoots/Contents)
├── DeviceSelect.tsx                  # NEW: controlled input-device selector; re-enumerates on refreshKey
│                                      #   (labels appear after permission) + devicechange
├── StereoVuMeter.tsx                 # NEW: horizontal L/R VU channels (green→amber→red, §XV.a exception)
├── InputLevelIndicator.tsx          # NEW: compact "mic-working" segmented indicator for the setup dialog
├── LiveCaptureWaveform.tsx           # NEW: DPR-crisp <canvas> scrolling waveform (reuses drawWaveform)
├── recordConfig.ts                   # NEW: RecordConfig (destination + file name) + RecordingError type
├── useSessionLevels.ts               # NEW: rAF poll of the session's live L/R levels (change-guarded)
├── useElapsedSeconds.ts              # NEW: rAF poll of captured length → whole seconds; formatElapsed
├── useLivePeaks.ts                   # NEW: rAF poll of the rolling peaks accumulator → Peaks
├── engine/recordingSession.ts        # NEW glue: one getUserMedia stream → analysers (L/R levels) +
│                                      #   gated ScriptProcessor capture (begin/pause/resume/stop) +
│                                      #   AudioBuffer playback; onFrame tap for the waveform
├── engine/liveMeter.ts               # NEW pure: frameLevel(block) → {peak,rms}; rolling scrolling-peaks
│                                      #   accumulator (blockColumn/appendColumn/toPeaks) — no DOM
├── engine/recorder.ts                # KEPT: mergeChunks + exceedsTakeLimit (pure) reused by the session
├── engine/edlModel.ts                # trackEndFrames(edl, trackIndex) — latent (recorder no longer places)
├── editorStore.ts                    # keepRecording append — latent (recorder is capture-only now)
├── RecordFlow.tsx (persist)          # EDIT: import new file + invalidate catalogKeys.contents(folderId)
├── platform.ts                       # KEPT: requestInput/listInputDevices (browser-default audio)
├── recordingController.ts            # EDIT: the 'R' shortcut OPENS the recorder (register open)
├── useEditorShortcuts.ts             # EDIT: 'R' opens the recorder (flag+focus guarded)
├── TransportBar.tsx                  # EDIT: Record button mounts RecordFlow while open
├── TrackControls.tsx                 # EDIT: back to TrackLevels + delete (arm/destination removed, FR-018)
├── EditTimeline.tsx                  # EDIT (US4): pin header column to the lane row height (overflow-y-auto)
├── ~~RecordDialog.tsx~~              # DELETE: superseded by the two-step flow
├── ~~useRecording.ts~~               # DELETE: superseded by RecordFlow + recordingSession
├── ~~recordingStore.ts~~             # DELETE: arming/destinations gone; state now in RecordFlow
├── ~~InputDevicePicker.tsx~~         # DELETE: replaced by DeviceSelect
├── ~~RecordingControls.tsx~~         # DELETE: subsumed by the flow
└── ~~RecordDestinationControl.tsx~~  # DELETE: destination now in the setup dialog

apps/web/src/i18n/locales/{en,vi}.json # EDIT: setup/recording titles, device, folder/file/name, transport
                                        #   (record/pause/resume/play/stop/save/discard), meter L/R, elapsed,
                                        #   silence/denied/conflict; pruned removed-control keys

apps/web/tests/editor/
├── liveMeter.test.ts                 # NEW: frameLevel peak/RMS; scrolling-peaks accumulator cap/append
├── recordingDialog.test.tsx          # NEW: footer transport per status; waveform + stereo VU; formatElapsed
├── recordFlow.test.tsx               # NEW: two-step flow (permission up front → destination in popup →
│                                      #   idle-until-Record → Save appends; new-file capture-only) — session mocked
├── trackHeaderHeight.test.tsx        # NEW (US4): fixed header height across control counts; no overlap
├── recordingKeep.test.ts             # EDIT: keepRecording append placement (store logic)
├── recordingController.test.ts       # EDIT: 'R' opens the recorder
├── keyboard.test.tsx                 # EDIT: Record button always enabled (opens the recorder)
└── EditorApp.inert.test.tsx          # EDIT: Record is live and opens the recorder
```

**Structure Decision**: Reuse the established editor feature layout under `apps/web/src/features/editor/`. Capture is a single **glue** engine (`recordingSession.ts`) over the pure `liveMeter.ts`/`edlModel.ts`; the UI composes vendored shadcn `Dialog` + in-dialog folder tree + the meter/waveform components; `RecordFlow` owns the session lifecycle and transient flow state (mount-scoped, no store). No new top-level directories; no back-end or infra paths.

## Complexity Tracking

> Only deliberate choices worth recording; no Constitution violations to justify.

| Choice | Why | Simpler / other alternative rejected because |
|--------|-----|-------------------------------------|
| A **single unified `recordingSession`** (levels + capture + playback in one graph) | One acquired stream drives metering, gated capture, and take playback with no drift between what's metered and what's recorded | Separate recorder + analyser + player graphs duplicate the input and risk drift; more teardown to coordinate |
| **Mount-scoped `RecordFlow`** (mounted only while open) holding flow state | Mount → acquire (permission up front) / unmount → dispose is a clean lifecycle and resets state each open without reset-in-effect | A persistent component + `open` prop needs reset-on-open effects (set-state-in-effect) and manual dispose plumbing |
| **Permission requested on setup-dialog open**, device list re-enumerated on grant | Device labels only exist after permission; the mic indicator must be live before committing | Requesting on Record gives a blank/label-less device list and no pre-commit confidence check |
| **New-file only, capture-to-library** (empty-file/attach removed) | The user did not need empty-file; a single "record to a new file in a folder" flow is simpler and never touches the timeline. Save invalidates the folder query so the panel refreshes at once | Keeping empty-file + append placement adds a whole destination path, conflict handling, and EDL mutation the user didn't want |
| Keep the browser's **default input processing** (auto-gain) | The user preferred a naturally-sized waveform and browser support over raw capture | Raw capture (AGC off) is quieter → tiny waveform, which then needs display normalization the user rejected |
