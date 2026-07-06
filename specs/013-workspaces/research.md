# Research: Workspaces — Save & Restore the Whole Layout

**Feature**: `013-workspaces` | **Date**: 2026-07-05

All Technical Context unknowns resolved. Each decision below: what was chosen, why, and what else was considered.

## R1. Layout snapshot mechanism — Dockview native serialization

- **Decision**: Capture the dock with `DockviewApi.toJSON()` (`SerializedDockview`) and restore with `api.fromJSON(...)`. This is Dockview's documented persistence API and serializes exactly what FR-001 needs: grid structure (groups, sizes, orientation), panels per group, active tabs, and floating groups with positions/sizes.
- **Rationale**: Feature 012 rebuilt the dock on documented Dockview behavior and explicitly deferred persistence to this feature; `toJSON`/`fromJSON` is the engine's intended round-trip, so "restores exactly" (SC-001) is the engine's guarantee, not ours. Hand-rolling a parallel layout model would re-create the bespoke layer 012 deleted.
- **Alternatives considered**: (a) Custom layout description re-built via `addPanel` calls — loses group sizes/active tabs, duplicates engine state; rejected. (b) `onDidLayoutChange` + continuous autosave — contradicts explicit-save semantics (Clarifications); rejected.

## R2. Snapshot envelope & popout normalization

- **Decision**: Versioned client-owned envelope stored as opaque `jsonb`:

  ```json
  { "version": 1,
    "layout": { /* SerializedDockview */ },
    "toolbar": { "shown": ["…"], "iconOverrides": { "…": "…" } } }
  ```

  At capture time, any popout groups in the serialized layout are normalized into floating groups (spec Clarification: popouts are captured as floating). At apply time the client: parses/validates the envelope, drops panels whose ids are not in the current panel registry, clamps floating-group positions into the viewport (FR-011), then calls `fromJSON`; any failure falls back along the chain with a toast (FR-010).
- **Rationale**: The server never interprets layout internals (persistence ignorance, backend §VIII); a `version` field gives FR-010 a forward-compatibility hook; normalizing popouts at capture keeps restore popup-blocker-free (SC-006).
- **Alternatives considered**: Server-side schema validation of the layout — couples the API to Dockview's format; rejected. Storing layout and toolbar in separate columns — no query ever needs them separately; single envelope keeps save/apply atomic.

## R3. Storage model — `shell` schema, two tables

- **Decision**: Flyway `V3__workspaces.sql` creating schema `shell`:
  - `shell.workspaces` — id (uuid PK), owner_id (uuid), name (text), snapshot (jsonb), is_default (boolean), created_at/updated_at (timestamptz). Unique index on `(owner_id, lower(name))` for case-insensitive per-user uniqueness (FR-003); partial unique index on `(owner_id) WHERE is_default` so at most one default per user.
  - `shell.workspace_ui_state` — owner_id (uuid PK), active_workspace_id (uuid NULL, FK → workspaces **ON DELETE SET NULL**), active_is_builtin (boolean, default false), updated_at.
- **Rationale**: Mirrors the `catalog` schema convention (feature 004). `ON DELETE SET NULL` makes "last-active deleted from another session" (Edge Cases) degrade automatically — the client then walks the fallback chain. `active_is_builtin` distinguishes "user explicitly chose the built-in default" from "nothing recorded" (both have NULL id, different FR-007 outcomes).
- **Alternatives considered**: `users.last_active_workspace_id` column — Sprint 0 has no mutable users table workflow and identity is a different bounded context; rejected. Storing the built-in default as a seeded row — would need rename/delete/overwrite guards everywhere; keeping it client-side makes FR-006 unviolable by construction; rejected.

## R4. Built-in default workspace — client-side constant

- **Decision**: The built-in default is not persisted. It is the 012 default-arrangement builder (`addPanel` routine) plus the shipped `DEFAULT_TOOLBAR`, addressed in the UI by the sentinel id `"__builtin__"` (never sent to the API except as `activeIsBuiltin: true` in ui-state).
- **Rationale**: FR-006's "cannot rename/delete/overwrite" holds by construction; reset-to-default from 012 is reused as "apply built-in default".
- **Alternatives considered**: Seeded DB row (rejected above); capturing the default as a snapshot at first run — drifts from shipped defaults across versions; rejected.

## R5. API shape — 7 endpoints under `/api/workspaces`

- **Decision**: Minimal-API group, cookie auth + `Workspaces` feature flag filter (Catalog pattern):
  - `GET /api/workspaces` — summaries (no snapshots) `{id, name, isDefault, updatedAt}[]`
  - `POST /api/workspaces` — create `{name, snapshot}` → 201 full DTO
  - `GET /api/workspaces/{id}` — full DTO incl. snapshot (fetched on switch/sign-in)
  - `PUT /api/workspaces/{id}` — update-in-place `{name?, snapshot?}` (rename and/or save)
  - `DELETE /api/workspaces/{id}` — delete (list order unaffected)
  - `PUT /api/workspaces/{id}/default` — designate default (idempotent; moves the marker)
  - `GET /api/workspaces/ui-state` / `PUT /api/workspaces/ui-state` — last-active pointer `{activeWorkspaceId: uuid|null, activeIsBuiltin: boolean}`
  - Problem codes: `workspaces.not_found`, `workspaces.duplicate_name`, `workspaces.invalid_name`, `workspaces.limit_reached`, `workspaces.snapshot_too_large`, `workspaces.builtin_immutable` (defensive).
- **Rationale**: List-without-snapshots keeps the selector cheap; full snapshot only travels on switch (SC-004 < 2 s = one GET + client `fromJSON`). PUT-based set-default and ui-state are idempotent — safe under the "last completed save wins" concurrency stance.
- **Alternatives considered**: PATCH with JSON-Patch — overkill; nested `/users/me/workspaces` — no multi-user routing exists yet; single "sync" endpoint — hides intent, hurts contract clarity.

