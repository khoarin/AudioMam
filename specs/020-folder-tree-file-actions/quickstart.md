# Quickstart — File Actions from the Folder Tree Panel (020)

Validation guide: prove the feature in the Web client. This is a **front-end-only** change — no
new migration, no API. Model / component contract: [data-model.md](data-model.md).

## Prerequisites

```powershell
# Backend (any recent build) + DB already migrated (no NEW migration this feature).
dotnet run --project src/AudioMam.Api      # or the existing running instance

# Web client
pnpm --dir apps/web install
pnpm --dir apps/web dev
```

Sign in with the Sprint 0 account. Have a folder with at least one **imported** sample file (with
audio) and, ideally, one **empty** named file — so both media and empty leaves can be checked.

## Automated suites

```powershell
pnpm --dir apps/web test       # Vitest/RTL — new + existing catalog and a11y suites
```

Expected: all green, including the new `fileTreeLeafActions` suite and the extended
`folder-tree.a11y` suite, and every pre-existing suite (Principle III — zero regression), notably
`FolderTree`, the browser mode suites, and the 016 inline-file behavior.

## Manual scenarios (sample input → expected result)

### 1. Act on a file from the Folder tree (User Story 1)

1. In the **Folder tree** panel, expand a folder so its files show inline.
2. **Hover** a file leaf → a **⋯** actions button appears on that row.
3. Open it → the menu lists the **same** actions as the File browser for that file (Rename, Move,
   Copy, Link, Change status, History, Download, Export, Open ▸ metadata/preview/production/on-air,
   Delete — subject to the same flags/rights).
4. Run **Rename** → confirm the tree row and the File browser (when showing that folder) both
   reflect the new name after refresh.
5. Run **Open ▸ Preview** on a media leaf → the player auditions it (preview via the menu, no
   separate button).
6. At rest (pointer away, row not focused), the ⋯ button is recessed — the tree stays clean.

### 2. Keyboard & accessibility (User Story 2)

1. With the **keyboard only**, arrow to a file leaf in the tree (roving focus).
2. Press **Tab** → focus reaches the row's ⋯ button (now visible); press **Enter/Space** to open.
3. Navigate and activate an item entirely by keyboard.
4. Close the menu → focus returns to the ⋯ button on the same row; arrow keys still navigate the
   tree (navigation not lost).

### 3. Link, empty, flags, and 016 behavior (edge cases)

1. On a **link** leaf → the ⋯ menu offers the link-appropriate actions (as the browser does) and
   operations resolve to the root file.
2. On an **empty** (no-audio) leaf → Download / Export / Preview are disabled/omitted, matching the
   File browser; metadata actions remain.
3. Turn a flag off (e.g. `Delivery`) → the corresponding items disappear from the **tree** menu
   exactly as from the browser.
4. **Click the row body** of a file leaf → it only moves tree focus (does not open the file or
   start playback) — unchanged from feature 016; only the ⋯ button opens actions.
