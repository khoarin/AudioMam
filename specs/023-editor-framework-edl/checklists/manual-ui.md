# Manual UI Test Checklist: Editor Framework & EDL Model

**Feature**: 023-editor-framework-edl | **Created**: 2026-07-09

Plain-language steps a tester runs in the real UI to validate the feature (constitution DoD). Use the
standard sample media (PCM WAV, BWF, MPEG-1 Layer II) plus one long-duration file. Prerequisite:
**apply the V10 migration before starting the API**, the `Editor` flag on, and sign in as the test user.

## US1 — Bring a file in and see its waveform

- [ ] Open the Editor panel → it shows an empty-edit message ("No audio in this edit").
- [ ] On a **PCM WAV** file, use **Open in editor** (row actions menu) → a segment appears with a waveform on a ruler matching the file's duration.
- [ ] Repeat for a **BWF** file and an **MPEG-1 Layer II** file (each into a New edit) → a correct waveform renders for each; the MP2 file decodes and looks like the others.
- [ ] Click **New edit** → the editor clears to the empty state with no leftover waveform.
- [ ] Try **Open in editor** on an entry with no audio → no such action is offered (or a clear message appears); the current edit is untouched.

## US2 — Build a non-destructive edit

- [ ] With one segment present, **drag** a second file from the file browser onto the editor → a drop hint shows, and on drop a new segment is added at time 0, snapped past the first.
- [ ] Drag a segment to a new position → gaps are allowed; dragging it onto another segment is prevented (it does not overlap). Arrow keys nudge a focused segment; nudging into an overlap is rejected and announced.
- [ ] Confirm the source files on disk are unchanged (size/modified time) after adding/arranging.
- [ ] Build an edit of ≥3 segments from 2+ files.

## US3 — Save and reopen

- [ ] Click **Save**, enter a name (e.g. `Bản tin tối` to check Vietnamese), confirm → a "Saved" toast; the name shows in the toolbar without the dirty dot.
- [ ] Open the **Open** menu → the saved edit is listed. Click **New edit**, then open the saved edit → all segments, positions and names are restored.
- [ ] Change the edit, **Save** under the **same** name → the Open list still shows one entry (upsert, no duplicate).
- [ ] **Rename** a saved edit from the Open menu → the new name shows; renaming onto an existing name shows a conflict message.
- [ ] **Delete** a saved edit → it disappears from the Open list.
- [ ] Delete a source file referenced by a saved edit, then reopen that edit → the edit still loads; the segment(s) whose source is gone are flagged/unavailable, the rest are intact.

## Waveform visual fidelity (FR-022 / SC-008)

- [ ] Compare a rendered segment to `docs/mockup/edit-page.html` → mirrored amplitude in a rounded, tinted block with an accent edge and a name label.
- [ ] Zoom the browser / view on a high-DPI screen → the waveform is crisp (no blur).
- [ ] Switch the editor between **dark** and **light** themes → the waveform and block colors look correct in both.

## Performance (SC-006)

- [ ] Bring in the long-duration file → the waveform appears within ~2 seconds and the UI stays responsive (no freeze) during decode.

## Containment & flag-off (FR-017 / FR-018)

- [ ] Turn the `Editor` flag off → the Editor panel is a plain placeholder; no editor actions, and browse/import/metadata/search still work.
- [ ] With the flag on, if a decode/render error occurs, it stays inside the Editor panel (an inline error with Retry) and the rest of the app keeps working.
