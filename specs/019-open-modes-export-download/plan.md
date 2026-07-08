# Implementation Plan: Multi-mode Open, Watch-folder Export & MP3 Download

**Branch**: `main` (spec directory `019-open-modes-export-download`) | **Date**: 2026-07-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/019-open-modes-export-download/spec.md`

## Summary

Sprint 12 is the "get files out" sprint that closes phase **R2a**. On top of the 014–018 catalog
stack it adds three capabilities, all single-file (per clarification) and behind a new `Delivery`
feature flag:

1. **Download (original format)** — stream any live file the user may read as its stored bytes,
   unaltered and lossless (no transcode): `audio/wav` (PCM/BWF) or `audio/mpeg` (MPEG-1 Layer II),
   Range-capable, as an attachment. No history event. (Reuses the Sprint 9 preview path.)
2. **Watch-folder export** — transcode the file to one canonical broadcast format (BWF, falling
   back to PCM WAV), write it plus a Dalet-style XML metadata sidecar **atomically** into a
   configured server-side drop-folder under a **unique** base name (never overwriting), and
   append an `exported` history entry. Status untouched.
3. **Multi-mode open** — a front-end intent chooser routing metadata → the existing AM form
   (Info panel) and preview → the existing player, with production and on-air opening a
   clearly-labelled placeholder until the editor (S15) / playout arrive. Opening is
   status-neutral and takes no lock. No backend endpoint.

Technical approach: **no database migration** — the new `exported` history kind is a new string
value in the existing free-text `catalog.file_history.kind` column. Two new Application use cases
(`DownloadFile`, `ExportFile`) reuse the `OpenMediaStream` resolution pattern (live entry + read
right, `NoMedia` for empty entries). **Download serves the stored blob unaltered** (no transcode).
Transcoding is a new Domain port `IAudioTranscoder` used **only by export**, with an
Infrastructure adapter shelling out to **FFmpeg** (bundled into the API image); the drop-folder
write is a new port `IWatchFolderExportStore` with a filesystem adapter that stages to a temp
subdir and promotes with atomic renames (media first, XML last) so a downstream watcher never
sees a lone or truncated artifact. Two new endpoints (`GET /files/{id}/download`,
`POST /files/{id}/export`) are contracted in OpenAPI. The Web client adds a `Delivery`-gated
actions surface (Download, Export, and an Open-mode chooser) and two placeholder surfaces; the
export mutation invalidates the history query key.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end
C# / .NET 10 minimal API + Dapper/Npgsql under `src/`. Unchanged from features 002–018.

**Primary Dependencies**: Existing app dependencies only (TanStack Query, Zustand, RHF+Zod,
shadcn/ui, lucide-react, react-i18next; Dapper, Npgsql, Testcontainers). **One new runtime
system dependency: FFmpeg** (with `libmp3lame`), invoked as a subprocess by the transcoder
adapter and installed into the API container image. No new NuGet/npm package.

**Storage**: PostgreSQL — **no migration this sprint**. The `exported` history kind is a new
value for the existing free-text `catalog.file_history.kind` column (no CHECK constraint); its
JSONB `detail` carries `{ exportedAs, format }`. Media bytes and the drop-folder are on the
filesystem (existing `Media:StorageRoot`; new `Export:DropFolder`).

**Testing**: Test-first (Principle VIII). Backend: xUnit + FluentAssertions + NSubstitute for
Application (download/export authorization, no-media, trashed, unique naming, history recording,
status-untouched, sink-unavailable) with a **fake `IAudioTranscoder`/`IWatchFolderExportStore`**;
`CatalogApiFactory` (Testcontainers PostgreSQL) contract tests for the two endpoints + error
codes + flag-off hiding; a **transcoder integration test** exercising the real FFmpeg adapter
against the standard PCM/BWF/MPEG1L2 samples (Principle II) — produces a decodable MP3 and a
valid BWF; permission-matrix rows; Vietnamese round-trip through the XML sidecar. Front end:
Vitest/RTL for the actions surface (Download/Export/Open-mode presence per rights), export
success/error handling, open-mode routing, and the production/on-air placeholders, against MSW
handlers.

**Target Platform**: Evergreen browsers; Linux containers — unchanged (FFmpeg added to the API
image).

**Project Type**: Web application monorepo — touches `src/` (API/Application/Domain/
Infrastructure), `apps/web/`, `infrastructure/docker/`, `tests/`, `docs/api/`.

**Performance Goals**: SC-006 — a download or export of a typical broadcast file completes within
an acceptable interactive time (target ≤ 10 s), or streams rather than appearing hung. Download
streams the MP3 as FFmpeg produces it (no full-file buffering). SC-005 — each open mode opens its
surface within 2 s.

**Constraints**: Single-file only (no batch, per clarification); download serves the original
stored bytes unaltered (no transcode, per clarification) and is **not** audited; export transcodes
to canonical BWF (fallback PCM WAV, documented default), is atomic (temp-stage + rename, XML
written last), uses a **unique** base name per export (base + UTC timestamp), records one
`exported` history entry, and never changes status; no automatic status migration anywhere this
sprint; open modes are status-neutral, non-exclusive, and production/on-air are placeholders;
trashed files resolve as not-found (mirrors S9 preview); link rows resolve to the root file;
read right required; refresh-on-action freshness; en+vi i18n. The Dalet XML schema, the MP3
bitrate, and the canonical export format are **documented defaults to validate against the
requirements document / downstream ingest spec at review** (spec Assumptions).

**Scale/Scope**: Small tier carried forward (~100 items/folder, ~10k entries); single-account
authentication with rights scenarios exercised programmatically; drop-folder accumulates multiple
pairs per file (retention/cleanup is out of scope this sprint).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Three prioritized stories, each demoable end-to-end alone (MP3 download is a standalone increment); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Download and export are validated on the imported PCM/BWF/MPEG1L2 samples; a transcoder integration test asserts a decodable MP3 and a valid BWF from each; Vietnamese metadata exercised in the XML sidecar | PASS |
| III | Feature Flags & Zero Regression | New endpoints and all Web surfaces behind a new `Delivery` flag (same pattern as `Media`/`FileOps`/`Metadata`); existing suites stay green | PASS |
| IV | Non-Destructive Editing | Download and export only READ stored bytes and produce new renditions; the original blob is never mutated; history stays append-only (new `exported` kind) | PASS |
| V | Performance Budgets | SC-006 (≤10 s, streamed) and SC-005 (2 s open) acceptance-tested; download streams without buffering | PASS |
| VI | Repository Architecture & API-First | Two new endpoints contracted in `contracts/open-modes-export-download.openapi.yaml`, merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; no migration needed (no schema change) | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD | PASS |
| VIII | Test-First | Application, contract, transcoder-adapter, and component tests written red before implementation, per story | PASS |

**Back-end (constitution-csharp-backend.md)**: transcoding and drop-folder writing are
Infrastructure adapters behind Domain ports (`IAudioTranscoder`, `IWatchFolderExportStore`) —
persistence/tooling ignorance preserved; use cases orchestrate (authorize, resolve reference
display values for the XML, append history in the same transaction as the export), endpoints stay
thin. The `exported` history entry is written through the existing `IFileHistoryRepository` inside
the export transaction (atomicity, SC-002 pattern reused). No new hidden pipeline. **Front-end
(constitution-frontend.md + §XV)**: extends the existing `FileActionsMenu`; server state via
TanStack Query (export mutation invalidates the `history` key; download is a plain authenticated
navigation, not cached); composes shadcn/ui; minimal, content-first surfaces; en/vi i18n; no new
dependency. **No violations.**

**Spike before ambiguity (Development Workflow)**: S12 carries the "Dalet integration depth; XML
structure; watch folder" and transcode NFIs. The clarifications already fixed the depth
(local drop-folder + sidecar) and defaults; Phase 0 research §1–§3 records the resolving spike —
confirm FFmpeg transcodes each standard sample to a decodable MP3 and a valid BWF, and pin the
sidecar shape — before implementation begins.

**Result**: No violations pre- or post-design. Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/019-open-modes-export-download/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── open-modes-export-download.openapi.yaml   # New download/export paths + schemas (merged into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
docs/api/audiomam-api.openapi.yaml      # + GET /files/{id}/download, POST /files/{id}/export;
                                        #   ExportResult schema; new error codes; Delivery tag note

infrastructure/docker/api.Dockerfile    # runtime stage: apt-get install ffmpeg (libmp3lame)

src/AudioMam.Domain/Catalog/
├── FileHistoryEntry.cs                 # + FileHistoryKind.Exported + "exported" wire mapping +
│                                       #   Exported(...) factory (detail: exportedAs, format)
└── Ports/
    ├── **IAudioTranscoder.cs**         # NEW: TranscodeAsync(source, sourceFormat, target) → rendition stream
    └── **IWatchFolderExportStore.cs**  # NEW: WritePairAsync(baseName, media, xml) atomic; availability probe

src/AudioMam.Application/Catalog/
├── **DownloadFile/DownloadFile.cs**    # read right; live+media (reuse OpenMediaStream pattern);
│                                       #   transcode→MP3; returns stream + suggested filename; NO history
├── **ExportFile/ExportFile.cs**        # read right; live+media; transcode→BWF; build XML from entry +
│                                       #   resolved reference display values; atomic write w/ unique name;
│                                       #   append `exported` history in txn; status untouched
├── **Mapping/DaletSidecarWriter.cs**   # NEW: pure entity→XML mapping (Dalet-style, documented schema)
├── CatalogDtos.cs                      # + ExportResultDto (exportedAs, format)
└── CatalogErrors.cs                    # + ExportSinkUnavailableException, TranscodeFailedException

src/AudioMam.Infrastructure/
├── Media/**FfmpegAudioTranscoder.cs**  # NEW IAudioTranscoder: subprocess FFmpeg (mp3/bwf), streamed
├── Media/**FileSystemWatchFolderExportStore.cs**  # NEW: temp-stage + atomic rename (media, then XML)
├── Media/TranscodeOptions.cs           # (with FfmpegAudioTranscoder) bitrate/canonical-format config
└── (Program.cs registers the two adapters + options)

src/AudioMam.Api/
├── Endpoints/CatalogEndpoints.cs       # + WithDeliveryFlag: GET /files/{id}/download (attachment),
│                                       #   POST /files/{id}/export; map new error codes
├── Program.cs                          # DI: DownloadFile/ExportFile handlers, transcoder, export store,
│                                       #   Export options; AddFeatureManagement Delivery
└── appsettings.json                    # FeatureManagement:Delivery=true; Export:{DropFolder,CanonicalFormat};
                                        #   Download:Mp3BitrateKbps=192

apps/web/src/features/catalog/browser/
├── FileActionsMenu.tsx                 # + Download as MP3, Export to watch folder, Open ▸ (mode chooser)
├── **OpenModeMenu.tsx**                # NEW: metadata / preview / production / on-air routing
├── **ExportAction.tsx**                # NEW: export mutation + success/error surfacing
├── **ProductionPlaceholder.tsx**       # NEW: labelled "editor arrives in S15" surface
└── **OnAirPlaceholder.tsx**            # NEW: labelled "playout arrives later" surface

apps/web/src/features/catalog/api.ts    # + exportFile mutation (invalidate history key)
apps/web/src/lib/apiClient.ts           # + downloadFileUrl(id), exportFile(id) → ExportResult
apps/web/src/lib/errors.ts              # + export_sink_unavailable, transcode_failed → i18n keys
apps/web/src/i18n/locales/{en,vi}.json  # Download/Export/Open-mode labels, placeholders, errors
apps/web/src/mocks/handlers.ts          # MSW: download (blob) + export endpoints

tests/AudioMam.Tests/
├── Application/Catalog/**DownloadFileTests.cs**  # read right, no-media, trashed→not found, transcode
│                                                 #   invoked with MP3 target, suggested filename
├── Application/Catalog/**ExportFileTests.cs**    # read right, no-media, unique name, atomic pair,
│                                                 #   `exported` history entry, status untouched, sink down
├── Catalog/**DeliveryEndpointTests.cs**          # contract: download/export + error codes + flag-off
├── Catalog/**FfmpegTranscoderTests.cs**          # integration: each sample → decodable MP3 + valid BWF
├── Catalog/**DaletSidecarTests.cs**              # XML fields incl. Vietnamese; well-formed
└── Catalog/MediaPermissionMatrixTests.cs         # + rows for download/export

apps/web/tests/catalog/
├── browser/**deliveryActions.test.tsx**   # Download/Export/Open present per rights; export success/error
├── browser/**openModes.test.tsx**         # metadata→form, preview→player, production/on-air→placeholder
└── (existing suites)                       # guards: 015–018 behavior unchanged
```

**Structure Decision**: Transcoding and drop-folder writing are the two pieces that touch the
outside world, so both sit behind Domain ports with FFmpeg / filesystem adapters in Infrastructure
(research §1, §3) — the use cases and tests stay tool-free (fakes substitute in unit tests; one
integration test exercises real FFmpeg against the standard samples per Principle II). Export
reuses the append-in-transaction history pattern from 018 for its `exported` kind, so "no export
without a history entry" holds atomically (SC-002) and needs no schema change (the `kind` column
is free text). Open modes add **no** backend surface — they are a front-end routing intent over
endpoints that already exist (AM form, media preview) plus two placeholders, keeping the sprint's
backend limited to the two "get files out" endpoints.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
