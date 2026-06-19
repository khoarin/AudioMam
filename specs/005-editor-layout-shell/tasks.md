---
description: "Task list for Editor Layout Shell (Sprint 3A)"
---

# Tasks: Editor Layout Shell (Sprint 3A)

**Input**: Design documents from `specs/005-editor-layout-shell/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Test tasks ARE included — the spec (FR-013) and constitution Principle VIII (NON-NEGOTIABLE
test-first) require automated tests written and seen failing **before** implementation. Within each
story, tests precede the code that satisfies them.

**Organization**: Tasks are grouped by user story (P1 → P2 → P3) for independent implementation and
testing. This sprint is **front-end only** (`apps/web`) plus a single config line in the back-end.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1 / US2 / US3 (Setup, Foundational, Polish carry no story label)
- All paths are relative to repo root `d:\Work\AudioMam`.

## Path Conventions

- Front-end: `apps/web/src/...` (source), `apps/web/tests/...` (Vitest+RTL), `apps/web/e2e/...` (Playwright)
- Back-end config (only touch): `src/AudioMam.Api/appsettings.json`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Register the runtime flag, scaffold i18n + folders. No behavior yet.

- [X] T001 [P] Add `"Editor": false` under `FeatureManagement` in `src/AudioMam.Api/appsettings.json` (the only back-end touch; surfaces via existing `GET /api/features` — see [contracts/features-flag.md](contracts/features-flag.md))
- [X] T002 [P] Scaffold the `editor.*` i18n namespace (menus, transport labels, region labels, account menu, "no audio loaded" placeholder) in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` (Vietnamese diacritics intact, FR-010)
- [X] T003 [P] Create the feature/component folders with barrels: `apps/web/src/features/editor/`, `apps/web/src/features/featureFlags/`, `apps/web/src/features/navigation/`, `apps/web/src/components/editor/`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The flag → shell-selection plumbing and the mock-content model that EVERY story renders
within. No user story can be exercised until the editor is reachable as the flag-gated home with a
folder-view fallback.

**⚠️ CRITICAL**: Complete this phase before starting any user story.

### Tests for Foundational (write first, see them fail)

- [X] T004 [P] Test `useFeatureFlag('Editor')` resolves enabled/disabled from a mocked `GET /features` (add/verify the `/features` MSW handler in `apps/web/src/mocks/handlers.ts`) in `apps/web/tests/editor/useFeatureFlag.test.tsx`
- [X] T005 [P] Test `navStore` initializes from the flag and `goToManagement()` switches `editor → management` in `apps/web/tests/editor/navStore.test.ts`
- [X] T006 [P] Test `AppRoot` renders the **Editor** shell when the flag is on and the **Management** folder view when off (and while the flag query is pending) in `apps/web/tests/editor/AppRoot.test.tsx`

### Implementation for Foundational

- [X] T007 [P] Implement `useFeatureFlag(name)` TanStack Query hook over existing `getFeatures()` in `apps/web/src/features/featureFlags/useFeatureFlag.ts` (server state only; returns `{ enabled, isPending }`)
- [X] T008 [P] Implement the Zustand `navStore` (`shell: 'editor' | 'management'`, `goToManagement()`) in `apps/web/src/features/navigation/navStore.ts` (mirrors `themeStore`; UI state only — no server data)
- [X] T009 [P] Implement `mockEditorContent.ts` — typed view models (`EditorTrack`, `EditorClip`, `TrackStates`, `MeterReading`, `WaveformState`) + a few static mock tracks/clips/meters per [data-model.md](data-model.md) — in `apps/web/src/features/editor/mockEditorContent.ts`
- [X] T010 Extract the current `App.tsx` management view (header + auth/`FolderTreePanel`) unchanged into `apps/web/src/app/ManagementApp.tsx`
- [X] T011 Implement `AppRoot` selecting the shell by flag + `navStore` (flag on & `shell==='editor'` → `EditorApp` [stub now, built in US1]; else `ManagementApp`) in `apps/web/src/app/AppRoot.tsx`, and update `apps/web/src/App.tsx` to delegate to `AppRoot` (depends on T007, T008, T010)

**Checkpoint**: With the flag off the app behaves exactly as today (folder view); with it on, an editor placeholder mounts full-screen. Existing Sprint 0/2/3 flows stay green.

---

## Phase 3: User Story 1 — See the complete editor layout in an empty state (Priority: P1) 🎯 MVP

