# Implementation Plan: Folder Panel — Inline Files in the Tree, No Contents Pane

**Branch**: `main` (spec directory `016-folder-tree-inline-files`) | **Date**: 2026-07-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/016-folder-tree-inline-files/spec.md`

## Summary

A small UX refinement of the editor shell's dockable Folder panel: drop the redundant per-folder
contents pane (the Sprint 9 File browser panel owns content viewing) and show a folder's files
inline as non-expandable leaf nodes when it is expanded — subfolders first, then files, both in
the Vietnamese-aware alphabetical order. Technical approach: a `showFiles` opt-in on the existing
`FolderTree`/`FolderTreeItem` components (default off, so the standalone Folders page is
untouched), a slim dock-only panel composition, and one service-side ordering adjustment — folder
listing queries adopt the `catalog.vietnamese` ICU collation delivered by V5 (no schema or
contract-shape change; the documented ordering guarantee is updated).

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# /.NET 10
(one ordering change in a Dapper query). Both unchanged from features 002–015.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, shadcn/ui, lucide-react,
react-i18next; Dapper/Npgsql. **No new dependency.**

**Storage**: PostgreSQL — no schema change. The `catalog.vietnamese` collation (V5, feature 015)
is reused in the folder listing `ORDER BY`; **no new migration**.

**Testing**: Test-first (Principle VIII). Backend: extend the browse contract tests with a folder
đ/d-discriminator ordering case. Front end: Vitest/RTL for the dock tree variant (inline files,
ordering as received, focus-only file nodes, folder actions absent on file nodes) and a guard
that the standalone Folders page keeps its contents pane.

**Target Platform**: Evergreen browsers; Linux containers — unchanged.

**Project Type**: Web application monorepo; touches `apps/web/`, one query in
`src/AudioMam.Infrastructure/`, `tests/`, and the ordering note in `docs/api/`.

**Performance Goals**: Expand shows children within 2 s at ~100 items/folder (SC-002 — met for
free: the tree's existing lazy `useFolderContents` fetch already carries the files).

**Constraints**: Dock panel only (standalone Folders page pixel-identical); file nodes are
display-only leaves (tree focus, no actions, no preview); subfolders before files; both groups in
the vi-aware order; refresh-on-action freshness (no push); en+vi i18n; existing folder operations
untouched (SC-003).

**Scale/Scope**: Small tier carried forward (~100 items/folder, depth ≤ 3, ~10k entries).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | P1 (tree-only panel) and P2 (inline files) each demoable and tested on their own; quickstart documents manual scenarios | PASS |
| II | Standard Sample Media | No audio consumed; Vietnamese names are the data-fidelity concern (existing fixtures/names reused) | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | Change refines the accepted Catalog-flagged surface and ships complete within one increment; existing suites must stay green (SC-003); no new flag warranted | PASS |
| IV | Non-Destructive Editing | N/A — no media operations | PASS |
| V | Performance Budgets | SC-002 (2 s at scale) is acceptance-tested; no new fetch path introduced | PASS |
| VI | Repository Architecture & API-First | No contract-shape change; the folder-ordering guarantee is updated in `docs/api/` in the same change set (FR-008) | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview note in DoD | PASS |
| VIII | Test-First | Ordering contract test and dock-tree component tests written and red before the changes | PASS |

**Front-end (constitution-frontend.md + §XV)**: extends the existing `features/catalog` slice;
server state stays in TanStack Query (the tree's existing per-node `useFolderContents` already
includes `files` — same cache the browser panel invalidates, so the surfaces agree by
construction); tree a11y semantics extended to file leaves (focusable `treeitem`, no
`aria-expanded`, no action menu). **Back-end**: one `ORDER BY … COLLATE catalog.vietnamese, id`
adjustment inside the existing folder repository queries — no layering or port changes.
**No violations.**

**Result**: No violations pre- or post-design. Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/016-folder-tree-inline-files/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (UI node model; no schema change)
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── README.md        # No new/changed endpoints — ordering-guarantee note only
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are small edits.

```text
docs/api/audiomam-api.openapi.yaml       # folder listings: vi-aware ordering guarantee note

src/AudioMam.Infrastructure/Persistence/
└── FolderRepository.cs                  # roots + children queries: ORDER BY name COLLATE
                                         #   catalog.vietnamese, id (was plain name)

apps/web/src/features/catalog/
├── FolderTree.tsx                       # + showFiles?: boolean (default false) threaded down
├── FolderTreeItem.tsx                   # + renders file leaves from the already-fetched
│                                        #   contents when showFiles && expanded
├── **FileTreeLeaf.tsx**                 # NEW: display-only file node (icon, name, empty badge,
│                                        #   focusable treeitem, no actions)
└── **FolderTreeDockPanel.tsx**          # NEW: tree-only composition for the dock (header +
                                         #   FolderTree showFiles, no FolderContents)

apps/web/src/features/shell/
└── dockPanels.tsx                       # folderTree panel → FolderTreeDockPanel
                                         #   (FolderTreePanel stays on the standalone route)

tests/AudioMam.Tests/Catalog/            # + folder-ordering case (đ/d discriminator) in the
                                         #   browse/roots contract tests
apps/web/tests/catalog/
├── **folderTreeDock.test.tsx**          # dock variant: inline files, order-as-received,
│                                        #   focus-only leaves, no folder actions on files
└── (existing FolderTreePanel tests)     # guard: standalone page keeps its contents pane
```

**Structure Decision**: One shared tree implementation with an opt-in `showFiles` — the
standalone Folders page (default off) stays pixel-identical while the dock mounts the new
tree-only composition. File leaves consume the `files` array already present in each expanded
node's `useFolderContents` result, so there are no new requests and the tree, browser panel, and
query cache can never disagree.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
