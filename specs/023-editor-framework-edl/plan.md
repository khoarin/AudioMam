# Implementation Plan: Editor Framework & EDL Model

**Branch**: `main` (spec directory `023-editor-framework-edl`) | **Date**: 2026-07-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/023-editor-framework-edl/spec.md`

## Summary

Sprint 15 fills the **Editor panel** with the first working editing surface and establishes the **non-destructive EDL/segment model** every later editor sprint (S16 transport, S17 tracks/selection, S18 segment editing, S19+ recording, S23–24 effects/mixer) builds on. It delivers four things along the spec's three prioritized stories: **(1) bring-in + waveform** — a catalog audio file brought into the editor from the folder tree / file browser / search / drag is decoded **in the browser** (reusing the proven Sprint-9 preview path: native decode for PCM WAV/BWF, `mpg123-decoder` WASM for MPEG-1 Layer II) and rendered as a **waveform** on a shared time ruler; **(2) the EDL/segment model** — an edit is an ordered arrangement of **segments** that only *reference* a source file + a portion of it (source in/out) at an explicit timeline position, **sample-accurate** (positions/offsets in sample frames), single-track this sprint, with segments free-positioned, gap-tolerant and **non-overlapping**, defaulting to time 0 with snap-forward; **(3) bring-in appends** (there is no replace-on-open — every bring-in adds a segment; an explicit **"New edit"** clears, and loading a saved edit replaces the working edit); **(4) save/reopen** — the EDL is persisted **server-side, per user, private**, name-unique-per-owner (re-save upserts), and reopening restores segments, references, offsets and positions, flagging any source that no longer resolves. All of it sits behind the existing `Editor` feature flag and is fault-contained to the Editor panel.

Technical approach — **reuse the proven engine, mirror the proven persistence.** The **read/decode side is entirely client-side**: waveform peaks are computed in the browser from the decoded PCM (Web Worker, min/max per pixel bucket, progressive for long files) over the existing Range-capable `GET /api/files/{id}/media` stream — **no server waveform/peaks endpoint** (spec clarification; Principle V spike proves decode+peaks+render of the standard samples, including the long file, within the ~2 s / no-freeze budget before "done"). The **EDL/segment model is a pure TypeScript engine** (`apps/web/src/features/editor/engine/`) that owns all invariants (sample-frame arithmetic, no-overlap, snap-to-0, degenerate rejection, mixed sample rates, serialize/deserialize) and is unit-tested without a DOM. The **persistence is a new `Editor` bounded context** modelled **exactly on the shipped Search/Workspaces feature** (V3/V9): an owner-scoped `Edit` aggregate whose EDL is a **client-owned, validated JSON envelope** (`EditDocument`, well-formed + size-capped like `SearchDefinition`/`WorkspaceSnapshot`), a repository port in Domain, a Dapper adapter in Infrastructure, CRUD-with-upsert-on-name use cases, and a thin `/api/editor/edits` endpoint group. One migration (`V10`) adds the single `editor.edits` table with a `name_key` uniqueness index; **no catalog columns are added** — segments reference existing `catalog.files` ids and read technical properties (`sample_rate_hz`, `duration_ms`, `format`) already provided by `catalog.file_media` (V5). Source resolution and permission scoping happen at **open time** through the existing permission-scoped file endpoints, so a withheld/deleted source simply fails to resolve and is flagged (FR-015) without the server ever parsing the envelope.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# / .NET 10 minimal API + Dapper/Npgsql under `src/`. Unchanged from features 002–022.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, react-i18next, shadcn/ui, lucide-react, and **`mpg123-decoder`** + the Web Audio API already used by the Sprint-9 preview engine (front end); Dapper, Npgsql, Microsoft.FeatureManagement, Testcontainers (back end). **No new application dependency.** Waveform rendering uses a `<canvas>` (already the `WaveformCanvas` shell) + a Web Worker for peak computation — both platform built-ins.

**Storage**: PostgreSQL — one new migration `V10__editor_edits.sql`: a new `editor` schema with `editor.edits` (owner-scoped saved EDL; `name`/`name_key` for case-insensitive per-owner uniqueness → upsert; `document` jsonb envelope capped in the app layer; `created_at`/`updated_at`). No new catalog columns — segments reference existing `catalog.files` ids and read `catalog.file_media` (V5) properties. Media **bytes** stay in the filesystem media store, read over the existing Range-capable endpoint.

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** the pure EDL engine (append-at-0 + snap-forward, no-overlap enforcement, degenerate/zero-length rejection, frame↔time conversion, mixed sample rates, serialize/deserialize round-trip, New-edit clear vs bring-in append); the waveform peak computation (deterministic min/max buckets from a synthetic PCM buffer); the editor UI against MSW (bring-in appends & draws, drag-in adds a segment, unsupported-format error non-destructive, New edit clears, save→list→reopen restores arrangement, missing-source flagged, flag-off). **Back end (xUnit + FluentAssertions + NSubstitute):** Domain `EditName` (1–80, NameKey folding, mirrors `WorkspaceName`), `EditDocument` (well-formed JSON + size cap), `Edit` aggregate (create, rename, replace-document upsert, per-user cap); Application use cases (SaveEdit upsert-by-name, List/Get/Rename/Delete, per-user isolation, validation errors). **Contract tests** (Testcontainers PostgreSQL via the existing API factory) for `/api/editor/edits` CRUD (per-user isolation, upsert-on-name → 200 not duplicate, name conflict path, list order, flag-off → 404). **Architecture test** extends the existing assertion so the `Editor` context repositories stay behind their Domain ports and Application/Domain remain framework-free.

**Target Platform**: Evergreen browsers (Web Audio API + Web Worker + Canvas); Linux containers — unchanged.

**Project Type**: Web application monorepo — touches `src/` (Api/Application/Domain/Infrastructure), `apps/web/`, `infrastructure/postgres/migration/`, `tests/`, `docs/api/`.

**Performance Goals**: SC-006 — bringing a sample-tier file in and rendering its waveform completes within ~2 s with no perceptible UI freeze at the standard sample-media tier. Decoding and peak computation run off the main thread (Web Worker); rendering is progressive/summarized for long files. This is the sprint's principal latency risk and is **spike-verified** (Principle V) against the standard samples — including the largest/long-duration file and the MP2 decode path — before the sprint is "done".

**Constraints**: Non-destructive — the editor only *references* sources and reads bytes read-only; it never mutates catalog media or metadata (FR-007, Principle IV). Sample-accurate model — positions/offsets in sample frames, not ms (FR-006). Single (initial) track this sprint; model extensible to multitrack (S17). Free-positioned, gap-tolerant, **non-overlapping** segments; new segment defaults to time 0 with snap-forward (FR-008/FR-009). Bring-in always appends; "New edit" or loading a saved edit is the only replace (FR-001/FR-004). Saved edits server-side, per-user, private, name-unique-per-owner upsert (FR-012/FR-016). Behind the `Editor` flag, faults contained (FR-017/FR-018); OpenAPI-first (FR-021). Waveform rendered in the approved mockup's editor style — mirrored amplitude, rounded tinted segment block, theme-token-driven, DPR-crisp, correct in dark+light (FR-022/SC-008).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MPEG1L2) plus a long-duration file for the perf spike; edits of a handful of segments this sprint; ≥10 concurrent users; single-account auth with permission scenarios exercised programmatically. Per-user edit cap and document size cap set as app-layer defaults (data-model §2).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Three prioritized stories each demoable alone (US1 bring-in+waveform is a working increment; US2 segment/EDL model; US3 save/reopen) end-to-end UI→API→storage; quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Verified against the fixed sample set (PCM/BWF/MPEG1L2); waveform correctness and the MP2 decode path are acceptance criteria (SC-001); the perf spike adds a long-duration sample; Vietnamese file names/titles round-trip bring-in/save/reopen (FR-020) | PASS |
| III | Feature Flags & Zero Regression | Reuses the existing `Editor` flag; all persistence endpoints 404 when off and no editor surface leaks (FR-017); a fault is contained to the panel and never blocks browse/import/metadata/search (FR-018); existing suites stay green | PASS |
| IV | Non-Destructive Editing by Default | The whole feature *is* the EDL/segment model — segments reference sources + in/out, mutate no bytes/metadata (FR-007); saved/reopened EDL state is the persisted arrangement, satisfying IV's unconditional core mandate. Undo/redo and auto-save/crash-recovery are out of scope (S16 / S24); under constitution **v1.7.0** these two clauses are capability-phased and do not bind this framework-only sprint (analyze finding C1 resolved by amendment) | PASS |
| V | Performance Budgets | SC-006 (~2 s, no freeze) acceptance-tested at the sample tier; a **spike proves in-browser decode + peak computation + render** for the standard samples incl. the long file and MP2 before "done"; decode/peaks run off-thread | PASS |
| VI | Repository Architecture & API-First | New `/api/editor/edits` group contracted in `contracts/editor-edl.openapi.yaml` and merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; schema in `infrastructure/postgres/migration/V10__editor_edits.sql`; back end in `src/`, front end in `apps/`, tests in `tests/` (+ co-located web tests) | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD; a manual UI test checklist produced before done | PASS |
| VIII | Test-First | EDL-engine, peak-compute, Domain, use-case, contract and component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: The persistence is a **new `Editor` bounded context** mirroring the delivered Search/Workspaces contexts: an owner-scoped `Edit` aggregate with an `EditName` value object (mirrors `WorkspaceName`/`ProfileName`; 1–80 chars, `NameKey = lower(trim(NFC))`) and an `EditDocument` value object that is a **validated opaque JSON envelope** (well-formed JSON within a size cap, exactly like `SearchDefinition` and `WorkspaceSnapshot`). Business rules (name uniqueness → upsert, per-user cap, document validation) live in Domain/Application, never in the endpoint or SQL. Repository port in Domain, Dapper adapter in Infrastructure; async-all-the-way with `CancellationToken`; RFC 7807 problems with stable codes at the endpoint. The server **never parses the EDL** to save it — segment invariants (sample-frame arithmetic, no-overlap, snap, degenerate rejection) are the **front-end engine's** responsibility and are unit-tested there. The architecture test keeps the context's repositories behind Domain ports and Application/Domain framework-free. **No violation** — the one deliberate design choice (client-owned envelope over a relational segment model) is recorded in Complexity Tracking.

**Front-end (constitution-frontend.md + §XV)**: The editor **fills the existing `EditorPanel`** (dock region) — replacing the Sprint-3A mock content with the real engine wiring — and reuses the shared editor blocks (`WaveformCanvas`, `TrackLane`, `TimelineRuler`, `TransportBar` shell). A new **pure engine module** (`features/editor/engine/`) holds the EDL model and peak computation as framework-free TypeScript (typed, unit-tested, no React). Server state (saved edits) via TanStack Query with typed hooks + a Zod-validated client, mirroring the Search/Workspaces client; local working-edit state via a small Zustand store (bring-in append, New-edit, arrange). Bring-in reuses the existing catalog file drag/selection; the panel is a drop target. Decode/peaks run in a Web Worker (no main-thread jank). **Waveform visual fidelity (FR-022 / SC-008):** the segment is rendered to match the approved editor mockup (`docs/mockup/edit-page.html`) — a **mirrored min/max amplitude waveform** (thin bars around a center line) inside a **rounded, tinted segment block** with a colored accent edge and a name label — driven entirely by the shared editor **theme tokens** (`--waveform`, `--clip`/`--clip-selected`, `--editor-surface-*`, `--track`), never ad-hoc hex, so it is correct in the dark (default) and light editor themes; the canvas is **device-pixel-ratio-aware** for retina crispness. Keyboard-navigable, accessible (labels on canvas/controls), en+vi i18n for all new labels; Vietnamese names round-trip. **No violations.**

**Result**: No violations pre-design. The single deliberate design choice (client-owned EDL envelope vs. a server-side relational segment model) is recorded in Complexity Tracking with the simpler-but-rejected alternative on record, consistent with how Workspaces (V3) and Search (V9) store client-owned envelopes.

## Project Structure

### Documentation (this feature)

```text
specs/023-editor-framework-edl/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── editor-edl.openapi.yaml        # /api/editor/edits CRUD + upsert
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
infrastructure/postgres/migration/
└── V10__editor_edits.sql              # CREATE SCHEMA editor; editor.edits (id, owner_id, name,
                                       #   name_key unique-per-owner, document jsonb, timestamps);
                                       #   ux (owner_id, name_key); ix (owner_id, updated_at DESC).
                                       #   No catalog columns (data-model §4)

