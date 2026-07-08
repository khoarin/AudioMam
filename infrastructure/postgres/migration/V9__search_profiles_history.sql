-- Sprint 14 (feature 022) — Advanced search: per-user saved profiles, search history, and the
-- standing result-view preference, plus the indexes the new date/duration filters and column sorts
-- need. Modelled on the Workspaces persistence (V3, shell schema): owner-scoped rows, a name_key
-- for case-insensitive per-user uniqueness (profiles), and versioned jsonb envelopes kept size-capped
-- in the application layer. These three tables persist on PostgreSQL regardless of the search ENGINE
-- (the read may later be served by Elasticsearch) — they are deliberately outside the swap seam.
-- No new catalog columns: the filters/sorts read columns features 014/015/018 already provide
-- (file_media.imported_at, files.air_at, file_media.duration_ms); only btree indexes are added.

CREATE SCHEMA IF NOT EXISTS search;

-- Named, per-user, private saved searches. name_key = lower(trim(NFC(name))); the unique index makes
-- re-saving an existing name an UPSERT (feature 022 FR-013). definition is a validated, versioned
-- envelope (query + filters + sort + columns); size capped in the application layer (~8 KB).
CREATE TABLE search.profiles (
    id         uuid        PRIMARY KEY,
    owner_id   uuid        NOT NULL,
    name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    name_key   text        NOT NULL,                 -- lower(trim(NFC(name))); uniqueness key (FR-013)
    definition jsonb       NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Per-user, case-insensitive name uniqueness — the upsert key (FR-013).
CREATE UNIQUE INDEX ux_search_profiles_owner_namekey
    ON search.profiles (owner_id, name_key);

CREATE INDEX ix_search_profiles_owner
    ON search.profiles (owner_id, updated_at DESC);

-- Per-user history of committed searches. query_key is a stable normalised hash of the definition
-- used to coalesce an identical CONSECUTIVE search (FR-017). Bucketing (Today / Last 7 days /
-- Last 30 days) is computed at read time from executed_at; entries older than 30 days are pruned on
-- write, so the table stays tiny with no scheduler.
CREATE TABLE search.history (
    id          uuid        PRIMARY KEY,
    owner_id    uuid        NOT NULL,
    definition  jsonb       NOT NULL,
    query_key   text        NOT NULL,
    executed_at timestamptz NOT NULL
);

CREATE INDEX ix_search_history_owner_time
    ON search.history (owner_id, executed_at DESC);

CREATE INDEX ix_search_history_owner_key
    ON search.history (owner_id, query_key);

-- The user's standing result-view preference (visible columns + sort). One row per user; applying a
-- profile does NOT write here (a profile's layout is transient over this preference — FR-012/FR-014).
CREATE TABLE search.result_view_preference (
    owner_id   uuid        PRIMARY KEY,
    view       jsonb       NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Indexes for the new range filters and column sorts (feature 022 FR-006/FR-007/FR-011). The columns
-- already exist; term matching still rides the V8 trigram GIN indexes on the normalized search_*
-- columns (unchanged).
CREATE INDEX ix_files_air_at
    ON catalog.files (air_at) WHERE is_deleted = false;

CREATE INDEX ix_file_media_imported_at
    ON catalog.file_media (imported_at);

CREATE INDEX ix_file_media_duration_ms
    ON catalog.file_media (duration_ms);
