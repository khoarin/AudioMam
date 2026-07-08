# Implementation Plan: File Browser, Import, Preview & Format Reading (Sprint 9)

**Branch**: `main` (spec directory `015-file-browser-import-preview`) | **Date**: 2026-07-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/015-file-browser-import-preview/spec.md`

## Summary

Sprint 9 (roadmap v2.1) makes content visible and gets real audio into the system: fill the
**Browser panel** with the selected folder's file entries in three text-and-icon display modes
(detail / mosaic / snippet, Vietnamese-aware name ordering, per-user persisted mode), add
**drag-drop import** (streaming multipart upload into the selected folder, ≤2 GB/file, ≤20
files/drop, per-file independence, auto-uniquified names), **read the three first-class formats**
(PCM WAV / BWF / MPEG-1 Layer II) with content-based identification and technical-property
extraction, provide **preview playback** of the stored original (linear play/pause/resume/stop +
position), and let users **create a named empty file** for the Sprint 19 recording flow.
Technical approach: extend the existing Catalog bounded context with an optional `MediaInfo` on
`FileEntry`, a filesystem **media store** behind a port (original bytes kept unaltered),
hand-written RIFF/BWF and MP2 frame-header parsers in Infrastructure, a Range-supporting media
streaming endpoint, and a new `Media` feature flag; front end adds the browser feature (three
modes, upload queue with progress, preview controller playing WAV/BWF natively and MP2 via the
PoC-proven WASM-decode-to-Web-Audio path, empty-file dialog) with mode preference persisted via
the existing workspaces UI-state mechanism.

## Technical Context

**Language/Version**: Back end C# on .NET 10 (LTS); front end React 19 + TypeScript (Vite) under
`apps/web` — both unchanged from features 002–014.

**Primary Dependencies**: Back end: ASP.NET Core Minimal APIs + OpenAPI, Dapper + Npgsql, Flyway
(external CLI/Docker migrations), Microsoft.FeatureManagement (new `Media` flag), Serilog — all
existing; **no new back-end package** (format parsers are hand-written, storage is the
filesystem). Front end: Tailwind v4, TanStack Query, Zustand, React Hook Form + Zod, shadcn/ui +
lucide-react (existing); **new: `mpg123-decoder` (WASM)** for MPEG-1 Layer II preview decoding
(research §4). Tests: xUnit + FluentAssertions 7.x, NSubstitute, Testcontainers PostgreSQL,
`WebApplicationFactory`; Vitest + Testing Library on the front end.

**Storage**: PostgreSQL (existing) for catalog + media metadata — new Flyway migration
`V5__file_media.sql` (`catalog.file_media` table, ICU collation for Vietnamese name ordering).
**Media bytes on the local filesystem** under a configured root (Docker volume), one blob per
file entry keyed by file id, staged-then-atomically-moved on import (research §1); original
bytes stored unaltered (spec clarification).

**Testing**: Test-first per Principle VIII. Domain/Application unit tests (media invariants,
import use case with substituted ports, auto-uniquify policy); Infrastructure tests for the
RIFF/BWF/MP2 parsers against the **standard sample fixtures** (Principle II — committed under
`tests/AudioMam.Tests/TestData/samples/`, research §6) and repository/media-store round-trips via
Testcontainers; API contract tests via `WebApplicationFactory` (import happy/reject matrix,
Range streaming, permission enforcement); front-end component tests for the three modes, upload
queue, and preview controller states.

**Target Platform**: Linux containers (Docker) + evergreen browsers (Chrome/Edge/Firefox) —
unchanged.

**Project Type**: Web application (multi-module monorepo); touches `src/`, `apps/web/`, `tests/`,
`infrastructure/postgres/migration/`, `docs/api/`.

**Performance Goals**: Preview starts ≤2 s after activation (SC-002); mode switch ≤1 s and
3-mode rendering of ~100-item folders (SC-003); browse budget 2 s @ ~100 items / ~10k entries
carried from Sprint 8; drop-to-visible without manual refresh incl. 10-file drops (SC-005);
2 GB upload completes with visible progress (SC-001/FR-013).

**Constraints**: Formats exactly PCM WAV / BWF / MPEG-1 Layer II, content-based detection, no
transcode/proxy (clarifications); stored media = original bytes; upload limits 2 GB/file, 20
files/drop; import name collisions auto-uniquify "name (2)" (never fail/overwrite) while explicit
empty-file names still reject; preview linear-only (no seek), single active preview; browser is
the sole drop target; alphabetical vi-aware ordering identical in all modes; refresh on
re-selection + explicit refresh action (no push/polling); Sprint 8 permission model enforced
(browse=list, read=preview/details, write=import/create); OpenAPI-first (`docs/api/`); `Media`
feature flag (Principle III); free/OSS-only tooling.

**Scale/Scope**: Small tier carried forward — ≤100 items/folder, ~10k entries, depth ≤3, ≥10
concurrent users; media blobs up to 2 GB each.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Each story demoable end-to-end: P1 browse seeded entries in 3 modes; P2 drop standard samples → entries with correct properties; P3 preview matches source; P4 empty file round-trip. Quickstart documents manual scenarios | PASS |
| II | Verified Against Standard Sample Media | First sprint consuming audio: PCM/BWF/MPEG1L2 standard sample fixtures committed and used by parser, contract, and manual tests; BWF + MP2 read correctly is a hard acceptance criterion (FR-007) | PASS |
| III | Feature Flags & Zero Regression | New `Media` flag gates upload/streaming endpoints and the browser panel's import/preview affordances; Sprint 8 endpoints unchanged (browse DTO gains nullable media fields additively); regression suite must stay green | PASS |
| IV | Non-Destructive Editing | Original bytes stored unaltered, never modified; no destructive operation added (preview is read-only audition) | PASS |
| V | Performance Budgets as Acceptance Gates | SC-002 (≤2 s preview start), SC-003 (≤1 s mode switch), SC-005 (drop-to-visible), 2 GB upload feasibility validated by the sprint-start spike | PASS |
| VI | Repository Architecture & API-First | Media endpoints authored in `docs/api/` first (contracts/ merged in DoD); migration under `infrastructure/postgres/migration/`; five-directory layout unchanged | PASS |
| VII | Living Documentation | research/data-model/contracts/quickstart produced; `docs/api/` + `docs/architecture/overview.md` updated in DoD; PoC-reuse decision recorded (research §4) | PASS |
| VIII | Test-First Development | Parser tests against samples written before parsers; import use-case tests before implementation; contract tests before endpoints; front-end mode/upload/preview tests before components | PASS |

**Back-end DDD (constitution-csharp-backend.md)**: Media joins the existing `Catalog` context —
no new bounded context. `FileEntry` gains an optional `MediaInfo` value object (format, duration,
sample rate, channels, bit depth, size, source name) set only at import-time creation; new value
objects `MediaFormat` (closed set), `MediaInfo`; **ports in Domain/Application**: `IMediaStore`
(save/open/delete blob streams), `IAudioFormatReader` (content sniff + technical properties),
`IFileMediaRepository` (media metadata); adapters in Infrastructure (filesystem store, hand-rolled
parsers, Dapper repository reusing `CatalogSession`/`UnitOfWork`). Import is one Application use
case (`ImportFile`) orchestrating validate → parse → uniquify → persist → move-blob atomically;
business rules stay out of endpoints. ProblemDetails codes via existing `ApiProblems`. No
violations.

**Front-end (constitution-frontend.md + §XV minimal UI)**: Browser feature under
`apps/web/src/features/catalog/browser/`; server state via TanStack Query (folder contents,
invalidated on import success/refresh), client state via Zustand (upload queue, preview
controller, mode before persistence); forms via RHF + Zod (empty-file dialog); shadcn/ui
primitives, flat content-first styling; i18n strings in `en.json`/`vi.json`; a11y for mode
switcher (radiogroup), drop zone (keyboard alternative: file picker), preview controls.

**Result**: No violations. Complexity Tracking not required. *(Post-design re-check after
Phase 1: still PASS — no new projects; one new front-end dependency justified in research §4;
one migration; additive API surface.)*

> Spike note (constitution "spike before ambiguity"): the sprint opens with a ~0.5-day spike
> validating 2 GB streaming upload through Kestrel + the WASM MP2 decode path in the target
> browsers. Numbers/limits are already fixed by clarification; the spike validates feasibility
> only (research §2/§4).

## Project Structure

### Documentation (this feature)

```text
specs/015-file-browser-import-preview/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── media-api.openapi.yaml   # Design-time contract (merges into docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new in this feature.

