# Tasks: Editor Crossfade & Merge, Save File & Virtual EDL

**Input**: Design documents from `/specs/032-editor-crossfade-merge-save/`

**Prerequisites**: plan.md, spec.md (5 user stories), research.md (§1–§9), data-model.md, contracts/ (edl-envelope-v7.md, catalog-save-and-edl.openapi.yaml), quickstart.md

**Tests**: REQUIRED — constitution Principle VIII (Test-First, NON-NEGOTIABLE): every test task is written and seen failing BEFORE its implementation task.

**Organization**: Phases 3–7 = one user story each, in priority order (US1 P1, US2 P1, US3 P2, US4 P2, US5 P3); each phase is independently completable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1 crossfade · US2 merge · US3 save-into-catalog · US4 virtual EDL · US5 overwrite

## Phase 1: Setup

**Purpose**: Zero-regression baseline (Principle III) — no new tooling or dependencies this sprint.

- [X] T001 Run both suites green as the pre-change baseline: `apps/web` → `npx vitest run`; back end → `dotnet test tests/AudioMam.Tests` (Docker required for Testcontainers). Record any pre-existing failure before touching code. ✅ Baseline 2026-07-13: FE 852/852 (161 files) green; BE 635/635 green (pre-existing CS8604 warning in ReferenceDataEndpointsTests.cs:151 only).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Envelope v7 (consumed by US1/US2/US4) and the range/segment renderer (consumed by US2/US3). Pure front-end engine work; no server dependency — US1 can start the moment this phase is done.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 [P] Write failing envelope-v7 round-trip tests in `apps/web/tests/editor/envelopeV7RoundTrip.test.ts`: v7 parse/serialize identity; v1–v6 docs upgrade to v7 with the four new fields absent (⇒ linear / no crossfade / `sourceKind: 'file'`); `crossfadeCurve` with zero overlap canonicalized away on serialize; version union accepts 1..7; invalid enum values rejected (contracts/edl-envelope-v7.md)
- [X] T003 [P] Write failing range/segment-render tests in `apps/web/tests/editor/renderRange.test.ts` (injected `OfflineAudioContext` double, per `renderEdit.test.ts` conventions): `renderRange(edl, start, end)` renders a frame-exact all-tracks mixdown of the span (per-track levels applied, gaps silent, hard-clip on sum); `renderSegment` renders one segment **solo** with its v6 processing and own fades only (a boundary crossfade with a neighbour is NOT included); optional segment-filter arg (US2's merge render) includes only listed segments; 2 GiB cap refusal
- [X] T004 Implement envelope v7 in `apps/web/src/features/editor/engine/edlModel.ts`: `EDL_VERSION = 7`; `FadeCurve = 'linear' | 'logarithmic' | 'sinusoidal'`; `Segment` += `crossfadeCurve?`, `fadeInCurve?`, `fadeOutCurve?`, `sourceKind?: 'file' | 'asset'`; `upgradeV6ToV7` chained in `parse` (accept 1..7, write 7); serialize canonicalization; `validateEdl` enum checks — T002 green; **all existing edlModel suites untouched**
- [X] T005 Extend the Zod mirror in `apps/web/src/features/editor/editorSchemas.ts`: `segmentSchema` += the four optional enum fields; `edlDocumentSchema.version` union accepts literals 1..7 — remainder of T002 green
- [X] T006 Implement `renderRange` / `renderSegment` (+ segment-filter option) in `apps/web/src/features/editor/engine/renderEdit.ts`, reusing `buildSchedule` + the existing offline node recipe and cap/layout rules — T003 green

**Checkpoint**: Envelope v7 parses/saves; range rendering works — user story phases can begin (US1/US5 need no server at all).

---

## Phase 3: User Story 1 — Crossfade two adjacent segments with duration + curve (Priority: P1) 🎯 MVP

**Goal**: Overlap-iff-crossfade invariant; create/adjust/remove crossfades (auto-pull on abut); three curves (linear/log/sinusoidal equal-power) on crossfades AND plain Sprint-21 fades; click-free curved playback and export.

**Independent Test**: quickstart §US1 — overlap or abut two segments → crossfade → smooth join, switch all 3 curves audibly/visually, duration clamps, locked refusal, single undo steps, save/reopen intact, pre-v7 docs reopen with hard cuts (roadmap: "3 crossfade types").

### Tests for User Story 1 (write first, confirm RED)

- [X] T007 [P] [US1] Write failing invariant + crossfade-op tests in `apps/web/tests/editor/edlModelV7.test.ts`: `validateEdl` allows overlap only between consecutive segments where the later has `crossfadeCurve` and overlap ≤ min(segmentLength both); non-consecutive overlap still throws `SegmentOverlapError`; chain rule (`overlapIn + overlapOut ≤ length`); fade exclusivity at a crossfaded join (incoming `fadeInFrames`/outgoing `fadeOutFrames` forced 0); **identity regression: documents with no `crossfadeCurve` validate/behave exactly as v6**; `createCrossfade` (existing overlap ⇒ set curve; abutting ⇒ pull incoming earlier by D clamped to the free gap before it and to the shorter segment; no room ⇒ refuse unchanged; locked either side ⇒ refuse; clears own fades at the join); `setCrossfadeDuration` (moves incoming, clamps, 0 ⇒ remove); `setCrossfadeCurve`; `removeCrossfade` (push back to abut; refuse when pushing collides); `setFadeCurve` (batch refs, locked skipped)
- [X] T008 [P] [US1] Write failing curve-table tests in `apps/web/tests/editor/curves.test.ts`: sinusoidal fade-out/in tables satisfy out² + in² ≈ 1 at every sample (equal power); linear table is the identity ramp; logarithmic is monotonic, reaches 0 and 1 at the ends; tables cached per (curve, direction); length 1k
- [X] T009 [P] [US1] Write failing schedule-translation tests in `apps/web/tests/editor/playbackScheduleV7.test.ts`: `ScheduleEntry` carries `fadeInCurve`/`fadeOutCurve`; `buildSchedule` compiles a crossfaded pair into complementary curved fades (outgoing `fadeOutSeconds = D` + curve, incoming `fadeInSeconds = D` + curve) with both overlapping entries emitted; plain fade curves pass through; mid-fade playhead start slices durations for curved fades exactly as linear
- [X] T010 [P] [US1] Write failing export-parity tests in `apps/web/tests/editor/renderEditV7.test.ts`: the offline graph applies curved fades/crossfades (via injected context recording `setValueCurveAtTime` calls with the §2 tables); crossfade + stretch on the same pair renders at timeline durations; linear-only docs never call `setValueCurveAtTime` (zero-regression)
- [X] T011 [P] [US1] Write failing flow tests in `apps/web/tests/editor/crossfadeFlow.test.tsx` (RTL + MSW): select incoming segment of an abutting pair → Crossfade action creates the overlap + renders the join shape; switching linear→logarithmic→sinusoidal updates model + visuals; duration field/drag clamps to the shorter segment; locked segment shows the refusal notice; each gesture is ONE undo step and undo/redo restore exactly; save→reopen keeps crossfade/curves; a v6 document reopens with hard cuts and linear fades

### Implementation for User Story 1

- [X] T012 [US1] Implement the invariant + crossfade ops in `apps/web/src/features/editor/engine/edlModel.ts`: relax `validateTrackSegments` to overlap-iff-crossfade (data-model §2); extend `validateSegmentProcessing` with the join-exclusivity rules; add `createCrossfade`, `setCrossfadeDuration`, `setCrossfadeCurve`, `removeCrossfade`, `setFadeCurve` (all locked-guarded, all return unchanged edl on refusal) — T007 green; existing suites still green
- [X] T013 [P] [US1] Implement curve tables in `apps/web/src/features/editor/engine/curves.ts`: `fadeTable(curve, direction, n = 1024)` → cached `Float32Array` (sinusoidal = cos/sin equal-power; logarithmic = normalized exponential; linear) — T008 green
- [X] T014 [US1] Compile crossfades in `apps/web/src/features/editor/engine/playbackSchedule.ts`: `ScheduleEntry` += `fadeInCurve`/`fadeOutCurve`; `buildSchedule` emits the complementary-curved-fade translation + mid-fade slicing — T009 green
- [X] T015 [US1] Apply curved automation in `apps/web/src/features/editor/engine/playbackEngine.ts` (`connectProcessed`): non-linear curves via `AudioParam.setValueCurveAtTime(fadeTable(...), when, duration)`; the linear path keeps `linearRampToValueAtTime` byte-for-byte (verified live by quickstart §US1 + the Phase-8 perf gate — engine wiring is not unit-tested, per the 031 precedent)
- [X] T016 [US1] Apply the same curved automation in the offline graph in `apps/web/src/features/editor/engine/renderEdit.ts` (`connectProcessed`, incl. `renderRange`/`renderSegment`) — T010 green
- [X] T017 [US1] Add store actions in `apps/web/src/features/editor/editorStore.ts`: `createCrossfade` / `setCrossfadeDuration` / `setCrossfadeCurve` / `removeCrossfade` / `setFadeCurve` — one `commit` per gesture, no-op guard (`edl !== get().edl`), capture-guard respected
- [X] T018 [US1] Build `apps/web/src/features/editor/CrossfadeControls.tsx` (duration field + curve select + remove; default curve sinusoidal; locked-aware) and integrate into `SegmentActions.tsx`; add fade-curve selects beside the existing fade fields in `ProcessingControls.tsx` (writes `fadeInCurve`/`fadeOutCurve`) — accessible names, shared shadcn primitives
- [X] T019 [US1] Render the crossfade on the timeline in `apps/web/src/features/editor/SegmentBlock.tsx` + `EditTimeline.tsx`: overlap region with curve-shaped join drawing (theme tokens, dark/light), duration drag handle on the join calling `setCrossfadeDuration`; overlapping segments render without visual corruption — T011 green
- [X] T020 [US1] Add en+vi strings under `editor.segment.*` / `editor.crossfade.*` in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`: crossfade, curve names (linear/logarithmic/sinusoidal), duration, remove, no-room/locked refusals

**Checkpoint**: US1 fully demoable — "3 crossfade types" test passes end-to-end. MVP.

---

## Phase 4: User Story 2 — Merge segments or tracks into a single segment (Priority: P1)

**Goal**: Merge a selection/track/tracks into one segment referencing an owner-scoped **edit asset** (V12 + two endpoints); lands on the topmost involved track; single undo restores; failure leaves the timeline unchanged.

**Independent Test**: quickstart §US2 — merge crossfaded/processed segments → one segment, audibly identical; undo restores; cross-track merge lands topmost, emptied tracks kept; `editor.edit_assets` row exists, no new `catalog.files` row (roadmap: "merge → 1 file").

### Tests for User Story 2 (write first, confirm RED)

- [X] T021 [P] [US2] Write failing domain tests in `tests/AudioMam.Tests/Domain/Editor/EditAssetTests.cs`: immutable facts (id, owner, format `pcm_wav`, durationMs, sampleRateHz, channels, bitDepth?, sizeBytes ≤ 2 GiB, createdAt); creation validation
- [X] T022 [P] [US2] Write failing handler tests in `tests/AudioMam.Tests/Application/Editor/SaveEditAssetTests.cs`: stage → `IAudioFormatReader.ReadAsync` → commit blob + `IEditAssetRepository.AddAsync` (import discipline, NSubstitute ports); staged blob compensated on failure; cap exceeded ⇒ refusal; `GetEditAssetMedia` streams owner-scoped and refuses foreign/missing ids
- [X] T023 [US2] Wire migration V12 into `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (`ApplyMigrationAsync` order + `ResetAsync` truncation of `editor.edit_assets`), then write failing contract tests in `tests/AudioMam.Tests/Catalog/EditAssetEndpointTests.cs`: `POST /api/editor/assets` multipart ⇒ 201 `{id, durationMs, sampleRateHz, channels, sizeBytes}`; 404 flag-off; 413 over cap; 422 unreadable; `GET /api/editor/assets/{id}/media` ⇒ 200 audio/wav owner-scoped, 404 foreign
- [X] T024 [P] [US2] Write failing merge-geometry tests in `apps/web/tests/editor/mergeModel.test.ts`: `mergeExtent` (span = min position…max end; target = topmost involved track; refuses on locked member, <2 members, unselected-segment overlap on the target track within the span); `applyMerge` (members removed; one segment `{sourceKind:'asset', sourceIn:0, sourceOut:assetFrames, position:spanStart}` on target track; emptied tracks kept; boundary crossfade with an unselected neighbour inherited by the merged edge)
- [X] T025 [P] [US2] Write failing flow tests in `apps/web/tests/editor/mergeFlow.test.tsx` (RTL + MSW asset handlers): merge selection → progress → one segment, ONE undo step restoring segments + crossfades; cross-track merge lands topmost with tracks kept; upload failure ⇒ no commit + error notice; single/empty selection ⇒ action unavailable; locked member ⇒ refusal; save→reopen resolves the asset segment via `/editor/assets/{id}/media`

### Implementation for User Story 2

- [X] T026 [P] [US2] Create migration `infrastructure/postgres/migration/V12__editor_edit_assets.sql` per data-model §6 (table + owner index; V12 precedes US4's V13 because US2 ships first — Flyway refuses out-of-order versions)
- [X] T027 [P] [US2] Create `src/AudioMam.Domain/Editor/EditAsset.cs` + `src/AudioMam.Domain/Editor/Ports/IEditAssetRepository.cs` — T021 green
- [X] T028 [US2] Create `src/AudioMam.Application/Editor/SaveEditAsset/SaveEditAsset.cs` + `src/AudioMam.Application/Editor/GetEditAssetMedia/GetEditAssetMedia.cs` (compose `IMediaStore`/`IAudioFormatReader`/`IEditAssetRepository`/`IUnitOfWork`/`TimeProvider`) — T022 green
- [X] T029 [US2] Create Dapper `src/AudioMam.Infrastructure/Persistence/EditAssetRepository.cs`; add `POST /api/editor/assets` + `GET /api/editor/assets/{id}/media` to `src/AudioMam.Api/Endpoints/EditorEndpoints.cs` (Editor flag, multipart streaming, `OwnerId` pattern, Kestrel body-size lift like import); register in `src/AudioMam.Api/Program.cs` — T023 green
- [X] T030 [US2] Add the two paths + response schema to `docs/api/audiomam-api.openapi.yaml` (same change set — Principle VI; source stub: `specs/032-editor-crossfade-merge-save/contracts/catalog-save-and-edl.openapi.yaml`)
- [X] T031 [US2] Implement `mergeExtent` / `applyMerge` in `apps/web/src/features/editor/engine/edlModel.ts` — T024 green
- [X] T032 [US2] Add `uploadEditAsset(blob)` + `editAssetMediaUrl(id)` to `apps/web/src/lib/apiClient.ts`; resolve `sourceKind: 'asset'` in the source resolvers (`apps/web/src/features/editor/engine/sampleCache.ts`, `openEdit.ts`, playback/render resolvers, waveform warm-up) → `/editor/assets/{id}/media`; add MSW handlers for `/editor/assets*` in `apps/web/src/mocks/handlers.ts`
- [X] T033 [US2] Create glue `apps/web/src/features/editor/mergeEdit.ts` (render member-filtered `renderRange` over the extent → `uploadEditAsset` → resolve asset frames) and store actions `mergeSelection`/`mergeTrack` in `editorStore.ts` (progress state; success = ONE commit via `applyMerge`; failure/cancel = no commit) — T025 partially green
- [X] T034 [US2] Add Merge actions to `apps/web/src/features/editor/SegmentActions.tsx` + `EditorMenuBar.tsx` (selection/track scope, unavailable states, progress indicator) and en+vi strings under `editor.merge.*` in both locale files — T025 fully green

**Checkpoint**: US1 + US2 work independently — "merge → 1 file" passes end-to-end.

---

## Phase 5: User Story 3 — Save edit / selection / segment as a catalog file (Priority: P2)

**Goal**: Render whole edit / all-tracks range mixdown / solo segment client-side and create a managed catalog file via `POST /api/folders/{id}/files/from-edit` (PCM WAV as-is or BWF via existing transcoder), with metadata + `Created` history.

**Independent Test**: quickstart §US3 — save whole edit as BWF into a folder → browsable/searchable/playable file with a Created history event; save a multi-track selection as PCM WAV → frame-exact all-tracks mixdown; save one segment; write-permission refusal up front (roadmap: "save selection").

### Tests for User Story 3 (write first, confirm RED)

- [X] T035 [P] [US3] Write failing handler tests in `tests/AudioMam.Tests/Application/Catalog/SaveRenderedEditTests.cs`: write-permission refusal before staging; `format=bwf` ⇒ `IAudioTranscoder.TranscodeAsync(…, BroadcastWav)` invoked on the staged master; `format=pcm_wav` ⇒ transcoder NOT invoked; `IAudioFormatReader` facts → `MediaInfo`; name auto-uniquified (`name (2)`); `FileHistoryEntry.Created` appended with actor+time; blob compensated on failure; 2 GiB cap
- [X] T036 [US3] Write failing contract tests in `tests/AudioMam.Tests/Catalog/SaveRenderedEditEndpointTests.cs`: `POST /api/folders/{id}/files/from-edit` multipart (name, format, master) ⇒ 201 FileDto in the folder; 403 no-write; 404 flag-off/unknown folder; 413 over cap; 422 unreadable/transcode-failed (uses the existing `FakeAudioTranscoder`)
- [X] T037 [P] [US3] Write failing flow tests in `apps/web/tests/editor/saveToCatalog.test.tsx` (RTL + MSW): dialog scope enabling (Selection only with a range selection; Segment only with exactly one selected segment); folder picker + name + PCM/BWF radio; selection scope calls `renderRange` with the exact span; segment scope calls `renderSegment`; success invalidates `catalogKeys.contents(folderId)` + toast; cancel aborts with no file; server 403 surfaced as the refusal notice

### Implementation for User Story 3

- [X] T038 [US3] Create `src/AudioMam.Application/Catalog/SaveRenderedEdit/SaveRenderedEdit.cs` (command + handler mirroring `ImportFileHandler`: permission → stage → optional BWF transcode → read → `FileEntry.CreateImported` + `file_media` + history `Created`, compensation) — T035 green
- [X] T039 [US3] Add `POST /api/folders/{folderId}/files/from-edit` to `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (Editor flag, multipart streaming, body-size lift, `OwnerId`); register handler in `src/AudioMam.Api/Program.cs` — T036 green
- [X] T040 [US3] Add the path to `docs/api/audiomam-api.openapi.yaml` (Principle VI, from the contracts stub)
- [X] T041 [US3] Add `saveRenderedEdit(folderId, master, name, format)` to `apps/web/src/lib/apiClient.ts` + MSW handler in `apps/web/src/mocks/handlers.ts`
- [X] T042 [US3] Create glue `apps/web/src/features/editor/saveToCatalog.ts` (scope → `renderEditToWav` | `renderRange` | `renderSegment` → upload; `AbortController`; error → i18n) and `apps/web/src/features/editor/SaveToCatalogDialog.tsx` (reuse `apps/web/src/features/catalog/browser/DestinationPickerDialog.tsx`; name; format radio; progress + cancel; success confirmation states the FR-013 reversibility distinction — "remove the saved file via catalog trash; editor undo does not affect it"); entries in `EditorMenuBar.tsx` (+ `SegmentActions.tsx` for segment scope) — T037 green
- [X] T043 [US3] Add en+vi strings under `editor.saveToCatalog.*` in both locale files (scopes, formats, progress, refusals, the FR-013 catalog-trash-vs-editor-undo reversibility notice)

**Checkpoint**: US1–US3 independent — "save selection" passes end-to-end.

---

## Phase 6: User Story 4 — Virtual EDL file: save, reopen, re-save in place, delete-constraint (Priority: P2)

**Goal**: `kind` discriminator (V13) + `file_edl` document + client-supplied references; create/fetch/update endpoints; browser badge + open-in-editor; in-place re-save vs Save-as-new; warn-then-confirm trash.

**Independent Test**: quickstart §US4 — save virtual EDL → badged file with Created history; reopen → exact edit continues; re-save updates in place (EdlUpdated), Save-as-new mints another; trashing a referenced source warns and confirm proceeds; reopen reports the missing source (roadmap: "EDL reopen continues").

### Tests for User Story 4 (write first, confirm RED)

- [X] T044 [P] [US4] Write failing domain tests in `tests/AudioMam.Tests/Domain/Catalog/FileEntryVirtualEdlTests.cs` (+ `FileKindTests.cs`, `EdlDocumentTests.cs`): `FileKind` wire mapping; `CreateVirtualEdl` (kind Edl, no media, defaults); `AttachRecordedMedia` refuses on an Edl file; `EdlDocument` VO enforces well-formed JSON + 32 KB; `FileHistoryKind.EdlUpdated` wire round-trip
- [X] T045 [P] [US4] Write failing handler tests in `tests/AudioMam.Tests/Application/Catalog/SaveVirtualEdlTests.cs` (+ `UpdateVirtualEdlTests.cs`, `GetVirtualEdlTests.cs`): create ⇒ kind=edl entry + document upsert + references replaced + history `Created`; update ⇒ in-place document/references + history `EdlUpdated`, refuses non-edl (`NotAnEdlFileException`) and no-write; get ⇒ verbatim document, read-scoped; extend the existing CopyFile tests: copying a kind=edl file copies document + references and preserves kind (data-model §4.1)
- [X] T046 [P] [US4] Write failing constraint tests in `tests/AudioMam.Tests/Application/Catalog/TrashConstraintEdlTests.cs`: trash of a source with `HasReferencesToFileAsync = true` ⇒ `FileReferencedByEdlException` (referrer names included); `confirm = true` bypasses only this check (link/status hard blocks still throw); `DeleteFolderHandler` applies the same check to subtree files
- [X] T047 [US4] Wire migration V13 into `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (order + reset of `file_edl`, `file_edl_references`), then write failing contract tests in `tests/AudioMam.Tests/Catalog/VirtualEdlEndpointTests.cs` + `TrashConfirmEndpointTests.cs`: `POST /api/folders/{id}/files/edl` ⇒ 201 FileDto kind=edl (media null); 413 >32 KB; 422 malformed; `GET /api/files/{id}/edl` ⇒ 200 `{document}` verbatim / 409 on audio kind; `PUT /api/files/{id}/edl` ⇒ 204 + history; `DELETE /api/files/{id}` referenced ⇒ 409 problem-details with `referencedBy`, `?confirm=true` ⇒ 204; FileDto carries `kind` on list/get; `GET /api/search` results include `kind` for edl hits
- [X] T048 [P] [US4] Write failing FE tests in `apps/web/tests/editor/virtualEdl.test.tsx` (save dialog → POST; store `virtualFileId` set; reopen via `openVirtualEdl` restores the exact document incl. crossfades; Save with `virtualFileId` ⇒ PUT in place; Save-as-new ⇒ POST; missing referenced source ⇒ unresolved notice) and `apps/web/tests/catalog/virtualEdlCatalog.test.tsx` (badge renders for kind=edl in tree + browser modes; preview/download hidden; "Open in editor" shown; trash 409 ⇒ confirm dialog listing referrers ⇒ retry with confirm)

### Implementation for User Story 4

- [X] T049 [P] [US4] Create migration `infrastructure/postgres/migration/V13__file_kinds_and_edl.sql` per data-model §6 (kind column + CHECK, `catalog.file_edl`, `catalog.file_edl_references` + source index)
- [X] T050 [US4] Domain: create `src/AudioMam.Domain/Catalog/FileKind.cs`, `src/AudioMam.Domain/Catalog/ValueObjects/EdlDocument.cs`, `src/AudioMam.Domain/Catalog/Ports/IFileEdlRepository.cs`, exceptions (`FileReferencedByEdlException`, `NotAnEdlFileException`); extend `src/AudioMam.Domain/Catalog/FileEntry.cs` (Kind + `CreateVirtualEdl` + `Reconstitute`/`CopyFrom` carry kind; `AttachRecordedMedia` guard) and `FileHistoryEntry.cs` (`EdlUpdated`) — T044 green
- [X] T051 [US4] Application: create `src/AudioMam.Application/Catalog/SaveVirtualEdl/SaveVirtualEdl.cs`, `UpdateVirtualEdl/UpdateVirtualEdl.cs`, `GetVirtualEdl/GetVirtualEdl.cs`; add the reference check (+ `Confirm` flag on the command) to `src/AudioMam.Application/Catalog/TrashFileEntry/TrashFileEntry.cs` and the folder-delete path; extend the CopyFile handler to copy `file_edl` document + references for kind=edl sources — T045 + T046 green
- [X] T052 [US4] Infrastructure + API: create Dapper `src/AudioMam.Infrastructure/Persistence/FileEdlRepository.cs`; map `kind` in `FileEntryRepository.cs` (SelectColumns/Map) + `FileDto` **and in the search reader** (`src/AudioMam.Infrastructure/Persistence/PostgresFileSearchReader.cs` SELECT + search-result DTO) so search hits carry `kind`; add the three EDL routes + the `confirm` query param & 409 problem-details mapping to `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; register in `Program.cs` — T047 green
- [X] T053 [US4] Add the paths + `FileDto.kind` + the DELETE `confirm` param to `docs/api/audiomam-api.openapi.yaml` (Principle VI, from the contracts stub)
- [X] T054 [US4] Client API: extend `apps/web/src/lib/apiClient.ts` (`FileEntry.kind`; `saveVirtualEdl` / `updateVirtualEdl` / `getVirtualEdl`; `trashFile(id, confirm?)` surfacing the 409 `referencedBy` payload) + MSW handlers in `apps/web/src/mocks/handlers.ts`
- [X] T055 [US4] Editor wiring: `openVirtualEdl(fileId)` in `apps/web/src/features/editor/openEdit.ts` (GET → `edlDocumentSchema.parse` → `loadDocument` with `virtualFileId`); `virtualFileId` state + save routing (PUT in place / POST as new, derive `referencedFileIds` = distinct file-kind `sourceFileId`s) in `editorStore.ts`; create `apps/web/src/features/editor/SaveVirtualEdlDialog.tsx` (folder picker + name; Save vs Save-as-new; success confirmation states the FR-013 reversibility distinction — catalog trash, not editor undo); menu entries in `EditorMenuBar.tsx` — T048 (editor half) green
- [X] T056 [US4] Catalog surface: virtual badge for kind=edl in `apps/web/src/features/catalog/FileTreeLeaf.tsx` + browser modes (`browser/modes/MosaicGrid.tsx`, `SnippetList.tsx`, detail list) **and in the search results surface** (edl hits badged; edl-aware actions — Open in editor, no preview/open-mode); `browser/FileActionsMenu.tsx` — "Open in editor" for edl kind → `openVirtualEdl`, hide preview/download, catch trash 409 → confirm dialog listing referrers → retry `confirm=true` (aggregate for multi-delete) — T048 (catalog half) green
- [X] T057 [US4] Add en+vi strings under `catalog.browser.kind.edl`, `catalog.browser.trashReferenced.*`, `editor.virtualEdl.*` (incl. the FR-013 reversibility notice) in both locale files

**Checkpoint**: US1–US4 independent — "EDL reopen continues" passes end-to-end.

---

## Phase 7: User Story 5 — Overwrite on overlap via the inline chooser (Priority: P3)

**Goal**: Move/paste/drop that creates an overlap parks the gesture and surfaces an inline **Crossfade / Overwrite / cancel** chooser; Overwrite trims/splits the covered region (generalized punch primitive) as one undo step.

**Independent Test**: quickstart §US5 — drop onto a tail → chooser → Overwrite trims it; interior drop splits and removes the middle (Crossfade disabled there); Esc cancels cleanly; locked underlying segment refuses.

### Tests for User Story 5 (write first, confirm RED)

- [X] T058 [P] [US5] Write failing region-op tests in `apps/web/tests/editor/edlModelOverwrite.test.ts`: `clearRegion` (edge trim both sides, interior split, full cover removes entirely, multi-segment span, `LockedRegionError`, parity with the existing `replaceRegionWithRecording` cases); `placeWithOverwrite` inserts at exactly the intended position with the region cleared (fresh geometry, v6/v7 fields preserved on the incoming segment)
- [X] T059 [P] [US5] Write failing chooser tests in `apps/web/tests/editor/overlapChooser.test.tsx`: an overlapping **single-segment** drop/move/paste parks `pendingOverlap` (timeline unchanged) and shows the chooser at the anchor; a **multi-segment (group) paste/move keeps today's whole-group snap and never surfaces the chooser**; Overwrite ⇒ one commit with the region cleared; Crossfade offered only for a simple single-neighbour head/tail overlap (calls `createCrossfade`); interior/multi-segment overlap ⇒ Crossfade disabled; cancel/Esc restores the pre-gesture state; keyboard operation + ARIA labels; locked underlying segment ⇒ Overwrite refused with notice

### Implementation for User Story 5

- [X] T060 [US5] Extract `clearRegion(edl, trackIndex, start, end)` from `replaceRegionWithRecording` in `apps/web/src/features/editor/engine/edlModel.ts` (refactor the punch path to call it — its suite must stay green) and add `placeWithOverwrite` — T058 green
- [X] T061 [US5] Add `pendingOverlap` state (single segment — data-model §7) + `resolveOverlap('crossfade' | 'overwrite' | 'cancel')` to `apps/web/src/features/editor/editorStore.ts`; route the intended-position overlap cases of **single-segment** move (`EditTimeline.tsx` `requestMove`), paste (store `paste`), and file drop (`EditorPanel.tsx` `onDropFile` / `bringIn.ts`) into it (non-overlapping gestures and multi-segment group paste/move keep today's snap behavior unchanged)
- [X] T062 [US5] Create `apps/web/src/features/editor/OverlapChooser.tsx` (inline popover at the anchor: Crossfade / Overwrite / cancel; keyboard + ARIA; Crossfade disabled for interior/multi-segment overlaps) rendered from `EditTimeline.tsx`; en+vi strings under `editor.overlap.*` in both locale files — T059 green

**Checkpoint**: All five stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T063 [P] Update `docs/architecture/overview.md`: crossfade overlap model + curve automation; edit assets (+ deferred GC note; note assets are owner-scoped — another user opening a shared virtual EDL sees asset-backed segments as missing sources); file kinds / virtual EDL + delete-constraint; save-into-catalog pipeline (Principle VII)
- [X] T064 [P] Validate `docs/api/audiomam-api.openapi.yaml` against the contracts stub (all five paths + DELETE confirm + FileDto.kind present and consistent; per-story merges T030/T040/T053 complete)
- [X] T065 Full zero-regression pass: `npx vitest run` (apps/web) + `dotnet test tests/AudioMam.Tests`; verify flag-off behavior (Editor off ⇒ no crossfade/merge/save/virtual-EDL surface; virtual files list inert; editor 15–21 + browse/import/metadata/search suites green)
- [ ] T066 ⏳ HUMAN GATE (audible verification on real hardware — see checklists/manual-ui.md CHK030–CHK031) — Run the Principle-V gate from `specs/032-editor-crossfade-merge-save/quickstart.md`: ≥8-track edit with all three curve types — no glitch/dropout/level bump at any join; merge + save of a typical edit within the ≤ 10 s budget (progress + cancel beyond it)
- [ ] T067 ⏳ HUMAN GATE (manual UI pass — checklists/manual-ui.md CHK001–CHK029) — Execute the full manual validation in `specs/032-editor-crossfade-merge-save/quickstart.md` (US1–US5 + cross-cutting a11y/i18n/theme checks) and record the independent-test note (sample input → expected result) per story
- [X] T068 Generate the manual UI test checklist via `/speckit-checklist` ✅ written directly to checklists/manual-ui.md (CHK001–CHK031, template-compliant) into `specs/032-editor-crossfade-merge-save/checklists/` (constitution Development Workflow — required before done)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: none.
- **Phase 2 (Foundational)**: after Phase 1 — BLOCKS all stories. Test tasks T002/T003 precede impl T004–T006.
- **Phases 3–7 (stories)**: all start after Phase 2. Priority order: US1 (P1) → US2 (P1) → US3 (P2) → US4 (P2) → US5 (P3).
- **Phase 8 (Polish)**: after all desired stories.

### User Story Dependencies

- **US1**: only Phase 2. Front-end only. **MVP.**
- **US2**: only Phase 2 (uses `renderRange`'s segment filter from T006). Independent of US1 (a merge without crossfades is fully testable); merging *crossfaded* material assumes US1 landed — schedule US1 first (it does, by priority).
- **US3**: only Phase 2 (uses `renderRange`/`renderSegment` from T006). Fully independent of US1/US2.
- **US4**: only Phase 2 (saves whatever the current envelope holds). Fully independent; richer with US1/US2 content present.
- **US5**: Overwrite path is independent; the chooser's **Crossfade option calls US1's `createCrossfade` (T012)** — implement US1 first or land the chooser with Crossfade disabled until T012 exists.
- Back-end story slices (US2 T021–T030, US3 T035–T040, US4 T044–T053) are mutually independent and can proceed in parallel with front-end work of other stories.

### Within Each Story

- Test tasks (RED) before implementation tasks (Principle VIII); models/engine → store/handlers → endpoints/UI → i18n; OpenAPI merge in the same story (Principle VI).

### Parallel Opportunities

- Phase 2: T002 ∥ T003 (different files); then T004→T005 while T006 proceeds after T003.
- US1: T007–T011 all ∥ (five different test files); T013 ∥ T012; T014→T015/T016 after T012/T013.
- US2: T021/T022/T024/T025 ∥; T026/T027 ∥; back-end chain (T026→T029) ∥ front-end chain (T031→T034).
- US3: T035/T037 ∥; back-end (T038–T040) ∥ front-end (T041–T043) once tests are red.
- US4: T044/T045/T046/T048 ∥; T049 ∥ T050; catalog UI (T056) ∥ editor wiring (T055).
- US5: T058 ∥ T059.
- Across stories (if staffed): US3 and US4 back-ends touch different handlers/tables and can run concurrently; **coordinate shared files** — `CatalogEndpoints.cs` (T039/T052), `apiClient.ts` (T032/T041/T054), `handlers.ts` (MSW), `edlModel.ts` (T012/T031/T060), locale files — these are NOT [P] across stories.

## Parallel Example: User Story 1

```bash
# Launch all US1 test tasks together (five different files, all RED first):
Task: "T007 invariant + crossfade ops in apps/web/tests/editor/edlModelV7.test.ts"
Task: "T008 curve tables in apps/web/tests/editor/curves.test.ts"
Task: "T009 schedule translation in apps/web/tests/editor/playbackScheduleV7.test.ts"
Task: "T010 export parity in apps/web/tests/editor/renderEditV7.test.ts"
Task: "T011 crossfade flow in apps/web/tests/editor/crossfadeFlow.test.tsx"

# Then implement: T012 (edlModel) and T013 (curves.ts) in parallel; T014–T016 follow.
```

## Implementation Strategy

### MVP First (US1 only)

1. Phase 1 → Phase 2 (envelope v7 + range render).
2. Phase 3 (US1 crossfade) → **STOP and VALIDATE**: quickstart §US1 — the roadmap's "3 crossfade types" demo. Front-end only; deployable behind the existing `Editor` flag with zero server delta.

### Incremental Delivery

1. Add US2 (merge; first server delta: **V12** + assets) → validate "merge → 1 file".
2. Add US3 (save-into-catalog; `from-edit` endpoint) → validate "save selection".
3. Add US4 (virtual EDL; **V13** + kind + constraint) → validate "EDL reopen continues".
4. Add US5 (overwrite chooser) → validate the overlap flow.
5. Phase 8 polish: docs, zero-regression, Principle-V gate, manual checklist.

### Notes

- Apply **V12/V13 before restarting the API** in every environment (see memory: migrate-before-rehost) — endpoints 500 otherwise.
- Verify every test task fails for the right reason before its implementation task (reviewers must see red precede green — Principle VIII).
- Commit after each task or logical group; keep `edlModel.ts` changes small and sequential (T012 → T031 → T060 build on each other).
