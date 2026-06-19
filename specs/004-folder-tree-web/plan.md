# Implementation Plan: Folder Tree on Web (Sprint 3)

**Branch**: `004-folder-tree-web` | **Date**: 2026-06-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-folder-tree-web/spec.md`

## Summary

Sprint 3 delivers the **first end-user surface for managing folders directly on the Web**: a
navigable folder **tree** (one or more user-created top-level/root folders, lazy-expanded), the
ability to **open** a folder and see its direct contents (child folders + a basic by-name list of
its file entries), and to **create / rename / delete** folders — every change durably persisted so
the tree is correct after a reload (the `create → rename → delete → reload` independent test). The
UI is composed **only** from the Sprint 2 shared component library and design tokens, switches
uniformly across light/dark, is keyboard-accessible (WAI-ARIA tree), and renders Vietnamese names
intact.

**Scope reality (decisive for this plan):** Sprint 1 (002) delivered the Catalog **Domain +
Application layers only** — the `Folder` aggregate (which already has a `Rename` method), the
`IFolderRepository` port, and the `CreateFolder` / `BrowseFolder` / `DeleteFolder` handlers — with
unit tests. There is **no persistence adapter, no `IUnitOfWork` implementation, no HTTP endpoint,
no `docs/api/` merge, and no rename/list-roots use case** yet. Constitution Principle I requires
this feature to run **end-to-end (UI → service → storage) on staging**, so Sprint 3 **completes the
vertical slice** the spec authorized in FR-016: it adds the Catalog persistence (Dapper +
PostgreSQL + Flyway), the Catalog HTTP endpoints, two new application use cases
(**RenameFolder**, **ListRootFolders**), DI/feature-flag wiring, and the `docs/api/` contract merge
— **plus** the Web folder-tree front-end that is the sprint's headline.

Technical approach: **extend** existing layers, do not introduce new stacks.
- **Back-end** (`src/`, DDD onion per main constitution + `constitution-csharp-backend.md`): a Dapper
  `FolderRepository` + `UnitOfWork` adapter in `AudioMam.Infrastructure` implementing the existing
  `IFolderRepository` port (extended with `UpdateAsync` for rename and `GetRootsAsync(owner)` for the
  tree roots); new `RenameFolderHandler` and `ListRootFoldersHandler` in `AudioMam.Application`;
  minimal-API `CatalogEndpoints` in `AudioMam.Api` (create/get/browse/delete/rename/list-roots) gated
  behind a **`Catalog`** feature flag and `RequireAuthorization`; a **Flyway** migration creating the
  `catalog` schema (folders + a minimal files table for the by-name listing).
- **Front-end** (`apps/web`, React 19 + TS strict + Tailwind v4 + TanStack Query, per
  `constitution-frontend.md`): a new **`features/catalog`** module — typed `apiClient` folder calls,
  a TanStack Query **key factory + hooks** (`useFolderRoots`, `useFolderContents`, `useCreateFolder`,
  `useRenameFolder`, `useDeleteFolder`), an accessible **`FolderTree`** (custom WAI-ARIA tree — no
  shadcn tree primitive exists, built from owned components per §I with reason recorded), create/
  rename **dialogs** (shadcn `dialog` + RHF + Zod) and a delete **confirmation**, and a folder-contents
  list — composed into the Sprint 2 **`AppShell`** side nav. Writes are **server-confirmed**
  (mutate → invalidate, no false-positive optimistic state per FR-010). Error **codes** map to en/vi
  messages; success shows a toast.

Verification is **test-first**: back-end xUnit unit tests (the two new handlers) + integration tests
(WebApplicationFactory + **Testcontainers PostgreSQL**) for the endpoints and the Dapper repository;
front-end Vitest + RTL + MSW for hooks/components (loading/empty/error/success) and a **Playwright**
E2E for `create → rename → delete → reload` with an **axe** both-theme audit. See
[research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), and [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: **C# / .NET 10** (back-end, DDD onion) and **TypeScript (strict) on React 19**
(front-end, `apps/web`). Full-stack sprint.

**Primary Dependencies**:
- *Back-end (existing, reused)*: ASP.NET Core Minimal APIs, `Microsoft.FeatureManagement` (the
  `Catalog` flag), Serilog, cookie auth (Sprint 0). *Back-end (new for this sprint)*: **Dapper** +
  **Npgsql** (the `IFolderRepository` port already specifies a "Dapper adapter"), **Flyway**
  migrations (compose + API port 5080 already added in `8a18643`).
- *Front-end (existing, reused)*: React 19, Vite, Tailwind CSS v4 (CSS-first `@theme`), **shadcn/ui**
  vendored under `@components/ui` (`dialog`, `list`, `sidebar`, `dropdown-menu`, `tooltip`, `button`,
  `input`, `label` already present), **lucide-react**, **TanStack Query**, **react-hook-form + zod**
  (`@hookform/resolvers`), **react-i18next** (en/vi), `class-variance-authority`/`clsx`/
  `tailwind-merge`, **MSW** + Vitest/RTL + Playwright. *New*: a small custom **`FolderTree`** (WAI-ARIA
  tree; no shadcn tree primitive — built in-repo per §I, reason recorded).

**Storage**: **PostgreSQL** (dev compose + Flyway already wired) — a new `catalog` schema with a
`folders` table (and a minimal `files` table for the by-name listing). Soft-delete columns
(`is_deleted`, `deleted_at`) per Sprint 1 FR-004. No browser storage of server data (front-end §III:
server data lives only in TanStack Query; the only persisted UI preference remains the theme).

**Testing**: Back-end **xUnit + FluentAssertions + NSubstitute** (unit) and **WebApplicationFactory +
Testcontainers PostgreSQL** (integration/contract), per `backend-test-constitution`; front-end
**Vitest + React Testing Library + MSW** (jsdom) and **Playwright** E2E with **@axe-core/playwright**.
Test-first (red → green → refactor, Principle VIII): every handler/endpoint/hook/component test is
written and seen failing before its implementation.

**Target Platform**: Modern evergreen desktop browsers (the Web editing client) talking to the
.NET API; desktop-first (≥1024px primary, usable to ~768px).

**Project Type**: Web application — multi-module monorepo. This sprint touches **back-end** (`src/`),
**front-end** (`apps/web`), **infrastructure** (`infrastructure/postgres/migration`), the **API
contract** (`docs/api/`), and **back-end tests** (`tests/`).

**Performance Goals**: Browsing/opening a folder of up to ~100 items and expanding a tree node return
within **~2 s** under normal staging conditions at the small tier (SC-008); create/rename/delete
reflect in the tree promptly; lazy expansion keeps the initial tree load light.

**Constraints**: Durable persistence — `create → rename → delete` survives reload and a later session
(FR-008/SC-001). Case-insensitive, NFC-normalized name uniqueness within a parent and depth ≤ 10 are
enforced by the Domain/Application (already built) and **surfaced**, not re-implemented, in the UI
(FR-006/FR-007). Permissions surfaced from the service; owner always allowed (FR-009). Uniform
light/dark theming with zero stale-theme elements (FR-012); WCAG 2.1 AA + full keyboard tree (FR-014);
Vietnamese text intact end to end (FR-013); **semantic tokens only**, reuse shadcn, no one-off styling
(front-end §I/§VIII/§XV); back-end **no business logic in endpoints/persistence** (DDD). Folder
**move/reparenting is out of scope** (FR-003a).

**Scale/Scope**: Small tier — ≤ ~100 children per folder, nesting depth ≤ 10, ~10k items total, a
single authorized user (Sprint 0 credential). ~6 endpoints, 2 new use cases, 1 Dapper repo + UoW, 1
migration, ~1 front-end feature module (~5 hooks + tree/dialogs/contents) + E2E.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | `create → rename → delete → reload` is demoable end-to-end (UI → API → PostgreSQL) on staging; ships back-end unit+integration tests, front-end RTL+E2E, and a manual UI checklist (quickstart). The plan **completes the vertical slice** specifically so the increment is end-to-end testable, not UI-against-a-mock. | PASS |
| II | Verified Against Standard Sample Media | No audio this sprint (files are catalog records shown by name only) → no PCM/BWF/MPEG1L2 fixtures; **Vietnamese Unicode** folder names **are** exercised end to end (FR-013). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | All Catalog endpoints gated behind a **`Catalog`** feature flag; front-end nav/route gated via existing `GET /features`. Sprint 0/2 flows (sign-in, sample, theme) and their tests stay green (regression). Not-yet-built file operations stay hidden (FR-017). | PASS |
| IV | Non-Destructive Editing | No audio editing; folder **delete is soft-delete** (recoverable), consistent with non-destructive intent (FR-005). | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | ~2 s browse/expand at small tier is an acceptance criterion (SC-008); lazy tree load keeps it bounded. | PASS |
| VI | Repository Architecture & API-First | Back-end in `src/`, front-end in `apps/web`, migration under `infrastructure/postgres/migration/`, tests in `tests/`. The Catalog API is **merged into `docs/api/audiomam-api.openapi.yaml`** (rename + list-roots added) in the same change set as the endpoints — the contract is the source of truth both ends build against. | PASS |
| VII | Living Documentation & Constitution Upkeep | Updates `docs/api/` (contract merge), `docs/architecture/overview.md` (Catalog vertical slice + persistence), adds a folder-tree front-end note; doc-sync + manual UI checklist in DoD. Records the S1-left-the-slice-at-application-layer reconciliation (below). | PASS |
| VIII | Test-First Development | Tasks ordered test-first across both stacks: handler/endpoint/repository tests precede back-end code; RTL/hook/axe tests precede front-end components; the E2E journey is written against the contract before wiring. | PASS |

**Back-end constitution (`constitution-csharp-backend.md`)**: DDD onion preserved — new persistence
(`FolderRepository`, `UnitOfWork`) lives in **Infrastructure** implementing Domain **ports**; the two
new use cases live in **Application**; endpoints in **Api** stay thin (translate HTTP ↔ commands/
queries, map domain exceptions to RFC 7807 `Problem` with stable `code`s) with **no business logic**.
`Folder.Rename` (Domain) already exists; uniqueness-on-rename is enforced in the `RenameFolderHandler`
via the repository (mirrors `CreateFolderHandler`). Dapper adapter matches the port's documented
intent; persistence ignorance preserved (Domain references no Npgsql). Migrations are versioned under
`infrastructure/postgres/migration/` (Principle VI). Tests follow `backend-test-constitution`
(xUnit/FluentAssertions/NSubstitute + Testcontainers).

**Front-end constitution (`constitution-frontend.md`)**: **§I** — reuse shadcn primitives (`dialog`,
`list`, `sidebar`, `dropdown-menu`, `tooltip`, `button`, `input`); build a custom **`FolderTree`**
only because no shadcn/Radix tree primitive exists (reason recorded), still meeting a11y/types/tokens/
tests. Organize under `apps/web/src/features/catalog/`; use path aliases (`@features`, `@lib`,
`@components`, `@i18n`). **§II** — strict TS, no `any`; derive types from the OpenAPI contract; props/
hook returns explicitly typed. **§III** — server data **only** in TanStack Query (`useQuery`/
`useMutation` + invalidate; hierarchical key factory `catalogKeys`); selection/expanded-node UI state
is local/`useState` (no server data in any store). **§VI** — semantic HTML + WAI-ARIA tree (roving
tabindex, `aria-expanded`, arrow-key nav), visible focus, AA contrast (axe-gated), `prefers-reduced-
motion`. **§VII** — all labels/messages via react-i18next (`catalog.*`), Vietnamese intact, no
hardcoded strings. **§VIII** — Tailwind v4 semantic tokens only, `cva` variants, no inline styles for
token-expressible values. **§IX** — RTL user-centric tests, MSW at the boundary, cover loading/empty/
error/success; Playwright for the journey. **§XIV** — create/rename use **RHF + Zod**; field errors via
`aria-invalid`/`aria-describedby`; server error **codes** → localized messages. **§XV** — minimal/flat:
the tree is content-first, low-chrome, one primary action per dialog, progressive disclosure (lazy
expand). **No violations.**

**Result**: No constitution violations. The cross-layer scope is **required by Principle I** (an
end-to-end increment), not added complexity — see Complexity Tracking note.

> **Drift / scope reconciliations (recorded per Principle VII — not violations):**
>
> 1. The roadmap (`plan.md`) frames Sprint 3 as a UI sprint ("Folder tree UI … using shared
>    components") that "depends on S1, S2," implying S1 had delivered the folder **service**. In fact
>    S1 (002) stopped at the **Domain + Application** layers (handlers + port + aggregate, unit-tested)
>    with **no persistence/API/contract**. Sprint 3 therefore **completes the Catalog vertical slice**
>    (persistence + endpoints + 2 use cases + contract merge) **in addition to** the Web tree — exactly
>    the "add to the contract and service what the UI needs" the spec authorized (FR-016, and the
>    rename/contract-first assumptions). No behavior of S1's domain changes; it is extended outward.
> 2. The Sprint 1 contract (`specs/002/contracts/catalog-api.openapi.yaml`) and the `IFolderRepository`
>    port have **no rename and no list-roots** capability, yet the spec's independent test requires
>    rename and the tree must list root folders. This plan **adds** `PATCH /folders/{id}` (rename) and
>    `GET /folders` (current user's root folders), with matching port methods `UpdateAsync` and
>    `GetRootsAsync`, and merges them into `docs/api/`. The `Folder` aggregate's existing `Rename`
>    method is reused (no domain change).
> 3. The Sprint 1 contract modeled `isPersonal` as a per-folder flag and a nullable `parentId` for
>    roots — which **already matches** the clarified "free top-level nodes, per-folder shared/personal"
>    model (no fixed anchors). No contract reshaping needed for that decision; the UI simply lets the
>    user create root folders (parentId = null) and surfaces `isPersonal` per folder.

## Project Structure

### Documentation (this feature)

```text
specs/004-folder-tree-web/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (slice completion, Dapper/Flyway, lazy tree, ARIA tree, rename/roots)
├── data-model.md        # Phase 1 — persistence tables, DTOs, port additions, front-end view/query models
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (create→rename→delete→reload)
├── contracts/
│   ├── catalog-folders.openapi.yaml   # the folder HTTP contract (merged into docs/api/; adds rename + list-roots)
│   └── folder-tree-ui.md              # the front-end UI contract (tree behavior, states, a11y, error-code map)
├── checklists/
│   └── requirements.md  # spec quality checklist (already created/validated)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new in Sprint 3.

