# Tasks: File Actions from the Folder Tree Panel

**Input**: Design documents from `/specs/020-folder-tree-file-actions/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: INCLUDED — constitution Principle VIII (test-first, NON-NEGOTIABLE): every test task is written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (spec priorities P1–P2). **Front-end only** — no back-end, API, data model, migration, or new dependency/flag. The shared enabler (two optional props on the reused `FileActionsMenu`) is the foundation both stories build on.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 Act from the tree · US2 Keyboard & accessibility

## Phase 1: Setup

**Purpose**: Confirm the ground — nothing new to install

- [X] T001 Confirm no new dependency, feature flag, or i18n string is needed (research §5: the reused menu self-gates via existing `FileOps`/`Metadata`/`Delivery` flags and reuses `catalog.browser.actions.*` keys); note the Vitest/RTL scaffolding for the tree lives in `apps/web/tests/catalog/` and `apps/web/tests/a11y/`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Extend the reused `FileActionsMenu` so it can act surface-agnostically — required by US1 and US2

**⚠️ CRITICAL**: Both user stories depend on these props existing

- [X] T002 [P] Test (RED first) in `apps/web/tests/catalog/browser/fileActions.test.tsx` — `FileActionsMenu` with `singleFileOnly` targets exactly `[file]` even when the browser multi-select store holds other ids; with `containerFolderId` set, remove-link invalidates that folder; omitting both preserves today's browser behavior (data-model §2)
- [X] T003 Extend `FileActionsMenu` in `apps/web/src/features/catalog/browser/FileActionsMenu.tsx` — add optional props `singleFileOnly?: boolean` (makes `targets()` return `[file]` and selection count 1, ignoring `useFileSelectionStore`) and `containerFolderId?: string` (folder used for remove-link / refresh invalidation, falling back to `useSelectedFolderStore` when omitted); browser call sites (`SnippetList`/`DetailList`/`MosaicGrid`) unchanged

**Checkpoint**: The menu works single-file with an explicit container folder — the tree can now host it

---

## Phase 3: User Story 1 — Act on a file directly from the Folder tree (Priority: P1) 🎯 MVP

**Goal**: A file leaf in the Folder tree reveals a ⋯ actions button on hover/focus that opens the same menu the File browser offers, acting on that single file; folder-changing ops refresh both surfaces. The 016 row-click (focus only) is preserved.

**Independent Test**: Expand a folder in the tree → hover a file → ⋯ appears → open it → same actions as the browser → run rename → tree and browser both reflect it after refresh; row-body click still only focuses (quickstart §1, §3).

### Tests for User Story 1 (RED first) ⚠️

- [X] T004 [P] [US1] Test (RED) in `apps/web/tests/catalog/fileTreeLeafActions.test.tsx` — hovering a file leaf reveals the ⋯ button; opening it shows the file-actions menu; an action targets only this file (single-file); a **link** leaf shows the link-appropriate actions; an **empty** (no-media) leaf disables Download/Export/Open▸Preview; a folder-changing action invalidates the leaf's parent-folder listing; clicking the **row body** still only moves tree focus (016 preserved — does not open the file or start playback)

### Implementation for User Story 1

- [X] T005 [US1] Render the actions menu in `apps/web/src/features/catalog/FileTreeLeaf.tsx` — add `<FileActionsMenu file={file} containerFolderId={parentId} singleFileOnly />`, revealed via `group` + `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100` and while its menu is open (`data-state="open"`); `stopPropagation` on the trigger so it never triggers the leaf's 016 `focus()`/click; the row body's existing click/keydown (focus-only) is untouched (research §2, FR-008)

**Checkpoint**: File actions reachable from the tree by mouse — MVP demoable

---

## Phase 4: User Story 2 — Reach the file actions without a mouse (Priority: P2)

**Goal**: The ⋯ control is keyboard-reachable on the focused tree row without breaking the tree's roving-tabindex arrow navigation, and focus returns sensibly when the menu closes.

**Independent Test**: With the keyboard only, arrow to a file leaf → Tab reaches the ⋯ button (now visible) → open/navigate/activate by keyboard → on close, focus returns to the ⋯ button on the same row and arrow keys still navigate the tree (quickstart §2).

### Tests for User Story 2 (RED first) ⚠️

- [X] T006 [P] [US2] Extend `apps/web/tests/a11y/folder-tree.a11y.test.tsx` — the ⋯ trigger is not a tab stop when its row is unfocused (no invisible focus), becomes reachable by Tab when the row is the focused tree node, and the tree keeps `role=tree`/`treeitem` with intact roving-tabindex arrow navigation; focus returns to the trigger on menu close (FR-007)

### Implementation for User Story 2

- [X] T007 [US2] Add the roving-tabindex wiring in `apps/web/src/features/catalog/FileTreeLeaf.tsx` — the ⋯ trigger's `tabIndex` mirrors the leaf's (`0` when this row is the focused tree node via `useTreeContext().focusedId`, else `-1`), so arrow keys navigate rows and Tab reaches the button only on the focused row; `focus-within` keeps it visible when focused; rely on Radix returning focus to the trigger on close (research §3)

**Checkpoint**: Keyboard and mouse both reach the tree file actions — feature complete

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: Documentation sync and zero-regression verification (Principle VII / DoD)

- [X] T008 [P] Update `docs/architecture/overview.md` — note that the Folder tree's inline file leaf (016) gains the reused File-browser actions menu (020), revealed on hover/focus, single-file, behind the same flags/rights
- [X] T009 Run the full front-end suite (`pnpm --dir apps/web test`) and confirm zero regression — the existing `FolderTree`, `folder-tree.a11y`, browser mode, and 016 inline-file suites stay green (Principle III)
- [ ] T010 Generate the manual UI test checklist via `/speckit-checklist` and save it under `specs/020-folder-tree-file-actions/checklists/` (DoD "manual UI test checklist" gate; covers US1/US2 scenarios and the link/empty/flag/016 edge cases)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup — BLOCKS US1 and US2 (both need the menu props).
- **US1 (Phase 3)**: after Foundational.
- **US2 (Phase 4)**: after US1 — it extends the same `FileTreeLeaf` with keyboard/a11y wiring (sequential; same file as T005).
- **Polish (Phase 5)**: after the stories it verifies (T009 after US1+US2).

### User Story Dependencies

- **US1 (P1)**: needs the Foundational props (T003). Independent of US2 for its mouse path.
- **US2 (P2)**: builds on US1's leaf changes (same file `FileTreeLeaf.tsx`), so it follows US1 rather than running fully in parallel.

### Within Each User Story

- Tests (RED) before implementation (Principle VIII).
- The a11y wiring (US2) is layered onto the leaf after the menu renders (US1).

### Parallel Opportunities

- T002 (menu test) and T004 (leaf test) touch different files and can be authored in parallel.
- Polish T008 (docs) can proceed in parallel with the story work once behavior is settled.
- T005 and T007 both edit `FileTreeLeaf.tsx` → sequential, not parallel.

---

## Parallel Example: authoring the RED tests

```bash
# Different test files — write these first, together:
Task: "FileActionsMenu single-file/container-folder test in apps/web/tests/catalog/browser/fileActions.test.tsx"
Task: "FileTreeLeaf actions test in apps/web/tests/catalog/fileTreeLeafActions.test.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup → Phase 2 Foundational (menu props green).
2. Phase 3 US1 (reveal + render + single-file + 016 preserved).
3. **STOP and VALIDATE**: act on a file from the tree by mouse; row-click still only focuses.
4. Demo: file operations reachable from the folder panel.

### Incremental Delivery

1. Foundational props → US1 (mouse) → US2 (keyboard) → Polish (docs + regression + manual checklist).
2. Each story is independently testable; US2 adds the keyboard path on top of US1.

---

## Notes

- [P] tasks = different files, no dependencies.
- No back-end, API, data model, migration, dependency, or feature flag is added — this wires the existing menu into the existing tree leaf.
- The 016 leaf behavior (row-click only moves focus, never opens/plays) MUST remain intact — it is an explicit acceptance point (FR-008), guarded by T004.
- Preview stays inside the menu (Open ▸ Preview) — no standalone preview button (clarification).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
