---
description: "Task list for Toolbar & Menu Customization (Sprint 6)"
---

# Tasks: Toolbar & Menu Customization (Sprint 6)

**Input**: Design documents from `specs/010-toolbar-menu-customization/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/toolbar-menu-ui.md](contracts/toolbar-menu-ui.md),
[quickstart.md](quickstart.md)

**Dependency on Sprint 2 — header is merged & wired**: S6 extends the merged S2 shell header. In the
current working tree `apps/web/src/features/shell/AppBar.tsx` renders a shadcn-`Menubar` `ShellMenuBar`
(inert `file`/`edit`/`effects` menus) plus the functional `ViewMenu`; `Toolbar.tsx` renders a
`role="toolbar"` row of hardcoded `InertControl` lucide buttons; `InertControl`
(`apps/web/src/components/editor/InertControl.tsx`) is the disabled/dimmed control primitive;
`panelRegistry.ts` / `panelLayoutStore.ts` back the View show/hide; `announce.ts` is the live region;
`useFeatureFlag` (`apps/web/src/features/featureFlags/useFeatureFlag.ts`) is the runtime flag hook (used by
the `Editor` flag); `themeStore.ts` (`apps/web/src/features/theme/`) is the `persist`-middleware precedent.
shadcn `menubar`/`dropdown-menu`/`dialog`/`button`/`tooltip` are all vendored. S6 **extends** these — it does
not re-derive them. **No new dependency.**

**Tests**: REQUIRED — the constitution mandates **Test-First (Principle VIII, NON-NEGOTIABLE)**. Within each
story, tests are written and seen failing before implementation. jsdom **has** `localStorage`, so the
`toolbarStore` **persist→rehydrate** cycle and ARIA/keyboard are asserted in **RTL/Vitest**; cross-**reload**
persistence and real menu/dialog pointer interaction are verified in **Playwright** (research D8).

**Organization**: Grouped by the spec's user stories (US1 customizable toolbar add/hide/reorder, US2 main
menu bar, US3 replace a button's icon, US4 keyboard & assistive-tech accessibility) so each is independently
implementable and testable.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 / US4 (omitted for Setup, Foundational, Polish)

## Path Conventions

Front-end only — all paths under `apps/web/`. No back-end (`src/`, `tests/`), no `docs/api/`, no DB. No new
dependency. Persistence is client-side `localStorage`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the S2 header prerequisite and the reuse surfaces before any story work.

- [X] T001 Verify the merged **S2 header** baseline (already in tree): `apps/web/src/features/shell/AppBar.tsx` (`ShellMenuBar` over shadcn `Menubar` with inert `file`/`edit`/`effects` + functional `ViewMenu`), `Toolbar.tsx` (`role="toolbar"` of `InertControl` buttons), `apps/web/src/components/editor/InertControl.tsx` (disabled-control primitive), `panelRegistry.ts`/`panelLayoutStore.ts` (View show/hide), `announce.ts` (live region); confirm shadcn `menubar`/`dropdown-menu`/`dialog`/`button`/`tooltip` are vendored under `apps/web/src/components/ui/` and lucide-react is installed (no new dependency). Capture the S2+S3+S4+S5 suite as green to baseline the no-regression gate (FR-013).
- [X] T002 [P] Confirm the runtime feature-flag mechanism in `apps/web/src/features/featureFlags/useFeatureFlag.ts` and its MSW handler under `apps/web/tests/mocks/` (the `GET /features` boundary used by the `Editor` flag); register a new **`ToolbarCustomization`** flag, **default off**, so the S6 surfaces are gated and the flag-off path renders today's S2 placeholders (research D7, FR-013).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The shared types, the command + icon registries, and i18n that ALL stories build on (the menu
bar, the toolbar catalog, and the persisted store all read from these).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 [P] Extend shell types in `apps/web/src/features/shell/types.ts` — add `CommandId` (string union), `MenuGroup` (`'file'|'edit'|'effects'|'view'|'tools'`), `IconId` (string union), `CommandKind` discriminated union (`placeholder` | `action` with `invoke`), the `Command` interface, and `ToolbarConfig` (`shown: CommandId[]`, `iconOverrides: Record<CommandId, IconId>`), per [data-model.md](data-model.md). No `any` (§II).
- [X] T004 [P] Add i18n keys in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — `shell.menu.*` (grouped command labels), `shell.toolbar.*` (catalog command labels), `shell.customize.*` (dialog: title, add/hide/move-up/move-down/change-icon/reset + confirm), `shell.iconPicker.*` (picker title + per-icon labels); Vietnamese diacritics intact (FR-016/SC-009).
- [X] T005 [P] Write FAILING unit test `apps/web/tests/shell/iconRegistry.test.ts` — the built-in icon set: every `IconId` resolves to a lucide component + `labelKey`; ids unique; an unknown override id falls back to a command's `defaultIcon` (no broken icon) (FR-006, data-model "Icon").
- [X] T006 [P] Implement `apps/web/src/features/shell/iconRegistry.ts` to pass T005 — a **curated lucide subset** (`IconId → { component, labelKey }`) plus a `resolveIcon(id, fallback)` helper; serializable ids only, no custom-image path (FR-006/Q1).
- [X] T007 Write FAILING unit test `apps/web/tests/shell/commandRegistry.test.ts` — the command catalog: ids unique; every `labelKey` namespaced under `shell.*`; every `defaultIcon` exists in `iconRegistry`; each command has a `group` and `kind`; an `action` command defines `invoke`, a `placeholder` does not; the toolbar default set/order is well-formed (data-model "Command", depends on T006).
- [X] T008 Implement `apps/web/src/features/shell/commandRegistry.ts` to pass T007 — declare transport/tool **placeholder** commands and the **action** commands (View toggles via `panelRegistry`/`panelLayoutStore`, "Customize toolbar"), with `group`, `defaultIcon`, `toolbarDefault`/`toolbarOrder`; export `defaultToolbarConfig()`, `availableCommands(shown)`, and `commandsByGroup(group)` selectors (FR-001/FR-002/FR-010).

**Checkpoint**: Types, the icon set, the command catalog, and i18n exist and are tested. No user-facing
change yet; the header still renders S2 placeholders (flag off).

---

## Phase 3: User Story 1 — Customizable toolbar: add, hide, reorder (Priority: P1) 🎯 MVP

**Goal**: The user opens "Customize toolbar", adds / hides / reorders toolbar buttons, and the arrangement
**persists** across reloads.

**Independent Test**: With the S6 flag on, open the customize affordance, add a button, hide a shown button,
reorder two buttons; the toolbar updates immediately; reload and the customized arrangement is restored;
reset returns to default.

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T009 [US1] Write FAILING unit test `apps/web/tests/shell/toolbarStore.test.ts` — `defaultToolbarConfig()` seeds `shown` from the registry; `addButton` (no duplicate, optional index), `hideButton`, `reorder('up'|'down')` (clamped at ends), `resetToDefault`; empty `shown` is valid; **persist → rehydrate from `localStorage` (key `audiomam-toolbar`) restores the config**; rehydrate drops ids no longer in the registry (FR-002/003/004/007/014).
- [X] T010 [P] [US1] Write FAILING test `apps/web/tests/shell/Toolbar.test.tsx` — with the flag **on**, the toolbar renders the store's `shown` commands in order with their effective icon; `placeholder` commands render **disabled** via `InertControl`; the explicit, keyboard-reachable **"Customize toolbar"** affordance is present; with the flag **off**, the toolbar renders the S2 inert placeholders (no regression) (FR-001/005/010/013).
- [X] T011 [P] [US1] Write FAILING test `apps/web/tests/shell/CustomizeToolbar.test.tsx` — opening the dialog lists **shown** (with hide + move-up/move-down) and **available** (with add) commands; add moves a command available→shown; hide reverses; keyboard move up/down reorders; **reset** restores default (after confirm); each change calls `announce()` (FR-002/003/004/005/012).

### Implementation for User Story 1

- [X] T012 [US1] Implement `apps/web/src/features/shell/toolbarStore.ts` to pass T009 — Zustand slice wrapped in the **`persist` middleware** (key `audiomam-toolbar`, the `themeStore` pattern) with `shown` + `iconOverrides`; actions `addButton`/`hideButton`/`reorder`/`resetToDefault` (immutable updates, selectors); seed default from `commandRegistry`; drop stale ids on rehydrate (§III, FR-007).
- [X] T013 [US1] Rewrite `apps/web/src/features/shell/Toolbar.tsx` to pass T010 — store-driven: render `shown` buttons in order (effective icon = `iconOverrides[id] ?? command.defaultIcon`), `placeholder` via `InertControl`, `action` interactive; render the "Customize toolbar" affordance (opens the US1 dialog); **gate on `useFeatureFlag('ToolbarCustomization')`** → flag off falls back to the current S2 inert toolbar (FR-001/005/010/013).
- [X] T014 [US1] Implement `apps/web/src/features/shell/CustomizeToolbar.tsx` to pass T011 — shadcn `Dialog`: shown list (hide + move up/down + a change-icon slot wired in US3) and available list (add); keyboard-operable reorder (no pointer-only drag); reset-to-default with confirm; `announce()` on every change; Tailwind v4 semantic tokens only (FR-002/003/004/005/011/012).
- [X] T015 [US1] Add the E2E spec `apps/web/e2e/toolbar-customize.spec.ts` — flag on: add a button, hide a shown button, reorder two buttons → toolbar reflects each immediately; **reload → customization persists**; reset → default; hide all → toolbar row stays present and the customize affordance is still reachable (FR-002/003/004/007/014, SC-001/SC-002/SC-007).

**Checkpoint**: The toolbar is user-customizable (add/hide/reorder) and the configuration persists across
reloads — US1 is independently demoable (MVP).

---

## Phase 4: User Story 2 — Functional main menu bar (Priority: P1)

**Goal**: The app bar's menu labels open dropdown menus of grouped commands; the S3 View menu is folded in
and still toggles panels; a "Customize toolbar…" command opens the customize dialog.

**Independent Test**: With the flag on, click each top-level menu → grouped commands appear; toggle a panel
from the View menu → it shows/hides (S3 behavior); placeholders are disabled; the Customize command opens
the dialog.

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T016 [US2] Write FAILING test `apps/web/tests/shell/MenuBar.test.tsx` — with the flag **on**, each top-level `MenubarMenu` renders its `commandsByGroup` items (placeholders **disabled**); the **View** menu folded into the menu bar toggles a panel via `panelLayoutStore` exactly as S3 (no regression); the **"Customize toolbar…"** command opens `CustomizeToolbar`; the menu bar exposes **no menu-item add/hide/reorder affordance** (structure is fixed — FR-015/Q2); with the flag **off**, the menu renders the S2 inert placeholder items (FR-008/009/010/013/015).

### Implementation for User Story 2

- [X] T017 [US2] Update `apps/web/src/features/shell/AppBar.tsx` to pass T016 — extend `ShellMenuBar`: render grouped commands from `commandsByGroup` (placeholder → disabled `MenubarItem`, action → invoking item), **fold the View menu into the `Menubar`** as a `MenubarMenu` reusing the existing `ViewMenu` checkbox-toggle logic over `panelLayoutStore` (`menuitemcheckbox`/`aria-checked`, FR-009), and add the **"Customize toolbar…"** command (opens the US1 dialog); keep the menu-bar **structure fixed** (Q2); **gate on `useFeatureFlag('ToolbarCustomization')`** → flag off keeps the S2 inert labels (FR-008/010/013).
- [X] T018 [US2] Add the E2E spec `apps/web/e2e/menu-bar.spec.ts` — flag on: open each menu (grouped commands, adjacent-menu switch, Escape/click-away close); a placeholder item is disabled and not invocable; toggling a panel from the View menu shows/hides it; the Customize command opens the dialog (FR-008/009/010, SC-004/SC-005).

**Checkpoint**: The main menu bar is functional with the View menu folded in; US1 + US2 both work
independently.

---

## Phase 5: User Story 3 — Replace a toolbar button's icon (Priority: P2)

**Goal**: The user changes a button's icon by picking from the built-in icon set; the new icon shows
immediately and persists. **Depends on US1** (the `toolbarStore` + customizable toolbar) and the icon
registry (Foundational).

**Independent Test**: Open a button's change-icon affordance, pick a different built-in icon → the button
shows it immediately; reload → still shown; reset returns to the default icon; no upload option is offered.

### Tests for User Story 3 ⚠️ (write first, see them fail)

- [X] T019 [US3] Extend FAILING test `apps/web/tests/shell/toolbarStore.test.ts` — `setIcon(id, icon)` sets the override; `resetIcon(id)` clears it (→ default icon); `resetToDefault` clears all overrides; overrides **persist→rehydrate**; an override value not in `iconRegistry` is dropped on rehydrate (FR-006/007).
- [X] T020 [P] [US3] Write FAILING test `apps/web/tests/shell/IconPicker.test.tsx` — the picker lists the built-in icon set with accessible labels; is keyboard-navigable (grid); selecting an icon invokes the change handler; dismissing without selecting changes nothing; **no custom-image/upload control exists** (FR-006/012).

### Implementation for User Story 3

- [X] T021 [US3] Add `setIcon`/`resetIcon` to `apps/web/src/features/shell/toolbarStore.ts` to pass T019 — immutable override updates; `resetToDefault` already clears overrides (FR-006).
- [X] T022 [US3] Implement `apps/web/src/features/shell/IconPicker.tsx` to pass T020 — a keyboard-navigable grid of `iconRegistry` entries (built-in set only); select writes the override; Tailwind v4 semantic tokens; `announce()` the icon change (FR-006/011/012).
- [X] T023 [US3] Wire the change-icon control into `apps/web/src/features/shell/CustomizeToolbar.tsx` (each shown button → open `IconPicker`) and confirm `Toolbar.tsx` renders the effective icon (`override ?? defaultIcon`); add a per-button reset-icon control (FR-006).
- [X] T024 [US3] Extend `apps/web/e2e/toolbar-customize.spec.ts` — replace a button's icon from the built-in set → the button shows the new icon immediately; **reload → the replacement persists**; reset that button (or reset toolbar) → default icon returns; verify no upload affordance is present (FR-006/007, SC-003).

**Checkpoint**: Buttons' icons can be changed from the built-in set and persist; US1 + US2 + US3 work
independently.

---

## Phase 6: User Story 4 — Keyboard & assistive-tech accessibility (Priority: P3)

**Goal**: The menu bar, the customize flow, and the icon picker are fully keyboard-operable with correct
roles and announced state changes; both themes pass axe.

**Independent Test**: Using only the keyboard, open the menu bar and invoke a View toggle, then add / hide /
reorder a button and change a button's icon; roles are exposed and each change is announced; axe is clean in
light and dark.

### Tests for User Story 4 ⚠️ (write first, see them fail)

- [X] T025 [US4] Write FAILING test `apps/web/tests/shell/customize.a11y.keyboard.test.tsx` — the customize `Dialog` traps focus on open and returns it on close; add/hide/move-up-down and the `IconPicker` grid are reachable and operable by keyboard; each change (added/hidden/reordered/icon-changed) is announced via the live region (FR-012, SC-006).
- [X] T026 [US4] Extend `apps/web/tests/a11y/shell.a11y.test.tsx` (FAILING) — axe audit covering the **menu bar, customizable toolbar, customize dialog, and icon picker** in **both themes** (no violations) (FR-011/012, §VI).

### Implementation for User Story 4

- [X] T027 [US4] Close any a11y gaps to pass T025/T026 — menubar/menu/menuitem roles (shadcn `Menubar`), `role="toolbar"` retained, focus trap/return + visible focus in `CustomizeToolbar.tsx`, keyboard grid in `IconPicker.tsx`, `announce()` calls wired for all changes, and `prefers-reduced-motion` honored for any dialog/menu transition; no raw values (FR-011/012, §VI/§VIII).

**Checkpoint**: The whole command surface is operable without a pointer and axe-clean in both themes; all
four stories are independently functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Theme uniformity across the new chrome, documentation sync, and the full no-regression gate.

- [X] T028 [P] Update `apps/web/e2e/theme-and-shell.spec.ts` — toggle theme while a menu / the customize dialog is open and confirm the menu bar, toolbar, dialog, and icon picker restyle uniformly with customization intact; switch language to **`vi`** and confirm the menu labels, command labels, customize-UI strings, and icon-picker labels render with Vietnamese diacritics at every permitted size **without layout breakage or meaning-losing truncation** (FR-016); confirm S2–S5 behavior (dock resize, show/hide, tabs, drag-dock, float, auto-hide, always-on center, theme) is preserved alongside the new surfaces (FR-011/013/016, SC-008/SC-009).
- [X] T029 [P] Doc-sync `docs/architecture/overview.md` — add a "Toolbar & menu customization (Sprint 6 / `010`)" section: the menu bar is functional (fixed structure, View folded in); the toolbar is customizable (add/hide/reorder + replace-icon-from-built-in-set) and **persists client-side (localStorage, like the theme)**; placeholders render disabled; menu-item customization, custom-image upload, and Workspaces are out of scope (Principle VII).
- [X] T030 Run the full suite — `pnpm lint`, `pnpm test` (incl. both-theme axe), `pnpm e2e` — and the [quickstart.md](quickstart.md) manual UI checklist; confirm the **flag-off path renders the S2 placeholders** and the S2–S5 regression suite is green (zero regression, FR-013).
- [ ] T031 Generate the manual UI test checklist via `/speckit-checklist` and save it alongside this feature's artifacts (Development Workflow — Manual UI test checklist), covering the US1–US4 acceptance scenarios and the empty-toolbar / reset / Vietnamese edge cases.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately.
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS all user stories** (types, registries, i18n).
- **US1 (Phase 3)**: Depends on Foundational. The MVP.
- **US2 (Phase 4)**: Depends on Foundational; reuses the Customize dialog from US1 for its "Customize…" command (so T017 depends on T014). Otherwise independent of US1's toolbar.
- **US3 (Phase 5)**: Depends on Foundational **and US1** (extends `toolbarStore` + `CustomizeToolbar`).
- **US4 (Phase 6)**: Depends on the surfaces it audits (US1/US2/US3 components present).
- **Polish (Phase 7)**: Depends on all desired stories complete.

### Within Each User Story

- Tests are written and seen FAILING before implementation (Principle VIII).
- Store/registry before components; components before E2E.
- Story complete and independently testable before moving on.

### Parallel Opportunities

- Setup: T002 [P] alongside T001.
- Foundational: T003 [P] / T004 [P] / T005 [P] in parallel; T006 after T005; T007 after T006; T008 after T007.
- US1: T010 [P] and T011 [P] (different files) can be written together after T009; implementations T012→T013/T014 follow.
- US3: T019 and T020 [P] in parallel.
- Polish: T028 [P] and T029 [P] in parallel.
- Once Foundational is done, US1 and US2 can proceed in parallel (different devs); US3 waits on US1.

---

## Parallel Example: Foundational

```bash
# After Setup, launch the independent foundational tasks together:
Task: "Extend shell types in apps/web/src/features/shell/types.ts"          # T003
Task: "Add i18n keys in apps/web/src/i18n/locales/en.json + vi.json"        # T004
Task: "Write FAILING iconRegistry test apps/web/tests/shell/iconRegistry.test.ts"  # T005
```

## Parallel Example: User Story 1 tests

```bash
# After T009 (store test), write the component tests together (different files):
Task: "FAILING Toolbar.test.tsx"            # T010
Task: "FAILING CustomizeToolbar.test.tsx"   # T011
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1: Setup → 2. Phase 2: Foundational (CRITICAL — blocks all stories) → 3. Phase 3: US1.
4. **STOP and VALIDATE**: customize the toolbar (add/hide/reorder), reload → persists, reset → default.
5. Demo if ready — this is the sprint's headline ("item 13 toolbar").

### Incremental Delivery

1. Setup + Foundational → foundation ready.
2. US1 (customizable toolbar + persistence) → test → demo (MVP).
3. US2 (functional menu bar + View fold-in) → test → demo.
4. US3 (replace icon from built-in set) → test → demo.
5. US4 (keyboard & a11y, both-theme axe) → test → demo.
6. Polish (theme uniformity, doc-sync, full regression).

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- Persistence is the one deliberate difference from S3–S5 (session-only): `toolbarStore` uses the
  `persist` middleware (key `audiomam-toolbar`) following the `themeStore` precedent (FR-007, plan
  Complexity Tracking).
- Placeholders reuse `InertControl` (disabled); icon replacement reuses the lucide set — no new code or
  dependency for those.
- The feature flag (`ToolbarCustomization`) keeps the flag-off path identical to the merged S2 header
  (zero regression, FR-013).
- Verify each test fails for the right reason before implementing; commit after each task or logical group.
