# Tasks: Folder Panel — Inline Files in the Tree, No Contents Pane

**Input**: Design documents from `specs/016-folder-tree-inline-files/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/README.md](contracts/README.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED — constitution Principle VIII (test-first, NON-NEGOTIABLE) and FR-008. Every implementation task is preceded by its failing-test task; verify red before green.

**Organization**: Small feature — two user stories. US1 (tree-only dock panel) is the MVP; US2 (inline file leaves) builds on the same files.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1–US2 traceability (user-story phases only)

## Path Conventions

Monorepo per plan.md: front end `apps/web/`, back end `src/` + `tests/AudioMam.Tests/`, contracts `docs/api/`.

---

## Phase 1: Setup

**No setup tasks** — no new dependencies, migrations, flags, or scaffolding (plan.md Technical Context).

---

## Phase 2: Foundational (vi-aware folder ordering — serves US2 and every catalog surface)

- [X] T001 [P] Write a failing contract test: root-folder listing (`GET /api/folders`) and folder contents (`GET /api/folders/{id}/contents` → `folders` array) order Vietnamese names with the `catalog.vietnamese` collation — seed sibling folders `dương cầm` and `đàn tranh` (vi order: dương cầm before đàn tranh; en_US/C order differs) and assert the returned order with the id tiebreaker — in tests/AudioMam.Tests/Catalog/FolderOrderingTests.cs
- [X] T002 Change the folder listing queries (roots + children) to `ORDER BY name COLLATE catalog.vietnamese, id` in src/AudioMam.Infrastructure/Persistence/FolderRepository.cs (turns T001 green; run the full backend suite — existing folder tests must stay green)
- [X] T003 [P] Update the folder-ordering guarantee in docs/api/audiomam-api.openapi.yaml — the `folders` arrays of the roots and contents responses document the same vi-aware ordering the `files` array already documents (contracts/README.md)

**Checkpoint**: One alphabet everywhere server-side; UI work can start.

---

## Phase 3: User Story 1 — The Folder panel is just the tree (P1) 🎯 MVP

**Goal**: The dockable Folder panel shows only the tree (no contents pane); the standalone Folders page is untouched; folder selection still drives the File browser panel.

**Independent Test**: Quickstart Scenario 1 — dock panel tree-only; create/rename/delete/select unchanged; standalone page still has its contents pane.

### Tests for User Story 1 (write first, verify FAIL)

- [X] T004 [P] [US1] Write failing component tests: the dock Folder panel renders the tree and its header actions but NO folder-contents listing; selecting a folder writes `selectedFolderStore` (browser-panel wiring unchanged); PLUS a guard test that the standalone `FolderTreePanel` still renders its contents area — in apps/web/tests/catalog/folderTreeDock.test.tsx

### Implementation for User Story 1

- [X] T005 [US1] Create `FolderTreeDockPanel` — header (title + new-folder action) over the full-width `FolderTree`, reusing the existing dialogs/handlers from `FolderTreePanel`'s patterns, WITHOUT `FolderContents` — in apps/web/src/features/catalog/FolderTreeDockPanel.tsx (turns the dock half of T004 green)
- [X] T006 [US1] Route the dock's `folderTree` panel to `FolderTreeDockPanel` (the standalone route keeps `FolderTreePanel`) in apps/web/src/features/shell/dockPanels.tsx, and adjust any shell tests that asserted the old dock body

**Checkpoint**: US1 demoable — cleaner dock panel, everything else identical.

---

## Phase 4: User Story 2 — Files appear inline under an expanded folder (P2)

**Goal**: Expanding a folder in the dock tree shows its files as display-only leaf nodes — subfolders first, then files, one vi-aware order — sourced from the contents query the tree already runs.

**Independent Test**: Quickstart Scenario 2 — mixed folder expands to subfolders-then-files in the agreed order; leaves are focus-only with the empty-file badge; import → re-appears via shared cache; keyboard traversal works.

### Tests for User Story 2 (write first, verify FAIL)

- [X] T007 [P] [US2] Write failing component tests (extend apps/web/tests/catalog/folderTreeDock.test.tsx): expanded folder renders child folders first then file leaves in received order (MSW serves a vi-ordered mixed listing); file leaves show icon + name + empty-file badge for `media: null`; leaves have no `aria-expanded` and no folder-action menu; clicking a leaf only moves tree focus/selection (no `selectedFolderStore` change, no preview); collapse hides leaves; keyboard arrows traverse folder and file nodes; AND cache-driven freshness (FR-005, analysis C1): update the MSW contents handler, invalidate `catalogKeys.contents(folderId)`, assert the new file leaf appears without remount

### Implementation for User Story 2

- [X] T008 [P] [US2] Create `FileTreeLeaf` — display-only focusable `treeitem` (file icon, truncated name, existing empty-file badge; no actions) — in apps/web/src/features/catalog/FileTreeLeaf.tsx
- [X] T009 [US2] Thread `showFiles?: boolean` (default false) through `FolderTree` → `FolderTreeItem`; when set and expanded, render the node's `contents.files` as `FileTreeLeaf` children after the child folders, integrated into the tree's roving-focus keyboard navigation — in apps/web/src/features/catalog/FolderTree.tsx and FolderTreeItem.tsx (turns T007 green; standalone page unaffected by the default)
- [X] T010 [US2] Enable `showFiles` on the dock composition and add any new en/vi strings (leaf aria-labels etc.) — in apps/web/src/features/catalog/FolderTreeDockPanel.tsx and apps/web/src/i18n/locales/en.json + vi.json

**Checkpoint**: Both stories demoable; tree and browser always agree.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T011 [P] Update docs/architecture/overview.md — a short note in the Sprint 9 section (dock Folder panel is tree-only with inline file leaves; folder listings vi-collated) and adjust the Deferred list if worded otherwise
- [X] T012 [P] Generate the manual UI test checklist (constitution DoD) into specs/016-folder-tree-inline-files/checklists/manual-ui.md, covering both quickstart scenarios and the keyboard/a11y pass
- [X] T013 Full regression + docs sync pass: `dotnet test` and `pnpm --dir apps/web test` green, `pnpm --dir apps/web lint` and `tsc -b` clean, quickstart scenarios executed against the running dev stack, results recorded (Principles I/VII)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational (Phase 2)**: starts immediately; T001 before T002; T003 parallel with T002.
- **US1 (Phase 3)**: independent of Phase 2 (UI-only) — may run in parallel with it. T004 before T005; T006 after T005.
- **US2 (Phase 4)**: needs US1's `FolderTreeDockPanel` (T005) and benefits from Phase 2's ordering for its end-to-end check. T007 before T008/T009; T008 parallel with T007's authoring; T009 after T007+T008; T010 after T009.
- **Polish (Phase 5)**: after both stories; T011/T012 parallel; T013 last.

### Story Dependency Graph

```text
Foundational (ordering) ─┐
US1 (tree-only panel) ───┴→ US2 (inline leaves) → Polish
US1 ∥ Foundational (disjoint files)
```

### Parallel Opportunities

- T001 (backend test) ∥ T004 (frontend test) — different stacks.
- T002 ∥ T003; T003 ∥ anything frontend.
- T008 (new leaf component) ∥ late T007 authoring.
- T011 ∥ T012.

## Parallel Example: kickoff wave

```bash
Task: "Failing folder-ordering contract test in tests/AudioMam.Tests/Catalog/FolderOrderingTests.cs"
Task: "Failing dock-panel component tests in apps/web/tests/catalog/folderTreeDock.test.tsx"
```

## Implementation Strategy

### MVP First (US1 only)

1. T004 → T005 → T006 → **STOP and VALIDATE** quickstart Scenario 1 — the dock panel is tree-only with zero functional loss.

### Incremental Delivery

1. Foundational ordering (T001–T003) any time before US2's end-to-end check.
2. US2 (T007–T010) → quickstart Scenario 2.
3. Polish (T011–T013) → DoD → merge.

### Notes

- Verify each test task FAILS before its implementation task (Principle VIII).
- `folderTreeDock.test.tsx` is shared by T004/T007 — sequence those edits (same file, no [P] between them).
- The standalone-page guard test (in T004) is the regression tripwire for the clarified "dock only" scope.
