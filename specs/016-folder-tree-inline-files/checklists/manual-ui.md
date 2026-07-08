# Manual UI Test Checklist: Folder Panel — Inline Files in the Tree, No Contents Pane

**Purpose**: Step-by-step manual validation of feature 016 in the real UI (constitution DoD).
Run against the dev/staging stack (flags `Catalog` + `Media` on) with a folder holding
đ/d-discriminating names — subfolders `dương cầm`, `đàn tranh`; files `bản tin.wav`,
`đàn bầu.wav`, and one named empty file.
**Created**: 2026-07-07
**Feature**: [spec.md](../spec.md) · scenarios mirror [quickstart.md](../quickstart.md)

## Tree-only dock panel (US1)

- [ ] CHK001 Open the editor shell's Folder panel → only the tree with its header (title + New folder); no per-folder contents listing anywhere inside the panel
- [ ] CHK002 Select a folder → the File browser panel updates exactly as before
- [ ] CHK003 Create, rename, and delete a folder from the tree → all three flows behave as before
- [ ] CHK004 Open the standalone Folders page → tree + contents pane still there, unchanged

## Inline file leaves (US2)

- [ ] CHK005 Expand the prepared folder → subfolders first (`dương cầm` before `đàn tranh`), then files (`bản tin.wav` → `đàn bầu.wav`) — same order as the File browser panel shows them
- [ ] CHK006 File leaves show a file icon and name, no expand arrow, no hover action menu; the empty file carries the "Empty file / Tệp rỗng" badge
- [ ] CHK007 Click a file leaf → it gains focus/highlight in the tree only; the browser panel's folder does not change and nothing plays
- [ ] CHK008 Keyboard: starting on the folder, Arrow keys traverse subfolders and file leaves in order; Left on a leaf returns to its parent folder
- [ ] CHK009 Collapse the folder → leaves disappear; re-expand → they return
- [ ] CHK010 Import a file into that folder from the browser panel → the new leaf appears in the tree without a page reload
- [ ] CHK011 Expand a folder with ~100 entries → renders within 2 s and scrolls within the panel
- [ ] CHK012 Switch the UI to Vietnamese → all names and the empty badge render correctly

## Notes

- CHK005 doubles as the vi-collation check for the folder ordering change (T001/T002); the same order must appear on the standalone Folders page and in the browser panel's folder rows.
