# Feature Specification: Record Dialog & Live Capture Waveform

**Feature Branch**: `028-record-dialog-waveform`

**Created**: 2026-07-11

**Status**: Implemented (two-step recorder rework)

**Input**: User description: "when click record button in editor panel, we show a pop up let we choose record into new file or an empty file, which track it will append (optional). That pop up also have button start record, and a wave form show audio data we are recording right now. another thing is track header should have fix height, don't let them have auto height right now" — refined during implementation into a professional **two-step** recorder (a setup dialog then a recording dialog with a footer transport, live waveform and stereo VU meter).

## Clarifications

### Session 2026-07-11 (initial)

- Q: What happens to the existing per-track inline controls (Sprint 19 arm toggle and per-track destination popover) once the dialog exists? → A: Remove them — the Record-button dialog becomes the sole entry point for starting a recording.
- Q: Which visualization should the dialog show for "audio we are recording right now"? → A: Both — a scrolling waveform of the captured audio AND a level/VU meter, shown together.
- Q: While a capture is running, how should the dialog behave relative to the editor timeline? → A: Blocking modal — the dialog blocks editor interaction until the take is kept or discarded.
- Q: When a take is kept, where on the target track's timeline is the recorded segment placed? → A: Appended after the last existing segment on that track (end of track), independent of playhead position.
- Q: For a "new file" recording (vs. an existing empty file), does the kept take also get placed as a segment on a track in the current edit? → A: New file only — recording into a new file creates the catalog file and does not modify the current edit's tracks.
- Q: How does overdub monitoring behave under the modal, and what if the editor is already playing when recording starts? → A: Starting a recording stops any in-progress editor playback and does NOT play the existing tracks — recording happens in silence (no auto-play).

### Session 2026-07-11 (two-step recorder rework)