docs/api/audiomam-api.openapi.yaml     # + /api/editor/edits (GET list, POST save-upsert),
                                       #   /api/editor/edits/{id} (GET, PUT rename, DELETE) (from contracts/)

src/AudioMam.Domain/Editor/            # NEW bounded context (mirrors Domain/Search & Domain/Shell)
├── Edit.cs                            # aggregate: owner, name, document; Rename; ReplaceDocument (upsert);
│                                      #   MaxPerUser cap
├── ValueObjects/Ids.cs                # EditId (mirrors SearchProfileId)
├── ValueObjects/EditName.cs           # 1–80 chars; NameKey = lower(trim(NFC)) (mirrors WorkspaceName)
├── ValueObjects/EditDocument.cs       # validated opaque JSON envelope; well-formed + size cap (mirrors
│                                      #   SearchDefinition) — server does NOT parse segments
└── Ports/IEditRepository.cs           # ListByOwner / Get / FindByOwnerAndNameKey / Add / Update / Delete

src/AudioMam.Application/Editor/        # NEW use cases (mirror Application/Search)
├── SaveEdit/SaveEdit.cs               # upsert by (owner, name_key) — FR-012; enforce per-user cap
├── ListEdits/ListEdits.cs             # owner-scoped, newest first (FR-014)
├── GetEdit/GetEdit.cs                 # one edit's full document (reopen — FR-013)
├── RenameEdit/RenameEdit.cs
├── DeleteEdit/DeleteEdit.cs
├── Mapping/EditMappings.cs            # aggregate ↔ DTO
├── EditorDtos.cs                      # EditSummaryDto (id/name/updatedAt), EditDto (+ document)
└── EditorErrors.cs                    # EditNotFound, DuplicateEditName, EditLimitReached

