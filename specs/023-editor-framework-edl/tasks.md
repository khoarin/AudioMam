---
description: "Task list for feature 023 — Editor Framework & EDL Model"
---

# Tasks: Editor Framework & EDL Model

**Input**: Design documents from `specs/023-editor-framework-edl/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/editor-edl.openapi.yaml](contracts/editor-edl.openapi.yaml), [quickstart.md](quickstart.md)

**Tests**: REQUIRED — the constitution mandates Test-First (Principle VIII, NON-NEGOTIABLE). Every test task is written and seen to FAIL before its implementation task.

**Organization**: Tasks are grouped by user story (US1 P1 → US2 P2 → US3 P3) so each is independently implementable and testable. Sprint 15 delivers the editor framework + EDL model; playback (S16), tracks (S17), and segment editing (S18) are out of scope.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (setup, foundational, polish carry no story label)
- Paths are repo-relative and exact.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Scaffolding so both streams (front-end engine, back-end context) can begin.

- [X] T001 [P] Scaffold front-end editor dirs: create `apps/web/src/features/editor/engine/` and the test dir `apps/web/tests/editor/` (placeholders as needed)
- [ ] T002 [P] Scaffold back-end Editor context dirs: `src/AudioMam.Domain/Editor/{ValueObjects,Ports}`, `src/AudioMam.Application/Editor/`, and `tests/AudioMam.Tests/{Domain,Application}/Editor/`
- [X] T003 [P] Add `editor.*` i18n key namespace stubs (actions/errors) in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`
- [X] T004 Confirm the `Editor` feature flag is present in `src/AudioMam.Api/appsettings.json` (already `true`) and note the flag-off override used by contract tests

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The pure EDL engine + working-edit store + panel shell that ALL three stories consume.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T005 Write FAILING unit tests for the EDL model in `apps/web/tests/editor/edlModel.test.ts` — `newEdit`; `addSegmentAtStart` (default time 0 + snap-forward to earliest non-overlapping position); `moveSegment` (gaps allowed, no overlap); `removeSegment`; degenerate/zero-negative-length rejection; `framesToSeconds`/`secondsToFrames`; mixed sample rates; `serialize(parse(x)) === x` and unknown-`version` rejection (data-model §3)
- [X] T006 Implement the pure EDL model (types + `(edl, action) => edl` transitions, sample-frame arithmetic, invariants) in `apps/web/src/features/editor/engine/edlModel.ts` to pass T005 (no React, no new dependency — research §10)
- [X] T007 [P] Implement the Zod schema for the EDL envelope (v1) in `apps/web/src/features/editor/editorSchemas.ts` (used by `parse` and by load-time validation)
- [X] T008 Implement the working-edit Zustand store in `apps/web/src/features/editor/editorStore.ts` (current edit, `newEdit`, `addSegment`, `moveSegment`, `removeSegment`, `loadEdit`, dirty flag, unresolved-source flags) consuming `edlModel`
- [X] T009 Wire `EditorPanel` to render the current edit from the store behind the `Editor` flag and remove the Sprint-3A mock content in `apps/web/src/features/editor/EditorPanel.tsx` (empty-edit state renders cleanly)
- [X] T010 Render tracks + a shared time ruler from the current edit in `apps/web/src/features/editor/EditorTimeline.tsx` (reads `edlModel` frame↔time conversion)

**Checkpoint**: Editor panel opens (flag on) showing an empty edit; the EDL engine is fully unit-tested.

---

## Phase 3: User Story 1 — Bring a file in and see its waveform (Priority: P1) 🎯 MVP

**Goal**: Bring a catalog audio file into the editor and render its waveform in the mockup's beautiful style.

**Independent Test**: With the flag on, bring each sample format (PCM WAV, BWF, MP2) into the editor → a correct, mockup-styled waveform draws on a ruler matching the file's duration; unsupported files error non-destructively; "New edit" clears.

### Tests for User Story 1 (write first, must FAIL)

