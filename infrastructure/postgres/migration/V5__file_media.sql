-- Sprint 9 (feature 015): media metadata for imported file entries + Vietnamese-aware ordering.
--
-- catalog.file_media is 1:0..1 with catalog.files — absence of a row means an "empty" entry
-- (named empty file / catalog-only record). The media BYTES live outside the database in the
-- filesystem media store (research §1); this table holds only the technical properties read at
-- import (FR-008). Soft-delete rides the file entry itself; blob retention follows it.
--
-- The ICU collation gives one authoritative, locale-correct browse order for Vietnamese names
-- (spec clarification: alphabetical, vi-aware, identical in all display modes).

CREATE COLLATION catalog.vietnamese (provider = icu, locale = 'vi');

CREATE TABLE catalog.file_media (
    file_id          uuid        PRIMARY KEY REFERENCES catalog.files (id) ON DELETE RESTRICT,
    format           text        NOT NULL CHECK (format IN ('pcm_wav', 'bwf', 'mpeg1_layer2')),
    duration_ms      bigint      NOT NULL CHECK (duration_ms > 0),
    sample_rate_hz   integer     NOT NULL CHECK (sample_rate_hz > 0),
    channels         smallint    NOT NULL CHECK (channels >= 1),
    bit_depth        smallint    NULL,     -- PCM/BWF only (NULL for mpeg1_layer2)
    bit_rate_kbps    integer     NULL,     -- MPEG-1 Layer II only (NULL for pcm_wav/bwf)
    size_bytes       bigint      NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2147483648),
    source_file_name text        NOT NULL CHECK (char_length(source_file_name) <= 255),
    imported_at      timestamptz NOT NULL DEFAULT now(),
    imported_by      uuid        NOT NULL REFERENCES identity.users (id),

    -- bit depth XOR bit rate, by format (mirrors the MediaInfo domain invariant)
    CONSTRAINT ck_file_media_format_fields CHECK (
        (format = 'mpeg1_layer2' AND bit_depth IS NULL AND bit_rate_kbps > 0)
        OR (format <> 'mpeg1_layer2' AND bit_depth > 0 AND bit_rate_kbps IS NULL)
    )
);

COMMENT ON TABLE catalog.file_media IS
    'Technical properties of a file entry''s imported audio (Sprint 9). One row per media-bearing entry; the original bytes live in the filesystem media store.';

-- Per-user browser display-mode preference (Sprint 9 US1, FR-003 of feature 015). Rides the
-- existing workspaces ui-state pointer (research §7); NULL means the default (detail).
ALTER TABLE shell.workspace_ui_state
    ADD COLUMN browser_display_mode text NULL
        CHECK (browser_display_mode IN ('detail', 'mosaic', 'snippet'));
