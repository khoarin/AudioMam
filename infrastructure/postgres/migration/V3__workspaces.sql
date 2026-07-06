-- Sprint 7 — Workspaces: named, per-user UI layout snapshots (specs/013-workspaces).
-- shell.workspaces stores the Workspace aggregate; the snapshot is a client-owned, versioned
-- envelope kept opaque to the server (jsonb; size capped at 256 KB in the application layer).
-- shell.workspace_ui_state is the per-user last-active pointer (FR-007/FR-013); the FK's
-- ON DELETE SET NULL degrades the pointer automatically when the workspace is deleted from any
-- session, so the client falls back along the chain (designated default → built-in default).
-- No soft delete: deleting a workspace is final and cheap to recreate (unlike catalog.folders).

CREATE SCHEMA IF NOT EXISTS shell;

CREATE TABLE shell.workspaces (
    id         uuid        PRIMARY KEY,
    owner_id   uuid        NOT NULL,
    name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    name_key   text        NOT NULL,                 -- lower(trim(NFC(name))); uniqueness key (FR-003)
    snapshot   jsonb       NOT NULL,
    is_default boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Per-user name uniqueness, case-insensitive (FR-003).
CREATE UNIQUE INDEX ux_workspaces_owner_namekey
    ON shell.workspaces (owner_id, name_key);

-- At most one default workspace per user (FR-007).
CREATE UNIQUE INDEX ux_workspaces_owner_default
    ON shell.workspaces (owner_id) WHERE is_default;

CREATE INDEX ix_workspaces_owner
    ON shell.workspaces (owner_id);

CREATE TABLE shell.workspace_ui_state (
    owner_id            uuid        PRIMARY KEY,
    active_workspace_id uuid        NULL REFERENCES shell.workspaces (id) ON DELETE SET NULL,
    active_is_builtin   boolean     NOT NULL DEFAULT false,
    updated_at          timestamptz NOT NULL
);
