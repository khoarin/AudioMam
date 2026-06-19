-- Sprint 3 — Catalog folder tree persistence (FR-001..FR-008).
-- Schema for the Folder aggregate (Sprint 1 Domain) + a minimal files table for the by-name
-- listing (FR-002). Soft-delete columns support recoverable deletion (FR-004). Flyway baselines
-- at V1 (baselineOnMigrate=true), so this V2 applies onto an otherwise-empty database.

CREATE SCHEMA IF NOT EXISTS catalog;

CREATE TABLE catalog.folders (
    id          uuid        PRIMARY KEY,
    name        text        NOT NULL,
    name_key    text        NOT NULL,                 -- lower(NFC(name)); uniqueness key (FR-006)
    parent_id   uuid        NULL REFERENCES catalog.folders (id),
    owner_id    uuid        NOT NULL,
    is_personal boolean     NOT NULL DEFAULT false,
    depth       int         NOT NULL CHECK (depth BETWEEN 1 AND 10),  -- FR-007
    is_deleted  boolean     NOT NULL DEFAULT false,
    deleted_at  timestamptz NULL
);

-- Sibling-name uniqueness, case-insensitive/NFC, ignoring soft-deleted rows (FR-006).
-- Child folders: scoped by parent. Root folders (parent_id IS NULL): scoped by owner, because
-- Postgres treats NULLs as distinct in a plain unique index.
CREATE UNIQUE INDEX ux_folders_parent_namekey
    ON catalog.folders (parent_id, name_key) WHERE is_deleted = false;
CREATE UNIQUE INDEX ux_folders_root_namekey
    ON catalog.folders (owner_id, name_key) WHERE parent_id IS NULL AND is_deleted = false;

CREATE INDEX ix_folders_parent
    ON catalog.folders (parent_id) WHERE is_deleted = false;
CREATE INDEX ix_folders_owner_root
    ON catalog.folders (owner_id) WHERE parent_id IS NULL AND is_deleted = false;

CREATE TABLE catalog.files (
    id          uuid        PRIMARY KEY,
    folder_id   uuid        NOT NULL REFERENCES catalog.folders (id),
    name        text        NOT NULL,
    title       text        NULL,
    owner_id    uuid        NOT NULL,
    group_id    uuid        NOT NULL,
    category_id uuid        NOT NULL,
    status_id   uuid        NOT NULL,
    is_deleted  boolean     NOT NULL DEFAULT false,
    deleted_at  timestamptz NULL
);

CREATE INDEX ix_files_folder
    ON catalog.files (folder_id) WHERE is_deleted = false;