```text
docs/api/audiomam-api.openapi.yaml      # + import, media streaming; file DTO gains media fields

src/
├── AudioMam.Domain/
│   └── Catalog/
│       ├── FileEntry.cs                # + optional MediaInfo (set at import-time creation)
│       ├── ValueObjects/               # + **MediaFormat.cs, MediaInfo.cs**
│       └── Ports/                      # + **IAudioFormatReader.cs, IMediaStore.cs,**
│                                       #   **IFileMediaRepository.cs**
├── AudioMam.Application/
│   └── Catalog/                        # + **ImportFile** (validate→parse→uniquify→persist),
│                                       #   **OpenMediaStream** (read-rights + blob handle),
│                                       #   BrowseFolder: vi-aware ordering + media fields
├── AudioMam.Infrastructure/
│   ├── Media/                          # NEW folder
│   │   ├── **FileSystemMediaStore.cs** # staged temp → atomic move; configured root
│   │   ├── **RiffWaveFormatReader.cs** # RIFF/WAVE + bext (BWF) + PCM properties
│   │   └── **Mpeg1Layer2FormatReader.cs** # MP2 frame-header parse, duration estimate
│   └── Persistence/                    # + **FileMediaRepository.cs** (Dapper)
└── AudioMam.Api/
    └── Endpoints/
        └── CatalogEndpoints.cs         # + POST import (multipart), GET media (Range) — Media flag

apps/web/src/features/catalog/
├── browser/                            # NEW feature folder
│   ├── **BrowserPanel.tsx**            # panel shell: toolbar (mode switch, refresh, new file)
│   ├── **modes/DetailList.tsx**        # columned rows
│   ├── **modes/MosaicGrid.tsx**        # tile grid
│   ├── **modes/SnippetList.tsx**       # compact rows + metadata summary
│   ├── **ImportDropZone.tsx**          # drag-drop + file-picker fallback, limits, per-file queue
│   ├── **uploadQueueStore.ts**         # Zustand: per-file progress/outcome
│   ├── **PreviewBar.tsx**              # play/pause/resume/stop + position
│   ├── **previewStore.ts**             # single-active-preview controller
│   ├── **audio/previewEngine.ts**      # <audio> for WAV/BWF; WASM MP2 → Web Audio path
│   └── **CreateEmptyFileDialog.tsx**   # RHF + Zod, reuses Sprint 8 create endpoint
└── api/                                # + import upload (XHR progress), media URL helpers,
                                        #   browse query gains media fields

infrastructure/postgres/migration/
└── **V5__file_media.sql**              # catalog.file_media, vi ICU collation, indexes

tests/AudioMam.Tests/
├── Domain/Catalog/                     # + MediaInfo/format invariants, uniquify policy
├── Application/Catalog/                # + ImportFile orchestration w/ substituted ports
├── Infrastructure/Media/               # + parser tests vs TestData/samples/, media store,
│   └── TestData/samples/               #   **standard sample fixtures (PCM, BWF, MP2)**
└── Catalog/                            # + import/streaming contract tests, permission matrix

apps/web/tests/catalog/browser/         # + mode rendering, upload queue, preview states
```

**Structure Decision**: Extend the existing constitution-mandated onion and the existing
`features/catalog` front-end slice in place — no new projects, contexts, or top-level folders.
Media blobs live outside the repo tree in a configured storage root; only their metadata enters
PostgreSQL. The OpenAPI source of truth in `docs/api/` is extended additively; Sprint 8 browse
responses stay backward-compatible (nullable media fields).

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