**Goal**: Signing in with the flag on lands the user **directly in the immersive editor home** with
every named region present and populated by representative mock content; placeholders are inert;
the account menu navigates out to the folder view; with the flag off, login lands on the folder view.

**Independent Test**: Flag on → editor is the full-screen home (Management header + folder side nav
not shown) with toolbar/transport, ruler, mock tracks (headers + clip blocks), waveform placeholder,
meters at rest; transport/menu/clip interactions do nothing & throw no errors; account menu → folder
view (state intact). Flag off → folder view, no editor markup.

### Tests for User Story 1 (write first, see them fail) ⚠️

- [X] T012 [P] [US1] RTL: editor home renders ALL named regions (editor header, transport bar, timeline ruler, track lanes with mock tracks + track headers + clip blocks, waveform "no audio loaded" placeholder, level meters) in `apps/web/tests/editor/EditorApp.regions.test.tsx` (SC-001)
- [X] T013 [P] [US1] RTL: inert placeholders — activating transport (play/stop/record), menu-bar items, track-state chips, and clip blocks triggers no audio/edit/import/persistence and no error in `apps/web/tests/editor/EditorApp.inert.test.tsx` (SC-003, FR-005)
- [X] T014 [P] [US1] RTL: account menu — **Folder management** switches to the Management folder view; **Sign out** calls the existing logout in `apps/web/tests/editor/AccountMenu.test.tsx` (SC-009/SC-010, AS-2/AS-6)
- [X] T015 [P] [US1] RTL: flag off — `AppRoot` renders the folder view and the DOM contains zero editor placeholders in `apps/web/tests/editor/flag-off.test.tsx` (SC-004)
- [X] T016 [P] [US1] RTL: mock track/clip/menu labels render long **Vietnamese** text (diacritics) without corruption, clipping, or layout break (truncate/wrap per shared-component rules) in `apps/web/tests/editor/i18n-labels.test.tsx` (FR-010)
- [X] T017 [P] [US1] Playwright E2E: flag on → editor home with all regions; account menu → folder view; flag off → folder view; transport inert in `apps/web/e2e/editor-shell.spec.ts` (SC-001/SC-004/SC-009)

### Implementation for User Story 1

Shared editor building blocks (added to the shared library, token-driven — FR-004/FR-012):

- [X] T018 [P] [US1] `menubar` primitive (desktop menu bar; no shadcn equivalent — owned) in `apps/web/src/components/ui/menubar.tsx`
- [X] T019 [P] [US1] `TrackLane` (per-lane surface tone token) in `apps/web/src/components/editor/TrackLane.tsx`
- [X] T020 [P] [US1] `TrackHeader` (name + arm/solo/mute/record state chips, visual) in `apps/web/src/components/editor/TrackHeader.tsx`
- [X] T021 [P] [US1] `ClipBlock` (`clip` / `clip-selected` tokens) in `apps/web/src/components/editor/ClipBlock.tsx`
- [X] T022 [P] [US1] `TimelineRuler` (horizontal time ruler) in `apps/web/src/components/editor/TimelineRuler.tsx`
- [X] T023 [P] [US1] `WaveformCanvas` (region shell; placeholder now, real waveform later) in `apps/web/src/components/editor/WaveformCanvas.tsx`
- [X] T024 [P] [US1] `LevelMeter` (`meter-low/mid/high` bars at rest) in `apps/web/src/components/editor/LevelMeter.tsx`

Editor app-shell composition (`features/editor/`):

