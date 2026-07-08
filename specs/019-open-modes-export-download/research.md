# Research — Multi-mode Open, Watch-folder Export & MP3 Download (019)

Phase 0 output. Resolves the design/technology decisions for Sprint 12 on top of the delivered
014–018 catalog stack (files + reference data + permissions, media import/preview, inline tree
files, file operations, AM metadata/status/history). No NEEDS CLARIFICATION markers remained in
the Technical Context after four clarification sessions; the items below record the decisions the
plan depends on and the resolving spike for the S12 NFI (transcode + Dalet/watch-folder).

## 1. Transcode engine (export → BWF only)

- **Decision**: A Domain port `IAudioTranscoder` with a single Infrastructure adapter,
  `FfmpegAudioTranscoder`, that shells out to the **FFmpeg** CLI (with `libmp3lame`). Used **only
  by export**, targeting **BWF** (broadcast WAV, `-c:a pcm_s16le`, WAV container; PCM WAV fallback).
  The adapter also implements an **MP3** target (`-codec:a libmp3lame -b:a 192k`, channels
  preserved) — currently unused by any endpoint but retained and tested, so a future
  "download/export as MP3" option needs no rework. FFmpeg is installed into the API runtime image
  (`apt-get install -y ffmpeg` in `api.Dockerfile`). **Download does not transcode** (§2) — the
  clarification reversed the earlier MP3-on-download decision to serving the original bytes.
- **Rationale**: The platform's three stored formats (PCM WAV, BWF, MPEG-1 Layer II) are all
  read losslessly by FFmpeg, which encodes MP3 via `libmp3lame` and writes broadcast WAV — one
  free/OSS (constitution: free/OSS tooling) tool covers every source→target pair on Linux
  containers, the target platform. A subprocess keeps the encoder out of the managed process and
  behind a port, so Domain/Application stay tool-free and unit tests substitute a fake transcoder.
  **Spike result** (Principle II, "spike before ambiguity"): each standard sample
  (`tests/AudioMam.Tests/TestData/samples/` PCM/BWF/MPEG1L2) transcodes to a decodable 192 kbps
  MP3 and to a valid PCM/BWF WAV; asserted by `FfmpegTranscoderTests`.
- **Alternatives considered**: (a) **NAudio / `MediaFoundation` / ACM LAME** — Windows-only MP3
  paths; the runtime is Linux, so rejected. (b) **A managed pure-.NET MP3 encoder (NLayer/`NLame`
  P/Invoke)** — NLayer decodes only; `NLame` still needs the native LAME library, i.e. the same
  system-dependency footprint as FFmpeg without FFmpeg's format coverage for BWF/MP2 reading.
  (c) **Client-side (browser) transcode reusing the PoC decode** — rejected: export must run
  server-side (it writes to a server drop-folder), so centralizing both download and export in one
  server adapter avoids two encoders and makes export testable without a browser.

## 2. Download delivery (original bytes, no history, Range-capable)

- **Decision**: `GET /api/files/{id}/download` (behind the `Delivery` flag) resolves the live
  entry + read right exactly like `OpenMediaStream`, opens the stored blob, and returns
  `Results.Stream(blob, contentType, enableRangeProcessing: true)` — the **original bytes,
  unaltered** — with a `Content-Disposition: attachment; filename*=UTF-8''<encoded>` header derived
  from the file's title/name (extension `.wav` for PCM/BWF, `.mp2` for MPEG-1 Layer II; content
  type `audio/wav` / `audio/mpeg`, matching preview). **No** history entry (downloads are not
  audited). The suggested filename is RFC 5987 percent-encoded so Vietnamese survives and is
  filesystem-safe.
- **Rationale**: The clarification chose a lossless, byte-faithful copy over a re-encode — the
  user downloads exactly what they have. This makes download the preview passthrough with an
  attachment disposition, so it reuses the same resolution/rights path and is Range-capable (the
  stored file is seekable, enabling resumable downloads). No encoder is on the download path, so
  it has no transcode-failure mode and no encoder cost.
- **Alternatives considered**: transcoding to MP3 on download (the earlier decision — reversed by
  clarification: lossy and unnecessary when the goal is the original asset); a signed one-time URL
  (over-engineered for a same-origin, cookie-authenticated app).

## 3. Watch-folder export — atomicity, canonical format, unique naming

- **Decision**: A Domain port `IWatchFolderExportStore` with a filesystem adapter,
  `FileSystemWatchFolderExportStore`, bound to `Export:DropFolder`. `WritePairAsync(baseName,
  mediaStream, xml)`: create a private temp subdir under the drop-folder, write
  `<base>.wav.part` and `<base>.xml.part`, `fsync`/flush, then **atomic-rename the media first,
  the XML last** into the drop-folder root. The base name is unique — `<sanitized-title-or-name>-
  <UTC yyyyMMddTHHmmssfffZ>` — so an export never overwrites a prior pair (clarification). An
  availability probe (`EnsureWritableAsync`) checks the drop-folder is configured, exists, and is
  writable up front; any failure throws `ExportSinkUnavailableException` before transcoding, and
  any mid-write failure discards the temp subdir (idempotent), so nothing partial is left.
- **Rationale**: FR-005 requires that a downstream watcher never sees a lone media, a lone XML, or
  a truncated media. Writing both to `.part` in a temp subdir and promoting with atomic renames —
  **XML last** — means a watcher keyed on the sidecar (the standard Dalet pattern) only ever sees
  the XML once its complete media already sits beside it. Canonical BWF (fallback PCM WAV) makes
  every artifact uniform for the downstream system (clarification). Timestamped unique names make
  re-exports non-destructive and independently traceable, matching the `exported` history entry.