src/AudioMam.Infrastructure/Persistence/
├── EditRepository.cs                  # NEW Dapper adapter (mirrors SearchProfileRepository)
└── DependencyInjection.cs            # register SaveEdit/ListEdits/GetEdit/RenameEdit/DeleteEdit + IEditRepository

src/AudioMam.Api/Endpoints/
└── EditorEndpoints.cs                 # NEW: MapEditorEndpoints — /api/editor/edits(+/{id});
                                       #   RequireAuthorization + Editor-flag filter (404 off);
                                       #   owner = current user; RFC 7807 problems (mirrors SearchEndpoints)

apps/web/src/features/editor/
├── engine/edlModel.ts                # NEW pure TS: Edl/Track/Segment types (sample frames); newEdit,
│                                      #   addSegmentAtStart (time 0 + snap-forward), moveSegment
│                                      #   (no-overlap), removeSegment; framesToSeconds/secondsToFrames;
│                                      #   validate (degenerate/overlap); serialize/parse (envelope v1)
├── engine/waveform.ts                # NEW: decode a source (native for wav/bwf via decodeAudioData,
│                                      #   mpg123-decoder for mp2 — reuse previewEngine approach) and
│                                      #   compute min/max peak buckets; runs in waveformWorker
├── engine/waveformWorker.ts          # NEW Web Worker: off-thread decode + peak compute (SC-006)
├── WaveformView.tsx                  # NEW: DPR-aware canvas renderer — mirrored min/max bars from
│                                      #   peaks using --waveform token; the "beautiful like mockup"
│                                      #   look (FR-022/SC-008), dark+light correct (research §9)
├── editorStore.ts                    # NEW Zustand: current working edit, bring-in/append, New edit,
│                                      #   arrange, load-saved, dirty flag, unresolved-source flags
├── EditorPanel.tsx                   # EDIT: replace Sprint-3A mock with real engine wiring (flag-gated)
├── EditorTimeline.tsx                # EDIT: render tracks/segments + shared time ruler from the edit
├── SegmentBlock.tsx                  # NEW: one segment — rounded tinted block + accent edge + name label
│                                      #   (mockup .clip look, token-driven) hosting WaveformView
├── EditDropZone.tsx                  # NEW: drop target that accepts a catalog file drag → append segment
├── EditToolbar.tsx                   # NEW: New edit / Save (name) / Open saved edit / edit name
├── SavedEditsMenu.tsx                # NEW: list / open / rename / delete the caller's saved edits
└── editorSchemas.ts                  # NEW: Zod for the EDL envelope + edit summary/detail responses

