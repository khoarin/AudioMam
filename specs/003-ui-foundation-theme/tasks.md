---
description: "Task list for UI Foundation & Theme (Sprint 2)"
---

# Tasks: UI Foundation & Theme (Sprint 2)

**Input**: Design documents from `specs/003-ui-foundation-theme/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/)

**Tests**: REQUIRED this feature — constitution Principle VIII (Test-First, NON-NEGOTIABLE) and
FR-017. Every test task is written and seen to FAIL before its implementation task (red → green →
refactor).

**Organization**: Tasks are grouped by user story (US1 P1, US2 P2, US3 P3) for independent
implementation and testing. All paths are under `apps/web/` (front-end-only sprint) unless noted.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (Setup, Foundational, Polish have no story label)

## Path Conventions

Front-end app at `apps/web/`: source under `apps/web/src/`, co-located tests under `apps/web/tests/`,
E2E under `apps/web/e2e/`, design tokens in `apps/web/src/index.css`, the only doc change in
`docs/architecture/theming.md`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add the new dependencies and test tooling the sprint needs.

- [X] T001 Add `zustand` to dependencies in `apps/web/package.json` and install (theme store, §III).
- [X] T002 [P] Add axe test tooling — `vitest-axe` (component contrast/a11y) and `@axe-core/playwright` (E2E) — to devDependencies in `apps/web/package.json` and install.
- [X] T003 [P] Add a theme-aware test helper `renderWithTheme(ui, { theme })` (wraps `renderWithProviders`, sets `<html data-theme>`) in `apps/web/tests/test-utils.tsx`.
- [X] T004 [P] Add a reusable axe assertion helper (`expectNoA11yViolations`) usable in both themes in `apps/web/tests/a11y/axe-helper.ts`.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The design token system — every user story consumes it. **⚠️ No US work may begin until
this phase is complete** (US1 theming and US2 components both depend on the tokens).

**Test-first**: T005 is written and failing before T006–T008.

- [X] T005 Token-presence + contrast test (write FIRST, must fail): assert the blue accent (`--primary`/`--ring`), the four status tokens (`--success`/`--warning`/`--info`/`--destructive` + `-foreground`), and the editor-ready token group are defined in **both** light and dark, each accent/status pair meeting WCAG AA — in `apps/web/tests/theme/tokens.test.ts`.
- [X] T006 Define the chromatic blue accent (set `--primary`/`--primary-foreground`/`--ring` to blue in `:root` and `[data-theme="dark"]`) and the four status tokens (`--success`/`--warning`/`--info` + `-foreground`, keep `--destructive`), registering all in the `@theme inline` block, in `apps/web/src/index.css`.
- [X] T007 Define the editor-ready token group per §XV.a (`--editor-surface-1..3`, `--track`/`--clip`/`--clip-selected`/`--marker`/`--automation`, `--state-arm`/`-solo`/`-mute`/`-record`, `--waveform`/`--meter-low`/`-mid`/`-high`/`--playhead`) for both themes in `apps/web/src/index.css` (defined, not consumed this sprint).
- [X] T008 Formalize typography scale, spacing scale, layout grid (desktop-first ≥1024 primary / ≥768 graceful), radius and flat elevation tokens in `apps/web/src/index.css`.
- [X] T009 [P] Add base i18n keys (`theme.toggle`/`theme.light`/`theme.dark`, common component/nav/gallery labels) to `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` (Vietnamese with diacritics).

**Checkpoint**: Token system green (T005 passes) — user stories can now begin.

---

## Phase 3: User Story 1 — Switch the whole UI between light and dark themes (Priority: P1) 🎯 MVP

**Goal**: A two-state light/dark toggle that applies uniformly, persists, follows the OS until the
first explicit choice, and shows the correct theme on first paint (no flash).

**Independent Test**: Toggle light↔dark → every on-screen element switches with none left in the old
theme; reload with a saved `dark` preference → paints dark with no flash; clear preference → follows
OS.

### Tests for User Story 1 (write FIRST, must fail) ⚠️

- [X] T010 [P] [US1] `themeStore` test — persisted `preference` is `'light'|'dark'`, unset by default, `setPreference` updates+persists under key `audiomam-theme` — in `apps/web/tests/theme/themeStore.test.ts`.
- [X] T011 [P] [US1] `useApplyTheme` test — sets `<html data-theme>` from preference; follows `prefers-color-scheme` while unset and updates live; stops following OS once an explicit choice exists — in `apps/web/tests/theme/useApplyTheme.test.ts`.
- [X] T012 [P] [US1] `resolveInitialTheme` (pre-paint) test — returns stored light/dark, else OS, else light; tolerates missing/invalid stored value — in `apps/web/tests/theme/initialTheme.test.ts`.
- [X] T013 [P] [US1] `ThemeToggle` test + **uniformity assertion** — toggling flips `data-theme` and a sample tree shows no element resolving to the previous theme's tokens; control is keyboard-operable with `aria-pressed` and visible focus — in `apps/web/tests/theme/ThemeToggle.test.tsx`.

### Implementation for User Story 1

- [X] T014 [P] [US1] Implement `resolveInitialTheme` shared util (read `localStorage` + `matchMedia`, fallbacks) in `apps/web/src/features/theme/resolveInitialTheme.ts`.
- [X] T015 [US1] Implement the persisted Zustand `themeStore` (`preference: 'light'|'dark'|undefined`, `setPreference`, `persist` key `audiomam-theme`) in `apps/web/src/features/theme/themeStore.ts`.
- [X] T016 [US1] Implement `useApplyTheme` (sync `<html data-theme>`; subscribe to OS change only while unset) in `apps/web/src/features/theme/useApplyTheme.ts`.
- [X] T017 [US1] Implement `ThemeToggle` (two-state, accessible, i18n labels, lucide sun/moon, `aria-pressed`) in `apps/web/src/features/theme/ThemeToggle.tsx`.
- [X] T018 [US1] Add the inline pre-paint script to `apps/web/index.html` `<head>` (set `data-theme` before mount, mirroring `resolveInitialTheme`/the persist key) — eliminates flash (FR-005).
- [X] T019 [US1] Wire `useApplyTheme()` at the app root and mount `ThemeToggle` in the header, without breaking the Sprint 0 sign-in/sample flow, in `apps/web/src/main.tsx` and `apps/web/src/App.tsx`.
- [X] T020 [US1] E2E (Playwright): toggle light↔dark on a page asserting `<html data-theme>` flips and content updates; reload with saved `dark` → no light flash — in `apps/web/e2e/theme.spec.ts`.

**Checkpoint**: US1 fully functional and independently testable (MVP).

---

## Phase 4: User Story 2 — Build any screen from one shared component library (Priority: P2)

**Goal**: One shared, theme-aware, accessible component library — the named minimum plus the
app-shell/navigation primitives — each consuming design tokens, consistent across usages.

**Independent Test**: Place one of each category in isolation, exercise each, switch theme → all
render correctly and stay keyboard-operable in both themes; render Vietnamese/long text without
breakage.

### Tests for User Story 2 (write FIRST, must fail) ⚠️

- [X] T021 [P] [US2] Card a11y + theme-aware render test in `apps/web/tests/components/card.test.tsx`.
- [X] T022 [P] [US2] Dialog test (focus trap, ESC/overlay dismiss, labelled title, both themes) in `apps/web/tests/components/dialog.test.tsx`.
- [X] T023 [P] [US2] Notifications/Toast test — success/warning/error/info variants use status tokens; reduced-motion aware — in `apps/web/tests/components/toast.test.tsx`.
- [X] T024 [P] [US2] Tabs test (roving focus, selected indicator, both themes) in `apps/web/tests/components/tabs.test.tsx`.
- [X] T025 [P] [US2] DropdownMenu test (keyboard menu nav, focus return on close) in `apps/web/tests/components/dropdown-menu.test.tsx`.
- [X] T026 [P] [US2] Tooltip test (hover/focus trigger, accessible name) in `apps/web/tests/components/tooltip.test.tsx`.
- [X] T027 [P] [US2] List test (item rows, selected state, **empty state**) in `apps/web/tests/components/list.test.tsx`.
- [X] T028 [P] [US2] Sidebar/navigation test (collapsible, keyboard navigable, active-item state) in `apps/web/tests/components/sidebar.test.tsx`.
- [X] T029 [P] [US2] Form field error/help test — `Field` error uses a status token, wired via `aria-invalid`/`aria-describedby` — in `apps/web/tests/components/field.test.tsx`.
- [X] T030 [P] [US2] Cross-component i18n/Unicode test — Vietnamese diacritics + long labels render without corruption/clipping — in `apps/web/tests/components/i18n-render.test.tsx`.

### Implementation for User Story 2

- [X] T031 [P] [US2] Add Card (panel) via shadcn → `apps/web/src/components/ui/card.tsx`.
- [X] T032 [P] [US2] Add Dialog via shadcn → `apps/web/src/components/ui/dialog.tsx`.
- [X] T033 [P] [US2] Add Toast/Sonner via shadcn and wire success/warning/error/info to status tokens → `apps/web/src/components/ui/sonner.tsx`.
- [X] T034 [P] [US2] Add Tabs via shadcn → `apps/web/src/components/ui/tabs.tsx`.
- [X] T035 [P] [US2] Add DropdownMenu via shadcn → `apps/web/src/components/ui/dropdown-menu.tsx`.
- [X] T036 [P] [US2] Add Tooltip via shadcn → `apps/web/src/components/ui/tooltip.tsx`.
- [X] T037 [P] [US2] Add List pattern (rows, selected, empty state) → `apps/web/src/components/ui/list.tsx`.
- [X] T038 [P] [US2] Add Sidebar/navigation via shadcn → `apps/web/src/components/ui/sidebar.tsx`.
- [X] T039 [US2] Extend `Field` form error/help states to use status tokens in `apps/web/src/components/Field.tsx`.
- [X] T040 [US2] Add component/nav/notification label i18n keys to `apps/web/src/i18n/locales/en.json` and `vi.json` (extends T009).

**Checkpoint**: US1 + US2 both work independently; the full library is available and theme-aware.

---

## Phase 5: User Story 3 — Reference screen + component gallery (Priority: P3)

**Goal**: Two demonstration artifacts built **only** from shared components/tokens — an app-shell
reference screen and a component gallery — proving composition, uniform theming, and category
coverage.

**Independent Test**: Inspect both → every element is a shared component/token (no one-off styling);
toggle theme → both change uniformly; reference screen follows the grid 768→wide; gallery shows each
component's states in both themes.

### Tests for User Story 3 (write FIRST, must fail) ⚠️

- [X] T041 [P] [US3] ReferenceScreen test — composed only of shared components; uniform theming on toggle; renders header + side nav + content — in `apps/web/tests/app/reference-screen.test.tsx`.
- [X] T042 [P] [US3] ComponentGallery test — one of every committed category present, each shown in both themes; **also assert a representative shared component (e.g., `Button`, `Card`) renders with identical sizing/state classes when placed in two different parent layouts** (consistency, FR-009/SC-009) — in `apps/web/tests/app/component-gallery.test.tsx`.

### Implementation for User Story 3

- [X] T043 [US3] Implement `AppShell` (header with `ThemeToggle` + side `Sidebar` nav + content region on the layout grid) from shared components in `apps/web/src/app/AppShell.tsx`.
- [X] T044 [US3] Implement `ReferenceScreen` (realistic app-shell screen, shared components only) in `apps/web/src/app/ReferenceScreen.tsx`.
- [X] T045 [US3] Implement `ComponentGallery` (every category in its states, both themes) in `apps/web/src/app/ComponentGallery.tsx`.
- [X] T046 [US3] Gate the demonstration screens behind the **`VITE_FEATURE_UI_SHOWCASE`** env flag and wire them in without disrupting the Sprint 0 flow, in `apps/web/src/App.tsx` (read `import.meta.env.VITE_FEATURE_UI_SHOWCASE`; default off).
- [X] T047 [US3] E2E (Playwright) — open the reference screen, toggle theme, run `@axe-core/playwright` audit in **both** themes, **and assert the layout stays legible/usable at a ~768px viewport and at a wide desktop viewport** (FR-016) — in `apps/web/e2e/theme-and-shell.spec.ts`.

**Checkpoint**: All three stories independently functional; foundation demonstrably reusable.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation sync (Principle VII), regression validation, and DoD artifacts.

- [X] T048 [P] Update `docs/architecture/theming.md` — two-state toggle decision (no selectable "follow system"), the blue accent + four status tokens + editor-ready token group, the inline pre-paint anti-flash script (replaces the selectable-`system`/`sepia` example), and a note that **theme switching is non-animated** (no transition; respects `prefers-reduced-motion`, FR-014).
- [X] T049 [P] Add a short component-library reference (link the gallery as living documentation, FR-015) in `docs/architecture/` and cross-link from the gallery.
- [X] T050 [P] Record the constitution "(S5)" → "(S2)" drift note for a future PATCH (per plan.md reconciliation #1) — note in the PR description / `docs/architecture/overview.md`.
- [X] T051 Run the full regression suite (`pnpm lint`, `pnpm test`, `pnpm e2e`) and the [quickstart.md](quickstart.md) manual UI checklist; confirm Sprint 0 flow still passes (zero regression, Principle III).
- [X] T052 [P] Generate the manual UI test checklist (constitution Development Workflow) via `/speckit-checklist`, saved alongside this feature's artifacts.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — start immediately.
- **Foundational (Phase 2)**: depends on Setup; **BLOCKS all user stories** (tokens are consumed by every story). T005 (test) precedes T006–T008.
- **User Stories (Phase 3–5)**: all depend on Foundational. US1 is the MVP. US2 depends only on the tokens. **US3 depends on US1 (header toggle) + US2 (the components it composes).**
- **Polish (Phase 6)**: depends on the desired user stories being complete.

### Within Each User Story

- Test tasks (T010–T013, T021–T030, T041–T042) are written and FAIL before their implementation tasks (Principle VIII).
- Util/store before hook before component before wiring (US1: T014→T015→T016→T017→T018→T019→T020).
- Components before composition (US2 components before US3 `AppShell`/screens).

### Parallel Opportunities

- Setup: T002, T003, T004 in parallel (T001 first — others don't depend on it but share package.json with T001/T002; run T001+T002 as the single install).
- Foundational: T009 [P] parallel with the `index.css` tasks; T006→T007→T008 are sequential (same file `index.css`).
- US1 tests T010–T013 [P] together; impl T014 [P] then the sequential chain.
- US2: all test tasks T021–T030 [P] together; all shadcn-add impl tasks T031–T038 [P] together (distinct files); T039/T040 after.
- US3 tests T041–T042 [P] together; impl T043 before T044/T045.
- Polish: T048, T049, T050, T052 [P]; T051 after the rest.

---

## Parallel Example: User Story 2

```bash
# Write all US2 component tests first (parallel), confirm they fail:
Task: "Card test in apps/web/tests/components/card.test.tsx"
Task: "Dialog test in apps/web/tests/components/dialog.test.tsx"
Task: "Toast test in apps/web/tests/components/toast.test.tsx"
Task: "Tabs test in apps/web/tests/components/tabs.test.tsx"
Task: "DropdownMenu test in apps/web/tests/components/dropdown-menu.test.tsx"
Task: "Tooltip test in apps/web/tests/components/tooltip.test.tsx"
Task: "List test in apps/web/tests/components/list.test.tsx"
Task: "Sidebar test in apps/web/tests/components/sidebar.test.tsx"

