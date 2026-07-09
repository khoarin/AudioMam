-- Sprint 15 (feature 023) — Editor framework & EDL model: per-user, private saved edits (EDL
-- documents). Modelled on the Search profiles (V9) / Workspaces (V3) persistence: owner-scoped rows,
-- a name_key for case-insensitive per-user uniqueness (the upsert-on-name rule, FR-012), and a
-- versioned jsonb envelope kept size-capped in the application layer (~32 KB). The document is the
-- client-owned EDL envelope (tracks/segments in sample frames) — opaque to the server, which never
-- parses it to persist an edit (research §3). No FK to catalog: segments reference catalog.files ids
-- inside the envelope and are resolved (permission-scoped) at open time, so a deleted source is
-- simply flagged rather than cascading here (FR-015). No new catalog columns.

CREATE SCHEMA IF NOT EXISTS editor;

-- Named, per-user, private saved edits. name_key = lower(trim(NFC(name))); the unique index makes
-- re-saving an existing name an UPSERT (FR-012). document is a validated, size-capped EDL envelope.
CREATE TABLE editor.edits (
    id         uuid        PRIMARY KEY,
    owner_id   uuid        NOT NULL,
    name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    name_key   text        NOT NULL,                 -- lower(trim(NFC(name))); uniqueness key (FR-012)
    document   jsonb       NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Per-user, case-insensitive name uniqueness — the upsert key (FR-012).
CREATE UNIQUE INDEX ux_editor_edits_owner_namekey
    ON editor.edits (owner_id, name_key);

-- The saved-edits list, most-recently-updated first (FR-014).
CREATE INDEX ix_editor_edits_owner
    ON editor.edits (owner_id, updated_at DESC);