- Q: Should the whole flow be one dialog, or split? → A: **Two dialogs** — a **setup** dialog (device + destination, chosen before capture) then a **recording** dialog (the actual capture surface).
- Q: When is microphone permission requested? → A: **Up front**, when the setup dialog opens — so a live "mic-working" input indicator is shown before the user commits (like a video-call join screen), not after pressing record.
- Q: Where is the destination chosen? → A: **Inside the setup popup** — an in-dialog folder tree picks the folder and a **new file** is created with a user-entered **file name**. (The editor's browser-panel selection is no longer used. See the later bullet — empty-file support was subsequently removed.)
- Q: Does capture start immediately when the recording dialog opens? → A: **No.** The recording dialog opens **idle**; capture begins only when the user presses **Record** in the footer.
- Q: What transport controls does the recording dialog have? → A: A professional footer — **Record**, **Pause**, **Resume**, **Play** (audition the take), **Save**, **Discard**, and an **input-device selector**.
- Q: What does the VU meter show? → A: **Stereo** — separate **left and right** channels.
- Q: Is the recorded input raw or processed? → A: The browser's default audio processing (auto-gain, etc.) is kept, so the captured signal is boosted and the waveform reads at a natural size (no display normalization).
- Q: Does the recording dialog still target a specific track? → A: No explicit track selector.
- Q: Are both "empty file" and "new file" destinations kept? → A: **No — empty-file support is removed.** The recorder records into a **new file** only (folder + file name), capture-to-library; it does not attach media to existing files and does not place anything on the timeline. (After saving, the browser panel is refreshed so the new file appears immediately.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set up a recording before capturing (Priority: P1)

A user presses the **Record** button in the editor. A **setup dialog** opens and immediately requests microphone access, showing a live **input-level indicator** so the user can confirm the mic is working before committing. In the same dialog the user picks the **input device** and the destination for a **new file** — choosing the **folder** from an in-dialog tree and typing a **file name**. Pressing **Continue** opens the recording dialog. No audio is captured yet.

**Why this priority**: This is the entry point and the core of the rework — permission up front, a working-mic indicator, and destination chosen in one place remove the friction of the old flow (arming a track, selecting a folder in the browser panel). Without it the rest has no home.

**Independent Test**: Press Record → the setup dialog opens and requests input; the mic indicator animates; pick a device, a folder and a file name; press Continue → the recording dialog appears. Dismissing before Continue creates nothing.

**Acceptance Scenarios**:

1. **Given** the editor is open, **When** the user presses Record, **Then** the setup dialog opens and microphone access is requested up front.
2. **Given** access is granted, **When** the user views the dialog, **Then** a live input-level indicator reflects the incoming sound.
3. **Given** the dialog is open, **When** the user opens the input-device selector, **Then** available devices are listed (with real labels once permission is granted) and one can be chosen.
4. **Given** the dialog is open, **When** the user selects a folder in the in-dialog tree and types a file name, **Then** Continue becomes available.
5. **Given** a folder and file name are set, **When** the user presses Continue, **Then** the recording dialog opens (idle) and nothing has been recorded.
6. **Given** microphone access is denied or no device exists, **When** the user views the dialog, **Then** a clear message is shown and Continue cannot proceed to capture.

### User Story 2 - Record with a professional transport (Priority: P1)

The recording dialog opens **idle** — nothing is captured until the user presses **Record** in the footer. The footer is a professional transport: **Record** to start, **Pause** and **Resume**, **Play** to audition the captured take, **Save** to persist it, **Discard** to throw it away, plus an **input-device selector**. An elapsed-time readout shows how long has been captured.

**Why this priority**: Recording, pausing, auditioning and then deciding to keep or discard is the essential recorder workflow; opening idle (not auto-recording) prevents accidental captures.

**Independent Test**: In the recording dialog, confirm nothing records until Record is pressed; Record → Pause → Resume adjust capture; Play auditions the take; Save persists; Discard writes nothing.

**Acceptance Scenarios**:

1. **Given** the recording dialog just opened, **When** the user looks at it, **Then** it is idle (not recording) until Record is pressed.
2. **Given** the user presses Record, **When** capture is running, **Then** Pause is offered and the elapsed time advances.
3. **Given** a take is paused, **When** the user presses Resume, **Then** capture continues; **When** the user presses Play, **Then** the captured take is auditioned.
4. **Given** a captured take, **When** the user presses Save, **Then** the take is saved as a new file in the chosen folder with the chosen name, the dialog closes, and the file appears in the browser panel immediately.
5. **Given** a captured take, **When** the user presses Discard (or dismisses the dialog), **Then** nothing is persisted.
6. **Given** a saved take, **When** it is written, **Then** it creates the new catalog file only and does not modify the current edit's tracks (capture-only).

### User Story 3 - See the audio as it is captured (Priority: P2)

While recording, the dialog shows, together, a **full-width scrolling waveform** of the captured audio and a **stereo (left/right) VU meter** of the incoming signal, both updating in real time, so the user can tell at a glance whether the microphone is live, silent, or clipping, and how the two channels compare.

**Why this priority**: Recording blind is error-prone; the waveform and stereo meter give continuous visible confirmation. It depends on US1/US2 to provide the dialog and capture.

**Independent Test**: Start a capture and confirm both the scrolling waveform and the L/R meter animate with sound and read flat/floor on silence; both stop when capture stops.

**Acceptance Scenarios**:

1. **Given** a capture is running, **When** audio is present, **Then** the scrolling waveform grows and both meter channels move.
2. **Given** a capture with no signal, **When** the user observes the dialog, **Then** the waveform is flat and the meter sits at its floor (not frozen/blank).
3. **Given** capture stops, **When** the user looks at the dialog, **Then** the waveform and meter stop updating.
4. **Given** access is denied or unavailable, **When** the user tries to record, **Then** a clear message is shown instead of an empty/frozen visualization.

### User Story 4 - Track headers keep a consistent, fixed height (Priority: P4)

Every track header renders at the same fixed height (its lane row height) and never grows to fit its controls or overruns the adjacent lane, keeping the header column and timeline lanes aligned and readable across any number of tracks.

**Why this priority**: A focused, independent layout-correctness fix that ships on its own but directly affects the editor's usability.

**Independent Test**: Render the editor with several tracks (incl. ≥8) whose headers carry different content and confirm every header is the same fixed height, aligned with its lane, with no overlap.

**Acceptance Scenarios**:

1. **Given** a track header with many controls, **When** it renders, **Then** its height equals the fixed track-row height and does not expand to fit its contents.
2. **Given** multiple tracks with differing content, **When** the editor renders, **Then** all headers share the same height and stay aligned with their lanes.
3. **Given** a header at its fixed height, **When** its controls do not all fit, **Then** they remain reachable without increasing the header height or overlapping the lane.

### Edge Cases

- What happens when **saving the new file fails** (network/server)? The recording dialog shows a clear message and keeps the take so the user can retry Save or discard.
- What happens when the user **closes the recording dialog mid-capture**? The take is discarded (a capture is never silently persisted).
- What happens when a capture **exceeds the maximum supported take size**? Capture stops safely, keeping what was captured.
- What happens when **no audio input devices are available** or permission is not yet granted? The setup dialog indicates this and does not proceed to capture; the input-device list re-enumerates (with real labels) once permission is granted, and reacts to devices being plugged/unplugged.
- What happens when the **editor is already playing** when the user starts a recording? Playback is stopped as capture begins, and no playback is started — recording happens in silence.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Pressing the Record button in the editor (or its keyboard shortcut) MUST open the recording **setup dialog** rather than immediately starting a capture.
- **FR-002**: The setup dialog MUST request microphone access **up front** (on open) and MUST show a live input-level indicator once access is granted.
- **FR-003**: The setup dialog MUST let the user select the **input device**; the device list MUST show real labels once permission is granted and update when devices are added/removed.
- **FR-004**: The setup dialog MUST let the user choose the destination for a **new file** by selecting the **folder** from an in-dialog folder tree (not the browser panel's selection). (Empty-file/attach-to-existing recording is not supported.)
- **FR-005**: The setup dialog MUST offer a **file-name** field for the new file; Continue MUST require a folder and a non-empty name.
- **FR-006**: Pressing **Continue** MUST open the **recording dialog** without starting any capture; dismissing the setup dialog before Continue MUST create nothing.
- **FR-007**: The recording dialog MUST open **idle** — audio MUST NOT be captured until the user presses **Record** in the footer.
- **FR-008**: The recording-dialog footer MUST provide **Record**, **Pause**, **Resume**, **Play** (audition the captured take), **Save**, **Discard**, and an **input-device selector**, with each control enabled only when applicable to the current state.
- **FR-009**: The recording dialog MUST show an **elapsed-time** readout of the captured length.
- **FR-010**: While a capture is running, the dialog MUST display **both** a full-width scrolling **waveform** of the captured audio and a **stereo (left/right) VU meter** of the incoming signal, both updating in real time; both MUST distinguish an active signal from silence and stop updating when capture stops.
- **FR-011**: **Save** MUST create a **new file** with the recorded audio in the chosen folder with the chosen name (capture-only — no change to the current edit's tracks), and MUST refresh the browser panel so the new file appears immediately (no stale-time wait).
- **FR-012**: If saving fails, the dialog MUST surface a clear message and keep the take available to retry Save or discard.
- **FR-013**: **Discard**, or dismissing the recording dialog, MUST leave the editor unchanged and persist nothing.
- **FR-014**: Every track header MUST render at a single fixed height that does not grow to fit its contents.
- **FR-015**: All track headers MUST share the same height and stay aligned with their timeline lanes, with no header overlapping adjacent lane content.
- **FR-016**: When a track header's controls exceed its fixed height, the controls MUST remain reachable without increasing the header height.
- **FR-017**: The dialogs and their controls MUST be keyboard operable, expose accessible labels, behave as blocking modals (focus trap, inert background), and be localized (English + Vietnamese).
- **FR-018**: The recorder MUST be the sole entry point for starting a recording; the previous per-track inline arm toggle and per-track destination popover MUST be removed.
- **FR-019**: The setup dialog MUST surface a clear, actionable message when microphone access is denied or no input device is available, instead of an empty or frozen indicator.
- **FR-020**: Both dialogs MUST be sized to comfortably show their content (the recording dialog wide enough for the full-width waveform), scrolling within a bounded height rather than overflowing the viewport.
- **FR-021**: Starting a capture MUST stop any in-progress editor playback and MUST NOT start any playback of the existing tracks — recording happens in silence (no auto-play).

### Key Entities *(include if feature involves data)*

- **Recording Session**: The single live audio pipeline acquired when the setup dialog opens — provides the live stereo input levels and the capture (begin / pause / resume / stop) and playback of the take; shared across both dialogs; never persisted.
- **Recording Destination**: The chosen target — a **new file** (folder + file name).
- **Captured Take**: The transient captured audio (per-channel PCM + sample rate) pending Save or Discard; a saved take becomes a new catalog file only (it does not touch the timeline).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From pressing Record, a user can grant access, confirm the mic is working, choose a destination and reach the recording dialog without leaving the popup or the editor panel.
- **SC-002**: In 100% of captures with a working input, the scrolling waveform and both VU channels begin reflecting incoming audio within 1 second of pressing Record.
- **SC-003**: 95% of first-time users correctly identify, from the input indicator / waveform / meter, whether audio is being captured or the input is silent.
- **SC-004**: 100% of saved takes are written as a new file to the exact folder and name chosen, modify no track, and appear in the browser panel immediately after Save — zero misrouted recordings.
- **SC-005**: Across any number of tracks and control combinations, 100% of track headers render at the same fixed height with no header overlapping its lane.
- **SC-006**: A failed save is explained and the take is retained for retry in 100% of cases, with no partial/duplicate file left behind on the client side.

## Assumptions

- This feature **reworks the Sprint-19 recording entry point** into a two-step recorder that records into a **new file only**; it reuses the existing import endpoint for the new file, requires no back-end change, no database migration, and no EDL envelope change, and does not modify the timeline.
- Microphone access is requested when the setup dialog opens (up front); the input-device list shows real labels only after access is granted, so it re-enumerates on grant and on device add/remove.
- A "new file" is created in the folder chosen in the setup dialog, with the user-entered file name; after Save, the browser panel's folder query is refreshed so the file appears at once.
- The recorder does not place anything on the timeline; there is no track selector.
- The captured audio uses the browser's default input processing (auto-gain, echo/noise handling), so the signal is boosted and the waveform reads at a natural size without display normalization.
- The live waveform and stereo VU meter are for monitoring only; they are not persisted and do not change the saved media.
- The maximum take size follows the existing 2 GiB media limit; recording happens in silence (existing tracks are not played back during a take).
