# Manual UI Checklist: Two-Step Recorder & Live Capture Waveform

**Feature**: `specs/028-record-dialog-waveform` · Front-end only. Run on a real microphone in a secure
context (localhost) with the `Editor` + `Media` flags on. These items need a browser (jsdom can't cover
live audio, canvas pixels, focus-trap, permission prompts, or dark/light rendering); the automated
Vitest suite covers the rest.

## US1 — Setup dialog
- [ ] The transport **Record** button (and the **R** shortcut) open the **setup dialog**.
- [ ] The browser prompts for **microphone access on open** (up front).
- [ ] After Allow, the **input-level indicator** animates with sound; the **device list** shows real device names (re-enumerated on grant).
- [ ] Plugging/unplugging a mic updates the device list.
- [ ] Denying access (or no device) shows a clear message and Continue does not proceed.
- [ ] The **folder tree** selects a folder in-dialog; **Empty file** lists only media-less files (a "no empty files" message when none); **New file** offers a **file-name** field.
- [ ] **Continue** opens the recording dialog; dismissing before Continue creates nothing.

## US2 — Recording dialog transport
- [ ] The recording dialog opens **idle** — nothing records until **Record** is pressed.
- [ ] **Record** starts capture and the elapsed time advances; **Pause** then **Resume** work.
- [ ] **Play** auditions the captured take; **Stop playback** halts it.
- [ ] **Save** creates the **new file** (capture-only, no track change), closes, and the file appears in the browser panel **immediately**.
- [ ] **Discard** / dismiss persists nothing.
- [ ] A failed save shows a message and keeps the take for retry.
- [ ] The **device selector** switches inputs while idle (disabled while recording).

## US3 — Live waveform + stereo VU
- [ ] While recording, the **full-width waveform** grows and both **L/R VU** channels move with the input.
- [ ] Silence → flat waveform + meter at floor; stop → both freeze.
- [ ] The waveform reads at a natural size (browser auto-gain on).

## US4 — Fixed-height track headers
- [ ] With several tracks (incl. an **≥8-track** edit) and varying content, every header is the **same fixed height**, aligned with its lane, with **no header overlapping** the lane.

## Cross-cutting
- [ ] Both dialogs are **sized to their content** (the recording dialog is wide; content scrolls within a bounded height, never overflows the viewport).
- [ ] **Keyboard**: both dialogs fully operable; focus trapped; returns to the Record button on close.
- [ ] **Tooltips** on the icon buttons (Record/Pause/Resume/Play/Save/Discard) show their action label.
- [ ] Starting a capture **stops any playback** and does **not** play the existing tracks.
- [ ] **Dark + light** both render the dialogs, waveform (`--waveform`), and meter (green→amber→red) correctly.
- [ ] **English + Vietnamese**: every string localized (titles, device, folder/file/name, transport, meter L/R, elapsed, silence/denied/conflict); Vietnamese diacritics intact.
