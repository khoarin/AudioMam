# Implementation Plan: Workspaces — Save & Restore the Whole Layout

**Branch**: `013-workspaces` | **Date**: 2026-07-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/013-workspaces/spec.md`

## Summary

Named, per-user snapshots of the shell arrangement (dock layout + toolbar customization; theme excluded per Clarifications), stored server-side and applied on demand or at sign-in. The dock snapshot is Dockview's own serialized layout (`api.toJSON()` / `api.fromJSON()` — the engine's documented persistence mechanism, deliberately unused in 012 and switched on now). The back end adds a small DDD slice (Workspace aggregate, use-case handlers, Dapper repository, Flyway migration, minimal-API endpoints behind a `Workspaces` feature flag) mirroring the Catalog folder-tree slice from feature 004. The front end wires the inert `WorkspaceSelector` in the app bar to list/switch/save/manage workspaces via TanStack Query, tracks a dirty flag against the active snapshot for the Save / Discard / Cancel guard, and **removes** the toolbar store's `persist` middleware (FR-014 — workspaces supersede per-browser toolbar persistence).

## Technical Context

**Language/Version**: Back end C# / .NET 10; front end TypeScript 5.x, React 19.2

**Primary Dependencies**: Back end: ASP.NET Core minimal APIs, Dapper + Npgsql, Microsoft.FeatureManagement (existing stack — no new packages). Front end: `dockview-react ^6.6.1` (`toJSON`/`fromJSON`), TanStack Query, Zustand 5, react-i18next, Tailwind v4 + shadcn/ui (existing stack — no new packages).

**Storage**: PostgreSQL — new `shell` schema: `workspaces` table (snapshot as `jsonb`) + `workspace_ui_state` table (per-user last-active pointer). Flyway migration `V3__workspaces.sql` under `infrastructure/postgres/migration/`.

**Testing**: Back end: xUnit + FluentAssertions + Testcontainers PostgreSQL (`WorkspacesApiFactory` mirroring `CatalogApiFactory`), domain/application unit tests, architecture tests already enforce layering. Front end: Vitest + RTL with MSW handlers (selector, guard dialog, dirty tracking, snapshot capture/apply units), Playwright e2e (arrange → save → switch → restore; reload restores active).

**Target Platform**: Web client (`apps/web`) + API (`src/`), PostgreSQL 16

**Project Type**: Web application (React front end + .NET API)

**Performance Goals**: Workspace switch fully applied < 2 s without page reload (SC-001/SC-004); snapshot payloads small (≤ 256 KB enforced) so GET+apply is dominated by one round trip

**Constraints**: WCAG 2.1 AA for selector menu + dialogs (frontend §VI); no raw hex / semantic tokens only (§VIII); workspace = layout only — no content state (FR-009); server state in TanStack Query, Zustand session-only (§III); API-first OpenAPI contract updated in same change set (core §VI); TDD red-green (core §VIII)

**Scale/Scope**: Single-user auth (Sprint 0) but modeled per `owner_id`; ≤ 50 workspaces/user (enforced cap, spec assumes "tens"); name ≤ 60 chars Unicode; 8 API operations across 4 routes; ~6 new backend files per layer-slice, ~5 new/changed frontend modules

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Core constitution (v1.6.2)

| Principle | Gate | Status |
| --------- | ---- | ------ |
| §I Independently testable increment | Feature is end-to-end (UI → API → PostgreSQL) with automated + manual scenarios in one sprint | ✅ PASS |
| §III Feature flags & zero regression | `Workspaces` FeatureManagement flag gates endpoints + selector UI; S6 toolbar-persistence change is a **recorded supersession** in the spec (Clarifications), not a silent regression — S6 toolbar tests are updated deliberately | ✅ PASS |
| §VI Repository architecture & API-first | New endpoints added to `docs/api/audiomam-api.openapi.yaml` in the same change set (contract delta in [contracts/](contracts/)); migration as `infrastructure/postgres/migration/V3__workspaces.sql`; code split across `src/` + `apps/` | ✅ PASS |
| §VII Living documentation | Docs-sync step included (OpenAPI, architecture overview, this plan tree) | ✅ PASS |
| §VIII Test-first (NON-NEGOTIABLE) | Domain/application tests → repository/endpoint contract tests (Testcontainers) → front-end RTL → Playwright; red before green, ordered in tasks.md | ✅ PASS |

### Back-end constitution (C# / .NET 10 + DDD)

| Principle | Gate | Status |
| --------- | ---- | ------ |
| §I Layering & dependency rule | `Domain/Shell/Workspace.cs` (aggregate) ← `Application/Shell/*` handlers ← `Api/Endpoints/WorkspaceEndpoints.cs` + `Infrastructure/Persistence/WorkspaceRepository.cs`; dependencies inward only (architecture tests cover) | ✅ PASS |
| §II–§IV Rich model, aggregates, value objects | `Workspace` aggregate with `Rename`/`ReplaceSnapshot` invariant-guarding methods; `WorkspaceName` value object (trim, length, Unicode, comparison key); typed `WorkspaceId` | ✅ PASS |
| §VI Use cases | One handler per use case (Create/List/Get/Update/Rename/Delete/SetDefault/GetActive/SetActive), DTO boundary, no MediatR (matches Catalog pattern) | ✅ PASS |
| §VII–§VIII Ports & persistence ignorance | `IWorkspaceRepository` port in Domain; Dapper adapter in Infrastructure; snapshot stored as opaque `jsonb` (server never interprets layout internals) | ✅ PASS |
| §XI Error handling | ProblemDetails with stable codes (`workspaces.duplicate_name`, `workspaces.not_found`, `workspaces.limit_reached`, `workspaces.snapshot_too_large`) via existing `ApiProblems.Make` | ✅ PASS |

### Front-end constitution (React + Tailwind v4)

| Principle | Gate | Status |
| --------- | ---- | ------ |
| §I Component architecture | Selector menu + dialogs composed from existing shadcn/ui primitives (DropdownMenu, Dialog, AlertDialog); dock engine stays confined to `features/shell` | ✅ PASS |
| §III State discipline | Workspace list/snapshots = **server state in TanStack Query** (key factory `workspaceKeys`); active-id + dirty flag = session Zustand (`workspaceStore`, **no persist**); toolbar store **loses** `persist` (FR-014) — this feature *reduces* client persistence | ✅ PASS |
| §VI Accessibility (NON-NEGOTIABLE) | Selector is a real menu (roving focus, `aria-expanded`); guard dialog focus-trapped with accessible name; all actions keyboard-reachable | ✅ PASS |
| §VII i18n | All strings under `shell.workspaces.*` in `en.json` + `vi.json`; Vietnamese workspace names are data, not UI strings | ✅ PASS |
| §VIII Styling | Tokens only; no new CSS files needed | ✅ PASS |
| §IX Testing (test-first) | RTL + MSW for hooks/UI; Playwright for capture→restore geometry (jsdom has no layout engine) | ✅ PASS |
| §XV Minimal design | Selector stays a quiet text+icon control; dialogs minimal | ✅ PASS |

**Result**: No violations. Complexity Tracking table not required.

## Project Structure

### Documentation (this feature)

```text
specs/013-workspaces/
├── plan.md              # This file
├── research.md          # Phase 0 — serialization, storage & API decisions
├── data-model.md        # Phase 1 — Workspace aggregate + tables + snapshot schema
├── quickstart.md        # Phase 1 — validation/run guide
├── contracts/
│   └── workspaces.openapi.yaml   # API contract delta (merged into docs/api/audiomam-api.openapi.yaml at implementation)
├── checklists/
│   └── requirements.md  # Spec quality checklist (complete)
└── tasks.md             # Phase 2 (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
src/AudioMam.Domain/Shell/
├── Workspace.cs                  # NEW — aggregate root (Create/Reconstitute/Rename/ReplaceSnapshot)
├── Ports/IWorkspaceRepository.cs # NEW — port (incl. per-owner count, active-state get/set)
└── ValueObjects/WorkspaceName.cs, Ids.cs (WorkspaceId)   # NEW

src/AudioMam.Application/Shell/
├── WorkspaceDtos.cs, WorkspaceErrors.cs, Mapping/WorkspaceMappings.cs   # NEW
├── CreateWorkspace/  ListWorkspaces/  GetWorkspace/  UpdateWorkspace/
├── RenameWorkspace/  DeleteWorkspace/  SetDefaultWorkspace/
└── GetActiveWorkspace/  SetActiveWorkspace/      # NEW — one folder per use case (Catalog pattern)

src/AudioMam.Api/Endpoints/
└── WorkspaceEndpoints.cs         # NEW — /api/workspaces group, cookie auth + Workspaces flag filter

src/AudioMam.Infrastructure/Persistence/
└── WorkspaceRepository.cs        # NEW — Dapper + shell schema (reuses session/UnitOfWork pattern)

infrastructure/postgres/migration/
└── V3__workspaces.sql            # NEW — shell.workspaces + shell.workspace_ui_state

docs/api/
└── audiomam-api.openapi.yaml     # UPDATE — add workspaces tag + endpoints + schemas

apps/web/src/features/shell/
├── WorkspaceSelector.tsx         # REWRITE — inert placeholder → real menu (list/switch/save/manage)
├── workspaces/
│   ├── api.ts                    # NEW — workspaceKeys factory + TanStack Query hooks
│   ├── workspaceStore.ts         # NEW — session Zustand: activeWorkspaceId, dirty flag (no persist)
│   ├── snapshot.ts               # NEW — capture (toJSON + toolbar, popout→floating, versioned envelope),
│   │                             #        apply (validate, filter unknown panels, clamp floats, fromJSON), deep-equal dirty check
│   ├── SaveWorkspaceDialog.tsx   # NEW — name input (save-as / rename)
│   ├── UnsavedChangesDialog.tsx  # NEW — Save / Discard / Cancel guard
│   └── ManageWorkspacesDialog.tsx# NEW — rename / delete / set default list
├── WorkspaceDock.tsx             # UPDATE — expose DockviewApi for snapshot capture/apply; apply-on-load;
│                                 #          visibility mirror fed by onDidAddPanel/onDidRemovePanel (replaces reconcileVisibility)
├── ViewMenu.tsx, AppBar.tsx      # UPDATE — panel toggles call the dock API directly (dock owns visibility)
├── panelLayoutStore.ts           # UPDATE — `visibility` becomes a read-only mirror of the dock (C1 inversion)
└── toolbarStore.ts               # UPDATE — REMOVE persist middleware (FR-014); one-time localStorage key cleanup

apps/web/src/lib/apiClient.ts     # UPDATE — workspace API functions + types
apps/web/src/mocks/handlers.ts    # UPDATE — MSW handlers per contract
apps/web/src/i18n/locales/{en,vi}.json  # UPDATE — shell.workspaces.* strings

apps/web/tests/shell/workspaces/  # NEW — RTL: selector, dialogs, dirty tracking, snapshot unit tests
apps/web/e2e/workspaces.spec.ts   # NEW — save→switch→restore, reload restores active, guard flow
tests/AudioMam.Tests/Shell/       # NEW — domain, handler, endpoint (Testcontainers) tests
```

**Structure Decision**: Follow the feature-004 vertical slice exactly on the back end (Domain/Application/Api/Infrastructure + Flyway SQL + single shared OpenAPI file). On the front end everything lives in `features/shell/` beside the dock it snapshots; a `workspaces/` subfolder keeps the new surface cohesive. No new projects, packages, or schemas beyond the `shell` PostgreSQL schema.

## Cross-cutting decisions (details in research.md)

- **Snapshot envelope** `{ version: 1, layout: SerializedDockview, toolbar: { shown, iconOverrides } }` stored as opaque `jsonb`; server validates only size (≤ 256 KB) and well-formed JSON — layout semantics are client-owned (FR-010 degradation happens client-side).
- **Built-in default workspace is client-side** (the 012 default-arrangement builder + shipped toolbar), not a DB row — it can never be renamed/deleted/overwritten by construction (FR-006).
- **Last-active pointer** in `shell.workspace_ui_state` with `ON DELETE SET NULL` — deleting a workspace from any session automatically degrades the pointer, and the client walks the fallback chain (designated default → built-in) per FR-006/FR-007.
- **Panel-visibility ownership inverted to the dock** (analysis finding C1): `fromJSON` replaces the layout wholesale, so the 012 store-driven `reconcileVisibility` diff would leave the View menu stale and unable to re-show snapshot-closed panels. The dock engine becomes the single source of truth — menu toggles call the dock API, and `panelLayoutStore.visibility` is a render-only mirror fed by `onDidAddPanel`/`onDidRemovePanel`. This also fixes the pre-existing drift when panels are closed natively (tab close button).
- **Dirty detection** = stable deep-equal of current capture vs. active workspace's stored snapshot; drives the Save / Discard / Cancel guard (FR-005) and an unobtrusive dot on the selector (deliberate UX addition beyond FR-005's prompt).
- **Toolbar supersession** (FR-014): drop `persist` from `toolbarStore`, delete the old `audiomam-toolbar` localStorage key on startup, update S6 tests that asserted per-browser persistence (recorded deviation).

## Complexity Tracking

No constitution violations — table intentionally omitted.
