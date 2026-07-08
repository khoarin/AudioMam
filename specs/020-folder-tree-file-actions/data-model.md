# Data Model — File Actions from the Folder Tree Panel (020)

Phase 1 output. This feature adds **no persistent data model, no entity, no schema, and no API**.
The only "model" is the UI component contract — the props added to the reused `FileActionsMenu`
and the interaction states of the tree leaf. Documented here in lieu of a `contracts/` directory
(there is no HTTP/RPC interface change).

## 1. Persistence / API changes

**None.** No migration, no DTO, no endpoint, no OpenAPI change. Server (`src/`) is untouched.

## 2. `FileActionsMenu` props (extended)

The existing component gains two **optional, backward-compatible** props. Browser call sites
(`SnippetList`, `DetailList`, `MosaicGrid`) pass neither and keep today's behavior.

| Prop | Type | Default (omitted) | Meaning |
|---|---|---|---|
| `file` | `FileEntry` | — (required, existing) | The file the menu acts on. |
| `siblings` | `FileEntry[]?` | (existing) | Peers for multi-file outcome naming (browser only). |
| `singleFileOnly` | `boolean?` | `false` → reads the browser multi-select store | When `true`, the menu targets exactly `[file]` and its selection count is 1 — ignores `useFileSelectionStore`. Used by the tree (single-focus). |
| `containerFolderId` | `string?` | falls back to `useSelectedFolderStore` (browser viewing folder) | The folder whose listing shows this row; used for remove-link / refresh invalidation so a tree action refreshes the correct folder node. |

Rules:

- `singleFileOnly` MUST make `targets()` return `[file]` regardless of the browser selection, so a
  browser multi-selection from another folder never affects a tree action (FR-002).
- `containerFolderId`, when provided, MUST be the folder used to invalidate the row's listing on
  remove-link (and is a safe folder to refresh for single-file operations); when omitted the
  component behaves exactly as before (no browser regression).
- No other prop or behavior changes; every menu item, its flag gate, rights check, link/empty/
  trashed handling, and success/error messaging is unchanged (FR-003/FR-009).

## 3. Tree file leaf — interaction states (`FileTreeLeaf`)

The leaf remains a WAI-ARIA `treeitem` (feature 016); this feature adds a revealed actions control.

| State | ⋯ trigger visibility | ⋯ trigger `tabIndex` |
|---|---|---|
| Row at rest (not hovered, not focused, menu closed) | Recessed (`opacity-0`) | `-1` (not tabbable → no invisible focus) |
| Row hovered | Visible | (unchanged by hover) |
| Row is the focused tree node | Visible (`focus-within`) | `0` (Tab from row reaches it) |
| Menu open | Visible (`data-state="open"`) | `0` |

Rules:

- Revealing/using the ⋯ MUST NOT change the leaf's 016 behavior: a click on the row body still only
  moves tree focus (never opens the file or starts playback); the trigger `stopPropagation`s so it
  never triggers that focus/click (FR-008).
- The trigger's `tabIndex` mirrors the leaf's roving-tabindex (0 only when the row is the focused
  tree node), preserving arrow-key tree navigation while making the button Tab-reachable (FR-007).
- On menu close, focus returns to the trigger inside the row (Radix default), preserving tree
  position (FR-007, US2).
- The control is passed `containerFolderId = parentId` (the leaf's folder) and `singleFileOnly`.

## 4. Reused entities (unchanged)

- **File actions menu** — the operations, flags, rights, and messaging from 017/018/019. Unchanged.
- **File tree leaf** — the inline file row under an expanded folder (016). Gains the actions
  affordance; identity, badges (link/empty), and focus behavior otherwise unchanged.
- **`catalogKeys.contents(folderId)`** — the TanStack Query key both the tree and browser read;
  the menu's existing invalidations of it refresh both surfaces (FR-004, SC-004).
