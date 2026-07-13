# Manual UI Test Checklist: Editor Crossfade & Merge, Save File & Virtual EDL

**Purpose**: Validate feature 032 in the real UI — concrete step-by-step actions and expected results, covering the acceptance scenarios and key edge cases (constitution: Development Workflow — manual UI checklist before done)
**Created**: 2026-07-13
**Feature**: [spec.md](../spec.md) · run against [quickstart.md](../quickstart.md) setup (migrations through V13 applied BEFORE starting the API; `Editor` flag on; standard PCM/BWF/MP2 samples imported)

## US1 — Crossfade (P1)

- [ ] CHK001 Select the second of two abutting segments → Crossfade action: the segment pulls left, a curve-shaped join renders, playback across it is click-free
- [ ] CHK002 Switch the curve linear → logarithmic → sinusoidal: the drawn join shape changes each time; the sinusoidal join plays with no mid-fade dip (roadmap "3 crossfade types")
- [ ] CHK003 Drag the join handle (and edit the duration field): the overlap widens/narrows, clamped to the shorter segment; keyboard arrows on the handle adjust in 50 ms steps
- [ ] CHK004 Set a curve on a plain fade-in/out from the processing controls: the fade overlay redraws with the curve shape
- [ ] CHK005 Lock one side (Sprint 18) → Crossfade/duration/curve are refused with a localized notice
- [ ] CHK006 Each gesture is ONE undo step (Ctrl+Z restores position + curve exactly); save → reopen keeps everything; a pre-Sprint-22 edit reopens with hard cuts + linear fades

## US2 — Merge (P1)

- [ ] CHK007 Select two crossfaded/processed segments → Merge: a progress state runs, then ONE segment plays back identical to the pair; one undo restores both + the crossfade
- [ ] CHK008 Select segments on two tracks → Merge: the merged segment lands on the TOPMOST involved track; the emptied track remains (roadmap "merge → 1 file")
- [ ] CHK009 Merge with one segment / empty selection is unavailable; a locked member refuses with a notice
- [ ] CHK010 Save the edit → reopen: the merged segment still plays (streams from the editor asset surface); check DB: a row in `editor.edit_assets`, NO new row in `catalog.files`
- [ ] CHK011 Disconnect the API (or force a failure) mid-merge: the timeline is unchanged and a failure notice shows

## US3 — Save into catalog (P2)

- [ ] CHK012 File ▸ Save to catalog… → whole edit, pick folder, name, **BWF**: the file appears in the tree/browser, previews identical to editor playback, File ▸ History shows a Created event, search finds it by name
- [ ] CHK013 Make a time-range selection across two tracks → Save to catalog (**PCM WAV**): the file spans exactly the range and contains BOTH tracks' audio (roadmap "save selection")
- [ ] CHK014 Select one processed segment → Save to catalog: the file contains that segment with gain/fade/pan/stretch baked in (and no neighbour crossfade)
- [ ] CHK015 The dialog's Selection/Segment scopes disable without a range / single selection; a folder without write permission refuses up front; the success toast states the catalog-trash-vs-editor-undo distinction (FR-013)

## US4 — Virtual EDL (P2)

- [ ] CHK016 File ▸ Save virtual EDL… → folder + name: a file with the EDL badge appears (no preview/download offered); History shows Created; search finds it by name
- [ ] CHK017 Load a different edit, then open the virtual file from the browser ("Open in editor"): the EXACT edit returns — tracks, segments, crossfades + curves, processing, merged segment (roadmap "EDL reopen continues")
- [ ] CHK018 Edit something → Save virtual EDL → Save (in place): no duplicate file appears; History gains an edlUpdated event. Save as new creates a second virtual file
- [ ] CHK019 Trash a source file the EDL references: a warning dialog lists the referencing project(s); Cancel keeps everything; Confirm trashes it; reopening the EDL then reports the missing source while the rest loads
- [ ] CHK020 Restore the source from trash → reopen the EDL: the edit resolves fully again

## US5 — Overwrite chooser (P3)

- [ ] CHK021 Drag a segment so it ends overlapping another's tail: it snaps beside it and the inline chooser appears — Crossfade / Overwrite / Keep (keyboard operable; Esc = Keep)
- [ ] CHK022 Overwrite: the covered tail disappears, the mover sits on the intent, one undo restores both
- [ ] CHK023 Drop a short segment fully inside a longer one: Crossfade is disabled; Overwrite splits the long segment around it
- [ ] CHK024 A locked underlying segment: Overwrite does nothing destructive (chooser closes, timeline intact)
- [ ] CHK025 A multi-segment (lasso) group drag never shows the chooser — the group keeps today's snap

## Cross-cutting

- [ ] CHK026 `Editor` flag off: no crossfade/merge/save/virtual-EDL surface anywhere; virtual files still list (inert); prior features unaffected
- [ ] CHK027 Switch to Tiếng Việt: every new label/notice/dialog is localized (crossfade curves, merge, save dialogs, EDL badge, trash warning, overlap chooser)
- [ ] CHK028 Keyboard-only pass: crossfade controls, merge button, both save dialogs, folder picker, and the overlap chooser are all operable without a mouse; screen reader announces their names
- [ ] CHK029 Dark (default) AND light editor themes: crossfade shapes, curved fade overlays, virtual badge, and dialogs render with theme tokens, crisp on a high-DPI display

## Performance gate (Principle V — quickstart §Performance)

- [ ] CHK030 ≥8-track edit with crossfades of all three curves: playback across every join has no glitch, dropout, or level bump; the transport stays responsive
- [ ] CHK031 Merge and save of a typical broadcast-length edit complete within ~10 s, or show progress and remain cancellable with the editor interactive

## Notes

- Automated coverage (all green at implementation): FE 959 tests / 174 files, BE 689 tests — incl. 126 new Sprint-22 FE tests and 54 new BE tests.
- CHK030/CHK031 correspond to tasks T066; the full pass of this checklist corresponds to T067.
