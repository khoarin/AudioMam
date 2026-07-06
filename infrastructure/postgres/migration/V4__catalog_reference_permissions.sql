-- Sprint 8 — Data model completion (feature 014): reference data, permissions, file-name
-- uniqueness, and the tightened folder depth (FR-003/FR-007..FR-013/FR-017).
--
-- Deterministic seed UUIDs (fixed literals; tests and the API identity rely on them):
--   admin user        538b68c4-3dfb-33a0-bb32-b159b162f17e  (= InMemoryUserRepository's
--                     deterministic id for username 'admin': SHA-256("audiomam:user:admin")[0..16])
--   Default group     11111111-1111-1111-1111-111111111111
--   Uncategorized     22222222-2222-2222-2222-222222222222  (system category node)
--   Status New        33333333-3333-3333-3333-333333333301  (initial)
--   Status Ready      33333333-3333-3333-3333-333333333302
--   Status OnAir      33333333-3333-3333-3333-333333333303
--   Status Archived   33333333-3333-3333-3333-333333333304

CREATE SCHEMA IF NOT EXISTS identity;

-- Users: minimal identity table so ownership/membership references resolve (research §3).
-- Full multi-user provisioning/SSO is a later sprint; auth stays configuration-based.
CREATE TABLE identity.users (
    id               uuid PRIMARY KEY,
    username         text NOT NULL UNIQUE,
    primary_group_id uuid NOT NULL
);

CREATE TABLE identity.groups (
    id       uuid PRIMARY KEY,
    name     text NOT NULL,
    name_key text NOT NULL UNIQUE          -- lower(NFC(name)); case-insensitive uniqueness
);

CREATE TABLE identity.group_members (
    group_id uuid NOT NULL REFERENCES identity.groups (id),
    user_id  uuid NOT NULL REFERENCES identity.users (id),
    PRIMARY KEY (group_id, user_id)
);
CREATE INDEX ix_group_members_user ON identity.group_members (user_id);

ALTER TABLE identity.users
    ADD CONSTRAINT fk_users_primary_group FOREIGN KEY (primary_group_id) REFERENCES identity.groups (id);

-- Category taxonomy: hierarchical, distinct from storage folders; depth ≤ 10 (FR-008).
-- Sibling-name uniqueness mirrors the V2 folder technique (case-insensitive/NFC, live rows).
CREATE TABLE catalog.categories (
    id        uuid PRIMARY KEY,
    name      text NOT NULL,
    name_key  text NOT NULL,
    parent_id uuid NULL REFERENCES catalog.categories (id),
    depth     int  NOT NULL CHECK (depth BETWEEN 1 AND 10),
    is_system boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX ux_categories_parent_namekey
    ON catalog.categories (parent_id, name_key) WHERE parent_id IS NOT NULL;
CREATE UNIQUE INDEX ux_categories_root_namekey
    ON catalog.categories (name_key) WHERE parent_id IS NULL;
CREATE INDEX ix_categories_parent ON catalog.categories (parent_id);

-- Statuses: fixed, system-defined set (clarification 3); no user management this sprint.
CREATE TABLE catalog.statuses (
    id         uuid PRIMARY KEY,
    code       text NOT NULL UNIQUE,
    is_initial boolean NOT NULL DEFAULT false
);

-- Per-folder group grants (FR-011): explicit grants on a folder REPLACE inherited ones for the
-- subtree; evaluation walks folder→root to the first folder with any grants (research §4).
CREATE TABLE catalog.folder_access_grants (
    folder_id  uuid NOT NULL REFERENCES catalog.folders (id),
    group_id   uuid NOT NULL REFERENCES identity.groups (id),
    can_browse boolean NOT NULL DEFAULT false,
    can_read   boolean NOT NULL DEFAULT false,
    can_write  boolean NOT NULL DEFAULT false,
    can_delete boolean NOT NULL DEFAULT false,
    PRIMARY KEY (folder_id, group_id)
);
CREATE INDEX ix_folder_access_grants_group ON catalog.folder_access_grants (group_id);

-- Seeds (deterministic ids documented in the header).
INSERT INTO identity.groups (id, name, name_key) VALUES
    ('11111111-1111-1111-1111-111111111111', 'Default', 'default');

INSERT INTO identity.users (id, username, primary_group_id) VALUES
    ('538b68c4-3dfb-33a0-bb32-b159b162f17e', 'admin', '11111111-1111-1111-1111-111111111111');

INSERT INTO identity.group_members (group_id, user_id) VALUES
    ('11111111-1111-1111-1111-111111111111', '538b68c4-3dfb-33a0-bb32-b159b162f17e');

INSERT INTO catalog.categories (id, name, name_key, parent_id, depth, is_system) VALUES
    ('22222222-2222-2222-2222-222222222222', 'Uncategorized', 'uncategorized', NULL, 1, true);

INSERT INTO catalog.statuses (id, code, is_initial) VALUES
    ('33333333-3333-3333-3333-333333333301', 'New',      true),
    ('33333333-3333-3333-3333-333333333302', 'Ready',    false),
    ('33333333-3333-3333-3333-333333333303', 'OnAir',    false),
    ('33333333-3333-3333-3333-333333333304', 'Archived', false);

-- Complete the V2 files stub (research §2): file-name uniqueness within a folder among live
-- entries (FR-003) and real foreign keys for the metadata references (FR-010).
ALTER TABLE catalog.files ADD COLUMN name_key text;
UPDATE catalog.files SET name_key = lower(normalize(name, NFC));
ALTER TABLE catalog.files ALTER COLUMN name_key SET NOT NULL;

CREATE UNIQUE INDEX ux_files_folder_namekey
    ON catalog.files (folder_id, name_key) WHERE is_deleted = false;

ALTER TABLE catalog.files
    ADD CONSTRAINT fk_files_owner    FOREIGN KEY (owner_id)    REFERENCES identity.users (id),
    ADD CONSTRAINT fk_files_group    FOREIGN KEY (group_id)    REFERENCES identity.groups (id),
    ADD CONSTRAINT fk_files_category FOREIGN KEY (category_id) REFERENCES catalog.categories (id),
    ADD CONSTRAINT fk_files_status   FOREIGN KEY (status_id)   REFERENCES catalog.statuses (id);

-- Tighten the folder depth bound from 10 to 3 (FR-017). ADD CONSTRAINT validates existing rows,
-- so this fails loudly (instead of corrupting silently) if legacy data is deeper than 3 —
-- prune such rows before migrating.
ALTER TABLE catalog.folders DROP CONSTRAINT folders_depth_check;
ALTER TABLE catalog.folders ADD CONSTRAINT folders_depth_check CHECK (depth BETWEEN 1 AND 3);
