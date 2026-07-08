# Data Model — Folder Panel: Inline Files in the Tree

**Feature**: `016-folder-tree-inline-files` | **Date**: 2026-07-06

**No schema, domain, or contract-shape change.** This feature is a client presentation model plus
one query-ordering adjustment.

## UI node model (client only)

```text
TreeNode
├── FolderNode  (existing)   expandable; folder actions (create child / rename / delete);
│                            children = [FolderNode…] then [FileLeaf…] when showFiles
└── FileLeaf    (new)        non-expandable treeitem; icon + name; empty-file badge when
                             media == null; focus/selection only — NO actions this feature
```

- Source: the `files: FileEntry[]` array already present in each expanded node's
  `useFolderContents` result (feature 015 contract) — no new types beyond component props.
- Ordering: rendered exactly as received (server-sorted). Server: folders and files both
  `ORDER BY name COLLATE catalog.vietnamese, id`.
- `showFiles` prop threads `FolderTreeDockPanel → FolderTree → FolderTreeItem`; default `false`
  keeps the standalone Folders page byte-identical in behavior.

## Service-side ordering (behavior, not shape)

| Query | Before | After |
| --- | --- | --- |
| Root folders (`FolderRepository`) | `ORDER BY name` | `ORDER BY name COLLATE catalog.vietnamese, id` |
| Child folders (`FolderRepository`) | `ORDER BY name` | `ORDER BY name COLLATE catalog.vietnamese, id` |
| Files (`FolderContentReader`) | already vi-aware (feature 015) | unchanged |

## State transitions

None — no lifecycle changes anywhere.
