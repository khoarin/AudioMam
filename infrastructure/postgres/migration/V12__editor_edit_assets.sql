-- Sprint 22 (feature 032, US2): editor-owned rendered assets — merge bounces (data-model §5/§6).
-- An edit asset is INTERNAL to the editor: owner-scoped, never a catalog file (no folder, no
-- metadata, no browse/search — clarification Q2). Bytes live in the media store keyed by the asset
-- id; this table carries the audio facts the editor needs to resolve and schedule the segment.
-- V12 precedes V13__file_kinds_and_edl because US2 (P1) ships before US4 (P2) and Flyway refuses
-- out-of-order versions (plan.md, analysis finding I1).

CREATE TABLE editor.edit_assets (
    id             uuid PRIMARY KEY,
    owner_id       uuid        NOT NULL,
    format         text        NOT NULL,
    duration_ms    bigint      NOT NULL CHECK (duration_ms >= 0),
    sample_rate_hz integer     NOT NULL CHECK (sample_rate_hz > 0),
    channels       integer     NOT NULL CHECK (channels > 0),
    bit_depth      integer     NULL,
    size_bytes     bigint      NOT NULL CHECK (size_bytes > 0),
    created_at     timestamptz NOT NULL
);

CREATE INDEX ix_edit_assets_owner ON editor.edit_assets (owner_id, created_at DESC);
