-- Feature 029 (US2) — Editor export: append-only audit of watch-folder exports on a saved edit.
-- The subject of an editor export is the EDIT (a flattened mixdown), not its source files, so the
-- audit lives beside editor.edits (V10) rather than in catalog.file_history. Mirrors the catalog
-- file-history shape (kind + jsonb detail), owner-scoped reads via the parent edit. Only watch-folder
-- exports are recorded; downloads are not audited (FR-008). Cascade-deletes with the parent edit.

CREATE TABLE editor.edit_history (
    id         uuid        PRIMARY KEY,
    edit_id    uuid        NOT NULL REFERENCES editor.edits (id) ON DELETE CASCADE,
    kind       text        NOT NULL,                 -- 'exported'
    actor_id   uuid        NOT NULL,
    detail     jsonb       NOT NULL,                 -- { exportedAs, format, destination }
    created_at timestamptz NOT NULL
);

-- One edit's history, most-recent first.
CREATE INDEX ix_editor_edit_history_edit
    ON editor.edit_history (edit_id, created_at DESC);
