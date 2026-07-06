# Tasks: Workspaces — Save & Restore the Whole Layout

**Input**: Design documents from `specs/013-workspaces/` — [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/workspaces.openapi.yaml](contracts/workspaces.openapi.yaml), [quickstart.md](quickstart.md)

**Tests**: INCLUDED and ordered first — constitution §VIII (Test-First, NON-NEGOTIABLE): every test task must be written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (US1 save/switch, US2 sign-in restore, US3 manage) so each is an independently testable increment.

**Analysis remediation applied** (from `/speckit-analyze`): C1 — panel-visibility ownership inverted to the dock engine (T010/T011); U1 — guard's Save routes to Save-as when the built-in default is active (T018/T026); G1 — SC-003 automated via a second Playwright browser context (T032).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: parallelizable (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (user-story phases only)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Contract-first artifacts and configuration everything else builds on

- [X] T001 Merge the workspaces contract delta from `specs/013-workspaces/contracts/workspaces.openapi.yaml` into `docs/api/audiomam-api.openapi.yaml` (new `workspaces` tag, 8 operations across 4 routes, schemas, problem codes; align the `Problem` schema `$ref` with the main file's existing name; bump version to 0.4.0) — API-first per core constitution §VI
- [X] T002 [P] Create Flyway migration `infrastructure/postgres/migration/V3__workspaces.sql` — `shell` schema, `shell.workspaces` + `shell.workspace_ui_state` tables, unique indexes `(owner_id, lower(name))` and partial `(owner_id) WHERE is_default`, FK `ON DELETE SET NULL`, exactly as specified in [data-model.md](data-model.md)
- [X] T003 [P] Register the `Workspaces` feature flag: add `"Workspaces": true` under `FeatureManagement` in `src/AudioMam.Api/appsettings.json`, and expose it in the front-end features mock in `apps/web/src/mocks/handlers.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Domain model, persistence adapter, test harness, dock/API plumbing — and the panel-visibility ownership inversion every snapshot apply depends on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 [P] Write RED domain tests for `WorkspaceName` (trim, 1–60 chars, Vietnamese Unicode, `ComparisonKey` case-insensitivity), `WorkspaceSnapshot` (well-formed JSON, ≤ 256 KB), and `Workspace` aggregate behavior (`Create`, `Rename`, `ReplaceSnapshot`, `MarkDefault`/`ClearDefault`, `UpdatedAt` bumps) in `tests/AudioMam.Tests/Shell/Domain/WorkspaceNameTests.cs`, `WorkspaceSnapshotTests.cs`, `WorkspaceTests.cs`
- [X] T005 Implement the Domain slice to turn T004 green: `src/AudioMam.Domain/Shell/ValueObjects/WorkspaceName.cs`, `ValueObjects/Ids.cs` (`WorkspaceId`), `ValueObjects/WorkspaceSnapshot.cs`, `Workspace.cs` (aggregate root, `Reconstitute`), and port `src/AudioMam.Domain/Shell/Ports/IWorkspaceRepository.cs` (methods per [data-model.md](data-model.md))
- [X] T006 [P] Create `WorkspacesApiFactory` (Testcontainers PostgreSQL, applies V2 + V3 migrations, `CreateAuthenticatedClientAsync`, `ResetAsync` truncating `shell.*`) in `tests/AudioMam.Tests/Shell/WorkspacesApiFactory.cs`, mirroring `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs`
- [X] T007 Implement `src/AudioMam.Infrastructure/Persistence/WorkspaceRepository.cs` (Dapper over the existing session/transaction pattern; row POCOs → `Workspace.Reconstitute`; `SetDefaultAsync` clears the previous marker in one transaction) and register it + handlers-to-come in `src/AudioMam.Api/Program.cs`
- [X] T008 Scaffold `src/AudioMam.Api/Endpoints/WorkspaceEndpoints.cs` — `/api/workspaces` group with `.RequireAuthorization()` and the `Workspaces` feature-flag endpoint filter (404 when off, Catalog pattern), plus a RED-then-GREEN flag-off contract test in `tests/AudioMam.Tests/Shell/WorkspaceEndpointsTests.cs`
- [X] T009 [P] Expose the live `DockviewApi` from `apps/web/src/features/shell/WorkspaceDock.tsx` (stable ref/callback from `onReady`) so workspace code can call `toJSON`/`fromJSON`/`clear`; keep 012 behavior otherwise unchanged
- [X] T010 Write RED tests for **dock-owned panel visibility** (C1 inversion) in `apps/web/tests/shell/panel-visibility.test.tsx` (rework existing view-menu specs): View-menu/AppBar toggles drive the dock API directly; the `visibility` mirror follows `onDidAddPanel`/`onDidRemovePanel` (checkmarks update when a panel is closed natively via tab close or `DockPanelActions`); after a wholesale layout replacement (`fromJSON`), checkmarks match the new layout and re-showing an absent panel works on the **first** click
- [X] T011 Invert visibility ownership to green T010: `apps/web/src/features/shell/ViewMenu.tsx` and `apps/web/src/features/shell/AppBar.tsx` toggles call the dock (`addPanel` at `placementFor` / `panel.api.close()`) instead of `setVisible`; `apps/web/src/features/shell/panelLayoutStore.ts` `visibility` becomes a read-only mirror updated from dock `onDidAddPanel`/`onDidRemovePanel` subscriptions in `apps/web/src/features/shell/WorkspaceDock.tsx`; remove the diff-based `reconcileVisibility` path (keep `resetNonce` rebuild); update any 012 tests that asserted store-driven reconciliation — zero regression on the existing suite
- [X] T012 [P] Add workspace API functions + TS types per the contract (`WorkspaceSummary`, `Workspace`, `WorkspaceSnapshotEnvelope`, `WorkspaceUiState`, CRUD + ui-state calls throwing `ApiError`) to `apps/web/src/lib/apiClient.ts`, and matching MSW handlers (in-memory store honoring problem codes) in `apps/web/src/mocks/handlers.ts`
- [X] T013 [P] Create `apps/web/src/features/shell/workspaces/api.ts` — `workspaceKeys` factory (`list`, `detail(id)`, `uiState`) and TanStack Query hooks (`useWorkspaces`, `useWorkspace`, `useCreateWorkspace`, `useUpdateWorkspace`, `useDeleteWorkspace`, `useSetDefaultWorkspace`, `useUiState`, `useSetUiState`) with invalidation per mutation
- [X] T014 [P] Add `shell.workspaces.*` i18n strings (selector, dialogs, guard, toasts, errors keyed by problem code) to `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 — Save the current arrangement and switch between workspaces (Priority: P1) 🎯 MVP

**Goal**: Named capture of the whole arrangement (dock layout + toolbar) and exact restore on switch, with the Save / Discard / Cancel guard for unsaved changes.

**Independent Test**: Arrange distinctly → save as "Mix" → rearrange, save as "Edit" → switch back to "Mix" → everything (placement, sizes, tabs, floats, visibility, toolbar) restores exactly; dirty switch prompts Save/Discard/Cancel (quickstart scenarios 1–2, 6).

### Tests for User Story 1 (write first, must FAIL) ⚠️

- [X] T015 [P] [US1] RED endpoint contract tests in `tests/AudioMam.Tests/Shell/WorkspaceEndpointsTests.cs`: POST create (201, Vietnamese name `Phát sóng`), GET list (summaries only, name-ordered), GET by id (full snapshot), PUT update-in-place (snapshot and/or name), `workspaces.duplicate_name` case-insensitive 409, `workspaces.invalid_name` 400, `workspaces.limit_reached` at 50, `workspaces.snapshot_too_large` 413, cross-owner 404
- [X] T016 [P] [US1] RED handler unit tests (NSubstitute'd `IWorkspaceRepository`) for Create/List/Get/Update use cases in `tests/AudioMam.Tests/Shell/WorkspaceHandlersTests.cs`
- [X] T017 [P] [US1] RED unit tests for the snapshot module in `apps/web/tests/shell/workspaces/snapshot.test.ts`: versioned envelope shape (only `version/layout/toolbar` keys), toolbar captured from store state, popout→floating normalization, `snapshotsEqual` stable ordering, unknown-panel filtering, floating-position viewport clamping, malformed-envelope rejection
- [X] T018 [P] [US1] RED RTL tests in `apps/web/tests/shell/workspaces/WorkspaceSelector.test.tsx` and `apps/web/tests/shell/workspaces/dialogs.test.tsx` (MSW-backed): selector lists workspaces + built-in default, save-as flow validates name, switch applies snapshot, **after apply the View-menu checkmarks match the restored layout (C1)**, dirty switch opens guard (Save/Discard/Cancel behaviors per spec US1 scenarios 4–5), **guard's Save becomes Save-as when the built-in default is active (U1)**, clean switch has no prompt
- [X] T019 [P] [US1] RED Playwright spec `apps/web/e2e/workspaces.spec.ts`: roadmap demo test — arrange (move panel, float panel, hide a panel via View menu, customize toolbar) → save "Mix" → rearrange → save "Edit" → switch back → assert exact geometry/toolbar restore without reload (functional assertions hard-fail; record switch duration and soft-check the 2 s budget, hard-fail only > 5 s); **after switching, re-show the snapshot-hidden panel via the View menu on the first click (C1)**; guard dialog flow

### Implementation for User Story 1

- [X] T020 [US1] Implement Application slice to green T015/T016: `src/AudioMam.Application/Shell/WorkspaceDtos.cs`, `WorkspaceErrors.cs`, `Mapping/WorkspaceMappings.cs`, and use cases `CreateWorkspace/`, `ListWorkspaces/`, `GetWorkspace/`, `UpdateWorkspace/` (cap + uniqueness checks in handlers via port)
- [X] T021 [US1] Wire POST `/`, GET `/`, GET `/{id}`, PUT `/{id}` into `src/AudioMam.Api/Endpoints/WorkspaceEndpoints.cs` translating errors via `ApiProblems.Make` (codes per contract); register handlers in `src/AudioMam.Api/Program.cs`
- [X] T022 [US1] Implement `apps/web/src/features/shell/workspaces/snapshot.ts` to green T017: `captureSnapshot(dockApi, toolbarState)` (with popout normalization), `applySnapshot(dockApi, toolbarStore, envelope, panelRegistry)` (validate → filter → clamp → `fromJSON`, throw typed error on failure), `snapshotsEqual` — no store writes needed for visibility: the T011 mirror follows `fromJSON` panel events automatically (C1)
- [X] T023 [US1] Create `apps/web/src/features/shell/workspaces/workspaceStore.ts` — session Zustand (no persist): `activeId` (`uuid | '__builtin__'`), `baseline` envelope, `isDirty()` via `snapshotsEqual`, `setActive(id, baseline)`
- [X] T024 [US1] Rewrite `apps/web/src/features/shell/WorkspaceSelector.tsx` from inert placeholder to a shadcn DropdownMenu: workspace list with active check + built-in default entry, unsaved-dot indicator, Save (disabled/redirected to Save-as while built-in is active), Save as…, Manage… (stub) — accessible menu semantics, i18n strings from T014
- [X] T025 [P] [US1] Create `apps/web/src/features/shell/workspaces/SaveWorkspaceDialog.tsx` — name input (save-as), trim/length validation, duplicate-name error surfaced from `ApiError.problem.code`, focus-trapped
- [X] T026 [US1] Create `apps/web/src/features/shell/workspaces/UnsavedChangesDialog.tsx` and integrate the switch guard: dirty check on switch attempt → Save (update-in-place then switch; **routes to Save-as when the built-in default is active, since it cannot be overwritten — U1/FR-006**) / Discard (switch) / Cancel (stay); clean switch bypasses; apply resets baseline (greens T018, then T019)

**Checkpoint**: US1 fully functional — save/switch/guard demoable end-to-end (UI → API → PostgreSQL)

---

## Phase 4: User Story 2 — Pick up where you left off at sign-in, on any device (Priority: P2)

**Goal**: Last-active workspace recorded server-side and re-applied at sign-in/reload on any device; designated-default → built-in fallback chain when unset.

**Independent Test**: Make a workspace active → sign out/in → it is restored; with no last-active, the designated default applies, else built-in; second browser shows the same list and applies the last-active (quickstart scenarios 3–4).

### Tests for User Story 2 (write first, must FAIL) ⚠️

- [X] T027 [P] [US2] RED endpoint contract tests in `tests/AudioMam.Tests/Shell/WorkspaceUiStateEndpointsTests.cs`: GET ui-state (all-null/false initially), PUT ui-state (workspace id / builtin / unset), PUT with foreign or missing workspace id → 404, and DB-level degradation — delete the referenced workspace and assert `active_workspace_id` is NULL on next GET (`ON DELETE SET NULL`)
- [X] T028 [P] [US2] RED RTL test for the bootstrap chain in `apps/web/tests/shell/workspaces/useActiveWorkspace.test.tsx` (MSW): last-active → applied; null+builtin → built-in; unset → designated default, else built-in; fetch failure → built-in stays + toast; successful switch PUTs ui-state

### Implementation for User Story 2

- [X] T029 [US2] Implement `GetActiveWorkspace/` and `SetActiveWorkspace/` use cases in `src/AudioMam.Application/Shell/` plus the `GetUiStateAsync`/`SetUiStateAsync` upsert in `src/AudioMam.Infrastructure/Persistence/WorkspaceRepository.cs` (greens the handler-level parts of T027)
- [X] T030 [US2] Wire GET/PUT `/api/workspaces/ui-state` in `src/AudioMam.Api/Endpoints/WorkspaceEndpoints.cs` (route registered before `/{workspaceId}` to avoid segment capture; greens T027)
- [X] T031 [US2] Create `apps/web/src/features/shell/workspaces/useActiveWorkspace.ts` — post-auth bootstrap implementing the FR-007 chain over T013 hooks, applying via `snapshot.ts`, dock renders built-in default while resolving; call it from the shell (`apps/web/src/features/shell/WorkspaceShell.tsx`); record `PUT ui-state` after every successful apply/switch (greens T028)
- [X] T032 [US2] Extend `apps/web/e2e/workspaces.spec.ts`: reload (F5) re-applies the active workspace's saved snapshot (unsaved tweaks gone, no prompt); sign-out → sign-in restores last active; **second Playwright browser context signs in and asserts the same list + last-active applied (SC-003 automated — G1)**

**Checkpoint**: US1 + US2 — durable personal setup across sessions/devices

---

## Phase 5: User Story 3 — Manage workspaces: rename, delete, set default, reset (Priority: P3)

**Goal**: Rename/delete/set-default management plus the always-available built-in default, with the unified fallback chain on deleting the active workspace.

**Independent Test**: Create several workspaces → rename one (incl. Vietnamese) → delete one → move the default marker → delete the active workspace → fallback chain applies; built-in default is immutable (quickstart scenario 5).

### Tests for User Story 3 (write first, must FAIL) ⚠️

- [X] T033 [P] [US3] RED endpoint contract tests in `tests/AudioMam.Tests/Shell/WorkspaceManageEndpointsTests.cs`: PUT rename (duplicate → 409, Vietnamese ok), DELETE (204, then 404, ui-state pointer nulled), PUT `/{id}/default` moves the single marker (old holder cleared — assert via list), set-default on missing id → 404
- [X] T034 [P] [US3] RED RTL tests in `apps/web/tests/shell/workspaces/ManageWorkspacesDialog.test.tsx` (MSW): rename inline, delete with confirm, set-default marker moves, built-in default row offers no rename/delete/overwrite, deleting the *active* workspace applies designated default else built-in (unified chain) and updates ui-state

### Implementation for User Story 3

- [X] T035 [US3] Implement `RenameWorkspace/`, `DeleteWorkspace/`, `SetDefaultWorkspace/` use cases in `src/AudioMam.Application/Shell/` and wire DELETE `/{id}` + PUT `/{id}/default` in `src/AudioMam.Api/Endpoints/WorkspaceEndpoints.cs` (rename rides the existing PUT `/{id}`; greens T033)
- [X] T036 [US3] Create `apps/web/src/features/shell/workspaces/ManageWorkspacesDialog.tsx` (list with rename/delete/set-default, confirm on delete, default marker) and wire it + delete-active fallback-chain handling into `apps/web/src/features/shell/WorkspaceSelector.tsx` (greens T034)
- [X] T037 [US3] Extend `apps/web/e2e/workspaces.spec.ts`: manage flow — rename → set default → delete active → fallback applies; built-in default immutability

**Checkpoint**: All three user stories independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T038 FR-014 toolbar supersession: remove the `persist` middleware from `apps/web/src/features/shell/toolbarStore.ts` (session-only, like `panelLayoutStore`), delete the legacy `audiomam-toolbar` localStorage key on startup, and rewrite the S6 persistence assertions in the affected tests under `apps/web/tests/shell/` (+ `apps/web/e2e/toolbar-customize.spec.ts`) to the new model — recorded deviation per spec Clarifications
- [X] T039 [P] Accessibility tests for the new surfaces (selector menu semantics, dialog focus traps, axe pass) in `apps/web/tests/a11y/workspaces.a11y.test.tsx`
- [X] T040 [P] Failure-path UX audit per FR-012: save/switch/delete failures show problem-code-mapped toasts, on-screen arrangement untouched — add RTL failure cases to `apps/web/tests/shell/workspaces/` (MSW error handlers)
- [X] T041 [P] Documentation sync (core constitution §VII): verify implemented API matches `docs/api/audiomam-api.openapi.yaml`, add the workspaces slice + visibility-ownership inversion to `docs/architecture/overview.md`, and record the three deviations (theme, login semantics, S6 toolbar) where the roadmap items are tracked
- [X] T042 Run full regression: `dotnet test tests/AudioMam.Tests`, `pnpm test`, `pnpm exec playwright test` (all suites, not just workspaces) — zero regression gate (core constitution §III)
- [X] T043 Execute [quickstart.md](quickstart.md) manual scenarios 1–9 against staging and record the independent-test note (sample input → expected result); generate the manual UI checklist via `/speckit-checklist`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001–T003 immediately; T002 blocks T006
- **Foundational (Phase 2)**: blocks all stories. Order inside: T004 → T005 → (T007, T008); T006 parallel after T002; T009 → T010 → T011 (the inversion needs the exposed api); T012–T014 parallel anytime (independent files)
- **US1 (Phase 3)**: after Phase 2 — MVP. T022 (applySnapshot) relies on the T011 visibility mirror
- **US2 (Phase 4)**: after Phase 2; independent of US1 on the back end (T027/T029/T030), but T031/T032 apply snapshots, so front-end bootstrap lands best after T022
- **US3 (Phase 5)**: after Phase 2; ManageWorkspacesDialog (T036) hangs off the US1 selector (T024)
- **Polish (Phase 6)**: T038 anytime after T022 (capture reads store state, not localStorage); T039–T043 after their target stories

### Within Each Story (TDD, constitution §VIII)

RED tests (all [P]) → domain/application → endpoints → front-end modules → dialogs/integration → e2e green. No implementation task starts before its covering test fails.

### Parallel Opportunities

```text
Phase 1:  T002 ∥ T003            (after T001 starts; independent files)
Phase 2:  T004 ∥ T006(after T002) ∥ T009 ∥ T012 ∥ T013 ∥ T014;  T010→T011 after T009
US1 RED:  T015 ∥ T016 ∥ T017 ∥ T018 ∥ T019   (five test files, two stacks)
US1 impl: back end (T020→T021) ∥ front end (T022→T023→T024/T025→T026)
Stories:  US2 back end (T027→T029→T030) ∥ US3 back end (T033→T035) once Phase 2 done
Polish:   T039 ∥ T040 ∥ T041
```

---

## Implementation Strategy

**MVP first (US1 only)**: Phases 1–3 deliver the roadmap's demo test (save "Mix"/"Edit", exact restore, guard). Stop, validate with quickstart scenarios 1–2 & 6, demo.

**Incremental delivery**: +US2 → sign-in/reload/cross-device restore (scenarios 3–4). +US3 → management + fallback chain (scenario 5). Polish closes FR-014, a11y, docs-sync, and the zero-regression gate.

**Two-track staffing**: after Phase 2, one developer runs the back-end column (T015/T016 → T020/T021 → T027/T029/T030 → T033/T035) while another runs the front-end column (T017–T019 → T022–T026 → T028/T031 → T034/T036); they meet at the e2e specs.

---

## Notes

- **Visibility ownership (C1)**: after T011, the dock engine is the single source of truth for which panels are open; `panelLayoutStore.visibility` is a render-only mirror fed by `onDidAddPanel`/`onDidRemovePanel`. No workspace code writes visibility — applying, closing tabs natively, and the View menu all stay consistent by construction
- The built-in default workspace is a client constant (`'__builtin__'`) — no API calls may target it except `ui-state.activeIsBuiltin`; UI-level Save while it is active always routes to Save-as (U1)
- Snapshot envelopes never contain popout groups or theme (spec Clarifications); `snapshot.ts` is the single owner of that invariant
- Problem codes are the i18n contract: front-end maps `workspaces.*` codes to `shell.workspaces.errors.*` strings — never display raw `detail` text
- Commit after each task or logical RED→GREEN pair; stop at any checkpoint to validate the story independently
