-- Sprint 13 (feature 021): full-text search projection — diacritic-insensitive, case-insensitive
-- SUBSTRING matching over a file entry's descriptive metadata (name/title/description/author/editor/
-- source/keywords, features 014/018). No new tables: normalized, query-optimized columns ride the
-- existing catalog rows and are kept current inside each write by STORED generated columns, so
-- search is current on commit and never blocks the writer (FR-011, research §3/§5). The 3-character
-- minimum query (FR-013) aligns with trigram indexing (a trigram is 3 chars).

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent() is only STABLE, so it cannot appear in an index or generated-column expression.
-- Wrapping it with an explicit dictionary and the PG14+ `RETURN` form (name-resolved at creation)
-- makes it IMMUTABLE — the standard pattern. It folds Latin + Vietnamese diacritics (tone marks and
-- ă/â/đ/ê/ô/ơ/ư) and lower-cases, giving diacritic- AND case-insensitive matching (FR-007). If a
-- Vietnamese glyph ever folds wrong, extend the dictionary here (the US2 spike, quickstart §spike).
CREATE FUNCTION catalog.f_unaccent(text)
    RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    RETURN lower(public.unaccent('public.unaccent'::regdictionary, $1));

-- Normalized copies of the searched descriptive fields. STORED ⇒ recomputed in the writing
-- transaction whenever the source column changes (create/import/edit/rename/…), so the index is
-- always consistent with the catalog with no trigger and no async pipeline (research §5).
ALTER TABLE catalog.files
    ADD COLUMN search_name        text GENERATED ALWAYS AS (catalog.f_unaccent(name)) STORED,
    ADD COLUMN search_title       text GENERATED ALWAYS AS (catalog.f_unaccent(coalesce(title, ''))) STORED,
    ADD COLUMN search_description  text GENERATED ALWAYS AS (catalog.f_unaccent(coalesce(description, ''))) STORED,
    ADD COLUMN search_author       text GENERATED ALWAYS AS (catalog.f_unaccent(coalesce(author, ''))) STORED,
    ADD COLUMN search_editor       text GENERATED ALWAYS AS (catalog.f_unaccent(coalesce(editor, ''))) STORED,
    ADD COLUMN search_source       text GENERATED ALWAYS AS (catalog.f_unaccent(coalesce(source, ''))) STORED;

-- Keywords live in a child table (feature 018), so they carry their own normalized column.
ALTER TABLE catalog.file_keywords
    ADD COLUMN search_keyword text GENERATED ALWAYS AS (catalog.f_unaccent(keyword)) STORED;

-- GIN trigram indexes make substring matching (ILIKE '%term%') index-accelerated at the ~10k tier.
CREATE INDEX ix_files_search_name        ON catalog.files USING gin (search_name gin_trgm_ops);
CREATE INDEX ix_files_search_title       ON catalog.files USING gin (search_title gin_trgm_ops);
CREATE INDEX ix_files_search_description ON catalog.files USING gin (search_description gin_trgm_ops);
CREATE INDEX ix_files_search_author      ON catalog.files USING gin (search_author gin_trgm_ops);
CREATE INDEX ix_files_search_editor      ON catalog.files USING gin (search_editor gin_trgm_ops);
CREATE INDEX ix_files_search_source      ON catalog.files USING gin (search_source gin_trgm_ops);
CREATE INDEX ix_file_keywords_search     ON catalog.file_keywords USING gin (search_keyword gin_trgm_ops);
