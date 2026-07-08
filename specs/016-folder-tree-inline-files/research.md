# Research — Folder Panel: Inline Files in the Tree, No Contents Pane

**Feature**: `016-folder-tree-inline-files` | **Date**: 2026-07-06

Small feature; four decisions, no unknowns left open.

## §1 One tree, opt-in file leaves (not a forked component)

**Decision**: Add `showFiles?: boolean` (default `false`) to the existing `FolderTree` /
`FolderTreeItem` and render file leaves only when set. The dock mounts a new slim composition
(`FolderTreeDockPanel` — header + tree with `showFiles`); the standalone Folders page keeps
using `FolderTreePanel` untouched.

**Rationale**: The clarified scope (dock only) forbids changing the standalone page; a prop keeps
one tree implementation (selection, keyboard nav, dialogs stay shared) with zero risk to the
default path. A forked tree would duplicate the roving-focus/context-menu logic.

**Alternatives considered**: Editing `FolderTreePanel` in place — rejected: it would change the
standalone page (clarification says don't). Cloning the tree for the dock — rejected:
duplicated a11y/interaction code.

## §2 File leaves come from the data the tree already fetches

**Decision**: No new endpoint, hook, or request. `FolderTreeItem` already runs
`useFolderContents(folder.id, { enabled: expanded })` (lazy, per expanded node), and since
feature 015 that response carries `files` with nullable `media`. `showFiles` simply renders that
array after the child folders.

**Rationale**: Zero network cost; and because it is the same query cache the browser panel
invalidates on import/create/refresh, the tree and browser agree by construction (SC-002's
"always list the same files") — the Sprint 9 refresh-on-action freshness rule carries over with
no extra code.

**Alternatives considered**: A dedicated lightweight "file names only" query — rejected: a second
cache to keep coherent for no measurable payload win at ≤100 items/folder.

## §3 Folder ordering becomes Vietnamese-aware server-side

**Decision**: Change the folder listing queries in `FolderRepository` (roots and children) to
`ORDER BY name COLLATE catalog.vietnamese, id` — the same V5 collation and tiebreaker the file
listing already uses. Update the ordering guarantee in `docs/api/`. No migration (the collation
exists), no contract-shape change.

**Rationale**: Clarification: one alphabet across every surface. Sorting server-side keeps the
"render as received, never re-sort" client rule (feature 015) intact for folders too, and the
standalone page + browser folder rows improve for free.

**Alternatives considered**: Client-side `Intl.Collator('vi')` for folders only — rejected: two
ordering authorities, contradicts the 015 decision record (research §5 there).

## §4 File-leaf semantics (a11y + interaction)

**Decision**: `FileTreeLeaf` renders as a focusable `treeitem` at the child level — file icon,
name, and the existing empty-file badge for `media: null`; no `aria-expanded`, no context/action
menu, no click behavior beyond tree focus/selection (clarification). Keyboard navigation treats
it as any other item (roving tabindex).

**Rationale**: Matches the clarified display-only scope, keeps the ARIA tree pattern valid
(leaves simply omit the expanded state), and reserves the node surface for Sprint 10's file
operations without rework.

**Alternatives considered**: Duration/format text on leaves — rejected as noise in a navigation
tree (the browser panel shows properties); revisit if users ask.