```text
docs/
├── api/
│   └── audiomam-api.openapi.yaml      # UPDATED — merge Catalog folder endpoints + ADD rename, list-roots
└── architecture/
    └── overview.md                    # UPDATED — Catalog vertical slice (persistence + endpoints + Web tree)

infrastructure/
└── postgres/
    └── migration/
        └── V2__catalog_folders.sql    # NEW — catalog schema: folders (+ minimal files) with soft-delete

src/                                   # back-end (DDD onion)
├── AudioMam.Domain/Catalog/
│   └── Ports/IFolderRepository.cs     # UPDATED — + UpdateAsync (rename), + GetRootsAsync(owner) for the tree
├── AudioMam.Application/Catalog/
│   ├── RenameFolder/RenameFolder.cs   # NEW — RenameFolderCommand + Handler (uniqueness on rename, FR-006)
│   ├── ListRootFolders/ListRootFolders.cs  # NEW — ListRootFoldersQuery + Handler (current user's roots)
│   ├── CatalogDtos.cs                 # (reuse FolderDto/FolderContentsDto/FileDto)
│   └── CatalogErrors.cs               # (reuse; ensure rename duplicate/not-found map to stable codes)
├── AudioMam.Infrastructure/
│   ├── Persistence/
│   │   ├── CatalogConnectionFactory.cs # NEW — Npgsql connection (config-driven)
│   │   ├── FolderRepository.cs         # NEW — Dapper adapter implementing IFolderRepository (+ new methods)
│   │   └── UnitOfWork.cs               # NEW — IUnitOfWork (transaction/SaveChanges) for the Application handlers
│   └── DependencyInjection.cs          # NEW/UPDATED — register Catalog persistence + UoW
└── AudioMam.Api/
    ├── Endpoints/CatalogEndpoints.cs   # NEW — MapCatalogEndpoints: POST/GET/DELETE/PATCH /folders, GET roots, GET contents
    ├── Endpoints/ApiProblems.cs        # UPDATED — map Catalog domain exceptions → RFC 7807 (stable codes, 400/403/404/409)
    └── Program.cs                      # UPDATED — register Catalog services + MapCatalogEndpoints behind the `Catalog` flag

apps/web/
├── src/
│   ├── lib/
│   │   ├── apiClient.ts                # + folder calls (createFolder, listRoots, browseFolder, renameFolder, deleteFolder) + types
│   │   └── errors.ts                   # + catalog.* error-code → i18n key mappings
│   ├── features/
│   │   └── catalog/                    # NEW feature module
│   │       ├── api.ts                  # catalogKeys factory + useFolderRoots/useFolderContents/useCreate/useRename/useDelete
│   │       ├── FolderTreePanel.tsx     # container: roots + side-nav placement + actions
│   │       ├── FolderTree.tsx          # custom WAI-ARIA tree (role=tree/treeitem, roving tabindex)
│   │       ├── FolderTreeItem.tsx      # one node: expand/collapse, select, per-node actions menu
│   │       ├── FolderContents.tsx      # opened-folder contents: subfolders + by-name file list (shadcn list)
│   │       ├── CreateFolderDialog.tsx  # shadcn dialog + RHF + Zod (name rules, depth surface)
│   │       ├── RenameFolderDialog.tsx  # shadcn dialog + RHF + Zod (same rules)
│   │       ├── DeleteFolderConfirm.tsx # confirmation (warns folder + contents removed/recoverable)
│   │       └── catalogSchemas.ts       # Zod schemas + inferred types (single source, §II)
│   ├── app/
│   │   └── AppShell.tsx                # UPDATED — host FolderTreePanel in the side nav; content shows FolderContents
│   └── i18n/locales/
│       ├── en.json                     # + catalog.* labels, validation, error messages
│       └── vi.json                     # + catalog.* (Vietnamese)
├── tests/                             # Vitest + RTL (co-located FE tests)
│   ├── catalog/                        # api hooks, FolderTree (a11y/keyboard), dialogs (RHF/Zod), contents (states)
│   └── a11y/                           # axe audit of the folder-tree UI across both themes
└── e2e/
    └── folder-tree.spec.ts            # Playwright: create → rename → delete → reload + @axe-core/playwright both themes

tests/                                 # back-end test projects
├── AudioMam.Application.Tests/Catalog/ # NEW — RenameFolderHandler, ListRootFoldersHandler unit tests
└── AudioMam.Api.Tests/Catalog/         # NEW — endpoint + Dapper repo integration (WebApplicationFactory + Testcontainers PG)
```

