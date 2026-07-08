# Research — File Actions from the Folder Tree Panel (020)

Phase 0 output. Resolves the design decisions for wiring the existing File-browser file-actions
menu into the Folder tree's inline file leaf. No NEEDS CLARIFICATION markers remained (the one open
UX fork — standalone preview button — was resolved in clarification: menu-only). The items below
are the front-end design/pattern decisions the plan depends on. **No back-end research** — this
feature changes no server, API, data model, or schema.

## 1. Reuse the menu vs. build a tree-specific menu

- **Decision**: **Reuse** the existing `FileActionsMenu` (apps/web/.../browser/FileActionsMenu.tsx)
  in the tree, extending it with two backward-compatible optional props (`singleFileOnly`,
  `containerFolderId`, §4). The tree leaf renders the same component the File browser rows render.
- **Rationale**: FR-003/FR-009 and SC-001 require the tree to offer *exactly* the same operations,
  flags, rights, link/empty handling, and outcome messaging as the browser. A single component
  guarantees that in lockstep; a second menu would drift. The menu already self-gates every
  operation family by `FileOps`/`Metadata`/`Delivery` and per-folder rights, so reuse also means no
  new flag and no new i18n (the `catalog.browser.actions.*` keys are shared).
- **Alternatives considered**: (a) a tree-only actions menu duplicating the item list — rejected:
  guaranteed drift, double the tests, violates DRY. (b) Extracting a headless "file actions" hook
  and rendering two thin menus — more refactor than a UI-only feature warrants; the existing
  component is already the right unit.

## 2. Reveal pattern (hover / focus / menu-open)

- **Decision**: The ⋯ trigger is visually revealed when the leaf row is **hovered**, **focused
  within** (keyboard focus on the row or its button), or its **menu is open**; otherwise it is
  visually recessed. Implemented with the tree leaf as a `group` and the trigger wrapper using
  `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100` plus a menu-open state
  (Radix sets `data-state="open"` on the trigger). The File browser rows show the ⋯ *always*; the
  tree recesses it at rest to keep the dense navigation surface clean (SC-005, FR-001).
- **Rationale**: The tree is a navigation surface where an always-visible button per row would
  clutter it; reveal-on-interaction matches the spec and common tree affordance patterns. Driving
  it from `group-hover`/`focus-within`/`data-state` needs no JS state.
- **Alternatives considered**: always-visible (rejected — clutters the tree, SC-005); reveal on
  row *selection* only (rejected — hover is the requested trigger and focus is needed for
  keyboard); a JS `isHovered` state (rejected — CSS state is simpler and avoids re-renders).

## 3. Accessibility — an interactive button inside a `treeitem`

- **Decision**: The leaf is a WAI-ARIA `treeitem` with **roving tabindex** (only the focused row
  has `tabIndex=0`; the FolderTree arrow-key handler moves focus between `[role="treeitem"]`
  elements). The ⋯ trigger's `tabIndex` **mirrors the leaf's** (`0` when the row is the focused
  tree node, else `-1`), so: arrow keys navigate rows, and **Tab** from the focused row reaches its
  button. The recessed (opacity-0) button is `tabIndex=-1` when its row isn't focused, so a
  keyboard Tab never lands on an invisible control. `group-focus-within` makes the button visible
  the moment it receives focus. On menu close, Radix returns focus to the trigger (inside the row),
  so tree position is preserved (FR-007, US2). The trigger calls `stopPropagation` on click/keydown
  so activating it never triggers the leaf's 016 `focus()`/click side effects (FR-008).
- **Rationale**: This is the established accessible pattern for actionable rows in a roving-tabindex
  tree — interactive content is reached by Tab within the current row, not by breaking arrow
  navigation. It keeps the existing `folder-tree.a11y` guarantees intact while adding a reachable
  control.
- **Alternatives considered**: giving the button a permanent `tabIndex=0` (rejected — creates N
  tab stops and an invisible-focus trap); a visually-hidden-until-focus utility only (kept as the
  `focus-within` reveal, combined with tabIndex mirroring); adding the actions as tree sub-nodes
  (rejected — they are operations, not navigable nodes, and would corrupt the tree semantics).

## 4. Single-file targeting & correct refresh folder

- **Decision**: Two optional props on `FileActionsMenu`, defaulting to today's browser behavior:
  - `singleFileOnly?: boolean` — when set, the menu's `targets()` returns exactly `[file]` and its
    selection count is 1, **ignoring** the browser's `useFileSelectionStore` multi-select. The tree
    is single-focus (no multi-select), so tree actions always act on the hovered/focused file
    (Assumption; FR-002).
  - `containerFolderId?: string` — the folder whose listing shows this row. Used where the menu
    currently reads the browser's *viewing* folder (`useSelectedFolderStore`) — specifically the
    remove-link invalidation — so a link removed from a tree leaf refreshes that leaf's parent
    folder node. When omitted, the menu keeps reading the browser store (browser call sites
    unchanged). Move/copy/delete already invalidate by the affected files' own `folderId` +
    destination, so they refresh both surfaces regardless (FR-004).
- **Rationale**: The menu is coupled to two browser stores; passing the tree's context as explicit
  props (rather than the menu reading tree state) keeps the component surface-agnostic and the
  browser call sites untouched (no regression). Refreshing by the correct container folder keeps
  the tree and browser consistent after link/move/delete (SC-004).
- **Alternatives considered**: reading the tree's parent folder from a global store (rejected — the
  menu shouldn't know which surface hosts it); always invalidating *all* folder listings (rejected
  — over-broad; the targeted keys are known); leaving remove-link tied to the browser view
  (rejected — a link removed from the tree wouldn't refresh the tree node).

## 5. No new feature flag

- **Decision**: Ship the tree actions **without a dedicated flag**. Each operation in the reused
  menu is already gated by its own flag (`FileOps` for rename/move/copy/link/delete, `Metadata` for
  status/history, `Delivery` for download/export/open-modes) and by per-folder rights, so the tree
  automatically shows only what the browser shows, and nothing before its feature is enabled.
- **Rationale**: Principle III gates *unfinished/in-progress* work behind flags; this feature ships
  complete and adds only a UI entry point to already-flagged, already-shipped operations. A new
  flag would be dead configuration (III's own "remove flags with no off-path" guidance). The
  inline-files surface it extends (016) is likewise unflagged.
- **Alternatives considered**: a `TreeFileActions` flag (rejected — no incomplete subsystem to
  hide; adds config with no purpose); reusing `FileOps` as the gate for the whole tree menu
  (rejected — would wrongly hide the Metadata/Delivery items when only `FileOps` is off).
