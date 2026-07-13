# Implementation Plan: Editor Export — Render the Current Edit to a Deliverable Audio File

**Branch**: `026-editor-segment-editing` (spec directory `029-editor-export`) | **Date**: 2026-07-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/029-editor-export/spec.md`

## Summary

Make the editor's inert **File ▸ Export** menu item real: flatten the current non-destructive EDL into one deliverable audio file and get it out. Across three prioritized stories: **(US1 / P1) download the current edit** as a chosen format (MP3 or Broadcast WAV) — the smallest, config-free "get my edit out" slice and the MVP; **(US2 / P2) export the current edit to the configured watch folder** in a chosen format, reusing feature 019's atomic/unique-named/clean-failure drop-folder handoff and recording an audit event on the saved edit; **(US3 / P3) progress + cancel** for long renders while the editor stays interactive. Format and destination are **independent** (full matrix, incl. MP3→watch-folder). The mixdown is **audibly identical to playback** — same track mix, per-track levels, phase-fixes, leading/inter-segment silence, and hard-clip on sum overflow — spanning **frame 0 → end of the last segment**, at the project sample rate, **stereo** iff any source is stereo or any phase-fix is present else **mono**, bounded by the existing **2 GiB** media cap. Export is read-only and non-destructive (Principle IV): it never mutates the edit or any source.

Technical approach — **a front-end render seam plus a thin, delivery-reusing back-end seam; one small migration for US2 only.** The browser renders the EDL to an intermediate **PCM WAV master** with an `OfflineAudioContext` that replicates the Sprint-16 playback node graph exactly (per-segment `AudioBufferSourceNode` → per-track `GainNode(dbToGain(outputLevelDb))` → destination; phase-fix baked by inverting the right channel; **no master limiter**), reusing the **pure** `playbackSchedule.buildSchedule`/`trackOutputGains` so the mix equals playback (FR-002), then encodes with the existing pure `wavEncoder.encodeWav`. The master is uploaded (multipart) to **two new `Editor`-flag-gated endpoints** under `/api/editor/exports/*` that **reuse feature 019's `IAudioTranscoder` (FFmpeg) unchanged** — activating its currently-dormant MP3 branch — to produce the final MP3/Broadcast-WAV rendition, streaming it back for a **download** or writing it to the drop-folder via the unchanged `IWatchFolderExportStore.WritePairAsync` (atomic media+XML pair, unique name) for a **watch-folder** export. Because a saved edit has **no history surface today** (save is an in-place UPSERT on `editor.edits` V10), US2's audit adds a minimal append-only **`editor.edit_history`** table (**migration V11**) with an `EditHistoryEntry` domain type + repository in the Editor bounded context — needed only for US2; **US1 requires no migration and no persistence.** No EDL envelope change (export reads the existing v5 EDL). Behind the `Editor` flag; faults contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. Back end C# / .NET 10 (DDD onion) under `src` — a **thin** delta (two endpoints, two use cases, one small aggregate + repository, one migration). Unchanged stack from features 002–028.

**Primary Dependencies**: Existing only. Front end — **Web Audio API** (`OfflineAudioContext`, `AudioBufferSourceNode`, `GainNode`), the pure Sprint-16 `playbackSchedule` + the pure `wavEncoder`, `decodeToChannels`/`mpg123-decoder` for source decode, `fetch` (multipart upload + `AbortController` cancel), Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react. **No new dependency.** Back end — existing `IAudioTranscoder`/`FfmpegAudioTranscoder`, `IWatchFolderExportStore`/`FileSystemWatchFolderExportStore`, `IEditRepository`, Dapper, EF; **no new package** (FFmpeg CLI already required by feature 019).

**Storage**: **One small migration, US2 only.** `V11__editor_edit_history.sql` adds append-only `editor.edit_history` (id, edit_id → `editor.edits`, actor_id, kind, detail `jsonb`, created_at) for watch-folder export audit. The `editor.edits` (V10) table, the opaque 32 KB `EditDocument` envelope, and the `/api/editor/edits` contract are **untouched** — the EDL is not modified or versioned by export. Rendered master + rendition are **transient** (never persisted as catalog entries). US1 (download) touches no storage.

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** pure modules first — `renderEdit` (schedule reuse, per-track gain, phase-fix inverts right only, leading-silence span, mono/stereo layout selection, gap→silence, hard-clip on overflow, 2 GiB size-cap refusal) against an injected `OfflineAudioContext` double; then component tests (Web Audio + `fetch` mocked): Export dialog format×destination matrix, download-triggers-save with correct name/extension, watch-folder result toast, empty-edit refusal, unavailable-source failure, progress + cancel leaves no artifact, flag-off hides Export. **Back end (xUnit/FluentAssertions/NSubstitute + Testcontainers):** download handler (transcode `PcmWav`→`Mp3`/`BroadcastWav`; stream/content-type/extension; Vietnamese-safe filename); watch-folder handler (fail-fast sink → 503, atomic pair, unique name, `Exported` audit appended when edit owned / skipped when `editId` absent or foreign, transcode fail → 422); `EditHistoryEntry` domain + `EditHistoryRepository` (append/list, owner scope, V11 applies); WebApplicationFactory contract tests for both endpoints (multipart happy path, 404 flag-off, 422, 503); architecture test stays green.

**Target Platform**: Evergreen browsers (Web Audio API incl. `OfflineAudioContext`). Back-end targets unchanged; FFmpeg CLI on the API host (already a feature-019 requirement).

**Project Type**: Web application monorepo — this feature touches **`apps/web/`** (the render + export UI), **`src/`** (Editor Application/Domain/Infrastructure + Api), **`infrastructure/postgres/migration/`** (one migration, US2), **`docs/api/`** (two endpoints), and **`docs/architecture/`**.

**Performance Goals**: SC-005 / Principle V — a typical broadcast-length edit exports (render + transcode + deliver) in **≤ 10 s** under normal conditions (mirrors feature 019 SC-006); longer exports show progress and stay cancellable (US3), Editor surface interactive throughout. A **render-feasibility spike** (research §1) confirms in-browser `OfflineAudioContext` render at scale within the budget and bounds memory near the 2 GiB cap, with a **chunked-render fallback** behind the same module boundary if needed.

**Constraints**: Non-destructive (Principle IV) — export only reads the EDL + sources; it never mutates them (FR-009, SC-006). Audibly faithful to playback incl. sum-and-hard-clip, no new DSP (FR-002). Full format×destination matrix (FR-003). Span frame 0 → last segment; stereo-iff-stereo/phase-fix else mono; project sample rate (FR-013). ≤ 2 GiB, refused up front (FR-014). Watch-folder path atomic/unique-named/clean-failure and audited on the saved edit, best-effort when unsaved (FR-005/FR-008). Source read-right enforcement (FR-010) happens **at client decode** — the export refuses before rendering when any source is unresolved/forbidden (`unresolvedSourceIds`); the server endpoints receive an already-authorized master and do not re-verify per-source rights (research §4). Behind the `Editor` flag; faults contained (FR-012). en+vi i18n; keyboard-operable, accessible dialog; theme-token-driven (front-end constitution §XV).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MP2) for sources; edits across the Sprint-17 ≥8-track load target for the render/perf check; single edit per export (no batch); ≥10 concurrent users unaffected (render is client-side; the server does one streamed transcode per export, like an import/export today).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Three prioritized stories, each demoable alone (US1 download; US2 watch-folder; US3 progress/cancel); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | The exported mixdown of an edit built from the fixed PCM/BWF/MP2 set plays end-to-end and matches playback (SC-002); Vietnamese-named edit exports with a safe filename | PASS |
| III | Feature Flags & Zero Regression | Reuses the `Editor` flag for the whole export surface (FR-012); the two new endpoints and the V11 audit table are **additive** (existing `/api/editor/edits`, import, delivery contracts unchanged); faults contained to the panel; existing suites stay green | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — export is read-only; it renders from the EDL + sources and never mutates the edit, its segments/markers, or any source bytes (FR-009, SC-006). No undo-eligible operation is introduced (nothing to push on Sprint-16 history); auto-save/crash-recovery stays deferred to S24 | PASS |
| V | Performance Budgets | **Gated.** SC-005 sets the ≤10 s budget; a **render-feasibility spike** (research §1) proves in-browser render within budget and bounds memory near the 2 GiB cap BEFORE the feature is done, with a chunked-render fallback; render reuses the pure schedule so cost is O(frames) | PASS (gate carried; spike scheduled) |
| VI | Repository Architecture & API-First | **Two new HTTP endpoints** `POST /api/editor/exports/download` + `/watch-folder` documented in `docs/api/audiomam-api.openapi.yaml` + `contracts/editor-exports.openapi.yaml` in the same change set; **one migration** `infrastructure/postgres/migration/V11__editor_edit_history.sql` (US2); back-end by layer under `src/`, front-end under `apps/` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for editor export (client render → transcode → deliver) + the edit-history surface + the two endpoints; manual UI checklist before done | PASS |
| VIII | Test-First | Pure `renderEdit` + both back-end (handlers, `EditHistoryEntry`, endpoints) and FE component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: A **thin, layered** change in the **Editor** bounded context, reusing the Catalog delivery ports without coupling. Domain: a new small aggregate `EditHistoryEntry` (immutable, factory `Exported(...)`) + `IEditHistoryRepository` port — no change to `Edit`/`EditDocument`. Application: `ExportEditDownloadHandler` (orchestrates `IAudioTranscoder`) and `ExportEditToWatchFolderHandler` (orchestrates `IWatchFolderExportStore` + `IAudioTranscoder` + `IEditRepository` + `IEditHistoryRepository` + `IUnitOfWork` + `TimeProvider`), mirroring `ExportFileHandler`'s fail-fast → transcode → write → audit sequence; no logic in endpoints. Infrastructure: Dapper `EditHistoryRepository`; migration V11. Presentation: two thin multipart endpoints translating form→command→problem-details, reusing the existing `TranscodeFailedException`→422 / `ExportSinkUnavailableException`→503 mapping. **No violation** — dependencies point inward; the Editor context reuses Catalog *ports* (interfaces), not Catalog internals; persistence ignorance preserved.

**Front-end (constitution-frontend.md + §XV)**: A visible **Export button** in the editor toolbar (`EditToolbar`, next to Save, disabled when the edit is empty) is the primary entry point, and the File ▸ Export menu item goes live — both open a new `ExportDialog` (format radio: MP3 / Broadcast WAV; destination radio: Download / Watch folder; progress + Cancel), reusing shared shadcn/ui dialog + design-system theme tokens, keyboard-operable, accessible labels, en+vi i18n. The render/mix + WAV encoding live in a **pure/glue engine module** (`engine/renderEdit.ts`) reusing the pure `playbackSchedule` + `wavEncoder`, unit-tested with an injected `OfflineAudioContext`; orchestration (`exportEdit.ts`) and a small `apiClient` addition handle upload/download/cancel; no persisted state (in-flight export state is dialog-local). **No violations.**

**Result**: No violations pre-design. Deliberate choices (client-side render reusing the exact playback graph; always-transcode-server-side for one canonical rendition definition; a new minimal edit-history surface for US2 audit; whole-edit-only, no new DSP) are recorded in Complexity Tracking, consistent with research §1–§10.

## Project Structure

### Documentation (this feature)

```text
specs/029-editor-export/
├── plan.md              # This file
├── research.md          # Phase 0 output (client render, delivery reuse, audit surface, spike)
├── data-model.md        # Phase 1 output (rendered master, rendition, edit-history, no EDL change)
├── quickstart.md        # Phase 1 output (manual validation per story)
├── contracts/
│   └── editor-exports.openapi.yaml   # NEW: POST /api/editor/exports/download + /watch-folder
├── checklists/
│   └── requirements.md               # Spec quality checklist (from /speckit-specify, clarified ×3)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/
├── engine/renderEdit.ts              # NEW pure/glue: render(edl, resolver, OfflineCtxFactory) → PCM WAV
│                                      #   Uint8Array. Reuses buildSchedule/trackOutputGains + the S16 node
│                                      #   recipe (per-seg source → per-track gain → destination; phase-fix
│                                      #   inverts right); channel layout (stereo iff any stereo/phase-fix);
│                                      #   span frame0→last seg; encodeWav; size-cap guard (wavByteLength>2GiB)
├── exportEdit.ts                     # NEW glue: orchestrate decode→render→upload; download vs watch-folder;
│                                      #   AbortController cancel; progress stages; error→i18n
├── ExportDialog.tsx                  # NEW: format (MP3/BWF) × destination (Download/Watch folder) picker,
│                                      #   progress + Cancel; theme tokens; a11y; en+vi
├── EditToolbar.tsx                   # EDIT: add a visible Export button (Upload icon) next to Save →
│                                      #   opens ExportDialog; disabled when the edit is empty (FR-001)
├── EditorMenuBar.tsx                 # EDIT: File ▸ Export becomes live (was noop) → opens ExportDialog
└── engine/wavEncoder.ts              # (reused unchanged: encodeWav / wavByteLength)

apps/web/src/lib/apiClient.ts         # EDIT: exportEditDownload(blob, format, name) → Blob;
                                      #   exportEditToWatchFolder(blob, format, name, editId?) → ExportResult
apps/web/src/features/editor/api.ts   # EDIT: useExportEditToWatchFolder mutation (invalidate edit history)

apps/web/src/i18n/locales/{en,vi}.json # EDIT: export menu/dialog, format+destination labels, progress,
                                       #   cancel, done toast, empty/unavailable/sink/too-large errors

apps/web/tests/editor/
├── renderEdit.test.ts                # NEW: schedule reuse; per-track gain; phase-fix right-only; leading
│                                      #   silence; mono/stereo layout; gap→silence; hard-clip; size-cap refuse
├── exportDialog.test.tsx             # NEW: format×destination matrix; download save name/ext; watch-folder
│                                      #   toast; empty disabled; unavailable-source fail; progress+cancel; flag
└── exportEdit.test.ts                # NEW: orchestration stages; cancel aborts; error mapping

src/AudioMam.Domain/Editor/
├── EditHistoryEntry.cs               # NEW: immutable entry; EditHistoryKind.Exported; factory Exported(...)
└── Ports/IEditHistoryRepository.cs   # NEW: AppendAsync / ListAsync (owner-scoped)

src/AudioMam.Application/Editor/
├── ExportEditDownload/ExportEditDownload.cs      # NEW: command + handler (transcode → stream DTO)
├── ExportEditToWatchFolder/ExportEditToWatchFolder.cs # NEW: command + handler (fail-fast → transcode →
│                                                  #   WritePairAsync → audit; EditExportResultDto {mp3|bwf})
└── Editor/Mapping/EditExportSidecarWriter.cs     # NEW: minimal <DaletFile> Name + Technical for the pair

src/AudioMam.Infrastructure/Persistence/EditHistoryRepository.cs # NEW: Dapper append/list (editor.edit_history)
src/AudioMam.Api/Endpoints/EditorEndpoints.cs     # EDIT: POST /exports/download + /exports/watch-folder
                                                  #   (multipart, Editor-flag group, reuse Guard/OwnerId)
src/AudioMam.Api/Program.cs                        # EDIT: register EditHistoryRepository + the two handlers

infrastructure/postgres/migration/V11__editor_edit_history.sql  # NEW (US2): append-only editor.edit_history

tests/AudioMam.Tests/
├── Domain/Editor/EditHistoryEntryTests.cs         # NEW: immutable; Exported factory; wire round-trip
├── Application/Editor/ExportEditDownloadTests.cs   # NEW: transcode PcmWav→Mp3/BWF; filename; errors
├── Application/Editor/ExportEditToWatchFolderTests.cs # NEW: fail-fast, atomic pair, unique name, audit
│                                                   #   append/skip, transcode/sink errors
└── Editor/ExportEditEndpointTests.cs               # NEW: multipart contract; 404 flag-off; 422; 503

docs/api/audiomam-api.openapi.yaml     # EDIT: add POST /editor/exports/download + /editor/exports/watch-folder
docs/architecture/overview.md          # EDIT: editor export (client render → transcode → deliver) +
                                       #   edit-history surface + the two endpoints
```

**Structure Decision**: Two seams. **On the front end** (the render bulk): a pure/glue `renderEdit.ts` that reuses the exact Sprint-16 playback schedule + node recipe and the pure `wavEncoder` to produce a PCM WAV master, an `exportEdit.ts` orchestrator (decode → render → upload → deliver, with cancel), and a single `ExportDialog` reachable from the now-live File ▸ Export — no persisted state. **On the back end** (thin, delivery-reusing): two `Editor`-flag-gated multipart endpoints that reuse feature 019's `IAudioTranscoder` and `IWatchFolderExportStore` **ports** unchanged, one download handler (transcode → stream) and one watch-folder handler (fail-fast → transcode → atomic pair → audit), plus the **only genuinely new persistence** — a minimal append-only `editor.edit_history` surface (domain entry + Dapper repo + migration V11) that exists **solely for US2's audit** and is untouched by US1. The EDL, its envelope, and the existing editor/delivery contracts are unchanged.

## Complexity Tracking

> Four deliberate design choices, each consistent with the clarified spec and the layered architecture (research §1–§10).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Render the EDL client-side (`OfflineAudioContext`) reusing the exact playback graph**, not server-side. | "Audibly identical to playback" (FR-002, SC-002) is *structural* when the render reuses the pure schedule + the same node recipe; and the server deliberately never parses the opaque EDL envelope (no decode/mix stack). | Server-side EDL render duplicates the entire playback engine and forces the server to parse the client-owned envelope it is designed to treat as opaque. |
| **Always transcode the master server-side via the existing FFmpeg path** — for both formats and both destinations. | One canonical definition of "Broadcast WAV" (bext) and MP3, one code path, fully DRY; adding a format later = one `TranscodeFormat` value + args (FR-006, SC-007). MP3 needs FFmpeg regardless. | Client-side WAV short-circuit forks the "Broadcast WAV" definition (plain PCM vs bext) and duplicates a WAV writer; the round-trip is acceptable within the typical-edit budget and the 2 GiB worst case is a bounded edge. |
| **Add a minimal append-only `editor.edit_history` surface (migration V11) for the watch-folder audit**, scoped to US2 only. | FR-008 records exports on the *edit's* history; saved edits have none today (in-place UPSERT). The subject of the export is the edit, not its source files (clarified). US1 needs no migration. | Logging against each source `FileEntry` history is semantically wrong/noisy (rejected by clarification); no-audit violates FR-008; versioning `editor.edits` is a heavier change than an append-only side table. |
| **Whole-edit render only, no new DSP; sum-and-hard-clip like playback.** | Faithful-to-playback keeps SC-002 an equality check; loudness/normalize and stem/selection export are explicitly out of scope (feature 021+). | A master limiter/normalizer is new DSP that diverges from playback (violates FR-002); per-track/selection export is deferred scope with no contract impact. |