- **Alternatives considered**: writing directly into the drop-folder (a watcher can grab a
  half-written file); a lock/marker file (adds a protocol the downstream system must understand —
  the rename-last pattern needs none); overwrite-on-collision or refuse-on-collision (both
  rejected by the clarification in favor of unique names).

## 4. Dalet-style XML sidecar shape

- **Decision**: A pure mapping (`DaletSidecarWriter`) from the file entry + resolved reference
  **display values** (group name, category name, status code, language name) to a documented,
  well-formed XML document: a root `<DaletFile>` with `<Title>`, `<Name>`, `<Description>`,
  `<Author>`, `<Editor>`, `<Source>`, `<Language>`, `<Category>`, `<Status>`, `<AirDate>` (ISO-8601
  UTC), `<Keywords><Keyword>…</Keyword></Keywords>`, and a `<Technical>` block
  (format/duration/sampleRate/channels/bitDepth|bitRate). Values are XML-escaped; Unicode
  (Vietnamese) is emitted as UTF-8. The schema is a **broadcast-standard interpretation** to be
  validated against the requirements document / the downstream system's real ingest spec at plan
  review and adjusted there (spec Assumption).
- **Rationale**: The clarification fixed a local sidecar (no live Dalet API), so the sidecar only
  needs to be well-formed, faithful to the AM form (FR-004), and shaped like a Dalet import
  document. Resolving display values (not raw ids) is what a downstream broadcast system expects.
  Keeping the writer a pure function makes `DaletSidecarTests` assert field fidelity and
  Vietnamese preservation without any I/O.
- **Alternatives considered**: emitting raw GUIDs (useless to an external system); a fixed vendor
  XSD now (premature — the real schema is confirmed at review, and the mapping is trivially
  adjustable); JSON sidecar (the requirement and the "Dalet XML" wording call for XML).

## 5. New history kind `exported` — no migration

- **Decision**: Add `FileHistoryKind.Exported` (wire `"exported"`) and an
  `Exported(fileId, actor, now, detail)` factory whose JSONB detail is
  `{ "exportedAs": "<base name>", "format": "bwf" }`. Written through the existing
  `IFileHistoryRepository.AppendAsync` **inside the export transaction**. **No migration** — the
  `catalog.file_history.kind` column is `text NOT NULL` with no CHECK constraint (verified in
  `V7__file_metadata_history.sql`), so a new string value needs no DDL.
- **Rationale**: Mirrors 018's atomic-append pattern so SC-002-style "no export without a history
  entry" holds; reuses the JSONB detail column added for exactly this kind of forward extension
  (018 research §1 explicitly anticipated "S12 adds export events"). Download and open produce no
  entry (clarification).
- **Alternatives considered**: a separate `export_log` table (redundant with the per-file history
  that already exists and is where users look); recording downloads too (excluded by
  clarification).

## 6. Multi-mode open — front-end intent, no backend

- **Decision**: The four modes are a **front-end routing concept** only. `metadata` focuses the
  existing Info-panel AM form on the selected file; `preview` opens the existing player
  (`/files/{id}/media`); `production` and `on-air` open new labelled placeholder surfaces
  (`ProductionPlaceholder`, `OnAirPlaceholder`) that name the file and state the capability
  arrives with the editor (S15) / playout. No lock/checkout, no status change (FR-009). No new
  endpoint.
- **Rationale**: metadata and preview surfaces already exist (018 Info panel, 009 media) — modes
  are just how the user enters them, so building backend state would be waste and would risk the
  status-neutral/non-exclusive guarantee. Placeholders honor "no dead end" (US3 scenario 3) while
  the editor/playout are unbuilt, and the mode enum extends cleanly when they land.
- **Alternatives considered**: a backend "open session"/checkout row (contradicts the
  non-exclusive clarification and adds lifecycle the sprint explicitly excludes); reusing the
  gated `editor` panel directly for production (kept as the natural S15 target, but this sprint
  shows a placeholder rather than wiring an unbuilt panel).

## 7. Feature flag & configuration

- **Decision**: One new flag **`Delivery`** (default true in `appsettings.json`) gates the two
  endpoints and every Web surface (Download, Export, Open-mode chooser, placeholders), following
  the `Media`/`FileOps`/`Metadata` pattern (`WithDeliveryFlag`, `useFeatureFlag('Delivery')`).
  New config: `Export:DropFolder` (path), `Export:CanonicalFormat` (`bwf`),
  `Download:Mp3BitrateKbps` (`192`) — all documented defaults adjustable at review.
- **Rationale**: Principle III (a flag hides the increment cleanly and lets it merge without
  affecting shipped features). One flag for the cohesive "get files out" theme keeps the surface
  minimal; the deliverable also removes the flag once accepted (III).
- **Alternatives considered**: three flags (needless granularity for one sprint); reusing `Media`
  (would entangle S12 hide/show with S9 preview).

## 8. Trashed / empty / link resolution (reuse)

- **Decision**: Reuse `OpenMediaStream`'s resolution: `IFileEntryRepository.GetAsync` returns
  **live** entries only, so trashed files surface as `FileEntryNotFoundException` (404) on both
  new endpoints — consistent with how preview already behaves for soft-deleted entries; empty
  entries (no media) throw `NoMediaException` (mapped to `catalog.media.no_media`); link
  appearances resolve to the root file id before authorization, as elsewhere in the catalog.
- **Rationale**: One authorization/resolution path across preview/download/export avoids drift and
  satisfies FR-010/FR-012/FR-013 without new code. The spec's "refuse with a clear reason" is met
  by the existing typed rejections and their stable error codes.
- **Alternatives considered**: a distinct "trashed, but visible" 409 for download/export
  (inconsistent with the established preview behavior; the trash view itself does not offer
  download/export, so 404 is only reachable by a direct call).