# Then add the shadcn primitives (parallel — distinct files):
Task: "Add Card → apps/web/src/components/ui/card.tsx"
Task: "Add Dialog → apps/web/src/components/ui/dialog.tsx"
Task: "Add Tabs → apps/web/src/components/ui/tabs.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (token system, CRITICAL) → 3. Phase 3 US1 (theme toggle).
4. **STOP and VALIDATE**: toggle applies uniformly + no flash on reload. 5. Demo on staging.

### Incremental Delivery

1. Setup + Foundational → token system ready.
2. US1 (theme toggle) → test independently → demo (MVP!).
3. US2 (component library) → test independently → demo.
4. US3 (reference screen + gallery) → test independently → demo.
5. Polish (doc-sync, regression, checklist).

### Parallel Team Strategy

After Foundational completes: Dev A → US1; Dev B → US2 (largest, parallelizable across components);
US3 starts once US1 + US2 land. One developer owns `index.css` to avoid token-file conflicts.

---

## Notes

- [P] = different files, no incomplete-task dependency. `apps/web/src/index.css` is a single file →
  its tasks (T006–T008) are **not** mutually [P].
- Test-first is NON-NEGOTIABLE (Principle VIII): see each test task fail before implementing.
- Semantic tokens only in components (§VIII); reuse shadcn — don't hand-build (§I).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
- Doc-sync (T048–T050) is part of Definition of Done (Principle VII), not optional polish.
