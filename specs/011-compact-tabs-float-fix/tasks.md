---
description: "Task list for Compact Tabs & Floating-Panel Actions Fix"
---

# Tasks: Compact Tabs & Floating-Panel Actions Fix

**Input**: Design documents from `specs/011-compact-tabs-float-fix/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/tabs-float-actions-ui.md](contracts/tabs-float-actions-ui.md),
[quickstart.md](quickstart.md)

**Dependency on Sprint 4/5 — host is merged & wired**: this edits the merged shell in place —
`apps/web/src/features/shell/PanelActionsMenu.tsx` (the S5 per-panel `...` actions menu, rendered on every
group header via `WorkspaceDock`'s `rightHeaderActionsComponent`, incl. floating), `DockTabs.tsx` (the S4
tab a11y layer), `floatPanel.ts` / `autoHideStore.ts` / `floatingA11y.ts` (S5 float/auto-hide), and
`apps/web/src/styles/dockview-theme.css` (the `--dv-*`→token mapping). **No new module, store, dependency,
or flag.**

**Tests**: REQUIRED — **Test-First (Principle VIII, NON-NEGOTIABLE)**. jsdom renders no Dockview floating
DOM and computes no layout/stacking, so menu **visibility above the float** and tab **pixel metrics** are
verified in **Playwright**; the actions-menu logic/ARIA, the auto-hide-from-float store transition, and the
tab structure are verified in **RTL/Vitest** (research D6).

**Organization**: Grouped by the spec's user stories — US1 (fix the floating `...` actions menu, P1) and
US2 (compact tabs matching the mockup, P2). The two stories touch **different files** and are independently
implementable/testable.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 (omitted for Setup, Polish)

## Path Conventions

Front-end only — all paths under `apps/web/`. No back-end (`src/`, `tests/`), no `docs/api/`, no DB, no new
dependency.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: De-risk the floating-menu defect before touching code, and baseline the no-regression gate.

- [X] T001 Verify the merged **S4/S5 host** baseline (already in tree): `apps/web/src/features/shell/PanelActionsMenu.tsx` is wired on every group header (incl. floating) via `WorkspaceDock.tsx`'s `rightHeaderActionsComponent`; `DockTabs.tsx` renders the compactable tabs; `floatPanel.ts`/`autoHideStore.ts`/`floatingA11y.ts` and `apps/web/src/styles/dockview-theme.css` exist. Capture the S2–S6 suite (`pnpm test`) as green to baseline the no-regression gate (FR-008).
- [X] T002 **Root-cause spike** (research D1, "spike before ambiguity") in a throwaway Playwright run: float a panel, click the `...` trigger on the floating window header, and determine (a) whether `DropdownMenuContent` mounts, (b) its computed stacking vs Dockview's floating container (`.dv-resize-container`), and (c) whether `pointerdown` on the trigger starts a Dockview header-drag instead of opening the menu. Record which remedy is needed — content-stacking-above-float, trigger `pointerdown` suppression, or both — fixing the scope of T004.

> **No Foundational phase**: the two stories edit different files (`PanelActionsMenu.tsx` vs `DockTabs.tsx`/
> theme CSS) with no shared blocking code, so each can proceed straight from Setup.

---

## Phase 2: User Story 1 — Floating panel's "…" actions menu opens (Priority: P1) 🎯 MVP

**Goal**: On a floating panel, the `...` affordance opens its actions menu **above the floating window**,
offering the full set (Re-dock, Auto-hide, Move-to-region); Re-dock returns it to the dock and Auto-hide
re-docks then collapses it to its edge strip.

**Independent Test**: Float a panel, click "…" on the floating window → the menu appears, fully visible →
choose Re-dock (panel docks, window closes) and, on a re-float, Auto-hide (panel re-docks then collapses to
its strip); the menu is keyboard-operable and dismissable.

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T003 [US1] Extend FAILING RTL test `apps/web/tests/shell/panelActionsMenu.test.tsx` — for a **floating** panel (mock `isFloating` true) the menu offers **Re-dock + Auto-hide + Move-to-region** and **omits Float**; invoking **Auto-hide** on a floating panel **re-docks then auto-hides** (assert a new `autoHideStore` entry for the panel and that it left the float — via the `moveTo`/`autoHide` calls); the trigger button has an **`onPointerDown` handler that stops propagation** (so the float-header drag can't eat the open gesture); docked-panel behavior is unchanged (Float/Auto-hide/Move) (FR-001/002/003).

### Implementation for User Story 1

- [X] T004 [US1] Update `apps/web/src/features/shell/PanelActionsMenu.tsx` to pass T003 — (a) add `onPointerDown={(e) => e.stopPropagation()}` to the trigger `Button`; (b) make the `DropdownMenuContent` **stack above the floating window** per the T002 finding (a token/utility stacking layer above `.dv-resize-container`, and/or a portal anchored to the dock root); (c) add **Auto-hide** to the `floating` branch (keeping Re-dock + Move); (d) change `doAutoHide` so that when the panel `isFloating`, it **re-docks first** (reuse `redockTarget(panelId)` + `moveTo`, as `redock` does) **then** calls `autoHide(panelId)`. Keep the shadcn `DropdownMenu` keyboard semantics, `announce()` calls, and the editor-excluded rule unchanged (FR-001/002/003).
- [X] T005 [US1] Update the E2E spec `apps/web/e2e/panel-float.spec.ts` — float a panel → click the `...` affordance on the floating window → assert the actions menu is **visible** (the defect is gone, rendered above the window) → choose **Re-dock** (panel docks, floating window closes); re-float → open `...` → **Auto-hide** → assert the panel re-docks and its **edge strip** appears; confirm Escape/click-away dismiss leaves the window in place (FR-001/002/003, SC-001/SC-002).

**Checkpoint**: The floating-panel actions menu works again with the full action set — US1 is independently
demoable (MVP).

---

## Phase 3: User Story 2 — Compact tabs matching the mockup (Priority: P2)

**Goal**: Panel tabs are compact (~12px, tight padding) with the mockup's underline active indicator,
preserving all Sprint 4 tab behavior and accessibility.

**Independent Test**: Compare a tab strip to `docs/mockup/edit-page.html` — small tabs, accent underline on
the active tab, subdued inactive — and confirm selection, keyboard nav, drag-to-dock, overflow, and
truncation still work.

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T006 [US2] Extend FAILING RTL test `apps/web/tests/shell/DockTabs.test.tsx` — the **active** tab carries the underline-active indicator and emphasized text (e.g. the active border/`text-foreground` classes), the **inactive** tab is subdued (`text-muted-foreground`, transparent underline), and the tab uses the **compact** size; `role="tab"`, the roving `tabindex`, the focus-visible ring, the keyboard handlers, and `truncate` for long/Vietnamese labels are unchanged (FR-004/005/006).

### Implementation for User Story 2

- [X] T007 [US2] Update `apps/web/src/features/shell/DockTabs.tsx` to pass T006 — replace `px-3 py-1.5 text-sm` with the compact metrics (~`text-xs` / 12px, ~`px-2 py-1`) and add the **underline active indicator** (`border-b-2 border-transparent`; active → accent token e.g. `border-info` + `text-foreground` + `font-medium`; inactive → `text-muted-foreground`); keep `truncate`, the focus ring, roving tabindex, and all keyboard behavior; update the doc comment that describes the active(card) treatment (FR-004/005/006).
- [X] T008 [P] [US2] If the spike/RTL shows Dockview's filled active-tab card competing with the underline, soften the active/inactive tab background in `apps/web/src/styles/dockview-theme.css` (the `--dv-*`→semantic-token mapping) so the **underline is the active indicator**, in **both** themes; no raw palette values (FR-005/FR-007).
- [X] T009 [US2] Update the E2E spec `apps/web/e2e/theme-and-shell.spec.ts` — assert the compact/underline tabs render (active underline visible, inactive subdued) and that a **both-theme axe** audit stays clean with the smaller tabs (AA contrast at the reduced size), and that tab selection/keyboard/drag still behave (FR-004/005/006/007, SC-003/004/005/006).

**Checkpoint**: Tabs match the mockup's compact/underline style with no behavior regression; US1 + US2 both
work independently.

---

## Phase 4: Polish & Cross-Cutting Concerns

**Purpose**: Documentation sync and the full no-regression gate.

- [X] T010 [P] Doc-sync `docs/architecture/overview.md` — note the **compact/underline tabs** and that the **floating `...` actions menu opens with the full action set** (Re-dock / Move / Auto-hide; Auto-hide-from-float re-docks then collapses). Record the S4/S5 host dependency (Principle VII).
- [X] T011 Run the full suite — `pnpm lint`, `pnpm test` (incl. both-theme axe), `pnpm e2e` — and the [quickstart.md](quickstart.md) manual UI checklist; confirm the S2–S6 regression suite is green (zero regression, FR-008).
- [ ] T012 Generate the manual UI test checklist via `/speckit-checklist` and save it alongside this feature's artifacts (Development Workflow — Manual UI test checklist), covering the US1 (floating menu open / Re-dock / Auto-hide-from-float / dismiss / keyboard) and US2 (compact/underline tabs, behavior, vi labels, theme) scenarios.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately; T002 (spike) precedes T004.
- **US1 (Phase 2)**: Depends on the T002 spike (it fixes T004's mechanism). The MVP.
- **US2 (Phase 3)**: Independent of US1 (different files) — can run in parallel with US1.
- **Polish (Phase 4)**: Depends on the desired stories being complete.

### Within Each User Story

- Tests are written and seen FAILING before implementation (Principle VIII).
- US1: T003 (test) → T004 (fix) → T005 (e2e). US2: T006 (test) → T007 (fix) → T008 (theme css, if needed) → T009 (e2e).

### Parallel Opportunities

- After Setup, **US1 and US2 can proceed in parallel** (different developers; `PanelActionsMenu.tsx` vs
  `DockTabs.tsx`/`dockview-theme.css`).
- T008 [P] (theme CSS) is independent of T007's component edit (different file).
- T010 [P] (doc-sync) can run alongside the final e2e.

---

## Parallel Example: the two stories

```bash
# After Setup (incl. the spike), the two stories are file-independent — run together:
Task: "US1 — FAILING panelActionsMenu.test.tsx (floating branch + auto-hide-from-float + pointerdown)"  # T003
Task: "US2 — FAILING DockTabs.test.tsx (compact + underline active)"                                     # T006
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1: Setup (incl. the root-cause spike).
2. Phase 2: US1 — fix the floating `...` menu (open above the window + full action set).
3. **STOP and VALIDATE**: float → "…" → menu visible → Re-dock / Auto-hide-from-float work.
4. Demo if ready — this restores broken functionality (highest value).

### Incremental Delivery

1. Setup (spike + baseline).
2. US1 (floating-menu fix) → test → demo (MVP).
3. US2 (compact/underline tabs) → test → demo.
4. Polish (doc-sync, full regression, manual checklist).

---

## Notes

- No new dependency, store, flag, or API — in-place edits to merged S4/S5 files.
- jsdom can't render Dockview's floating DOM or compute stacking → the **menu-visible-above-the-float** proof
  and **tab pixel metrics** live in Playwright; logic/ARIA/store/tab-structure live in RTL (research D6).
- Verify each test fails for the right reason before implementing; commit after each task or logical group.
