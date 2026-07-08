-- Sprint 10 (feature 017): file links — appearances of a root file in additional folders.
--
-- A link carries NO data of its own: every read resolves the root file at query time (the spec's
-- "link resolves root", FR-008), so this table is just (root file, containing folder) plus audit.
-- Rows are HARD-deleted (no soft-delete columns): a link either exists and resolves, or it does
-- not exist — no broken/half-visible state is representable (research D1). Trashing a linked root
-- is refused at the application layer (FR-010), and the folder soft-delete cascade removes the
-- link rows inside the deleted subtree in the same transaction (research D4).
--
-- Name reservation (a link "shows" its root's name in its folder) spans this table and
-- catalog.files.name_key and is enforced in the application layer inside each use case's
-- transaction (research D2); ux_files_folder_namekey continues to guard file↔file collisions.

CREATE TABLE catalog.file_links (
    id         uuid        PRIMARY KEY,
    file_id    uuid        NOT NULL REFERENCES catalog.files (id),
    folder_id  uuid        NOT NULL REFERENCES catalog.folders (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid        NOT NULL REFERENCES identity.users (id),

    -- one appearance of a given file per folder
    CONSTRAINT ux_file_links_file_folder UNIQUE (file_id, folder_id)
);

CREATE INDEX ix_file_links_folder ON catalog.file_links (folder_id);
CREATE INDEX ix_file_links_file   ON catalog.file_links (file_id);

COMMENT ON TABLE catalog.file_links IS
    'Appearance of a root file in an additional folder (Sprint 10). No own data — resolves the root; hard-deleted (explicit remove, auto-replace, or folder-cascade).';