- [X] T011 [P] [US1] FAILING tests for peak computation in `apps/web/tests/editor/waveform.test.ts` — deterministic min/max buckets from a synthetic `Float32Array`; mono + stereo reduction
- [X] T012 [P] [US1] FAILING render tests in `apps/web/tests/editor/waveformView.test.tsx` — DPR-aware canvas sizing, mirrored-bar draw calls, color sourced from the `--waveform` token (not hardcoded hex) (FR-022/SC-008)
- [X] T013 [P] [US1] FAILING component tests in `apps/web/tests/editor/editorBringIn.test.tsx` — bring-in appends first segment at time 0 and draws (each format via MSW); unsupported/undecodable → localized error, current edit intact; "New edit" clears with no stale artifacts; **bring-in of a withheld/forbidden source is rejected** without surfacing its media (FR-019, remediation G3)
- [X] T013a [P] [US1] FAILING fault-containment test in `apps/web/tests/editor/editorFaultContainment.test.tsx` — a thrown decode/render/store error is caught by the editor error boundary and kept **inside the Editor panel**; the surrounding shell (browse/import/metadata/search regions) stays mounted and interactive (FR-018, remediation G1)

### Implementation for User Story 1

- [X] T014 [US1] Implement source decode + min/max peak computation in `apps/web/src/features/editor/engine/waveform.ts` — native `decodeAudioData` for wav/bwf, `mpg123-decoder` for mp2 (reuse `features/catalog/browser/audio/previewEngine.ts` approach) — to pass T011
- [X] T015 [US1] Move decode + peak compute off the main thread in `apps/web/src/features/editor/engine/waveformWorker.ts` (Web Worker; OffscreenCanvas-ready for the long-file path — SC-006)
- [X] T016 [US1] Implement `WaveformView` (DPR-aware `<canvas>`, mirrored min/max bars from peaks, `--waveform` token, correct in dark + light) in `apps/web/src/features/editor/WaveformView.tsx` — to pass T012
- [X] T017 [US1] Implement `SegmentBlock` (rounded tinted `.clip` block + accent edge + name label, hosts `WaveformView`, token-driven) in `apps/web/src/features/editor/SegmentBlock.tsx`; render segments in `EditorTimeline`
- [X] T018 [US1] Add an "Open in editor" action to the folder tree / file browser / search row menus dispatching to `editorStore.addSegment` in `apps/web/src/features/catalog/` (reuse existing row-action components)
- [X] T019 [US1] Wire the bring-in flow in `editorStore`/`EditorPanel`: resolve source `MediaInfo` → `addSegment` (whole file, `out = round(durationMs/1000 × sampleRateHz)`) → run the waveform worker → render; unsupported/undecodable surfaces a localized message without corrupting the edit (FR-005)
- [X] T019a [US1] Wrap the editor surface in an error boundary in `apps/web/src/features/editor/EditorErrorBoundary.tsx` and apply it in `EditorPanel.tsx` so any editor fault (decode/render/store) is contained to the panel and never unmounts or blocks the rest of the shell (FR-018, remediation G1) — to pass T013a
- [X] T020 [US1] Add the "New edit" action in `apps/web/src/features/editor/EditToolbar.tsx` calling `editorStore.newEdit`
- [X] T021 [US1] Add en/vi i18n strings for bring-in / new-edit / decode errors in `apps/web/src/i18n/locales/en.json` and `vi.json`
- [ ] T022 [US1] Performance spike (Principle V gate): measure decode + peaks + first paint for all sample formats and a long-duration file; confirm ~2 s / no UI freeze (SC-006); record the numbers in the PR / architecture note

**Checkpoint**: MVP — a file can be brought in and its waveform renders beautifully within budget.

---

## Phase 4: User Story 2 — Build a non-destructive edit from segments (Priority: P2)

**Goal**: Add multiple sources as segments (drag-in), arrange them non-overlapping on the timeline, source bytes untouched.

**Independent Test**: With one segment present, drag a second file onto the panel → new segment at time 0 snapping forward; drag a segment → gaps allowed, overlap prevented; referenced sources unchanged on disk.

### Tests for User Story 2 (write first, must FAIL)