apps/web/src/features/catalog/…        # EDIT: add an "Open in editor / Add to edit" action to the folder
                                       #   tree / file browser / search row menus (reuse existing actions)
apps/web/src/lib/apiClient.ts          # + editor edit client fns/types (list/save/get/rename/delete)
apps/web/src/features/editor/api.ts    # NEW: TanStack Query hooks for saved edits
apps/web/src/lib/errors.ts             # + editor.edit.not_found / name_conflict / limit_reached
apps/web/src/i18n/locales/{en,vi}.json # editor actions, save/open/new labels, errors, unresolved-source
apps/web/src/mocks/handlers.ts         # MSW: /api/editor/edits CRUD

tests/AudioMam.Tests/
├── Domain/Editor/EditNameTests.cs            # 1–80, folding, NameKey (mirrors WorkspaceName tests)
├── Domain/Editor/EditDocumentTests.cs        # well-formed JSON, size cap
├── Domain/Editor/EditTests.cs                # create, rename, replace-document upsert, per-user cap
├── Application/Editor/SaveEditTests.cs       # upsert-on-name, limit, validation
├── Application/Editor/ListGetEditTests.cs    # owner isolation, order, get/not-found
├── Application/Editor/RenameDeleteEditTests.cs
├── Catalog/EditorEndpointTests.cs            # CRUD, per-user isolation, upsert, name conflict, flag off
└── Architecture/EditorPortIsolationTests.cs  # Editor repos behind Domain ports; layers framework-free

