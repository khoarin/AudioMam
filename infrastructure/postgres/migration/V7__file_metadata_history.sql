-- Sprint 11 (feature 018): AM form metadata, file status & history.
-- Adds the language reference set, the protected-status flag, the descriptive AM columns,
-- the per-file keyword tags, and the append-only file history (data-model.md §8).

-- Language reference set (fixed seed, clarification: pick-list, not user-manageable)
CREATE TABLE catalog.languages (
    id   uuid PRIMARY KEY,
    code text NOT NULL UNIQUE,
    name text NOT NULL
);

INSERT INTO catalog.languages (id, code, name) VALUES
    ('44444444-4444-4444-4444-444444444401', 'vi', 'Tiếng Việt'),
    ('44444444-4444-4444-4444-444444444402', 'en', 'English');

-- Protected statuses: trashing is refused while a file carries one (018 FR-006, completes the
-- status-based deletion constraint deferred from feature 017). Data-driven like is_initial.
ALTER TABLE catalog.statuses ADD COLUMN is_protected boolean NOT NULL DEFAULT false;
UPDATE catalog.statuses SET is_protected = true WHERE code = 'OnAir';

-- New AM descriptive fields on files (018 FR-002); all optional. air_at is the exact air moment
-- (timestamptz, clarification: date + time; the client renders local time).
ALTER TABLE catalog.files
    ADD COLUMN description text,
    ADD COLUMN author      text,
    ADD COLUMN editor      text,
    ADD COLUMN source      text,
    ADD COLUMN language_id uuid REFERENCES catalog.languages (id),
    ADD COLUMN air_at      timestamptz;

-- Keyword tags: discrete per-file terms; the normalized keyword_key (same case-insensitive
-- NFC convention as files.name_key) makes duplicates impossible, including under concurrency.
CREATE TABLE catalog.file_keywords (
    file_id     uuid NOT NULL REFERENCES catalog.files (id) ON DELETE CASCADE,
    keyword     text NOT NULL,
    keyword_key text NOT NULL,
    PRIMARY KEY (file_id, keyword_key)
);

-- Append-only per-file history (018 FR-007..FR-010): one row per effective change, written in
-- the same transaction as the change itself (research §2). detail is kind-specific JSONB
-- (data-model.md §5). ON DELETE CASCADE fires only on hard purges (017 folder cascade);
-- soft-deleted (trashed) files keep their history.
CREATE TABLE catalog.file_history (
    id          uuid PRIMARY KEY,
    file_id     uuid NOT NULL REFERENCES catalog.files (id) ON DELETE CASCADE,
    kind        text NOT NULL,
    actor_id    uuid NOT NULL,
    occurred_at timestamptz NOT NULL,
    detail      jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX ix_file_history_file ON catalog.file_history (file_id, occurred_at DESC);
