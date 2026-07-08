# Quickstart — File Browser, Import, Preview & Format Reading (Sprint 9)

Validation guide proving the feature end-to-end. Contracts: [contracts/media-api.openapi.yaml](contracts/media-api.openapi.yaml) · Model: [data-model.md](data-model.md) · Decisions: [research.md](research.md)

## Prerequisites

- Docker (PostgreSQL + Flyway, as in Sprints 2–8) and pnpm for `apps/web`.
- Migrations through `V5__file_media.sql` applied; `Media:StorageRoot` configured (dev default under the compose volume).
- Feature flags `Catalog` **and** `Media` enabled.
- Standard samples at `tests/AudioMam.Tests/TestData/samples/`: `sample-pcm.wav`, `sample-bwf.wav` (Vietnamese bext Description), `sample-mp2.mp2`, plus corrupt/truncated variants.

```powershell
# backend + db (from repo root)
docker compose up -d postgres flyway
dotnet run --project src/AudioMam.Api

# web client
pnpm --dir apps/web dev

# automated suites (all must be green)
dotnet test
pnpm --dir apps/web test
```

## Scenario 1 — Browse in three modes (US1, SC-003)

1. Sign in; select a folder holding ≥3 entries (seed via Sprint 8 `POST /folders/{id}/files` if empty, mixed Vietnamese names, e.g. `Âm thanh`, `bản tin`, `Ca nhạc`).
2. Browser panel lists entries **alphabetically (vi-aware): Âm thanh → bản tin → Ca nhạc**, with metadata columns in **detail** mode.
3. Switch to **mosaic** then **snippet** — same entries, same order, no loss; switch ≤1 s.
4. Sign out/in → last mode restored (persisted via workspaces UI-state).
5. Empty folder → clear empty state, no error. Soft-deleted entries never appear.

## Scenario 2 — Drag-drop import of the standard samples (US2, SC-001/SC-004/SC-005)

1. Drag all three samples from the OS file manager onto the Browser panel in one drop.
2. Per-file progress shows; each completes; entries appear **without manual refresh**, named after the source files.
3. Verify technical properties per entry (detail mode + `GET /files/{id}`): correct `format` (`pcm_wav` / `bwf` / `mpeg1_layer2`), sample rate 48000, channels 2, duration within ±0.1 s of source; BWF entry's **title = its Vietnamese bext Description**, intact diacritics.
4. Re-drop `sample-pcm.wav` → succeeds as `sample-pcm.wav (2)` (auto-uniquify, outcome shows applied name).
5. Negative drops — each rejected per file with a clear message, valid files unaffected, zero partial entries (re-browse + DB check):
   - a `.txt` renamed to `.wav` → `catalog.media.unsupported_format` (content-based detection)
   - truncated WAV variant → `catalog.media.corrupt_content`
   - file > 2 GiB (or dev-lowered limit) → `catalog.media.too_large`
   - 21 files in one drop → rejected up front (per-drop limit)
   - drop into a folder without write rights → denied, nothing stored
6. Kill the network mid-upload of a large file → no entry, no blob, staging cleaned; retry succeeds.
7. Reload the app → imported entries, properties, and playability persist (SC-008).

## Scenario 3 — Preview matches source (US3, SC-002)

1. Preview `sample-pcm.wav`: playback starts ≤2 s, position advances; pause/resume/stop behave.
2. Preview `sample-bwf.wav` (native WAV path) and `sample-mp2.mp2` (WASM decode path) — **listening check: audio matches the source files** (documented manual check, no artifacts), in Chrome, Edge, and Firefox.
3. Start preview on a second file while the first plays → first stops, second plays (single active preview).
4. Entry without media → preview affordance clearly unavailable.
5. User with browse-but-not-read rights → `GET /files/{id}/media` returns 404-shaped denial, no content leak.
6. `curl -H "Range: bytes=0-1048575" .../files/{id}/media` → `206` + `Content-Range`.

## Scenario 4 — Named empty file (US4, SC-006)

1. Browser toolbar → "New file" → name `Ghi âm sáng thứ hai` → created ≤30 s end-to-end.
2. Entry shows in all three modes visibly **empty** (no duration, empty indicator); preview unavailable.
3. Duplicate or invalid name → rejected (`catalog.file.duplicate_name` / `catalog.file.invalid_name`) — explicit names do **not** auto-uniquify.
4. Reload in a new session → entry persists, still marked empty.

## Cross-actor freshness (clarification)

While viewing a folder, import into it from a second session → entry appears only after the explicit refresh action or re-selecting the folder (no live push).

## Automated coverage map (test-first)

| Layer | Proves |
| --- | --- |
| Domain/Application unit | MediaInfo invariants, uniquify policy (incl. bound), ImportFile orchestration & compensation on move-failure |
| Infrastructure (samples + Testcontainers) | RIFF/BWF/MP2 parsers vs standard samples & corrupt variants; media store stage/commit/discard/sweep; `file_media` round-trip; vi collation ordering |
| API contract (`WebApplicationFactory`) | import happy path per format, full reject matrix + ProblemDetails codes, Range streaming (200/206/416), permission allow/deny, `Media` flag off ⇒ surface hidden |
| Front-end (Vitest) | three modes render same ordered data; mode persistence; upload queue per-file progress/outcomes; preview single-active state machine; empty-file dialog validation |