**Structure Decision**: Extend the constitution-mandated five-bucket layout. The back-end stays in
`src/` on the DDD onion (Domain ports ← Application use cases ← Infrastructure Dapper adapter ← Api
endpoints), the migration under `infrastructure/postgres/migration/`, the contract in `docs/api/`,
back-end tests in `tests/`, and all front-end work under `apps/web` organized by **feature**
(`features/catalog`) reusing the Sprint 2 `AppShell` and `components/ui`. The only new bespoke UI is
the accessible `FolderTree` (no primitive exists); everything else composes shadcn primitives.

## Complexity Tracking

> No constitution **violations**. One scope note recorded for transparency:

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| Sprint 3 spans back-end persistence + API + front-end (not UI-only) | Principle I requires the increment to run end-to-end on staging; Sprint 1 left the Catalog at the Application layer (no persistence/API/contract), so a UI-only sprint could not be demoed or tested end-to-end | A UI built against a mock/in-memory stub was rejected: it fails durable `reload`/later-session persistence (FR-008/SC-001), violates Principle I (end-to-end), and would need the same back-end work next sprint anyway. The spec (FR-016) explicitly authorized completing the service. |
| Dapper + Npgsql + Flyway persistence | `IFolderRepository` is documented as a "Dapper adapter"; dev Postgres + Flyway compose already added (`8a18643`); durable persistence is required | EF Core rejected (port + backend standard favor Dapper persistence-ignorance; no ORM mandated); in-memory repo rejected (no durability across sessions/restart) |
| Custom `FolderTree` component | No shadcn/Radix **tree** primitive exists; an accessible WAI-ARIA tree is required (FR-014) | Reusing `list`/`sidebar` alone can't express tree semantics (roles, `aria-expanded`, roving tabindex, arrow-key nav); a third-party tree lib adds bundle/maintenance/license risk vs. a small owned component (front-end §I records the reason) |
</content>
