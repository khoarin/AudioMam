# Manual UI Test Checklist: File Browser, Import, Preview & Format Reading (Sprint 9)

**Purpose**: Step-by-step manual validation of feature 015 in the real UI (constitution DoD — "manual UI test checklist after implementation"). Run on staging with flags `Catalog` + `Media` on, migrations through V5 applied, and the standard sample files at hand (`tests/AudioMam.Tests/TestData/samples/`; use the real broadcast MP2 for listening checks).
**Created**: 2026-07-06
**Feature**: [spec.md](../spec.md) · scenarios mirror [quickstart.md](../quickstart.md)

## Browse — three display modes (US1)

- [ ] CHK001 Sign in, select a folder with mixed Vietnamese-named entries → Browser panel lists them alphabetically vi-aware (expected: `Âm thanh` → `bản tin` → `Ca nhạc` → `dương cầm` → `đàn bầu`; `đ` after all `d` names)
- [ ] CHK002 Switch detail → mosaic → snippet: same entries, same order in each mode; switch feels instant (≤1 s)
- [ ] CHK003 Detail mode shows columns name/title/duration/format/status/category/owner; mosaic shows name+duration tiles; snippet shows name + duration·format summary
- [ ] CHK004 Pick mosaic, sign out and back in → browser opens in mosaic (mode persisted per user)
- [ ] CHK005 Select an empty folder → friendly "folder is empty" message, no error; no folder selected → "no folder selected"
- [ ] CHK006 Arrow keys move through the mode switcher (radiogroup); all toolbar actions reachable by keyboard

## Import — drag & drop (US2)

- [ ] CHK007 Drag all three standard samples in ONE drop onto the browser → per-file progress, all succeed, entries appear WITHOUT pressing refresh
- [ ] CHK008 Each imported entry shows correct format label and ~5 s duration; the BWF entry's title reads `Mẫu âm thanh BWF – Đài phát thanh Việt Nam` with intact diacritics
- [ ] CHK009 Re-drop `sample-pcm.wav` into the same folder → succeeds as `sample-pcm.wav (2)`; the upload list shows the applied name
- [ ] CHK010 Drop a `.txt` renamed to `.wav` → that file fails with "unsupported format"; a valid file in the same drop still succeeds; re-browse shows no partial entry
- [ ] CHK011 Drop the truncated WAV variant → "corrupt or truncated" per-file error, nothing stored
- [ ] CHK012 Drop 21 files at once → whole drop rejected up front with the 20-file message
- [ ] CHK013 Drop a FOLDER from the OS → "folders are not supported" message; sibling files in the same drop still import
- [ ] CHK014 Drop into a browse-only folder (no write right) → denied with a permission message, nothing stored
- [ ] CHK015 Start a large upload, kill the network → item shows a failure with Retry; retry after reconnect succeeds; no ghost entry appears
- [ ] CHK016 Start an upload, navigate to another folder while it runs → upload completes into the ORIGINAL folder; outcome still visible in the upload list
- [ ] CHK017 The toolbar "Import files…" picker (keyboard path) imports the same way as dropping
- [ ] CHK018 Reload the app → imported entries, their properties and playability persist

## Preview (US3)

- [ ] CHK019 Preview `sample-pcm.wav` → playback starts within 2 s; position advances; pause/resume/stop behave; no seek control exists
- [ ] CHK020 LISTENING CHECK in Chrome, Edge AND Firefox: `sample-bwf.wav` (native path) and the real broadcast MP2 (WASM decode path) audibly match their sources — no corruption, truncation, or artifacts
- [ ] CHK021 Start a second preview while one plays → the first stops, the second plays (single active preview)
- [ ] CHK022 An empty entry's preview button is disabled with a "no audio yet" label in every mode
- [ ] CHK023 While previewing a file, delete its folder from a second session → playback does not grant further access after it stops/ends, and the entry is gone from live browsing after refresh (spec edge case)
- [ ] CHK024 With browse-but-not-read rights, the file streams nothing (API answers not-found; UI shows no player errors leaking content)

## Named empty file (US4)

- [ ] CHK025 Toolbar → "New file" → name `Ghi âm sáng thứ hai` → created in under 30 s; appears in all three modes visibly EMPTY (no duration, empty badge)
- [ ] CHK026 Creating a duplicate or blank name is rejected inline (explicit names never auto-uniquify); the dialog stays open for correction
- [ ] CHK027 Reload in a new session → the empty entry persists, still marked empty

## Cross-cutting

- [ ] CHK028 Import into a folder being viewed from a SECOND session → the viewer sees the new entry only after pressing refresh or re-selecting the folder (no live push)
- [ ] CHK029 Switch the UI to Vietnamese → all new browser/import/preview/new-file strings render translated; Vietnamese names/titles show correctly everywhere
- [ ] CHK030 Turn the `Media` flag OFF → drop zone, picker, and preview affordances disappear; browsing and "New file" still work; import/streaming URLs answer 404
- [ ] CHK031 Performance gates (SC-001/002/003): 2 GiB upload completes with visible progress; preview start ≤ 2 s; mode switch ≤ 1 s at ~100 entries — record measured numbers

## Notes

- CHK020 and CHK031 fulfil the staging half of the sprint-opening spike (research addendum) — record results in the PR notes (T052/T053).
