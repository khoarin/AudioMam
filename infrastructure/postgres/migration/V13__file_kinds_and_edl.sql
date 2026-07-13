-- Sprint 22 (feature 032, US4): catalog file KINDS + virtual EDL files (data-model §4/§6).
-- A virtual EDL is a FIRST-CLASS catalog file (clarification Q3): kind = 'edl', no media row; its
-- content is the client-owned EDL envelope stored VERBATIM (the server never parses it), and its
-- client-supplied source references power the warn-then-confirm delete constraint (Q11).

ALTER TABLE catalog.files
    ADD COLUMN kind text NOT NULL DEFAULT 'audio'
        CONSTRAINT ck_files_kind CHECK (kind IN ('audio', 'edl'));

-- The envelope, verbatim (32 KB-capped at the domain boundary, like editor.edits.document).
CREATE TABLE catalog.file_edl (
    file_id    uuid PRIMARY KEY REFERENCES catalog.files (id) ON DELETE CASCADE,
    document   jsonb       NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Client-supplied catalog sources the EDL references (segments with sourceKind ≠ 'asset') —
-- indexed by source so the trash constraint answers "who references this file?" in one probe.
CREATE TABLE catalog.file_edl_references (
    file_id        uuid NOT NULL REFERENCES catalog.files (id) ON DELETE CASCADE,
    source_file_id uuid NOT NULL,
    PRIMARY KEY (file_id, source_file_id)
);

CREATE INDEX ix_file_edl_refs_source ON catalog.file_edl_references (source_file_id);
