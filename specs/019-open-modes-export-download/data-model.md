# Data Model — Multi-mode Open, Watch-folder Export & MP3 Download (019)

Phase 1 output. Sprint 12 adds **no persistent schema** — it introduces transient artifacts
(MP3 rendition, export pair), one new append-only history **kind**, and reference-only concepts
(drop-folder, open mode). This document records the entities, their fields/rules, and the
transitions the use cases enforce. Contracts: [contracts/open-modes-export-download.openapi.yaml](contracts/open-modes-export-download.openapi.yaml).

## 1. Persistence changes

**None.** No migration this sprint.

- `catalog.file_history.kind` gains a new **value** `'exported'` — the column is `text NOT NULL`
  with no CHECK constraint (`V7__file_metadata_history.sql`), so no DDL is required.
- Media bytes stay in the existing `Media:StorageRoot` blob store; the export drop-folder is a
  separate configured filesystem path (`Export:DropFolder`), not a database table.

## 2. FileHistoryKind (extended)

The existing append-only `catalog.file_history` (018) is unchanged in shape. One enum value is
added.

| Kind (wire) | When written | JSONB `detail` |
|---|---|---|
| `exported` (new) | On a successful watch-folder export (US2) | `{ "exportedAs": "<unique base name>", "format": "bwf" }` |

Rules:

- Written by `ExportFileHandler` through `IFileHistoryRepository.AppendAsync` **inside the export
  transaction** — an export that fails to record its history fails as a whole (SC-002 pattern).
- **Download and open produce no history entry** (clarification): only `exported` is added this
  sprint.
- Append-only and immutable, exactly like every other kind; visible in the 018 History dialog to
  users with the read right.

## 3. Download artifact (transient, original bytes)

Not persisted; the stored blob streamed on demand.

| Field | Rule |
|---|---|
| Source | The file entry's stored blob (original PCM/BWF/MPEG-1 Layer II bytes), served **unaltered** — no transcode. Resolved via the root file for links. |
| Content type | `audio/wav` (PCM WAV, BWF) or `audio/mpeg` (MPEG-1 Layer II) — matches the stored format. |
| Delivery | Attachment (`Content-Disposition`); Range-capable (resumable). |
| Suggested filename | Derived from the file's title (fallback name), sanitized to be filesystem-safe, RFC 5987 `filename*=UTF-8''…` so Vietnamese survives; extension `.wav` (PCM/BWF) or `.mp2` (MPEG-1 Layer II). |
| Preconditions | Live entry + read right; entry has media (else `NoMedia`). Not audited. |

## 4. Export pair (transient, written to drop-folder)

Not persisted in the database; written as two files to `Export:DropFolder`.

| Field | Rule |
|---|---|
| Base name | Unique per export: `<sanitized-title-or-name>-<UTC yyyyMMddTHHmmssfffZ>`. Never reused; never overwrites (clarification). |
| Media file | `<base>.wav` — canonical broadcast format (BWF; PCM WAV fallback). Transcoded from the stored bytes. |
| XML sidecar | `<base>.xml` — Dalet-style metadata document (§6). Written **last** so a watcher never sees it before its media. |
| Atomicity | Both staged as `.part` in a temp subdir, then atomic-renamed (media, then XML). Any failure discards the temp subdir — no lone/truncated artifact (FR-005). |
| Preconditions | Live entry + read right; entry has media (else `NoMedia`); drop-folder configured + writable (else `ExportSinkUnavailable`). |
| Side effects | One `exported` history entry; **status unchanged**. |

## 5. ExportResult (response DTO)

Returned by `POST /files/{id}/export`.

| Field | Type | Meaning |
|---|---|---|
| `exportedAs` | string | The unique base name written to the drop-folder. |
| `format` | string | The canonical media format written (`bwf` \| `pcm_wav`). |

## 6. Dalet XML sidecar (documented shape)

Pure mapping from the entry + resolved reference **display values**. Well-formed UTF-8; all values
XML-escaped. **To be validated against the requirements document / downstream ingest spec at review.**

```xml
<DaletFile>
  <Name>…</Name>                 <!-- catalog unique name -->
  <Title>…</Title>
  <Description>…</Description>
  <Author>…</Author>
  <Editor>…</Editor>
  <Source>…</Source>
  <Category>…</Category>         <!-- category display name -->
  <Status>…</Status>            <!-- status code, e.g. OnAir -->
  <Language>…</Language>        <!-- language display name -->
  <AirDate>2026-07-09T06:00:00Z</AirDate>   <!-- ISO-8601 UTC; omitted if unset -->
  <Keywords>
    <Keyword>…</Keyword>
  </Keywords>
  <Technical>
    <Format>bwf</Format>
    <DurationMs>…</DurationMs>
    <SampleRateHz>…</SampleRateHz>
    <Channels>…</Channels>
    <BitDepth>…</BitDepth>       <!-- PCM/BWF only -->
    <BitRateKbps>…</BitRateKbps> <!-- source MPEG only; informational -->
  </Technical>
</DaletFile>
```

Rules: optional AM fields absent from the entry are emitted as empty or omitted (they are optional
per 018); Vietnamese text is preserved verbatim; `AirDate` is the stored UTC instant in ISO-8601.

## 7. Open mode (reference concept, not stored)

A front-end intent; no persistence, no file state.

| Mode | Routes to | Backend |
|---|---|---|
| `metadata` | Existing Info-panel AM form on the selected file | `GET /files/{id}` (existing) |
| `preview` | Existing player | `GET /files/{id}/media` (existing) |
| `production` | `ProductionPlaceholder` (labelled; editor arrives S15) | none |
| `on-air` | `OnAirPlaceholder` (labelled; playout later) | none |

Rules: status-neutral and non-exclusive (FR-009); preview/production/on-air require media (else
the surface states there is nothing to play / opens metadata only, per FR-010 for preview).

## 8. New errors (stable codes)

| Exception (Application) | Wire code | HTTP | Meaning |
|---|---|---|---|
| `ExportSinkUnavailableException` | `catalog.export.sink_unavailable` | 503 | Drop-folder unconfigured / unreachable / not writable. |
| `TranscodeFailedException` | `catalog.media.transcode_failed` | 422 | The stored content could not be transcoded (corrupt/unexpected). |
| (reused) `FileEntryNotFoundException` | `catalog.file.not_found` | 404 | No live entry (includes trashed). |
| (reused) `NoMediaException` | `catalog.media.no_media` | 409 | Entry has no media (empty file). |

## 9. Configuration (new)

| Key | Default | Purpose |
|---|---|---|
| `FeatureManagement:Delivery` | `true` | Gate S12 endpoints + Web surfaces. |
| `Export:DropFolder` | `./data/export` | Watch-folder drop path (operator setting). |
| `Export:CanonicalFormat` | `bwf` | Canonical export media format (fallback `pcm_wav`). |
| `Download:Mp3BitrateKbps` | `192` | MP3 download bitrate (documented default). |