- [X] T023 [P] [US2] FAILING component tests in `apps/web/tests/editor/editorArrange.test.tsx` — drop a catalog file → appends a segment (time 0, snap-forward); drag a segment → gaps allowed but overlap prevented; a bring-in/arrange sequence issues no write to any source

### Implementation for User Story 2

- [X] T024 [US2] Implement `EditDropZone` accepting a catalog file drag → `editorStore.addSegment` in `apps/web/src/features/editor/EditDropZone.tsx` (reuse the existing catalog file drag payload from spec 020 if present, else add a minimal payload) (FR-008)
- [X] T025 [US2] Implement segment drag-to-reposition in `SegmentBlock`/`EditorTimeline` calling `editorStore.moveSegment` (no-overlap + snap enforced by `edlModel`) (FR-009)
- [X] T026 [US2] Render multi-segment / multi-source arrangements and surface snap/reject feedback for overlap and degenerate placement in `EditorTimeline`
- [X] T027 [US2] Confirm the non-destructive guarantee (editor only reads `GET /api/files/{id}/media`; issues no source writes) — assert in T023 and add a manual note (FR-007, SC-003)

**Checkpoint**: US1 + US2 work — compose a non-destructive multi-segment edit.

---

## Phase 5: User Story 3 — Save an edit and reopen it later (Priority: P3)

**Goal**: Persist the EDL server-side (new `Editor` bounded context), private per user, name-unique upsert; reopen restores the arrangement; missing sources flagged.

**Independent Test**: Build an edit → Save `My Edit` → New edit → Open `My Edit` restores identically; re-save same name upserts (no dup); delete a source then reopen → resolvable segments load, unresolved flagged; a second user cannot see it.

### Tests for User Story 3 (write first, must FAIL)

- [X] T028 [P] [US3] FAILING Domain tests for `EditName` (1–80, trim, `NameKey` folding) in `tests/AudioMam.Tests/Domain/Editor/EditNameTests.cs`
- [X] T029 [P] [US3] FAILING Domain tests for `EditDocument` (well-formed JSON, 32 KB cap) in `tests/AudioMam.Tests/Domain/Editor/EditDocumentTests.cs`
- [X] T030 [P] [US3] FAILING Domain tests for the `Edit` aggregate (create, rename, `ReplaceDocument` upsert, `MaxPerUser`) in `tests/AudioMam.Tests/Domain/Editor/EditTests.cs`
- [X] T031 [P] [US3] FAILING Application tests for `SaveEdit` (upsert-on-name, limit, validation) in `tests/AudioMam.Tests/Application/Editor/SaveEditTests.cs`
- [X] T032 [P] [US3] FAILING Application tests for `ListEdits`/`GetEdit` (owner isolation, newest-first order, not-found) in `tests/AudioMam.Tests/Application/Editor/ListGetEditTests.cs`
- [X] T033 [P] [US3] FAILING Application tests for `RenameEdit`/`DeleteEdit` (rename conflict, idempotent delete) in `tests/AudioMam.Tests/Application/Editor/RenameDeleteEditTests.cs`
- [X] T034 [P] [US3] FAILING contract tests for `/api/editor/edits` (CRUD, per-user isolation, upsert → 200 not dup, name conflict → 409, flag-off → 404) in `tests/AudioMam.Tests/Catalog/EditorEndpointTests.cs`
- [X] T035 [P] [US3] FAILING architecture test (Editor repos behind Domain ports; Application/Domain framework-free) in `tests/AudioMam.Tests/Architecture/EditorPortIsolationTests.cs`
- [X] T036 [P] [US3] FAILING front-end tests in `apps/web/tests/editor/editorSaveReopen.test.tsx` — save → list → reopen restores segments/refs/offsets/positions; re-save same name upserts (no dup); missing source flagged; flag-off hides the surface; **a Vietnamese edit name round-trips unchanged through save→list→reopen** (FR-020, remediation G2)

### Implementation for User Story 3 — back end

