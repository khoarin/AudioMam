# Quickstart: Validating Workspaces

**Feature**: `013-workspaces` — validation/run guide. Contracts: [contracts/workspaces.openapi.yaml](contracts/workspaces.openapi.yaml) · Data model: [data-model.md](data-model.md)

## Prerequisites

- .NET 10 SDK, Node 20+ with pnpm, Docker (for Testcontainers PostgreSQL and the local database)
- Database migrated through `V3__workspaces.sql` (Flyway picks it up from `infrastructure/postgres/migration/`)
- Feature flag on: `"FeatureManagement": { "Workspaces": true }` in `src/AudioMam.Api/appsettings.json` (or environment override)
- Sign in with the Sprint 0 credential (`Auth:Username` / `Auth:Password`)

## Run

```bash
# API
dotnet run --project src/AudioMam.Api

# Web
cd apps/web && pnpm dev
```

## Automated test commands

```bash
# Back end — domain, handlers, endpoint contract tests (Testcontainers PostgreSQL)
dotnet test tests/AudioMam.Tests --filter FullyQualifiedName~Shell

# Front end — snapshot unit tests, selector/dialog RTL, MSW-backed hooks
cd apps/web && pnpm test -- tests/shell/workspaces

# End-to-end (real geometry restore)
cd apps/web && pnpm exec playwright test e2e/workspaces.spec.ts
```

Expected: all green; back-end suite covers name uniqueness (incl. Vietnamese names), 50-workspace cap, snapshot size cap, single-default invariant, and `ON DELETE SET NULL` ui-state degradation.

## Manual scenarios (sample input → expected result)

1. **Roadmap demo test (US1 / SC-001)** — Sign in → drag panels into a distinct arrangement, float one panel, hide another, customize the toolbar → workspace selector → *Save as…* → name it `Mix` → rearrange everything → *Save as…* `Edit` → switch back to `Mix`.
   **Expected**: the `Mix` arrangement returns exactly — placement, sizes, tabs + active tab, floating position/size, hidden panel still hidden, toolbar configuration — in under 2 s, no page reload. Theme does **not** change.
2. **Unsaved-changes guard (US1 / FR-005)** — With `Mix` active, move any panel → switch to `Edit`.
   **Expected**: Save / Discard / Cancel dialog (keyboard-operable, focus-trapped). *Cancel* stays on the modified `Mix`; *Discard* opens `Edit` and re-selecting `Mix` shows its last-saved state; *Save* then switch persists the change. Switching with no modifications shows no dialog.
3. **Sign-in restores last active (US2 / SC-002)** — Make `Edit` active → sign out → sign in.
   **Expected**: shell opens with `Edit` applied and shown in the selector. Reload (F5) mid-session: active workspace's saved snapshot re-applies, unsaved tweaks are gone, no prompt.
4. **Cross-browser (US2 / SC-003)** — Sign in from a second browser.
   **Expected**: same workspace list; the last active workspace is applied there.
5. **Manage + fallback chain (US3)** — Rename `Mix` → `Broadcast` (Vietnamese name like `Phát sóng` must also work); set `Broadcast` default; delete the *active* workspace.
   **Expected**: rename keeps arrangement; default marker moves; deleting the active workspace applies `Broadcast` (designated default) — built-in default only when no default is designated. Built-in default offers no rename/delete, and saving while it's active forces *Save as…* (new name).
6. **Duplicate & invalid names (Edge Cases)** — Save as `broadcast` (case-only difference), then as an empty/61-char name.
   **Expected**: clear inline errors (`workspaces.duplicate_name`, `workspaces.invalid_name`); nothing saved.
7. **Toolbar supersession (FR-014)** — On the built-in default, hide a toolbar icon, reload without saving.
   **Expected**: icon is back (S6 per-browser persistence retired — recorded deviation); saving into a workspace and re-applying it restores the customization. Legacy `audiomam-toolbar` localStorage key is removed on startup.
8. **Stale snapshot degradation (FR-010 / SC-006)** — Via devtools/API, PUT a workspace whose snapshot references a non-existent panel id or is structurally broken → switch to it.
   **Expected**: valid parts apply (unknown panel dropped) or the fallback chain applies; a toast explains; the shell is never empty or broken.
9. **Flag off** — Set `Workspaces` flag false.
   **Expected**: `/api/workspaces*` return 404; the selector renders as the inert pre-013 placeholder; nothing else regresses.

## Contract smoke (optional, curl)

```bash
# after login (cookie in cookies.txt)
curl -b cookies.txt http://localhost:5000/api/workspaces                      # [] initially
curl -b cookies.txt -X POST -H 'Content-Type: application/json' \
  -d '{"name":"Mix","snapshot":{"version":1,"layout":{},"toolbar":{"shown":[],"iconOverrides":{}}}}' \
  http://localhost:5000/api/workspaces                                        # 201
curl -b cookies.txt http://localhost:5000/api/workspaces/ui-state            # pointer
```

## Done-check against Success Criteria

- SC-001/SC-004 → scenario 1 · SC-002 → scenario 3 · SC-003 → scenario 4 · SC-005 → time scenario 1 (< 1 min) · SC-006 → scenario 8.
- Documentation sync (constitution §VII): `docs/api/audiomam-api.openapi.yaml` updated with the contract delta; `docs/architecture/overview.md` gains the workspaces slice; manual UI checklist generated via `/speckit-checklist` before sign-off.
