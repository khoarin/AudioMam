# Front-End UI Contract: Folder Tree on Web (Sprint 3)

The behavioral contract the `features/catalog` UI must satisfy. Pairs with
[catalog-folders.openapi.yaml](catalog-folders.openapi.yaml) (the HTTP contract) and the front-end
constitution. Composed **only** from Sprint 2 shared components + tokens; the sole bespoke piece is
the accessible `FolderTree` (no shadcn tree primitive — §I, reason recorded).

## Components & responsibilities

| Component | Type | Responsibility |
|---|---|---|
| `FolderTreePanel` | container | Loads roots (`useFolderRoots`), hosts the tree in the `AppShell` side nav, owns the "new root folder" action and the selected/expanded UI state |
| `FolderTree` / `FolderTreeItem` | presentational + a11y | WAI-ARIA tree: `role="tree"`/`treeitem"`/`group"`, `aria-expanded`, `aria-selected`, roving `tabindex`, keyboard nav; lazy-loads children on expand (`useFolderContents`) |
| `FolderContents` | container | For the opened folder: subfolders + a **by-name** list of files (shadcn `list`); empty state |
| `CreateFolderDialog` / `RenameFolderDialog` | form | shadcn `dialog` + RHF + Zod; validates name; maps server error codes to inline/field errors |
| `DeleteFolderConfirm` | dialog | Confirmation that the folder **and its contents** are removed (recoverable); cancel = no-op |

## Server-state hooks (TanStack Query, §III)

```text
catalogKeys = {
  all:        ['catalog'],
  roots:      ['catalog','folders','roots'],
  contents:   (id) => ['catalog','folders','contents', id],
}
useFolderRoots()            -> useQuery(roots, listRootFolders)
useFolderContents(id, opts) -> useQuery(contents(id), () => browseFolder(id), { enabled: opts.expanded })
useCreateFolder()           -> useMutation(createFolder),  invalidate roots OR contents(parentId)
useRenameFolder()           -> useMutation(renameFolder),  invalidate roots OR contents(parentId)
useDeleteFolder()           -> useMutation(deleteFolder),  invalidate roots OR contents(parentId)
```

- Server data lives **only** in Query cache; `expanded`/`selectedId` are local `useState` (never a
  store, never a duplicated cache). Writes are **server-confirmed** (invalidate on success) — **no**
  optimistic state left on failure (FR-010). No fetching in `useEffect`.

## Required states (every data surface — §IX)

- **loading** — tree/contents show a non-layout-shifting pending indicator.
- **empty** — no roots → empty state with an obvious "create your first folder" action (FR edge
  case); opened folder with no children/files → "this folder is empty".
- **error** — query/mutation error → localized message from `ApiError.problem.code`; the tree stays
  **last-known-good** (no partial/false-positive change).
- **success** — new/renamed node appears in the correct place; deleted node disappears; success toast.

## Error-code → i18n key map (extends `lib/errors.ts`)

| Back-end `code` | i18n key | Surface |
|---|---|---|
| `catalog.folder.duplicate_name` | `errors.catalog.duplicate_name` | RHF field error on the name input |
| `catalog.folder.invalid_name` | `errors.catalog.invalid_name` | RHF field error |
| `catalog.folder.depth_exceeded` | `errors.catalog.depth_exceeded` | dialog/toast message |
| `catalog.folder.not_found` | `errors.catalog.not_found` | toast; refetch parent |
| `catalog.access.denied` | `errors.catalog.access_denied` | toast; action hidden/disabled where known |
| `catalog.unavailable` / `server.unexpected_error` | `errors.catalog.unavailable` / `errors.server.unexpected_error` | toast; keep last-known-good |

## Accessibility contract (§VI / FR-014)

- Full keyboard operation: **Up/Down** move between visible nodes, **Right** expands/enters, **Left**
  collapses/moves to parent, **Enter/Space** opens/selects, **Home/End** jump; single tab stop
  (roving tabindex). Visible `focus-visible` ring on every node and control.
- Each `treeitem` exposes name, expanded state, and selected state to assistive tech; per-node action
  menus (shadcn `dropdown-menu`) are keyboard reachable and labelled.
- Dialogs trap focus, are labelled, restore focus on close; validation errors associate via
  `aria-invalid` + `aria-describedby`. Passes an **axe** audit in **both** themes (no contrast/role
  violations). Respects `prefers-reduced-motion`.

## i18n contract (§VII)

- All labels/messages under the `catalog.*` namespace in `en.json` and `vi.json`; **no hardcoded
  strings**. Vietnamese names (diacritics) and longer labels render without corruption/clipping
  (tooltip reveals truncated names). Dates/numbers (if any) via `Intl`.

## Theming & minimal/flat (§VIII / §XV / FR-012)

- Semantic tokens only (`bg-background`, `text-foreground`, `bg-primary`, …) — no raw colors, no
  inline styles for token-expressible values. Toggling theme updates the whole tree uniformly (no
  stale element). Minimal/flat: low chrome, whitespace grouping, one primary action per dialog,
  progressive disclosure via lazy expand; reuse shadcn variants, no one-off styling.

## Acceptance hooks (map to spec)

| Spec | UI behavior verified |
|---|---|
| US1 / SC-002 | Tree renders roots; expand/collapse; open shows subfolders + file names; reload shows same tree |
| US2 / SC-001, SC-003 | Create root + child; duplicate/empty/over-depth rejected with clear message, no change |
| US3 / SC-001, SC-004 | Rename (valid/invalid); delete with confirmation → node gone, gone after reload |
| SC-005 | Disallowed actions hidden/disabled or denied without change |
| SC-006/SC-007 | 100% shared components/tokens; both themes uniform; full keyboard + axe pass |
| SC-009 | Every outcome → localized success/error; tree last-known-good on failure |