- [X] T037 [US3] Migration `infrastructure/postgres/migration/V10__editor_edits.sql` — `CREATE SCHEMA editor`; `editor.edits` (id, owner_id, name 1–80, name_key, document jsonb, created_at, updated_at); `ux_editor_edits_owner_namekey (owner_id, name_key)`; `ix_editor_edits_owner (owner_id, updated_at DESC)` (data-model §2)
- [X] T038 [P] [US3] Value objects `EditId` (`ValueObjects/Ids.cs`), `EditName` (`ValueObjects/EditName.cs`), `EditDocument` (`ValueObjects/EditDocument.cs`) in `src/AudioMam.Domain/Editor/` (mirror `WorkspaceName`/`SearchDefinition`) — to pass T028/T029
- [X] T039 [US3] `Edit` aggregate (`Create`/`Rename`/`ReplaceDocument`/`MaxPerUser=50`) in `src/AudioMam.Domain/Editor/Edit.cs` — to pass T030
- [X] T040 [US3] `IEditRepository` port (ListByOwner/Get/FindByOwnerAndNameKey/CountByOwner/Add/Update/Delete) in `src/AudioMam.Domain/Editor/Ports/IEditRepository.cs`
- [X] T041 [P] [US3] `EditorDtos` (EditSummaryDto, EditDto), `Mapping/EditMappings.cs`, `EditorErrors` (EditNotFound/DuplicateEditName/EditLimitReached) in `src/AudioMam.Application/Editor/`
- [X] T042 [US3] Use cases `SaveEdit`/`ListEdits`/`GetEdit`/`RenameEdit`/`DeleteEdit` in `src/AudioMam.Application/Editor/*/` — to pass T031/T032/T033
- [X] T043 [US3] `EditRepository` Dapper adapter in `src/AudioMam.Infrastructure/Persistence/EditRepository.cs` (mirror `SearchProfileRepository`; owner-scoped upsert on name_key)
- [X] T044 [US3] Register use cases + `IEditRepository` in `src/AudioMam.Infrastructure/Persistence/DependencyInjection.cs`
- [X] T045 [US3] `EditorEndpoints.MapEditorEndpoints` (`/api/editor/edits`(+`/{id}`), `RequireAuthorization` + `Editor`-flag filter → 404 off, RFC 7807 problems) in `src/AudioMam.Api/Endpoints/EditorEndpoints.cs`; map it in `Program`/`Configuration` — to pass T034
- [X] T046 [US3] Merge `contracts/editor-edl.openapi.yaml` into `docs/api/audiomam-api.openapi.yaml` (Principle VI)

### Implementation for User Story 3 — front end

- [X] T047 [US3] Editor edit client fns/types (list/save/get/rename/delete) in `apps/web/src/lib/apiClient.ts`; add `editor.edit.not_found`/`name_conflict`/`limit_reached` to `apps/web/src/lib/errors.ts`
- [X] T048 [US3] TanStack Query hooks for saved edits in `apps/web/src/features/editor/api.ts`
- [X] T049 [US3] MSW handlers for `/api/editor/edits` CRUD in `apps/web/src/mocks/handlers.ts`
- [X] T050 [US3] `SavedEditsMenu` (list/open/rename/delete) and Save(name)/Open actions in `EditToolbar` in `apps/web/src/features/editor/SavedEditsMenu.tsx` and `EditToolbar.tsx`
- [X] T051 [US3] Open-time source resolution + unresolved-source flagging in `editorStore.loadEdit` — resolve segment `sourceFileId`s via the existing permission-scoped file endpoints; flag missing/withheld without failing the load (FR-015) — to pass T036
- [X] T052 [US3] Add en/vi i18n strings for save/open/rename/delete/unresolved-source in `apps/web/src/i18n/locales/en.json` and `vi.json`