## R6. Limits (pins the spec's "reasonable" bounds)

- **Decision**: Name: trimmed, 1–60 characters, any Unicode (Vietnamese verified in tests), uniqueness case-insensitive via `lower(name)`. Per-user cap: **50 workspaces** (`workspaces.limit_reached`). Snapshot size cap: **256 KB** (`workspaces.snapshot_too_large`).
- **Rationale**: Spec assumes "order of tens"; 50 is generous headroom. A serialized 8-panel dock layout is ~2–10 KB, so 256 KB is a safety bound against pathological payloads, not a constraint users can hit normally.
- **Alternatives considered**: No caps — unbounded jsonb growth on a per-user table; rejected as a hygiene matter.

## R7. Dirty detection & the Save / Discard / Cancel guard

- **Decision**: `snapshot.ts` exposes `captureSnapshot(api, toolbarState)` and `snapshotsEqual(a, b)` (stable stringify with sorted keys). The session `workspaceStore` holds `{activeId, baseline}`; dirty = `!snapshotsEqual(capture(), baseline)` computed on demand (switch attempt, selector open) — not continuously. Guard dialog (FR-005) intercepts switch when dirty; sign-out and reload intentionally bypass it (Clarifications).
- **Rationale**: On-demand comparison avoids subscribing to every layout event; Dockview's `toJSON` is cheap at this panel count. Baseline is replaced on save/apply, so "no unsaved changes → immediate switch" (US1 scenario 5) falls out naturally.
- **Alternatives considered**: `onDidLayoutChange` listener setting a dirty bit — fires during transient drag states and needs debouncing; more moving parts for the same answer. Rejected.

## R8. Toolbar supersession mechanics (FR-014)

- **Decision**: Remove the `persist` middleware from `toolbarStore` (it becomes session-only like `panelLayoutStore`); on app start, delete the legacy `audiomam-toolbar` localStorage key. Toolbar state is captured into / applied from workspace snapshots via the same `snapshot.ts` envelope. S6 tests asserting per-browser persistence are rewritten to assert the new model (recorded supersession, spec Clarifications).
- **Rationale**: One persistence model (explicit workspace saves) — the decision recorded in the spec; deleting the stale key prevents a dead preference lingering in browsers.
- **Alternatives considered**: Migrating the old per-browser toolbar into an auto-created workspace — spec explicitly says "not migrated"; rejected.

## R9. Sign-in / reload application flow

- **Decision**: On shell mount (post-auth), a `useActiveWorkspace` bootstrap: `GET ui-state` → if `activeWorkspaceId` → `GET /workspaces/{id}` → apply; else if `activeIsBuiltin` → apply built-in; else (unset) → find `isDefault` in list → apply it, else built-in (FR-007 chain). Switching calls `PUT ui-state` after a successful apply (FR-013, last write wins). While loading, the dock renders the built-in arrangement (no blank shell); a failed fetch keeps it with a toast (FR-012).
- **Rationale**: One deterministic chain shared by sign-in, reload, and deletion fallback (the spec's unified fallback chain); rendering the built-in first guarantees SC-006's "never broken or empty".
- **Alternatives considered**: Blocking splash until ui-state resolves — worse perceived performance for a sub-second fetch; rejected.

## R10. Testing strategy per constitution §VIII / frontend §IX

- **Decision**:
  - Back end (red first): `WorkspaceName`/`Workspace` domain tests → handler tests (NSubstitute ports) → `WorkspacesApiFactory` (Testcontainers PostgreSQL, applies V2+V3) endpoint contract tests incl. uniqueness (Vietnamese names), cap, default-marker movement, ui-state `SET NULL` on delete.
  - Front end: unit tests for `snapshot.ts` (capture/apply/equality/popout-normalization/unknown-panel filtering/viewport clamping — pure functions, jsdom-safe); RTL + MSW for selector, dialogs, bootstrap chain; Playwright e2e for the roadmap demo test (arrange → save "Mix" → switch "Edit" → back → exact restore) and reload-restores-active, since jsdom has no layout engine.
- **Rationale**: Matches the Catalog test pyramid exactly; geometry assertions live only in Playwright.
- **Alternatives considered**: Skipping e2e and asserting `fromJSON` calls in RTL — wouldn't verify actual restored geometry (SC-001); rejected as sole coverage.

## R11. Panel-visibility ownership — dock engine as single source of truth (analysis C1)

- **Decision**: Invert the 012 visibility flow. View-menu/AppBar toggles call the dock API directly (`addPanel` at default placement / `panel.api.close()`); `panelLayoutStore.visibility` becomes a **read-only mirror** updated from `api.onDidAddPanel`/`api.onDidRemovePanel` subscriptions; the diff-based `reconcileVisibility(previous, next)` path is removed (`resetNonce` rebuild stays).
- **Rationale**: `applySnapshot` uses `fromJSON`, which replaces the layout wholesale without touching the store. Under 012's store-driven model the View menu goes stale after every apply — worst case, a snapshot-closed panel shows a checkmark and cannot be re-shown on first click, breaking the "never permanently empty" recovery path (012 FR-009/FR-013) that spec SC-006 leans on. Dock-owned visibility keeps apply, native tab closes, and menu toggles consistent by construction, and matches frontend constitution §III ("layout owned by the engine"). It also fixes 012's pre-existing (milder) drift when panels are closed via the native tab close button.
- **Alternatives considered**: Writing derived visibility into the store after each apply behind a `syncing` guard — smaller diff but keeps two owners and a re-entrancy trap (the store write re-triggers reconciliation, which would `addPanel` duplicates); rejected in favor of one owner.