apps/web/tests/editor/
├── edlModel.test.ts                  # append@0+snap, no-overlap, degenerate reject, frame↔time,
│                                      #   mixed sample rates, serialize/parse round-trip
├── waveform.test.ts                  # peak buckets deterministic from synthetic PCM
├── waveformView.test.tsx             # DPR-aware canvas sizing; mirrored-bar draw calls; uses
│                                      #   --waveform token (not hardcoded hex) — FR-022/SC-008
├── editorBringIn.test.tsx            # bring-in appends & draws; unsupported format error; New edit clears
├── editorArrange.test.tsx            # drag segment → no-overlap; drop file → append at 0/snap
└── editorSaveReopen.test.tsx         # save → list → reopen restores; missing source flagged; flag off
```

**Structure Decision**: Two clean seams. **(1) The engine is client-side.** Decode, peak computation and the entire EDL/segment model live in a pure-TypeScript engine under `apps/web/src/features/editor/engine/`, unit-tested without a DOM and running its heavy work in a Web Worker. This matches the constitution's "Web is the primary editing surface / in-browser PoC" mandate and reuses the Sprint-9 decode path. **(2) Persistence is a new `Editor` bounded context** modelled on the shipped Search (V9) and Workspaces (V3) contexts — an owner-scoped `Edit` aggregate whose EDL is a **client-owned, validated JSON envelope** (`EditDocument`), a Domain port, a Dapper adapter, upsert-on-name CRUD use cases, and a thin flag-gated endpoint group. One migration (`V10`) adds the single `editor.edits` table; no catalog columns are added because segments reference existing `catalog.files` ids and read `catalog.file_media` (V5) properties. Source resolution/permission happens at open time via the existing permission-scoped file endpoints (research §3/§5).

## Complexity Tracking

> One deliberate design choice, consistent with two shipped features (Workspaces V3, Search V9), recorded because it is the load-bearing decision of this sprint.

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| The EDL is a **client-owned, validated opaque JSON envelope** (`EditDocument`, jsonb) with segment/track invariants enforced in the **front-end engine**, not a server-side relational segment/track schema. | The editor is browser-first (constitution: Web is the primary editing surface; the in-browser PoC is the engine). Nothing on the server this sprint reads segments — save/reopen only round-trips the arrangement — so a relational model would be unused schema. It mirrors the shipped `WorkspaceSnapshot` and `SearchDefinition` envelopes exactly, keeping one persistence pattern across the codebase and this sprint scoped to *framework + model*. | A relational `editor.tracks` / `editor.segments` schema now would (a) add tables no server logic consumes until server-side render/export (S22/S26), (b) freeze a still-evolving model that S16–S24 will extend repeatedly, and (c) diverge from the established client-owned-envelope precedent. It is the right move when the server must interpret the EDL (export/virtual-EDL, S22/S26) and can be introduced then behind the same repository port without touching the front-end engine. |
