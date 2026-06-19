# Quickstart & Validation: Folder Tree on Web (Sprint 3)

A run/validation guide proving the feature works end-to-end (UI → API → PostgreSQL). Implementation
detail lives in `tasks.md` (Phase 2) and the code; this is the **how-to-verify** guide plus the
**manual UI checklist** required by the Definition of Done.

## Prerequisites

- .NET 10 SDK, Node.js + pnpm, Docker (for PostgreSQL + Testcontainers).
- Dev PostgreSQL + Flyway via the existing compose (added in `8a18643`); API listens on **:5080**.
- The `Catalog` feature flag enabled in the API configuration (e.g. `appsettings.Development.json`).

## Run it

```bash
# 1. Start PostgreSQL and apply migrations (folders + minimal files schema)
docker compose -f infrastructure/docker/docker-compose.yml up -d        # Postgres + Flyway

# 2. Back-end API (DDD onion; Catalog endpoints behind the Catalog flag)
dotnet run --project src/AudioMam.Api                                    # http://localhost:5080

# 3. Front-end Web client
pnpm --dir apps/web install
pnpm --dir apps/web dev                                                  # Vite dev server
```

Sign in with the Sprint 0 credential, then open the folder area in the app shell side nav.

## Automated verification

```bash
# Back-end: unit (handlers) + integration (endpoints + Dapper repo via Testcontainers PostgreSQL)
dotnet test tests/AudioMam.Application.Tests       # RenameFolderHandler, ListRootFoldersHandler
dotnet test tests/AudioMam.Api.Tests               # endpoint + repository contract + soft-delete cascade + durable round-trip

# Front-end: component/hook tests (MSW) + a11y (axe) + the E2E journey
pnpm --dir apps/web test                           # Vitest + RTL + MSW (loading/empty/error/success, keyboard tree)
pnpm --dir apps/web exec playwright test e2e/folder-tree.spec.ts   # create→rename→delete→reload + axe both themes
```

**Expected**: all green; the E2E asserts the tree is structurally identical after a page reload
(durable persistence, SC-001), and the axe audit reports zero violations in light and dark.

## Independent test (from the spec)

`create → rename → delete → reload`, entirely from the Web UI, with the tree correct after reload —
proven by `e2e/folder-tree.spec.ts` and reproducible by hand via the checklist below.

## Manual UI test checklist (Definition of Done)

> Plain-language steps a user runs in the real UI. Covers the acceptance scenarios + key edge cases.
> Run once in **light** and once in **dark** theme.

**Browse & open (US1)**

1. Sign in → the folder area shows your root folders as a tree (empty state with a clear
   "create folder" action if you have none). *Expected:* names render correctly, including any
   Vietnamese diacritics.
2. Expand a folder with children → children appear; collapse → they hide; the rest of the tree is
   unaffected.
3. Open (select) a folder → its subfolders and a **by-name** list of its files show; the selected
   node is visually marked active.
4. Reload the page → the same tree and the same opened folder structure are shown.

**Create (US2)**

5. Create a **root** folder with a valid name → it appears at the top level; reload → still there.
6. Select a folder → create a **child** folder → it appears nested under it.
7. Try to create a folder whose name duplicates a sibling (also try a case-only / diacritic-only
   variant) → rejected with a clear message; **no** folder created.
8. Try an **empty / whitespace-only** name → rejected with a clear validation message; no folder
   created.
9. Try to create a folder deeper than 10 levels → rejected with a clear depth-limit message.

**Rename & delete (US3)**

10. Rename a folder to a new valid name → the tree shows the new name; reload → persisted; contents
    and place unchanged.
11. Try renaming to a duplicate / empty name → rejected with a clear message; original name kept.
12. Delete a folder → a **confirmation** appears stating the folder and its contents will be removed
    (recoverable). Confirm → it disappears from the tree; reload → still gone. Cancel on another
    folder → nothing changes.

**Cross-cutting**

13. Toggle light/dark while the tree is visible → the **entire** folder UI switches uniformly; no
    element keeps the old theme.
14. Operate the tree with the **keyboard only** (arrows to navigate/expand/collapse, Enter to open,
    menu key for actions) → every node and action is reachable with a visible focus ring.
15. Disconnect the API / force a failure on an action → a clear localized error appears and the tree
    stays in its last-known-good state (no false "it worked" change on screen).

**Pass criteria**: every step matches *Expected*; no console errors; the axe audit (automated) is
clean in both themes.
