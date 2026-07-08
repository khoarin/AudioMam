# Quickstart — Folder Panel: Inline Files in the Tree, No Contents Pane

Validation guide. Decisions: [research.md](research.md) · Model: [data-model.md](data-model.md) · Contracts: [contracts/README.md](contracts/README.md)

## Prerequisites

- Stack running as in feature 015 (Postgres w/ V5, API on 5080, `pnpm --dir apps/web dev`), flags `Catalog` + `Media` on.
- A folder containing subfolders and files with đ/d-discriminating Vietnamese names (e.g. subfolders `dương cầm`, `đàn tranh`; files `bản tin.wav`, `đàn bầu.wav`, one empty file).

```powershell
# automated suites (all must be green)
dotnet test
pnpm --dir apps/web test
```

## Scenario 1 — Dock Folder panel is tree-only (US1, SC-001/SC-003)

1. Open the editor shell → Folder panel: only the tree (plus header/actions) — **no contents listing inside the panel**.
2. Select a folder → the File browser panel updates as before.
3. Create → rename → delete a folder from the tree → all flows work exactly as before.
4. Navigate to the standalone **Folders** page → it still shows tree + contents pane, unchanged.

## Scenario 2 — Inline files under expanded folders (US2, SC-002/SC-004/SC-005)

1. Expand the prepared folder → subfolders first (`dương cầm` before `đàn tranh`), then files (`bản tin.wav` → `đàn bầu.wav`) — one Vietnamese alphabet for both groups, matching the browser panel's order exactly.
2. File nodes: file icon, no expand arrow, empty-file badge on the media-less entry; right-click/hover shows **no** folder actions on them.
3. Click a file node → it gets tree focus/selection only — browser panel folder unchanged, nothing plays.
4. Keyboard: arrow through folder and file nodes seamlessly (roving focus); file nodes are announced as leaf items.
5. Collapse → files hide; re-expand → back.
6. Import a file into that folder via the browser panel → the new file appears in the tree without a reload (shared cache invalidation); expanding an empty folder shows no children and no error.
7. Expand a folder with ~100 entries → renders within 2 s, panel scrolls.

## Automated coverage map (test-first)

| Layer | Proves |
| --- | --- |
| API contract | Folder arrays (roots + contents) ordered by the vi collation (đ/d case), id tiebreaker; files unchanged |
| Front-end (Vitest/RTL) | Dock variant renders inline files in received order; leaves are focus-only (no actions, no aria-expanded); empty-file badge; standalone FolderTreePanel still renders its contents pane (guard) |
