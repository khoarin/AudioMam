---

description: "Task list for App Shell & Dock Regions (Sprint 2)"
---

# Tasks: App Shell & Dock Regions (Sprint 2)

**Input**: Design documents from `specs/006-app-shell-dock-regions/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Test tasks ARE included — the project constitution (Principle VIII) mandates **test-first**
development (write the failing test, see it red, then implement). Front-end tests use **Vitest + RTL +
MSW + vitest-axe**; E2E uses **Playwright**.

**Scope reality**: Front-end only (`apps/web`). **No back-end / API / data / dependency changes** (the
`Editor` flag already exists in `appsettings.json` / `GET /features`). Static shell, panels as
placeholders, layout not persisted (FR-009). Single surface: `/folders` retired with a redirect;
folder components preserved (unrouted).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (Setup & Foundational & Polish carry no story label)

## Path Conventions

All paths are under `apps/web/`. Source: `src/features/shell/`, `src/components/shell/`,
reused `src/features/editor/` + `src/components/editor/`. Tests: `tests/shell/`, `tests/app/`,
`tests/a11y/`. E2E: `e2e/`. i18n: `src/i18n/locales/{en,vi}.json`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Scaffold the shell module, types, and i18n keys everything else builds on.

- [x] T001 Scaffold the shell module: create `apps/web/src/features/shell/` and
  `apps/web/src/components/shell/` with `index.ts` barrels (exports added as components land).
- [x] T002 [P] Define shell view-model types (`Region`, `PanelId`, `PanelDefinition`,
  `PlaceholderState`, `StatusBarSlot`) per [data-model.md](data-model.md) in
  `apps/web/src/features/shell/types.ts` (strict TS, discriminated unions; no `any`).
- [x] T003 [P] Add the `shell.*` i18n namespace (region titles `shell.region.*`, panel titles
  `shell.panel.*`, `shell.placeholder.notAvailable`, status slots `shell.status.*`, menu labels
  `shell.menu.*`, sample document title `shell.documentTitle.sample`, `shell.workspaceSelector.*`,
  `shell.account.*`, `shell.notifications.*`) to `apps/web/src/i18n/locales/en.json` and
  `apps/web/src/i18n/locales/vi.json` (Vietnamese diacritics intact; no hardcoded strings).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The story-agnostic building blocks every region and panel depends on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [x] T004 [P] Create the static panel registry (the region map from [data-model.md](data-model.md):
  folderTree/search/clipbin → left, editor → center [flag `Editor`], effects/info/segment → right
  [group `inspector`], mixer → bottom; **no File browser entry**, FR-014) in
  `apps/web/src/features/shell/panelRegistry.ts` (depends on T002).
- [x] T005 [P] Write failing test for the shared placeholder (renders title + "not yet available",
  exposes no working controls, is focusable/announced but inert, a11y name) in
  `apps/web/tests/shell/PanelPlaceholder.test.tsx`.
- [x] T006 Implement the shared `PanelPlaceholder` (title via `shell.panel.*` + body via
  `shell.placeholder.notAvailable`, semantic tokens only, reuse `InertControl` for any control) in
  `apps/web/src/components/shell/PanelPlaceholder.tsx` (makes T005 pass; depends on T003).
- [x] T007 Write failing test for `DockRegion` (renders as a labeled landmark and shows the registry
  panels mapped to its region as placeholders) in `apps/web/tests/shell/DockRegion.test.tsx`.
- [x] T008 Implement `DockRegion` (landmark with `aria-label` from `shell.region.*`; reads
  `panelRegistry`; renders each panel's placeholder) in
  `apps/web/src/features/shell/DockRegion.tsx` (makes T007 pass; depends on T004, T006).

**Checkpoint**: Registry + placeholder + region exist and are tested — stories can begin.

---

## Phase 3: User Story 1 - The full application shell is on screen (Priority: P1) 🎯 MVP

**Goal**: After sign-in the user lands on a single workspace shell with a two-tier header, four
bounded dock regions (left/center/right/bottom), and a bottom status bar — arranged like the mockup,
theme-uniform, ≥1024px without scroll / below 1024px scrolling.

**Independent Test**: Sign in → the landing surface is the shell with both header tiers, all four
regions, and the status bar present and landmark-bounded; theme toggles uniformly; `/folders`
redirects to `/`.

### Tests for User Story 1 (write first, ensure they FAIL)

- [x] T009 [P] [US1] Failing structure test — both header tiers, four regions (left/center/right/
  bottom), and the status bar render and are landmark-labeled — in
  `apps/web/tests/shell/WorkspaceShell.structure.test.tsx`.
- [x] T010 [P] [US1] Failing theme-uniformity test — toggling theme restyles app bar, toolbar, all
  regions, placeholders, and status bar with no stale/unstyled areas (SC-003) — in
  `apps/web/tests/shell/theme-uniform.test.tsx`.
- [x] T011 [P] [US1] Update the routing test to the single-surface model — index renders the shell,
  `/folders` redirects to `/`, unauthenticated `/` redirects to `/sign-in`, 404 catch-all intact;
  remove EditorHome/flag-routing expectations — in `apps/web/tests/app/routing.test.tsx`.
- [x] T012 [P] [US1] Failing accessibility audit (vitest-axe) of the shell in **both** light and dark
  themes (SC-006) in `apps/web/tests/a11y/shell.a11y.test.tsx`.
- [x] T040 [P] [US1] Failing **keyboard** test — a keyboard-only user reaches every interactive
  header/toolbar control in a sensible order with a visible focus ring (SC-006/FR-010; axe alone does
  not verify focus order) — in `apps/web/tests/shell/keyboard.test.tsx`.
- [x] T041 [P] [US1] Failing **i18n/Vietnamese** test — shell labels resolve from `shell.*` in en + vi
  with diacritics intact, and the longest sample document title renders without layout-breaking
  truncation (SC-005/FR-010) — in `apps/web/tests/shell/i18n-labels.test.tsx`.
- [x] T042 [P] [US1] Failing **tokens & reuse** test — shell chrome uses semantic design tokens with no
  inline styles for token-expressible values and composes shared components (no one-off styling)
  (FR-007/§VIII/§XV) — in `apps/web/tests/shell/tokens-and-reuse.test.tsx`.

### Implementation for User Story 1

- [x] T013 [US1] Implement `WorkspaceShell` (h-screen column composing the AppBar container, Toolbar
  container, a `<main>` with the four `DockRegion`s, and the StatusBar container; ≥1024px fits without
  scroll, below 1024px the container scrolls — FR-011/SC-008) in
  `apps/web/src/features/shell/WorkspaceShell.tsx` (depends on T008; makes T009 pass).
- [x] T014 [US1] Implement the `AppBar` skeleton (`<header>` tier 1 with brand identity + labeled
  slots for menu/title/utility filled in US3) in `apps/web/src/features/shell/AppBar.tsx`.
- [x] T015 [US1] Implement the `Toolbar` skeleton (tier 2 command-surface container, inert) in
  `apps/web/src/features/shell/Toolbar.tsx`.
- [x] T016 [US1] Implement the `StatusBar` skeleton (`<footer>` container with labeled slot
  placeholders filled in US4) in `apps/web/src/features/shell/StatusBar.tsx`.
- [x] T017 [US1] Refactor the router — make the `ProtectedLayout` index route render `WorkspaceShell`,
  add a `/folders → /` redirect (retire the route), and remove the `EditorHome` flag-routing — in
  `apps/web/src/app/router.tsx` (makes T011 pass).
- [x] T018 [US1] Retire `apps/web/src/app/EditorHome.tsx` (superseded as index) and remove
  `ManagementApp` from the route tree; **preserve** `features/catalog/*` components (unrouted, FR-013).

**Checkpoint**: Sign-in lands on the shell; frame complete and theme-uniform; routing updated. MVP demoable.

---

## Phase 4: User Story 2 - Every panel is present as a labeled placeholder (Priority: P1)

**Goal**: All registered panels appear as titled placeholders in their default regions; the right
side is an inspector tab strip; the center Editor panel shows the `005` mock only when the `Editor`
flag is on (else a plain placeholder, zero leakage); File browser is not a separate placeholder.

**Independent Test**: Inspect the shell — folder tree/search/clipbin on the left, editor in the
center, effects/info/segment as a right tab strip, mixer at the bottom; each a labeled "not yet
available" placeholder; flip the `Editor` flag and the center swaps placeholder ↔ mock content.

### Tests for User Story 2 (write first, ensure they FAIL)

- [x] T019 [P] [US2] Failing panels-in-regions test — every `panelRegistry` panel renders as a titled
  placeholder in its mapped region and File browser is absent (FR-004/FR-014) — in
  `apps/web/tests/shell/panels-in-regions.test.tsx`.
- [x] T020 [P] [US2] Failing Editor-panel flag test (MSW `Editor:false` → plain placeholder with
  **zero** editor markup; `Editor:true` → `005` mock content; FR-015) in
  `apps/web/tests/shell/editor-panel-flag.test.tsx`.
- [x] T021 [P] [US2] Failing inspector tab-strip test — Effects/Info/Segment render as presentational
  tabs in the right region (no drag/regroup) — in `apps/web/tests/shell/inspector-tabs.test.tsx`.

### Implementation for User Story 2

- [x] T022 [US2] Implement `EditorPanel` (renders `PanelPlaceholder` by default; when
  `useFeatureFlag('Editor')` is on, renders the reused `005` blocks — `EditorTimeline`, `MeterBridge`,
  `WaveformPlaceholder`, `TransportBar`, `mockEditorContent` — visual-only) in
  `apps/web/src/features/shell/EditorPanel.tsx` (makes T020 pass; depends on T006).
- [x] T023 [US2] Render the right region as an inspector **tab strip** (shadcn `tabs`) grouping the
  `inspector` panels (Effects/Info/Segment) in `DockRegion`/a `RightInspector` view (makes T021 pass).
- [x] T024 [US2] Wire the registry panels into all four regions in `WorkspaceShell`/`DockRegion`
  (center uses `EditorPanel`; others use `PanelPlaceholder`), confirming the mockup arrangement
  (makes T019 pass).
- [x] T025 [US2] Retire/replace the folder-route component tests and the `005` editor-route tests that
  assume the old surfaces (e.g. `apps/web/tests/catalog/*` route-level assertions and
  `apps/web/tests/editor/*` full-surface tests) — migrate any still-relevant assertions to the panel
  model; keep folder **component** unit tests that don't depend on the route.

**Checkpoint**: All panels visible as placeholders in correct regions; editor flag behavior verified.

---

## Phase 5: User Story 3 - Header chrome is present and identifiable (Priority: P2)

**Goal**: The app bar shows brand, inert menu labels, a static sample document title, an inert
workspace selector, the utility cluster (inert notifications, functional theme toggle, account menu
with functional sign-out), and a toolbar row beneath it.

**Independent Test**: Inspect the header — all named elements present; theme toggle works; account
menu sign-out works; toolbar row present with inert commands.

### Tests for User Story 3 (write first, ensure they FAIL)

- [x] T026 [P] [US3] Failing app-bar test — brand, menu labels (inert), static sample document title
  (FR-016), inert workspace selector, inert notifications, functional theme toggle, account menu with
  functional sign-out (no folder-management item) — in `apps/web/tests/shell/app-bar.test.tsx`.
- [x] T027 [P] [US3] Failing toolbar-row test — tier-2 command surface present with inert controls —
  in `apps/web/tests/shell/toolbar.test.tsx`.

### Implementation for User Story 3

- [x] T028 [P] [US3] Implement `DocumentTitle` (static sample title from `shell.documentTitle.sample`,
  not real document state) in `apps/web/src/features/shell/DocumentTitle.tsx`.
- [x] T029 [P] [US3] Implement `WorkspaceSelector` (inert chip, `shell.workspaceSelector.*`) in
  `apps/web/src/features/shell/WorkspaceSelector.tsx`.
- [x] T030 [US3] Assemble the full `AppBar` (brand + shadcn `menubar` labels + `DocumentTitle` +
  `WorkspaceSelector` + inert notifications button + reused `ThemeToggle` + reused `AccountMenu`) in
  `apps/web/src/features/shell/AppBar.tsx` (makes T026 pass; depends on T028, T029).
- [x] T031 [US3] Adjust the reused `AccountMenu` to drop the retired "Folder management" item while
  keeping the functional **Sign out** (`apps/web/src/features/editor/AccountMenu.tsx` or relocate to
  `features/shell/`).
- [x] T032 [US3] Fill the `Toolbar` with inert placeholder controls (transport/tool placeholders via
  `InertControl`) in `apps/web/src/features/shell/Toolbar.tsx` (makes T027 pass).

**Checkpoint**: Header and toolbar complete and identifiable; theme + sign-out functional.

---

## Phase 6: User Story 4 - Status bar reflects shell state (Priority: P3)

**Goal**: The footer status bar shows labeled static slots (save state, selection summary, dock
status, format/sample-rate) mirroring the mockup, restyling with the theme.

**Independent Test**: The status bar is present along the bottom with labeled slots and restyles on
theme toggle.

### Tests for User Story 4 (write first, ensure they FAIL)

- [x] T033 [P] [US4] Failing status-bar test — labeled static slots present (`shell.status.*`) and
  restyle with the theme (FR-006) — in `apps/web/tests/shell/status-bar.test.tsx`.

### Implementation for User Story 4

- [x] T034 [US4] Fill `StatusBar` with the static labeled slots (save / selection / dock / format per
  [data-model.md](data-model.md)) in `apps/web/src/features/shell/StatusBar.tsx` (makes T033 pass).

**Checkpoint**: All four stories independently functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T035 [P] Add the Playwright journey E2E (sign-in → land on shell; regions + status bar present;
  `/folders` redirects to `/`; `Editor` flag on → center mock content) in `apps/web/e2e/shell.spec.ts`.
- [x] T036 [P] Update `apps/web/e2e/editor-responsive.spec.ts` to assert ≥1024px no-scroll /
  <1024px scroll on the shell, and `apps/web/e2e/theme-and-shell.spec.ts` for shell theme uniformity.
- [x] T037 [P] Retire/replace `apps/web/e2e/editor-shell.spec.ts` (editor is now a panel, not a route).
- [x] T038 [P] Doc-sync `docs/architecture/overview.md` — single workspace shell replaces the
  two-shell model; `/folders` retired; panels-as-placeholders; shell building blocks added to the
  shared system (Principle VII).
- [~] T039 Run `pnpm lint` + `pnpm build` (typecheck) + `pnpm test` + `pnpm e2e` green; confirm
  back-end/auth/theme suites unaffected; then walk the manual checklist in [quickstart.md](quickstart.md).
  **Partial:** `pnpm lint` ✅, `pnpm build`/`tsc -b` ✅, `pnpm test` ✅ (47 files / 173 tests, full
  suite incl. existing back-of-house tests). `pnpm e2e` and the manual checklist were **not run in
  this environment** (Playwright needs the live API on :5080 + PostgreSQL); the e2e specs are updated
  and ready to run in CI/local with the stack up.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **blocks all stories**.
- **US1 (Phase 3)**: depends on Foundational. The MVP — delivers the working shell + routing.
- **US2 (Phase 4)**: depends on Foundational; integrates into `WorkspaceShell` from US1.
- **US3 (Phase 5)**: depends on US1 (`AppBar`/`Toolbar` skeletons from T014/T015).
- **US4 (Phase 6)**: depends on US1 (`StatusBar` skeleton from T016).
- **Polish (Phase 7)**: depends on the desired stories being complete.

### Story independence notes

- US1 is the structural MVP and the only story the others build their containers on (the shell is one
  cohesive surface). US2/US3/US4 each fill a distinct part (panels / header / status bar) and are
  independently testable once US1's skeleton exists.

### Within each story

- Tests are written and seen **failing** before implementation (Principle VIII).
- Registry/types/placeholder (Foundational) before regions; regions before panel wiring.

### Parallel Opportunities

- **Setup**: T002, T003 in parallel (T001 first).
- **Foundational**: T004 ∥ T005 (then T006); T007 (then T008).
- **US1 tests**: T009, T010, T011, T012, T040, T041, T042 in parallel.
- **US2 tests**: T019, T020, T021 in parallel.
- **US3**: T026 ∥ T027 (tests); T028 ∥ T029 (leaf components).
- **Polish**: T035, T036, T037, T038 in parallel.

---

## Parallel Example: User Story 1

```bash
# Launch all US1 tests together (write-first, expect red):
Task: "Structure test in apps/web/tests/shell/WorkspaceShell.structure.test.tsx"
Task: "Theme-uniformity test in apps/web/tests/shell/theme-uniform.test.tsx"
Task: "Routing test update in apps/web/tests/app/routing.test.tsx"
Task: "A11y audit (both themes) in apps/web/tests/a11y/shell.a11y.test.tsx"
Task: "Keyboard test in apps/web/tests/shell/keyboard.test.tsx"
Task: "i18n/Vietnamese test in apps/web/tests/shell/i18n-labels.test.tsx"
Task: "Tokens & reuse test in apps/web/tests/shell/tokens-and-reuse.test.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational → 3. Phase 3 US1 → **STOP & VALIDATE**: sign-in lands on
   the shell with the full frame and uniform theme; `/folders` redirects. Demo the layout-first shell.

### Incremental Delivery

1. Setup + Foundational → foundation ready.
2. US1 → the shell frame (MVP) → demo.
3. US2 → panels as placeholders + editor-flag → demo.
4. US3 → header chrome → demo.
5. US4 → status bar → demo.
6. Polish → E2E + docs + full green suite.

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- Front-end only — no `src/` (back-end), `docs/api/`, or new dependency changes.
- **Regression is intentional and bounded** (FR-013): retiring `/folders` removes folder CRUD; folder
  components are preserved (unrouted) and route/E2E tests are updated, not silently broken.
- Reuse the `005` editor blocks for the Editor panel — do not re-implement mock content (FR-015).
- Commit per task or logical group; keep the suite green at each checkpoint.