- [X] T025 [US1] `EditorMenuBar` — File ▸ *Import file…* etc. as inert placeholders, built on `menubar` in `apps/web/src/features/editor/EditorMenuBar.tsx` (depends on T018)
- [X] T026 [US1] `AccountMenu` — user/account icon → **Sign out** (`useLogout`) + **Folder management** (`navStore.goToManagement`) in `apps/web/src/features/editor/AccountMenu.tsx` (depends on T008)
- [X] T027 [US1] `EditorHeader` — left: `EditorMenuBar`; right: language select + `ThemeToggle` + `AccountMenu` in `apps/web/src/features/editor/EditorHeader.tsx` (depends on T025, T026)
- [X] T028 [US1] `TransportBar` — play/stop/record (+ related) as inert placeholders in `apps/web/src/features/editor/TransportBar.tsx`
- [X] T029 [US1] `WaveformPlaceholder` — "no audio loaded" state on `WaveformCanvas` in `apps/web/src/features/editor/WaveformPlaceholder.tsx` (depends on T023)
- [X] T030 [US1] `MeterBridge` — meters at rest from `LevelMeter` + mock readings in `apps/web/src/features/editor/MeterBridge.tsx` (depends on T024, T009)
- [X] T031 [US1] `EditorTimeline` — ruler + track-lane area with mock tracks/headers/clips in `apps/web/src/features/editor/EditorTimeline.tsx` (depends on T019, T020, T021, T022, T009)
- [X] T032 [US1] `EditorApp` — immersive full-screen composition (header + transport + timeline + waveform + meters) in `apps/web/src/features/editor/EditorApp.tsx`, replacing the `AppRoot` stub (depends on T027, T028, T029, T030, T031)
- [X] T033 [US1] Fill the `editor.*` en/vi labels consumed by all regions in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`

**Checkpoint**: MVP — the complete editor layout exists as the flag-gated immersive home with mock content; flag off falls back to folders. Independently demoable and testable.

---

## Phase 4: User Story 2 — Editor surface composed only from the shared design system (Priority: P2)

**Goal**: 100% of the editor surface resolves to shared components and design tokens (including the
Sprint 2 editor-ready tokens) with zero one-off styled elements; any missing block lives in the shared
library, not styled ad hoc.

**Independent Test**: Inspect the surface — every visible element is a shared component or token; the
dark surface/elevation, track/clip palette, and waveform/meter colors are the Sprint 2 editor tokens,
not new ad-hoc values.

### Tests for User Story 2 (write first, see them fail) ⚠️

- [X] T034 [P] [US2] RTL/static test: editor regions render from shared components and resolve to editor-ready tokens — assert no ad-hoc hex/`oklch` literals on the editor surface — in `apps/web/tests/editor/tokens-and-reuse.test.tsx` (SC-002/SC-008)
- [X] T035 [P] [US2] Extend the design-system token test to assert the editor blocks reference the editor tokens (`--track`, `--clip`/`--clip-selected`, `--state-*`, `--waveform`, `--meter-low/mid/high`, `--editor-surface-*`) in `apps/web/tests/theme/tokens.test.ts`

### Implementation for User Story 2

- [X] T036 [US2] Audit the editor surface and refactor any inline/one-off styling into shared `components/editor/` blocks + semantic tokens; confirm each building block is token-driven with `cva` variants (no hard-coded colors) across `apps/web/src/components/editor/*` and `apps/web/src/features/editor/*`

**Checkpoint**: The editor is provably 100% shared-component + token composed; the shell is reusable foundation for later editor sprints, not throwaway.

---

## Phase 5: User Story 3 — Accessible, theme-uniform, responsive editor shell (Priority: P3)

**Goal**: The editor is keyboard-navigable with visible focus and ARIA roles/labels, switches light/
dark uniformly (defaulting to dark), honors reduced motion, and stays legible from ~768px to wide
desktop.

**Independent Test**: Keyboard-only nav reaches every interactive placeholder with a visible focus
ring; toggling theme switches the whole surface uniformly (default dark); axe passes in both themes;
the layout reflows/scrolls legibly across the desktop range.

### Tests for User Story 3 (write first, see them fail) ⚠️

- [X] T037 [P] [US3] vitest-axe audit of the editor surface in BOTH themes in `apps/web/tests/a11y/editor-shell.a11y.test.tsx` (SC-006)
- [X] T038 [P] [US3] RTL: every interactive placeholder is keyboard-reachable with a visible focus indicator (Tab/arrow through header, menu bar, transport, lanes) in `apps/web/tests/editor/keyboard.test.tsx` (SC-006)
- [X] T039 [P] [US3] RTL: theme toggle updates the entire surface uniformly with zero stale-theme elements; editor defaults to dark in `apps/web/tests/editor/theme-uniform.test.tsx` (SC-005)
- [X] T040 [P] [US3] Playwright E2E: the editor layout stays legible/usable at the **tablet floor (~768px)** and the **primary desktop (≥1024px)** — regions reflow/scroll, no clipping/overflow — in `apps/web/e2e/editor-responsive.spec.ts` (SC-007)

### Implementation for User Story 3

- [X] T041 [US3] Add semantic landmark roles + ARIA labels per region and the menu/menubar roving-focus pattern across `apps/web/src/features/editor/*` and `apps/web/src/components/editor/*` (FR-008)
- [X] T042 [US3] Ensure the editor defaults to the dark surface set, switches uniformly via the existing `data-theme` tokens, and honors `prefers-reduced-motion` on any transitions (FR-006/FR-007)
- [X] T043 [US3] Make the dense layout responsive — reflow/scroll legibly from ~768px to wide desktop (no clipping/overflow) in `apps/web/src/features/editor/EditorApp.tsx` + child regions (FR-009/SC-007)

**Checkpoint**: All three stories independently functional; the editor shell is accessible, theme-uniform, and responsive.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Documentation sync, regression, and validation.

- [X] T044 [P] Update `docs/architecture/overview.md` — the two app shells (Management unchanged + new Editor) and the flag-gated immersive editor home with folder-view fallback (Principle VII)
- [X] T045 Run the regression suite — existing auth/sample/theme/folder Vitest + Playwright stay green; the Management shell is unchanged (Principle III)
- [ ] T046 [P] Execute the [quickstart.md](quickstart.md) manual UI checklist (flag on: regions, inert, account-menu nav, theme/lang, keyboard, responsive; flag off: folder view) and save results alongside the feature artifacts
- [ ] T047 [P] (Optional) Generate the manual UI test checklist via `/speckit-checklist` and save under `specs/005-editor-layout-shell/checklists/`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — start immediately.
- **Foundational (Phase 2)**: depends on Setup — **BLOCKS all user stories** (flag→shell selection + mock model).
- **User Stories (Phase 3–5)**: all depend on Foundational. US1 is the MVP and builds the shared editor blocks + shell; US2 and US3 layer constraints/verification on top and depend on US1 having rendered the surface.
- **Polish (Phase 6)**: depends on the desired stories being complete.

### User Story Dependencies

- **US1 (P1)**: after Foundational. Delivers the layout + shared blocks (the surface US2/US3 verify).
- **US2 (P2)**: after US1 (needs the rendered surface to audit for 100% shared/token composition). Independently testable via inspection/token tests.
- **US3 (P3)**: after US1 (needs the surface to audit a11y/theme/responsive). Independently testable via axe/keyboard/theme/viewport tests.

### Within Each Story

- Tests are written and FAIL before implementation (Principle VIII).
- Shared building blocks (T018–T024) before the composition that consumes them (T025–T032).

### Parallel Opportunities

- Setup T001/T002/T003 all [P].
- Foundational tests T004/T005/T006 [P]; impl T007/T008/T009 [P] (T010→T011 sequential).
- US1 tests T012–T017 all [P]; shared blocks T018–T024 all [P] (different files); then composition T025–T032 mostly sequential by dependency.
- US2 T034/T035 [P]; US3 tests T037/T038/T039/T040 all [P].

---

## Parallel Example: User Story 1

```bash
# Write all US1 tests first (they must fail):
Task: "RTL region-presence test in apps/web/tests/editor/EditorApp.regions.test.tsx"
Task: "RTL inert-placeholder test in apps/web/tests/editor/EditorApp.inert.test.tsx"
Task: "RTL account-menu test in apps/web/tests/editor/AccountMenu.test.tsx"
Task: "RTL flag-off test in apps/web/tests/editor/flag-off.test.tsx"
Task: "RTL Vietnamese/long-label test in apps/web/tests/editor/i18n-labels.test.tsx"
Task: "Playwright E2E in apps/web/e2e/editor-shell.spec.ts"

# Then build the shared editor blocks in parallel (different files):
Task: "menubar primitive in apps/web/src/components/ui/menubar.tsx"
Task: "TrackLane in apps/web/src/components/editor/TrackLane.tsx"
Task: "TrackHeader in apps/web/src/components/editor/TrackHeader.tsx"
Task: "ClipBlock in apps/web/src/components/editor/ClipBlock.tsx"
Task: "TimelineRuler in apps/web/src/components/editor/TimelineRuler.tsx"
Task: "WaveformCanvas in apps/web/src/components/editor/WaveformCanvas.tsx"
Task: "LevelMeter in apps/web/src/components/editor/LevelMeter.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (flag→shell + mock model) → 3. Phase 3 US1 (layout + shared blocks).
4. **STOP and VALIDATE**: flag on → editor home with all regions, inert placeholders, account-menu nav; flag off → folder view.
5. Demo the editor layout — the entire sprint deliverable.

### Incremental Delivery

1. Setup + Foundational → editor reachable behind the flag, folder fallback intact.
2. US1 → the complete editor layout (MVP) → demo.
3. US2 → prove 100% shared/token composition → demo.
4. US3 → accessibility, theme uniformity, responsiveness → demo.

### Notes

- [P] = different files, no incomplete-task dependency.
- Verify each test fails before implementing.
- Commit after each task or logical group.
- The Management app shell stays untouched — regression must stay green at every checkpoint.