**Checkpoint**: All three stories work independently; the EDL survives save/reopen.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T053 Apply the V10 migration on dev/staging BEFORE restarting the API (else new endpoints 500), then smoke `/api/editor/edits`
- [X] T054 [P] Update `docs/architecture/overview.md` with the Editor sprint section (client-side engine, EDL envelope, `Editor` bounded context)
- [ ] T055 Waveform visual review against `docs/mockup/edit-page.html` in dark AND light themes; capture screenshots (SC-008 / FR-022)
- [ ] T056 Run `quickstart.md` end-to-end (US1–US3 + flag-off + regression)
- [X] T057 [P] Generate the manual UI test checklist via `/speckit-checklist` (constitution DoD)
- [X] T058 Full regression: `dotnet test` and (in `apps/web`) `pnpm test` green; confirm no editor surface leaks when the flag is off

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (P1)** → no dependencies.
- **Foundational (P2)** → after Setup; **blocks all user stories** (the EDL engine + store + panel shell).
- **US1 (P3)** → after Foundational.
- **US2 (P4)** → after Foundational; builds on US1's bring-in/waveform (spec US2 independent test opens a file first).
- **US3 (P5)** → after Foundational; back-end sub-phase is fully independent of US1/US2; the FE save/open UI builds on an existing edit.
- **Polish (P6)** → after the desired stories are complete.

### Within each story

- Test tasks precede their implementation (Principle VIII — confirm red first).
- Back end: Domain → Application → Infrastructure → Api → OpenAPI.
- Front end: engine → view → store wiring → actions/i18n.

### Parallel opportunities

- Setup: T001–T003 in parallel.
- Foundational: T007 parallel with T006 (different files); T005 first.
- US1 tests T011/T012/T013/T013a in parallel; then T014→T015, T016, T017 (T016/T017 parallelizable after T014); T019a (error boundary) after T019.
- US3 tests T028–T036 all in parallel (different files); Domain VOs T038 parallel; DTOs T041 parallel.
- US3 back end and US3 front end can proceed in parallel once the contract (OpenAPI + MSW) is fixed.

---

## Parallel Example: User Story 3 (test-first)

```bash
# Launch the failing test suite together, confirm RED, then implement:
Task: "Domain EditName tests — tests/AudioMam.Tests/Domain/Editor/EditNameTests.cs"
Task: "Domain EditDocument tests — tests/AudioMam.Tests/Domain/Editor/EditDocumentTests.cs"
Task: "Domain Edit aggregate tests — tests/AudioMam.Tests/Domain/Editor/EditTests.cs"
Task: "Application SaveEdit tests — tests/AudioMam.Tests/Application/Editor/SaveEditTests.cs"
Task: "Contract tests — tests/AudioMam.Tests/Catalog/EditorEndpointTests.cs"
Task: "Architecture test — tests/AudioMam.Tests/Architecture/EditorPortIsolationTests.cs"
Task: "FE save/reopen tests — apps/web/tests/editor/editorSaveReopen.test.tsx"
```

---

## Implementation Strategy

### MVP first (US1 only)

1. Phase 1 Setup → Phase 2 Foundational → Phase 3 US1.
2. **STOP and VALIDATE**: bring in each sample format, confirm the mockup-styled waveform and the perf budget.
3. Demo the MVP (a working, beautiful, non-destructive viewer with the EDL engine underneath).

### Incremental delivery

1. Foundation ready → US1 (bring-in + waveform, MVP) → demo.
2. US2 (drag-in + arrange, non-overlap) → demo.
3. US3 (save/reopen via the `Editor` context) → demo.
4. Polish (docs, visual review, checklist, regression).

### Parallel team strategy

After Foundational: Dev A → US1 (engine/waveform), Dev B → US3 back end (bounded context + contract), Dev C → US2 (arrange) then US3 front end. The fixed OpenAPI + MSW contract lets FE and BE for US3 run concurrently.

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- Confirm every test FAILS before implementing (Principle VIII).
- No new application dependency (research §1/§9/§10): reuse `mpg123-decoder` + Web Audio; bespoke canvas + bespoke EDL model; Immer/zundo deferred to S16.
- Non-destructive is a hard invariant (Principle IV): the editor only reads sources; it never writes media/metadata.
- Migrate before restart (project memory): apply V10 before the API comes up on any environment.
- Out of scope (do not build): playback/transport, undo/redo, tracks add/delete, cut/copy/paste, effects — S16–S24.
