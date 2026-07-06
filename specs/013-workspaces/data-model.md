# Data Model: Workspaces

**Feature**: `013-workspaces` | **Date**: 2026-07-05 | **Source**: [spec.md](spec.md) Key Entities + [research.md](research.md) R2/R3

## Domain layer (`src/AudioMam.Domain/Shell/`)

### Workspace (aggregate root)

| Field | Type | Rules |
| ----- | ---- | ----- |
| `Id` | `WorkspaceId` (typed uuid) | Assigned at creation |
| `OwnerId` | `UserId` | Immutable; every operation is owner-scoped |
| `Name` | `WorkspaceName` (value object) | Trimmed, 1–60 chars, any Unicode (Vietnamese supported); per-owner unique, case-insensitive (`ComparisonKey = lower(trim(name))`) |
| `Snapshot` | `WorkspaceSnapshot` (opaque JSON document + size) | Well-formed JSON; ≤ 256 KB; server never interprets internals |
| `IsDefault` | `bool` | At most one per owner (enforced by repository/DB partial unique index) |
| `CreatedAt` / `UpdatedAt` | `DateTimeOffset` | Set by aggregate on create/mutate |

**Behavior** (rich model, backend §II): `Workspace.Create(owner, name, snapshot)`, `Reconstitute(...)`, `Rename(WorkspaceName)`, `ReplaceSnapshot(WorkspaceSnapshot)`, `MarkDefault()` / `ClearDefault()`. Invariants (non-empty name, snapshot size) enforced in the value objects' factories — the aggregate is always valid.

**Not modeled server-side**: the Built-in Default Workspace (client constant `"__builtin__"`, see research R4) and the theme (excluded per Clarifications).

### WorkspaceUiState (per-owner singleton, not an aggregate of Workspace)

| Field | Type | Rules |
| ----- | ---- | ----- |
| `OwnerId` | `UserId` | PK — one row per user, upserted |
| `ActiveWorkspaceId` | `WorkspaceId?` | NULL when unset or after referenced workspace deleted |
| `ActiveIsBuiltin` | `bool` | `true` = user explicitly chose the built-in default |
| `UpdatedAt` | `DateTimeOffset` | Last-write-wins across concurrent sessions |

Interpretation (FR-007 fallback chain, resolved client-side):

| `ActiveWorkspaceId` | `ActiveIsBuiltin` | Meaning at sign-in |
| ------------------- | ----------------- | ------------------ |
| uuid | false | Apply that workspace |
| NULL | true | Apply built-in default |
| NULL | false | Unset → designated default, else built-in default |

### Port (`Domain/Shell/Ports/IWorkspaceRepository.cs`)

`GetAsync(owner, id)`, `ListAsync(owner)`, `CountAsync(owner)`, `ExistsByNameAsync(owner, comparisonKey, excludeId?)`, `AddAsync`, `UpdateAsync`, `DeleteAsync`, `SetDefaultAsync(owner, id)` (clears previous marker atomically), `GetUiStateAsync(owner)`, `SetUiStateAsync(owner, state)`.

## Persistence (`infrastructure/postgres/migration/V3__workspaces.sql`)

```sql
CREATE SCHEMA IF NOT EXISTS shell;

CREATE TABLE shell.workspaces (
    id           uuid PRIMARY KEY,
    owner_id     uuid        NOT NULL,
    name         text        NOT NULL,
    snapshot     jsonb       NOT NULL,
    is_default   boolean     NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    CONSTRAINT workspaces_name_len CHECK (char_length(name) BETWEEN 1 AND 60)
);

CREATE UNIQUE INDEX workspaces_owner_name_uq ON shell.workspaces (owner_id, lower(name));
CREATE UNIQUE INDEX workspaces_owner_default_uq ON shell.workspaces (owner_id) WHERE is_default;
CREATE INDEX workspaces_owner_ix ON shell.workspaces (owner_id);

CREATE TABLE shell.workspace_ui_state (
    owner_id            uuid PRIMARY KEY,
    active_workspace_id uuid NULL REFERENCES shell.workspaces (id) ON DELETE SET NULL,
    active_is_builtin   boolean     NOT NULL DEFAULT false,
    updated_at          timestamptz NOT NULL
);
```

Notes: soft delete is **not** used (unlike `catalog.folders`) — deleting a workspace is final and cheap to recreate; `ON DELETE SET NULL` implements the cross-session deletion edge case; snapshot size cap enforced in the application layer (value object), not as a DB constraint.

## Snapshot envelope (client-owned, version 1)

```jsonc
{
  "version": 1,
  "layout": { /* SerializedDockview from dockview-react api.toJSON() */ },
  "toolbar": {
    "shown": ["transport.play", "…"],            // CommandId[] — order = toolbar order
    "iconOverrides": { "transport.play": "…" }   // Record<CommandId, IconId>
  }
}
```

Client apply pipeline (FR-010/FR-011, `snapshot.ts`): parse → check `version` → filter panels not in the current registry → clamp floating-group positions into viewport → `api.fromJSON` in try/catch → on any failure, fall back (designated default → built-in) + toast. Popout groups are normalized to floating groups at **capture** time, so an envelope never contains popouts.

## State transitions

```text
(no workspaces)
  └─ save-as ──────────────► Workspace{name, snapshot}, becomes active, ui-state → its id
Workspace (active, clean)
  ├─ layout/toolbar edit ──► active + dirty (session only; baseline in workspaceStore)
  ├─ delete ───────────────► fallback chain applied; ui-state updated to fallback
  └─ set-default ──────────► default marker moves (previous holder cleared)
Workspace (active, dirty)
  ├─ save (update-in-place)► snapshot replaced; clean (baseline reset)
  ├─ switch attempt ───────► guard: Save → save then switch / Discard → switch / Cancel → stay
  ├─ reload ───────────────► saved snapshot re-applied (dirty state lost, no prompt)
  └─ sign-out ─────────────► dirty state lost, no prompt; ui-state unchanged
```

## Front-end state ownership (frontend §III)

| State | Owner | Persistence |
| ----- | ----- | ----------- |
| Workspace list + snapshots | TanStack Query (`workspaceKeys.list()`, `workspaceKeys.detail(id)`, `workspaceKeys.uiState()`) | Server |
| Active id + baseline snapshot + guard dialog state | `workspaceStore` (Zustand, session-only) | None |
| Toolbar working state | `toolbarStore` (Zustand) | **None — `persist` removed (FR-014)**; restored from workspace snapshots |
| Panel visibility | Dock engine (source of truth); `panelLayoutStore.visibility` is a render-only mirror fed by `onDidAddPanel`/`onDidRemovePanel` (C1 inversion) | In-memory; captured inside the layout snapshot |
| Theme | `themeStore` | Unchanged (standalone preference; outside workspaces) |
| Live dock layout | Dockview engine | In-memory; captured/applied via `snapshot.ts` |
