# Implementation Plan: File Actions from the Folder Tree Panel

**Branch**: `main` (spec directory `020-folder-tree-file-actions`) | **Date**: 2026-07-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/020-folder-tree-file-actions/spec.md`

## Summary

Bring the File browser's per-file **⋯ actions menu** to the Folder tree's inline file leaf (feature
016), revealed on hover/focus, so every file operation is reachable from the tree. This is a
**front-end-only** change with **no server, API, data model, or migration** impact: it reuses the
existing `FileActionsMenu` component (017/018/019 — rename/move/copy/link/status/history/download/
export/open-modes/delete) and wires it into `FileTreeLeaf`.

Technical approach: give `FileActionsMenu` two backward-compatible optional props —
`singleFileOnly` (act on this one file, ignoring the File browser's multi-select store) and
`containerFolderId` (the folder whose listing shows this row, for correct refresh/remove-link
invalidation) — so the same component works in both surfaces. `FileTreeLeaf` renders it inside the
existing `treeitem`, revealed via `group-hover`/`focus-within`/menu-open, with the trigger's
`tabIndex` mirroring the tree's roving-tabindex (so keyboard users arrow to the row, then Tab to
the button) and `stopPropagation` so the button never triggers the leaf's 016 focus/click
behavior. Preview stays inside the menu (Open ▸ Preview) — no separate preview button (per
clarification). No new feature flag: the menu already self-gates each operation by the existing
`FileOps`/`Metadata`/`Delivery` flags and per-folder rights, and the feature ships complete.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. Unchanged. **No
back-end change** (`src/` untouched).

**Primary Dependencies**: Existing only — TanStack Query, Zustand, shadcn/ui (DropdownMenu),
lucide-react, react-i18next. **No new dependency.**

**Storage**: None — no persistence, no migration.

**Testing**: Test-first (Principle VIII). Vitest/RTL component tests: the leaf reveals and opens
the actions menu; single-file targeting; link-leaf and empty-leaf parity; the leaf's 016
click/focus behavior is preserved; keyboard reachability and focus return. The existing
`FolderTree` and `folder-tree.a11y` suites must stay green (Principle III — zero regression), with
the a11y suite extended to assert the button doesn't break tree ARIA/roving-tabindex.

**Target Platform**: Evergreen browsers — unchanged.

**Project Type**: Web application monorepo — this feature touches only `apps/web/` and `docs/`.

**Performance Goals**: The tree stays responsive while hovering across rows (SC-005); reveal is
pure CSS state, no per-row data fetching. No new network calls beyond the operations themselves
(already defined).

**Constraints**: Reuse the existing menu (no new operation, no new behavior); single-file from the
tree (no multi-select); reveal on hover/focus/menu-open and unobtrusive at rest; keyboard-operable
with sensible focus return (front-end constitution accessibility); do not change the 016 leaf
click/focus semantics; the tree offers nothing the browser would hide (same flags/rights). en/vi
labels reuse the existing `catalog.browser.actions.*` keys — no new strings.

**Scale/Scope**: Small tier carried forward (~100 files/folder shown inline); two files changed
(`FileActionsMenu.tsx`, `FileTreeLeaf.tsx`) plus tests and a docs note.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | One P1 story (act from the tree) demoable end-to-end alone; P2 (keyboard) independently testable; quickstart documents a manual scenario | PASS |
| II | Standard Sample Media | Media-requiring items (download/export/preview) exercised against an imported sample leaf; empty-leaf parity checked | PASS |
| III | Feature Flags & Zero Regression | No new flag — the reused menu self-gates each op by the existing `FileOps`/`Metadata`/`Delivery` flags; the feature ships complete; existing tree + a11y suites stay green | PASS |
| IV | Non-Destructive Editing | No editing/media change; this only adds a second entry point to existing operations | PASS |
| V | Performance Budgets | Reveal is CSS state only; no per-hover fetch; SC-005 (tree density unchanged at rest) acceptance-checked | PASS |
| VI | Repository Architecture & API-First | No HTTP/RPC change → no OpenAPI change; front-end lives under `apps/` per layout | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview updated in the DoD | PASS |
| VIII | Test-First | Component/a11y tests written red before the leaf/menu changes | PASS |

**Front-end (constitution-frontend.md + §XV)**: reuses `FileActionsMenu` (shadcn DropdownMenu
composition) rather than duplicating; server state stays in TanStack Query (the menu's existing
invalidations refresh both surfaces — the tree and browser read the same `catalogKeys.contents(...)`
keys); the added props are typed and optional (no breaking change to browser call sites);
accessibility is first-class — the ⋯ trigger participates in the tree's roving-tabindex, has an
accessible name (`catalog.browser.actions.menuFor`), and focus returns to it on close; minimal,
content-first (reveal-on-interaction keeps the tree clean). **No violations.**

**Result**: No violations pre- or post-design. Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/020-folder-tree-file-actions/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (UI component contract — no persistent model)
├── quickstart.md        # Phase 1 output
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

No `contracts/` directory: this feature changes no HTTP/RPC interface (Principle VI) — the only
"contract" is the `FileActionsMenu` component props, documented in data-model.md.

### Source Code (repository root)

**Bold** = new; the rest are edits. **Front-end only.**

```text
apps/web/src/features/catalog/browser/
└── FileActionsMenu.tsx          # + optional props: singleFileOnly (act on this file only,
                                 #   ignore the browser multi-select store) and containerFolderId
                                 #   (folder whose listing shows this row — remove-link/refresh
                                 #   invalidation). Backward-compatible: browser call sites unchanged.

apps/web/src/features/catalog/
└── FileTreeLeaf.tsx             # render <FileActionsMenu file={file} containerFolderId={parentId}
                                 #   singleFileOnly /> revealed on group-hover / focus-within /
                                 #   menu-open; trigger tabIndex mirrors the roving-tabindex;
                                 #   stopPropagation so the button never triggers the 016 leaf
                                 #   focus/click; row body click still only focuses (016 intact).

apps/web/tests/catalog/
├── **fileTreeLeafActions.test.tsx**   # NEW: reveal on hover/focus, open menu, single-file target,
│                                      #   link-leaf actions, empty-leaf disabled media items,
│                                      #   016 click/focus preserved, refresh invalidation
├── FolderTree.test.tsx                # guard: existing tree behavior unchanged
└── (browser suites)                   # guard: browser FileActionsMenu call sites still pass

apps/web/tests/a11y/
└── folder-tree.a11y.test.tsx          # + assert the ⋯ trigger is keyboard-reachable on the
                                       #   focused row and does not break tree role/roving-tabindex

docs/architecture/overview.md          # note: the Folder tree gains the file actions menu (020)
```

**Structure Decision**: Reuse over duplication (research §1) — one `FileActionsMenu` serves both
the File browser and the tree, differing only by two optional props, so the operations, flags,
rights, link/empty handling, and outcome messaging stay in lockstep by construction (FR-003/FR-009,
SC-001). The tree-specific concerns are purely presentational (reveal) and accessibility
(roving-tabindex + focus), handled in `FileTreeLeaf` without touching the menu's behavior
(research §2–§3). Single-file targeting and container-folder invalidation are the only behavioral
adaptations, expressed as explicit props rather than reading the browser's stores from tree
context (research §4).

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
