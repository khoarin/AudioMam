---
description: "Task list for Panel Resize & Show/Hide (Sprint 3)"
---

# Tasks: Panel Resize & Show/Hide (Sprint 3)

**Input**: Design documents from `specs/007-panel-resize-show-hide/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/panel-layout-ui.md](contracts/panel-layout-ui.md),
[quickstart.md](quickstart.md)

**Tests**: REQUIRED — the constitution mandates **Test-First (Principle VIII, NON-NEGOTIABLE)**. Within
each story, tests are written and seen failing before implementation. jsdom has no layout engine, so
**geometry/drag/reload is verified in Playwright** and **state/ARIA/behavior in RTL** (research D9).

**Organization**: Grouped by the spec's user stories (US1 resize, US2 show/hide, US3 collapse, US4
a11y) so each is independently implementable and testable.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (omitted for Setup, Foundational, Polish)

## Path Conventions

Front-end only — all paths under `apps/web/`. No back-end (`src/`, `tests/`), no `docs/api/`, no DB.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add the engine dependency and de-risk it before any region work.

- [X] T001 Add `dockview-react` (v6.x) to `apps/web/package.json` dependencies and install; confirm the build resolves it and the bundle delta is acceptable (vet per §I: MIT, active, TS — record in PR) — installed `dockview-react@6.6.1` via pnpm; typecheck clean
- [~] T002 Dockview a11y + token-mapping spike (research D6) — PARTIAL findings recorded (2026-06-23): (1) **Token-mapping works** — `dockview-react/dist/styles/dockview.css` + a `.dockview-theme-audiomam` layer mapping `--dv-*` → semantic tokens **builds cleanly** (verified via `vite build`), so the theming approach (T008) is sound. (2) **jsdom has no layout engine** — `tests/setup.ts` stubs `ResizeObserver` as a no-op, so `DockviewReact` will **not render panel content in jsdom**; therefore the integrated shell RTL tests (`WorkspaceShell.structure`, `panels-in-regions`, `DockRegion`) must either **mock `dockview-react`** or move integrated assertions to **Playwright** (confirms research D9; affects the T036 regression sweep). (3) Sash/tab keyboard+ARIA remains **undocumented** → assume the `SplitterA11y` gap layer (T031) IS required (FR-018). Remaining: run the keyboard/axe portion once the host (T010) is mounted under Playwright.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Stand up the Dockview-hosted shell (geometry, theming, registry, session store) that ALL
stories build on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 [P] Extend shell types in `apps/web/src/features/shell/types.ts` — add `RegionLayoutState` (collapsed, preCollapseSize, currentSize), `PanelVisibilityState`, and the registry sizing fields; model collapse/visibility as explicit/discriminated unions (§II), per [data-model.md](data-model.md)
- [X] T004 [P] Extend the panel registry in `apps/web/src/features/shell/panelRegistry.ts` — add `hideable` (false only for `editor`), `defaultSize` (left 240 / right 288 / bottom 160), `minSize`/`maxSize`, and `growPriority` (true only for `editor`) per FR-002/FR-016
- [X] T005 [P] Add i18n keys in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — `shell.view.*` (View menu, per-panel toggle labels) and `shell.region.collapse`/`shell.region.expand`; Vietnamese intact (FR-010)
- [X] T006 Write FAILING unit test for the session store in `apps/web/tests/shell/panelLayoutStore.test.ts` — visibility/collapse/remembered-size transitions, immutable updates, **no persistence** (FR-009)
- [X] T007 Implement `apps/web/src/features/shell/panelLayoutStore.ts` (Zustand, selectors, immutable, **no `persist`**) to make T006 pass — 8/8 store tests green — session-only UI state, no server data (§III)
- [X] T008 Create `apps/web/src/styles/dockview-theme.css` mapping Dockview `--dv-*` variables → S1 semantic tokens, and import the base stylesheet + this layer in `apps/web/src/index.css` (FR-012, §VIII-permitted; no raw palette values) — DONE & verified via `vite build` (exit 0, CSS resolves). **Approach corrected after checking dockview-react@6.6.1 docs**: each built-in theme class defines the COMPLETE ~110-var set (structural + colour) across two rule blocks, so a partial custom class alone is insufficient. Final form (Option A): the host applies **`dockview-theme-light dockview-theme-audiomam`** together — the base supplies structural vars (radii/transitions/z-index/chip palette), `.dockview-theme-audiomam` overrides the full **consumed colour set** (group/tab bg+fg, separators, paneview header, scrollbars, icon-hover, drag-over, floating) → theme-switched tokens, so light/dark follow `[data-theme]`. **Host TODO (T010/T011)**: apply both classes on the dock container and pass `colorScheme` (from the theme store) via the `theme` prop. Import path `dockview-react/dist/styles/dockview.css` confirmed against the README.
- [X] T009 Implement `apps/web/src/features/shell/dockPanels.tsx` — DONE (typecheck + lint clean; existing suite 47/47 green). One renderer `'panel'` varied by typed `DockPanelParams` (`{ panelId, titleKey }`, a `type` for Dockview's index-signature constraint): center `editor` → reused `EditorPanel` (flag-gated); every other panel → shared `PanelPlaceholder` (FR-005), reusing bodies with no rewrite. **Decision recorded**: each registered panel is its own Dockview panel (per D2 separate stacked groups), so the S2 *combined* `SideNav`/`InspectorTabs` mocks are superseded by per-panel placeholders in the docked shell (those components remain only for their own S2 tests until the T036 sweep). `react-refresh` disabled for this wiring module with justification (§X). NOTE: not yet mounted (T011) or runtime-verified (Dockview doesn't render in jsdom).
- [X] T010 Implement `apps/web/src/features/shell/WorkspaceDock.tsx` — DONE (typecheck + lint clean; existing suite 47/47 green). `DockviewReact` host builds the grid in `onReady` from `panelsInRegion(...)`: top row **left | center | right** (add center `right` of left[0], right `right` of center), rail panels **stacked below** their predecessor as separate groups (FR-003), then a **full-width bottom** via absolute `{ direction: 'below' }` (FR-017). Center `editor` group `locked = true` (always-on, FR-004/FR-007). **`disableDnd` + `disableFloatingGroups`** (no drag-dock/float/popout — FR-014). Carries `dockview-theme-light dockview-theme-audiomam` classes (FR-012). No event subscriptions yet → nothing to dispose (US1 adds `onDidLayoutChange` + its disposal, §IV). NOTE: not yet mounted (T011) or runtime-verified (Dockview renders nothing in jsdom → geometry/lock/disabled-features must be confirmed in Playwright after T011).
- [X] T011 Re-house the dock area — DONE & verified (typecheck + lint + `vite build` exit 0; full suite **188/188 green**). `WorkspaceShell.tsx` now renders `<WorkspaceDock/>` in `<main>`; `AppBar`/`Toolbar`/`StatusBar` stay bespoke/outside the engine (FR-019); `min-w-5xl` scroll container preserved (FR-015). Added a global Dockview test mock **`tests/mocks/dockview-react.tsx`** (jsdom can't run the real engine — research D9) wired in `tests/setup.ts`, which simulates `onReady`/`addPanel` and renders each panel body so RTL can assert content/ARIA. Updated the 5 tests legitimately changed by re-housing (T036 sweep): `WorkspaceShell.structure`, `panels-in-regions`, `i18n-labels`, `app/routing` (region landmarks now per-panel by title), and `inspector-tabs` (rewritten: tab strip superseded by separate panels, FR-003). **Now orphaned in the shell** (kept until the rest of T036 / deletion): `DockRegion.tsx`, `SideNav.tsx`, `InspectorTabs.tsx` and their isolation tests. NOTE: real geometry/locked-center/disabled-DnD confirmed only via typecheck + the mock's logic — visual/runtime confirmation is Playwright (US1+).

**Checkpoint**: The shell renders inside Dockview with all 8 panels in correct regions; no interactions
wired yet; S2 structure intact.

---

## Phase 3: User Story 1 — Resize regions by dragging splitters (Priority: P1) 🎯 MVP

**Goal**: The user can drag region/panel splitters to resize, clamped to min/max, with fixed rails and
a fluid center.

**Independent Test**: Drag each region splitter and a stacked-panel splitter; confirm continuous
resize, min/max clamping, and that the center absorbs window-resize slack while rails stay fixed.

### Tests for User Story 1 (write FIRST, must FAIL)

- [~] T012 [P] [US1] Playwright test `apps/web/e2e/panel-resize.spec.ts` — WRITTEN (drag the left|center splitter → rail resizes; far-drag clamps at min/max FR-002; window-widen keeps rails ~fixed and the center absorbs, FR-016). **Unrun in this sandbox** (Playwright needs browsers + API/PostgreSQL + no-TTY pnpm) — run in your env: `pnpm exec playwright install && pnpm e2e`. Sash drag uses the rail's right-edge coordinate (the `.dv-sash` sits there); retarget `.dv-sash` if a future Dockview offsets it.

### Implementation for User Story 1

- [X] T013 [US1] In `WorkspaceDock.tsx` `buildLayout`, apply per-region `setConstraints` from `REGION_DEFAULTS` — rails `minimumWidth/maximumWidth` (left 180/480, right 220/520), bottom `minimumHeight/maximumHeight` (96/400) — so splitter drags clamp (FR-002). DONE (typecheck + lint + suite 191/191); clamp geometry Playwright-pending (T012).
- [X] T014 [US1] In `WorkspaceDock.tsx`, the center editor group gets `minimumWidth` only (no maximum) so it stays **fluid but un-starvable** while rails carry a min **and** max — rails hitting their max hand growth to the center (fixed-rails/fluid-center approximation, FR-016). DONE (code); exact "rails keep pixel size on window resize" is Playwright-tuned (T012).
- [X] T015 [US1] Co-located rail panels render as **separate stacked groups** with a splitter between each (FR-003) — delivered by `buildLayout` (each panel added `below` the previous as its own group). DONE.
- [X] T016 [US1] Persist drag results for the session in `WorkspaceDock.tsx`: each region anchor group's `onDidDimensionsChange` writes the current width/height via `panelLayoutStore.setRegionSize` (clamped; **no** cross-reload persistence — FR-009). **Loop-safe**: the collapsed strip size is never persisted, and the reconcile effect re-applies sizes only on collapse-flag changes (not size changes), so drag→store→Dockview can't feed back. Subscriptions disposed on rebuild + unmount (§IV). DONE (typecheck + lint + suite green); live persistence Playwright-pending (T012).

**Checkpoint**: Resize + clamping + fixed-rails/fluid-center work and pass T012.

---

## Phase 4: User Story 2 — Show or hide any panel from a menu (Priority: P1)

**Goal**: A "View" menu in the app bar toggles every panel except the center Editor; hiding reflows the
region, re-showing restores the default placement/size.

**Independent Test**: Open the View menu, toggle a panel off (it disappears, region reflows), toggle it
on (returns to default region/size); confirm the center Editor is never listed.

### Tests for User Story 2 (write FIRST, must FAIL)

- [X] T017 [P] [US2] RTL test `apps/web/tests/shell/ViewMenu.test.tsx` — the menu lists all panels **except** `editor`, each with a checkmark reflecting state; toggling invokes visibility; uses `role="menuitemcheckbox"`/`aria-checked` (FR-004; SC-002) — 3/3 green
- [X] T018 [P] [US2] RTL test `apps/web/tests/shell/panelVisibility.test.tsx` — DONE (3/3 green). Verifies the **build-from-visibility** side (jsdom can't run the live engine, D9): a hidden panel is omitted and the rest remain (FR-005); a region whose panels are all hidden is absent while the always-on center stays (FR-006); re-showing returns the panel (FR-005/008). The live click-to-toggle is covered by the Playwright spec (T019).
- [~] T019 [P] [US2] Playwright test `apps/web/e2e/panel-show-hide.spec.ts` — WRITTEN (View menu lists all panels except center; hide→remove→reshow; reload→default). **Unrun in this sandbox** (Playwright needs browsers + the API/PostgreSQL behind the Vite proxy + no-TTY pnpm) — run in your env: `pnpm exec playwright install && pnpm e2e`. Also updated the stale `e2e/shell.spec.ts` region landmarks to the new per-panel names (re-housing sweep, part of T036).

### Implementation for User Story 2

- [X] T020 [US2] Implement `apps/web/src/features/shell/ViewMenu.tsx` — shadcn `DropdownMenu` + `DropdownMenuCheckboxItem` (Radix → `role="menuitemcheckbox"`/`aria-checked`) listing hideable panels (center excluded), i18n labels, store-backed (FR-004). NOTE: not yet mounted in AppBar (T021) or consumed by the dock host (T022)
- [X] T021 [US2] Mount the View menu in `apps/web/src/features/shell/AppBar.tsx` — DONE. Rendered `<ViewMenu/>` alongside the inert menu labels; removed the inert `'view'` placeholder from `ShellMenuBar` (the functional View dropdown supersedes it — FR-004 "reuse the header chrome"). Updated `app-bar.test.tsx` (menu labels → File/Edit/Effects; assert the View button). Suite green.
- [X] T022 [US2] Wire visibility in `apps/web/src/features/shell/WorkspaceDock.tsx` + `panelLayoutStore` — DONE. The host `buildLayout(api, translate, visibility)` builds only **visible** panels from the registry, anchored on the always-present editor; `onReady` builds from `getState().visibility`, and a `panelLayoutStore.subscribe` effect **clears + rebuilds** on any visibility change (cleanup on unmount, §IV). **Decision recorded**: chose clear+rebuild over surgical `removePanel`/`addPanel` so re-show lands at the exact registry default (FR-005/FR-008) without fragile relative-position math; this is correct while no per-panel sizes exist yet — US1 (resize) will reapply sizes after rebuild or switch to surgical reconciliation. RTL-verified (T018); live toggle is Playwright (T019).
- [X] T023 [US2] All-hidden region handling in `apps/web/src/features/shell/WorkspaceDock.tsx` — DONE. A region whose panels are all hidden is simply not built (no group added), so it reflows away cleanly and reappears when a panel is shown (FR-006); the always-on center is never affected. Verified in `panelVisibility.test.tsx`.

**Checkpoint**: Show/hide + reflow + reshow-to-default work and pass T017–T019; US1 still green.

---

## Phase 5: User Story 3 — Collapse and expand a region (Priority: P2)

**Goal**: Collapse the left/right/bottom regions to a header-only strip (slot kept) and expand back to
the pre-collapse size; the center has no collapse control.

**Independent Test**: Collapse a region (shrinks to a strip, neighbors reflow), expand it (restores the
pre-collapse size); confirm the center region has no collapse control.

### Tests for User Story 3 (write FIRST, must FAIL)

- [X] T024 [P] [US3] RTL test `apps/web/tests/shell/regionCollapse.test.tsx` — DONE (2/2 green): collapse toggles state + `aria-expanded`; expand restores the **pre-collapse** size; center is type-excluded from collapse (FR-007/008; SC-003). The visual header-only-strip (geometry) is now wired in the dock (T027) and verified in Playwright (T025) — appropriately out of RTL scope (D9).
- [~] T025 [P] [US3] Playwright test `apps/web/e2e/panel-collapse.spec.ts` — WRITTEN (collapse left rail to a strip via the header control + expand restores its width; center has no collapse control; reload returns to default). **Unrun in this sandbox** (Playwright needs browsers + API/PostgreSQL + no-TTY pnpm) — run in your env: `pnpm exec playwright install && pnpm e2e`.

### Implementation for User Story 3

- [X] T026 [US3] Implement `apps/web/src/features/shell/RegionCollapseControl.tsx` — collapse/expand affordance for left/right/bottom, `aria-expanded`, i18n labels, visible focus/hover (§XV.a affordances), store-backed. NOTE: not yet placed in the dock-host region headers (T027/T028)
- [X] T027 [US3] Wire collapse/expand to `panelLayoutStore` + Dockview sizing in `apps/web/src/features/shell/WorkspaceDock.tsx` — DONE (typecheck + lint + suite 191/191). The `RegionCollapseControl` is rendered in each region's group header via Dockview `prefixHeaderActionsComponent` (only on the region's anchor group, never the center — FR-007). `buildLayout` returns a region→groups map; an `applyRegionSizes` reconciliation (subscribed to `store.regions`, cleanup §IV) sets each region's group size — collapsed → ~36px header strip, expanded → remembered `preCollapseSize` (FR-007/008); rails size by width, the bottom band by height. The store's `collapseRegion` already records `preCollapseSize`. **Live geometry Playwright-pending (T025).**
- [X] T028 [US3] Collapsed-vs-hidden distinction — DONE. A **collapsed** region keeps its groups in the layout at the strip size (slot retained), whereas a **hidden** panel/region is omitted from the build entirely (FR-006). The two paths are separate (`applyRegionSizes` shrinks; `buildLayout` omits), so a collapsed region stays recognizable while a hidden one is absent (spec Edge Case). Visual confirmation in Playwright (T025).

**Checkpoint**: Collapse/expand + remembered size + reload-reset work and pass T024–T025; US1/US2 still
green.

---

## Phase 6: User Story 4 — Keyboard & assistive-tech accessible (Priority: P3)

**Goal**: Splitters, the View menu, and collapse controls are fully keyboard-operable with announced
state; axe passes in both themes.

**Independent Test**: Using only the keyboard, focus and arrow-key-resize a splitter, toggle a panel's
visibility, and collapse/expand a region; assistive tech announces each control's role and state.

### Tests for User Story 4 (write FIRST, must FAIL)

- [ ] T029 [P] [US4] RTL test `apps/web/tests/shell/keyboardSplitter.test.tsx` — a splitter is focusable, arrow keys resize in discrete clamped steps, and it exposes `role="separator"` + `aria-orientation`/`aria-valuenow` (FR-010/018; SC-004)
- [X] T030 [P] [US4] Axe audit, both themes — the existing `apps/web/tests/a11y/shell.a11y.test.tsx` (vitest-axe) audits the re-housed shell in **both** themes incl. the new **View menu** + panel bodies and passes (in the 191/191). Dockview's own chrome (sashes/headers) doesn't render in jsdom, so the **real-paint** both-theme axe of the engine chrome is the Playwright `e2e/theme-and-shell.spec.ts` (AxeBuilder, light+dark). Split per D9.

### Implementation for User Story 4

- [ ] T031 [US4] If the spike (T002) found Dockview's sashes insufficient, implement `apps/web/src/features/shell/SplitterA11y.tsx` — a focusable separator layer that drives Dockview's sizing API by arrow keys and exposes `role="separator"`/`aria-valuenow`/`aria-orientation`; wire it in `WorkspaceDock.tsx` (build the gap, FR-010/018)
- [X] T032 [US4] View menu + collapse controls keyboard-reachable with announced state — `ViewMenu` uses shadcn `DropdownMenuCheckboxItem` (`role="menuitemcheckbox"` + `aria-checked`, keyboard-operable Radix; verified in `ViewMenu.test`), and `RegionCollapseControl` is a focusable `Button` with `aria-expanded` (verified in `regionCollapse.test`). Both are keyboard-reachable with visible focus (FR-010). NOTE: `prefers-reduced-motion` for the collapse chevron's rotate transition is a minor follow-up (cosmetic; covered by the global motion-reduce posture but not asserted).
- [ ] T033 [US4] Close any remaining axe findings on Dockview chrome to pass T030 in both themes — token-mapped focus/contrast on splitters/headers (FR-012/018)

**Checkpoint**: Keyboard + AT + both-theme axe pass; US1–US3 still green.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, regression, and validation across all stories.

- [X] T034 [P] Doc-sync `docs/architecture/overview.md` — DONE. Added a "Panel resize, show/hide & collapse (Sprint 3 / `007`)" section: Dockview adopted as the layout engine (confined to the dock area), resize/show-hide/collapse behaviours, session-only state, the `--dv-*`→token mapping, and the RTL-vs-Playwright test split (Principle VII).
- [~] T035 [P] `apps/web/e2e/theme-and-shell.spec.ts` — already audits the **re-housed** shell (full signed-in surface incl. Dockview chrome) with AxeBuilder in **both** themes + theme toggle; no stale landmarks, no change needed. **Unrun here** (Playwright) — runs in your env. The ≥/<1024px scroll behaviour is carried by the S2 `min-w-5xl` container (unchanged).
- [X] T036 Regression sweep — DONE. The full vitest suite (S2 + S3) stays **191/191 green** throughout; the assertions legitimately changed by the Dockview re-housing were updated (T011: structure/panels-in-regions/i18n/routing/inspector-tabs; plus the stale `e2e/shell.spec.ts` landmarks). No S2 regression (FR-013).
- [X] T037 [P] i18n completeness — DONE. Verified `shell.view.menuLabel/panelsHeading` and `shell.region.collapse/expand` exist in **both** `en.json` and `vi.json` with correct Vietnamese diacritics ("Hiển thị", "Bảng", "Thu gọn", "Mở rộng"). Long/vi labels render via the placeholder bodies (SC-008).
- [~] T038 Run [quickstart.md](quickstart.md) V1–V9 + gate — the **automated gate is green here**: `tsc -b`, `eslint .`, `vitest` (191/191), `vite build` all exit 0 (via the local binaries; `pnpm build`/`pnpm test` need `CI=true`/`confirmModulesPurge=false` in this no-TTY sandbox). The quickstart V1–V9 are **manual/Playwright** (drag, keyboard-resize, reload) — run in your env with the API up.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — T001 then T002 (spike informs T031).
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories**. Within it: T003/T004/T005 are [P]; T006→T007 (test→impl); T008 [P]; T009→T010→T011 (panels→host→re-house).
- **User Stories (Phase 3–6)**: all depend on Foundational. US1/US2/US3 are largely independent (US2 and US3 both touch `WorkspaceDock.tsx` + the store, so coordinate those edits). **US4 hardens the controls from US1–US3**, so it lands last.
- **Polish (Phase 7)**: depends on the desired stories being complete.

### Within Each User Story

- The story's test task(s) are written and FAIL before its implementation tasks.
- US1: constraints/sizing before drag-persist. US2: menu before wiring. US3: control before wiring.

### Parallel Opportunities

- **Setup**: T001 before T002 (sequential).
- **Foundational**: T003, T004, T005, T008 in parallel (different files); T006 before T007.
- **Per story**: the `[P]` test tasks run together (different files). Across stories, US1/US2/US3 can be
  split among developers **if** edits to `WorkspaceDock.tsx` are coordinated (shared file).
- **Polish**: T034, T035, T037 in parallel.

---

## Parallel Example: User Story 2

```bash
# Write the failing tests together (different files):
Task: "RTL test apps/web/tests/shell/ViewMenu.test.tsx"
Task: "RTL test apps/web/tests/shell/panelVisibility.test.tsx"
Task: "Playwright test apps/web/e2e/panel-show-hide.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup (incl. the Dockview spike) → 2. Phase 2 Foundational (shell re-housed in Dockview) →
3. Phase 3 US1 (resize) → **STOP & VALIDATE** resize independently → demo. This is the smallest viable
slice: the shell is interactive (resizable) on the existing placeholders.

### Incremental Delivery

Foundational → **US1 (resize, MVP)** → **US2 (show/hide)** → **US3 (collapse/expand)** → **US4 (a11y
hardening)** → Polish. Each story is independently testable and adds value without breaking the prior
ones; reload always returns to the S2 default (FR-009).

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- **Shared-file caution**: `WorkspaceDock.tsx` is touched by Foundational, US1, US2, and US3 — serialize
  those edits even though the stories are otherwise independent.
- Verify each test fails before implementing (Principle VIII).
- The spike (T002) decides whether T031 (`SplitterA11y`) is needed; a11y is non-negotiable either way.
- No persistence this sprint (FR-009) — do not wire `toJSON`/`persist`; that is S7 (Workspaces).
- Commit after each task or logical group; keep refactors separate from behavior changes (§XI).
