# Tasks: Editor Clipbin — Collapsible Bin in the Folder Panel

**Input**: Design documents from `/specs/033-clipbin-panel/`

**Prerequisites**: plan.md, spec.md (5 user stories), research.md (§1–§7), data-model.md, contracts/ (clipbin.openapi.yaml, clipbin-document-v1.md), quickstart.md

**Tests**: REQUIRED — constitution Principle VIII (Test-First, NON-NEGOTIABLE): every test task is written and seen failing BEFORE its implementation task.

**Organization**: Phases 3–7 = one user story each, in priority order (US1 P1, US2 P1, US3 P2, US4 P2, US5 P3); each phase is independently completable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1 collect · US2 drag-to-track · US3 preview · US4 bins+collapse · US5 manage+persist

## Path Conventions

Web-app monorepo: front end `apps/web/`, back end `src/` + `tests/`, migrations `infrastructure/postgres/migration/`, docs `docs/`.

## Phase 1: Setup

**Purpose**: Zero-regression baseline (Principle III) — no new runtime dependency this sprint (the shadcn Collapsible/Accordion primitives arrive in US4).

- [ ] T001 Run both suites green as the pre-change baseline: `apps/web` → `npx vitest run`; back end → `dotnet test tests/AudioMam.Tests` (Docker required for Testcontainers). Record any pre-existing failure before touching code.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The pure Clipbin model + schema, the per-user server store (aggregate/VO/repo/handlers/endpoints/migration V14 + `Clipbin` flag), the client store/hooks, and retiring the standalone dock placeholder. Every user story consumes these; nothing user-facing works until this phase is done.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Client model & schema

- [ ] T002 [P] Write failing core-model tests in `apps/web/tests/editor/clipbin/clipbinModel.test.ts`: `emptyClipbin()` yields one default bin with `activeBinId` set and `collapsed=false`, `version=1`; `addClip` appends to the active bin (duplicates allowed, no dedupe); `setActiveBin` requires an existing bin; `upgrade(raw)` accepts `version ≤ 1` and fills defaults, unknown/absent ⇒ empty default (contracts/clipbin-document-v1.md)
- [ ] T003 [P] Write failing schema tests in `apps/web/tests/editor/clipbin/clipbinSchema.test.ts`: `clipbinDocumentSchema` round-trips a valid document; rejects empty `bins`, an `activeBinId` not in `bins`, out-of-range `color`/`origin`/`mediaSourceKind` enums, non-finite frames; invalid/absent input maps to `emptyClipbin()` (never strand the user)
- [ ] T004 Implement the core model in `apps/web/src/features/editor/clipbin/clipbinModel.ts`: `CLIPBIN_VERSION = 1`; `Clip`/`Bin`/`ClipbinDocument` types (data-model §1.1); `emptyClipbin`, `addClip`, `setActiveBin`, `upgrade` — T002 green
- [ ] T005 Implement the Zod mirror in `apps/web/src/features/editor/clipbin/clipbinSchema.ts` (enums range-checked, `bins` non-empty, `activeBinId ∈ bins`, `version ≤ 1`) — T003 green

### Server store (Editor bounded context)

- [ ] T006 [P] Write failing VO tests in `tests/AudioMam.Tests/Domain/Editor/ClipbinDocumentTests.cs`: `ClipbinDocument.Create` rejects empty, enforces the 256 KB UTF-8 cap, requires well-formed JSON (`JsonDocument.Parse`), exposes `Json` verbatim
- [ ] T007 [P] Write failing aggregate tests in `tests/AudioMam.Tests/Domain/Editor/ClipbinTests.cs`: `Clipbin.Create(owner, document, now)` sets owner + timestamps; `ReplaceDocument(document, now)` swaps the document and bumps `UpdatedAt` only
- [ ] T008 [P] Implement the VO in `src/AudioMam.Domain/Editor/ValueObjects/ClipbinDocument.cs` (256 KB, well-formed; opaque — mirrors `EditDocument`) — T006 green
- [ ] T009 Implement the aggregate + port in `src/AudioMam.Domain/Editor/Clipbin.cs` and `src/AudioMam.Domain/Editor/Ports/IClipbinRepository.cs` (`GetAsync(owner)`, `UpsertAsync(clipbin)`) — T007 green
- [ ] T010 [P] Write failing handler tests in `tests/AudioMam.Tests/Application/Editor/GetClipbinTests.cs` and `tests/AudioMam.Tests/Application/Editor/SaveClipbinTests.cs` (NSubstitute ports): `GetClipbin` returns the owner's document or null; `SaveClipbin` upserts (create when none, else `ReplaceDocument`), stores the document verbatim, uses `TimeProvider`, is owner-scoped, and enforces the VO cap
- [ ] T011 Implement `GetClipbin`/`SaveClipbin` handlers + `ClipbinDto` in `src/AudioMam.Application/Editor/GetClipbin/GetClipbin.cs`, `src/AudioMam.Application/Editor/SaveClipbin/SaveClipbin.cs`, and `src/AudioMam.Application/Editor/EditorDtos.cs` — T010 green
- [ ] T012 Add migration `infrastructure/postgres/migration/V14__editor_clipbin.sql`: `editor.clipbin (owner_id uuid PK, document jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)` (data-model §3)
- [ ] T013 Implement the Dapper repo in `src/AudioMam.Infrastructure/Persistence/ClipbinRepository.cs` (upsert `ON CONFLICT (owner_id)`, `@document::jsonb` write / `document::text` read) and register `IClipbinRepository → ClipbinRepository` in `src/AudioMam.Infrastructure/Persistence/DependencyInjection.cs` (`AddEditorPersistence`)
- [ ] T014 Add `"Clipbin": true` to `FeatureManagement` in `src/AudioMam.Api/appsettings.json`, and add a `RequireClipbinFlag` endpoint filter in `src/AudioMam.Api/Endpoints/EditorEndpointExtensions.cs` (mirrors `RequireEditorFlag`; 404 when off)
- [ ] T015 Wire V14 into `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (`ApplyMigrationAsync` order + `ResetAsync` truncation of `editor.clipbin` + enable the `Clipbin` flag), then write failing contract tests in `tests/AudioMam.Tests/Editor/ClipbinEndpointTests.cs`: `GET /api/editor/clipbin` ⇒ 200 (empty default when none, then the persisted doc), 404 flag-off; `PUT /api/editor/clipbin` ⇒ 204, 400 malformed, 413/422 over cap, 404 flag-off; two users are isolated
- [ ] T016 Implement `GET`/`PUT /api/editor/clipbin` in `src/AudioMam.Api/Endpoints/EditorEndpoints.cs` (behind `RequireClipbinFlag`; actor via `OwnerId(ctx, users)`; `Guard` maps `editor.clipbin.invalid_request`) and register the handlers in `src/AudioMam.Api/Configuration/EditorModule.cs` — T015 green
- [ ] T017 [P] Merge the two paths + `Clipbin`/`SaveClipbinBody` schemas into `docs/api/audiomam-api.openapi.yaml` from `contracts/clipbin.openapi.yaml` (Principle VI, same change set)

### Client store & retire the dock placeholder

- [ ] T018 [P] Write failing store tests in `apps/web/tests/editor/clipbin/clipbinStore.test.ts` (MSW): hydrate from `GET /api/editor/clipbin` (via `upgrade`+schema, or `emptyClipbin()` when absent); mutations update `doc` and schedule a **debounced** `PUT` that coalesces bursts into one request; a document with a dangling `sourceFileId` still hydrates (clip present, marked unavailable); a failed `PUT` (server error) leaves the local `doc` intact and surfaces the error without corrupting state (FR-013 fault containment)
- [ ] T019 [P] Implement `getClipbin()` / `saveClipbin(document)` in `apps/web/src/lib/api/editor.ts` (fetch, `credentials:'include'`, `throwProblem`; types `ClipbinDto`)
- [ ] T020 Implement `useClipbin()` + `useSaveClipbin()` (debounced mutation) in `apps/web/src/features/editor/clipbin/io/api.ts` (TanStack Query; `clipbinKeys`)
- [ ] T021 Implement `apps/web/src/features/editor/clipbin/clipbinStore.ts` (Zustand: `doc`, actions wrapping the pure ops, debounced save via T020, optimistic; server is source of truth on reload) — T018 green
- [ ] T022 Retire the standalone Clipbin dock panel: remove the `clipbin` entry from `apps/web/src/features/shell/panelRegistry.ts` and `'clipbin'` from the `PanelId` union in `apps/web/src/features/shell/types.ts`; drop clipbin references in `apps/web/src/features/shell/SideNav.tsx` and `mockSideNav.ts`; filter unknown panel ids from persisted layouts on load in `apps/web/src/features/shell/WorkspaceDock.tsx`; update the affected `apps/web/tests/shell/*` tests

**Checkpoint**: Model, schema, per-user store (UI→API→storage), flag, and retired placeholder are in place — user story phases can begin.

---

## Phase 3: User Story 1 — Collect clips from editor, folder, and search (Priority: P1) 🎯 MVP

**Goal**: An "Add to Clipbin" action on the editor selection/segment, the folder-tree/browser file actions, and the search-results popup adds a single-lane clip to the active bin (name + color + source-kind); a minimal Clipbin section in the Folder panel shows them. Copies no media, mutates nothing.

**Independent Test**: quickstart §US1 — add from a segment, a folder file, and a search result → three distinct clips appear in the active bin; sources/edit unchanged; unreadable/deleted source refused (roadmap: "insert from editor + from search").

### Tests for User Story 1 (write first, confirm RED)

- [ ] T023 [P] [US1] Write failing capture-helper tests in `apps/web/tests/editor/clipbin/clipbinCapture.test.ts`: `captureFromSegment` copies the `ClipboardItem` fields (source, in/out, gain/pan/fades+curves/stretch/polarity, name, color, `origin='editor-segment'`); `captureFromTimeSlice` captures the active-track window (`origin='editor-selection'`, refuse a range spanning a gap/multiple sources); `captureFromFile` builds a whole-file clip (`mediaSourceKind='file'`, in=0/out=length, no processing); a multi-track selection is not captured as a mixdown (helper returns null / focused-track only)
- [ ] T024 [P] [US1] Write failing collect-flow tests in `apps/web/tests/editor/clipbin/collectFlow.test.tsx` (RTL + MSW): Add-to-Clipbin from a selected segment and from a time-range selection add clips to the active bin; the minimal `ClipbinSection` lists them with a source badge; adding a source with no read permission (or deleted) is refused with a localized notice and adds nothing; a failed add leaves the Clipbin unchanged and the error stays confined to the section (FR-013)
- [ ] T025 [P] [US1] Write failing catalog-entry tests in `apps/web/tests/catalog/addToClipbin.test.tsx`: `FileActionsMenu` "Add to Clipbin" adds a whole-file clip (from `file.media`); the search result row "Add to Clipbin" adds a clip keyed by `fileId` with `sourceOutFrames`/format left **unresolved** at capture (since `SearchResult` carries no `media`) and later resolved lazily via `GET /api/files/{id}` — assert the search-sourced clip round-trips and becomes resolvable

### Implementation for User Story 1

- [ ] T026 [US1] Implement the capture helpers in `apps/web/src/features/editor/clipbin/clipbinModel.ts` (`captureFromSegment`, `captureFromTimeSlice`, `captureFromFile`) — T023 green
- [ ] T027 [US1] Build the minimal `apps/web/src/features/editor/clipbin/ClipbinSection.tsx` + `apps/web/src/features/editor/clipbin/ClipRow.tsx` (render the active/default bin's clips with name, color dot, source badge, and an *unavailable* placeholder for a dangling source) and render `<ClipbinSection/>` in `apps/web/src/features/catalog/FolderTreeDockPanel.tsx` below the tree, gated by `useFeatureFlag('Clipbin')`
- [ ] T028 [US1] Add "Add to Clipbin" to the editor surfaces: a button in `apps/web/src/features/editor/panels/SelectionControls.tsx` (time-range → `captureFromTimeSlice`) and a `TooltipButton` in `apps/web/src/features/editor/panels/SegmentActions.tsx` (selected segment → `captureFromSegment`; multi-track selection → focused track or disabled with feedback), both calling `clipbinStore.addClip`
- [ ] T029 [US1] Add "Add to Clipbin" to `apps/web/src/features/catalog/browser/FileActionsMenu.tsx` with a handler in `apps/web/src/features/catalog/browser/useFileActions.ts` (`captureFromFile`; appears in browser rows and `FileTreeLeaf`)
- [ ] T030 [US1] Add "Add to Clipbin" to `apps/web/src/features/catalog/search/SearchResultList.tsx`, wired via `apps/web/src/features/catalog/search/SearchDialog.tsx` — `captureFromFile` from a `SearchResult` (`fileId`/`name`) storing `sourceOutFrames`/format as **unresolved**; the lazy resolver (`GET /api/files/{id}`) fills them on first preview/insert (shared with T036/T043) — T025 green
- [ ] T031 [US1] Add en+vi strings (clipbin section, `addToClipbin`, source-kind badges, *unavailable*, unreadable/deleted refusal) under the appropriate groups in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json` — T024 green

**Checkpoint**: US1 demoable — collect from all three sources appears in the Clipbin. MVP.

---

## Phase 4: User Story 2 — Drag a clip into a track (Priority: P1)

**Goal**: Drag a clip onto a track and it inserts as exactly one segment referencing the clip's source at the drop position, reusing the Sprint-22 overlap chooser, as one undo step.

**Independent Test**: quickstart §US2 — drag a clip onto empty track space → new segment at the drop frame, plays the clip's audio, undo removes it; overlap → Crossfade/Overwrite chooser; locked target and missing source refuse (roadmap: "drag to track inserts").

### Tests for User Story 2 (write first, confirm RED)

- [ ] T032 [P] [US2] Write failing `clipToNewSegment` tests in `apps/web/tests/editor/clipbin/clipInsert.test.ts`: builds a fresh-id `NewSegment`/`ClipboardItem` carrying the clip's source + in/out + processing (single lane); DnD payload round-trips via `setClipDragData`/`readClipDragData`
- [ ] T033 [P] [US2] Write failing insert-flow tests in `apps/web/tests/editor/clipbin/clipInsertFlow.test.tsx` (RTL): dropping a clip on empty track space inserts one segment at the drop frame (frame-accurate) as one `commit`/undo step; dropping over existing content parks `pendingOverlap` and shows `OverlapChooser`; dropping on a locked target is refused; a clip whose source no longer resolves is refused (nothing inserted); a **failed insert leaves the timeline unchanged** (no partial segment — FR-013); the **non-drag "Insert into track" action** inserts the clip at the current playhead on the active track (FR-015)
- [ ] T034 [US2] Implement `apps/web/src/features/editor/clipbin/clipDnd.ts` (`CLIP_DND_MIME`, `setClipDragData`, `readClipDragData`) and `clipToNewSegment` in `apps/web/src/features/editor/clipbin/clipbinModel.ts` — T032 green
- [ ] T035 [US2] Make `apps/web/src/features/editor/clipbin/ClipRow.tsx` a native drag source (`draggable`, `setClipDragData` on `dragstart`)
- [ ] T036 [US2] Implement `apps/web/src/features/editor/clipbin/clipInsert.ts` glue: **lazily resolve the clip's media** first (for a `'file'` clip missing length/format — e.g. a search-sourced clip — fetch `GET /api/files/{id}`; return refusal when unresolvable), then `clipToNewSegment` → `editorStore.addSource(...)` (register `sourceInfo`; `registerAssetSource` when `mediaSourceKind==='asset'`) → `commitPlacement(trackIndex, newSegId, dropFrame)`
- [ ] T037 [US2] Accept `CLIP_DND_MIME` in `apps/web/src/features/editor/timeline/EditDropZone.tsx` and compute the per-track drop x → frames in `apps/web/src/features/editor/timeline/EditTimeline.tsx`, calling `clipInsert` (overlap resolved by the existing `OverlapChooser`) — T033 green (drag path)
- [ ] T038 [US2] Add the **non-drag insert alternative** (FR-015): an "Insert into track" item in the `ClipRow.tsx` menu (and a keyboard action on a focused clip) that calls `clipInsert(clip, activeTrackIndex, playheadFrames)` — usable without a pointer; requires the `Editor` surface — T033 green (non-drag path)
- [ ] T039 [US2] Add en+vi strings for insert actions and refusals ("insert into track", locked target, missing/unresolvable source) in the editor i18n groups

**Checkpoint**: US1 + US2 both work — a collected clip inserts into the timeline (by drag or via the keyboard/menu action) as one undoable segment.

---

## Phase 5: User Story 3 — Preview a clip (Priority: P2)

**Goal**: Audition a clip in the Clipbin (play/stop) independent of the timeline transport/playhead; single active preview.

**Independent Test**: quickstart §US3 — press play on a clip → it auditions without moving the playhead; a second preview stops the first; a missing source is reported.

### Tests for User Story 3 (write first, confirm RED)

- [ ] T040 [P] [US3] Write failing engine tests in `apps/web/tests/editor/clipbin/previewClip.test.ts` (injected `AudioContext` double, per `playbackEngine`/`scrub` conventions): `previewClip(sourceId, format, inFrames, outFrames, processing)` schedules a one-shot buffer source over the window through gain/pan; a second call halts the first (single active `previewGeneration`); it never sets transport status or moves the playhead; `stop()` ends it
- [ ] T041 [P] [US3] Write failing preview-flow tests in `apps/web/tests/editor/clipbin/previewFlow.test.tsx`: play/stop on a `ClipRow`; starting a second clip's preview stops the first; a dangling clip's preview reports the missing source; the timeline playhead is untouched
- [ ] T042 [US3] Implement `previewClip` in `apps/web/src/features/editor/engine/playbackEngine.ts` (scrub-class one-shot; own `previewGeneration` token + start/stop; NO RAF clock / playhead) — T040 green
- [ ] T043 [US3] Implement `apps/web/src/features/editor/clipbin/previewClip.ts` glue (lazily resolve the clip source — incl. a search-sourced clip's media via `GET /api/files/{id}` — through `useSourceResolver`/`ensureSamples`, then call the engine; report unresolved sources) — shares the resolver with T036
- [ ] T044 [US3] Add play/stop controls to `apps/web/src/features/editor/clipbin/ClipRow.tsx` with single-active state — T041 green
- [ ] T045 [US3] Add en+vi strings for preview (play/stop, previewing, missing-source) in the clipbin i18n group

**Checkpoint**: US1–US3 work — collect, drag-insert, and in-place preview.

---

## Phase 6: User Story 4 — Bins (accordion) + collapse (Priority: P2)

**Goal**: Create/rename/reorder/delete named bins presented as accordion sub-sections; the whole Clipbin section expands/collapses within the Folder panel; a default bin always exists.

**Independent Test**: quickstart §US4 — create/rename/reorder/delete bins (delete-with-clips warns; last-delete recreates a default); collapse/expand the section without disturbing the folder tree; state persists.

### Tests for User Story 4 (write first, confirm RED)

- [ ] T046 [P] [US4] Write failing bin-op tests in `apps/web/tests/editor/clipbin/clipbinBins.test.ts`: `addBin`/`renameBin`/`reorderBin`; `deleteBin` upholds the **default-bin invariant** (last-delete recreates an empty default; deleting the active bin reactivates the first remaining); `toggleSectionCollapsed`/`toggleBinOpen`
- [ ] T047 [P] [US4] Write failing accordion-flow tests in `apps/web/tests/editor/clipbin/binAccordion.test.tsx`: create/rename/reorder/delete bins via the menu; deleting a bin with clips warns before discarding (confirm required); bins open independently (accordion); collapsing the section hides bins while the folder tree keeps its place; collapsed/active state round-trips through a store reload
- [ ] T048 [US4] Implement the bin ops in `apps/web/src/features/editor/clipbin/clipbinModel.ts` (`addBin`, `renameBin`, `reorderBin`, `deleteBin` with the invariant, `toggleSectionCollapsed`, `toggleBinOpen`) — T046 green
- [ ] T049 [US4] Add the shadcn `Collapsible` and `Accordion` primitives in `apps/web/src/components/ui/collapsible.tsx` and `apps/web/src/components/ui/accordion.tsx` (via the shadcn skill; Radix-based)
- [ ] T050 [US4] Build `apps/web/src/features/editor/clipbin/BinAccordion.tsx`: an `Accordion` of bins with a per-bin `DropdownMenu` (create/rename/reorder/delete, like `FolderTreeItem`) and an `AlertDialog` warn-on-delete-with-clips
- [ ] T051 [US4] Upgrade `apps/web/src/features/editor/clipbin/ClipbinSection.tsx` to a shadcn `Collapsible` hosting `BinAccordion`; wire `toggleSectionCollapsed`/`setActiveBin` and per-bin `toggleBinOpen` — T047 green
- [ ] T052 [US4] Add en+vi strings for bin actions (new/rename/reorder/delete), the delete-with-clips warning, and collapse/expand in `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: US1–US4 work — a multi-bin, collapsible Clipbin library.

---

## Phase 7: User Story 5 — Manage clips + persist per user (Priority: P3)

**Goal**: Rename/recolor/reorder/remove clips; the whole Clipbin (bins, clips, active bin, collapsed state) persists per user across reload/re-login; dangling clips load as unavailable.

**Independent Test**: quickstart §US5 — rename/recolor/reorder/remove clips; reload + re-login restores everything for that user (others isolated); removing a clip leaves its source and inserted segments untouched; a missing source loads unavailable.

### Tests for User Story 5 (write first, confirm RED)

- [ ] T053 [P] [US5] Write failing clip-manage tests in `apps/web/tests/editor/clipbin/clipbinManage.test.ts`: `removeClip`/`renameClip`/`recolorClip`/`reorderClip` update the document correctly; removing a clip does not mutate any source or a previously produced segment (pure — references only)
- [ ] T054 [P] [US5] Write failing persistence tests in `apps/web/tests/editor/clipbin/clipbinPersistence.test.tsx` (MSW): after a store reload the bins/clips/active bin/collapsed state return; a second user's session does not see the first's Clipbin; a clip whose source is now missing loads and is shown unavailable without blocking the rest
- [ ] T055 [US5] Implement the clip-manage ops in `apps/web/src/features/editor/clipbin/clipbinModel.ts` (`removeClip`, `renameClip`, `recolorClip`, `reorderClip`) — T053 green
- [ ] T056 [US5] Add rename/recolor/remove/reorder to `apps/web/src/features/editor/clipbin/ClipRow.tsx` (a `DropdownMenu` + reuse of `SegmentColorPicker` for recolor) and the dangling *unavailable* badge/behavior — T054 green
- [ ] T057 [US5] Add en+vi strings for clip management (rename/recolor/remove) and the unavailable state in `apps/web/src/i18n/locales/{en,vi}.json`

**Checkpoint**: All five stories independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentation sync (Principle VII), manual validation, and the performance/regression gates.

- [ ] T058 [P] Update `docs/architecture/overview.md`: the per-user Clipbin store (`editor.clipbin`, opaque document), the Clipbin as a collapsible Folder-panel section (retiring the dock placeholder), the `previewClip` engine method, and clip = single-lane reference
- [ ] T059 [P] Generate the manual UI test checklist via `/speckit-checklist` → `specs/033-clipbin-panel/checklists/manual-ui.md` (covers each story's acceptance scenarios + flag-off + retired-panel)
- [ ] T060 Run `quickstart.md` validation end-to-end (all five stories; flag on/off; retired-panel; a11y incl. non-drag insert + accessible collapse toggle; en+vi; dark/light visuals)
- [ ] T061 Performance gate (Principle V / SC-011): **record the concrete audition-latency number used as the pass threshold** (the existing scrub/audition budget — no new spike since preview reuses the `scrub` path) and confirm clip preview starts within it after decode warm-up; the Clipbin lists stay responsive with a large clip count and drag-insert never freezes the Editor — verified on the ≥8-track load target
- [ ] T062 Final regression: `apps/web` → `npx vitest run` and back end → `dotnet test tests/AudioMam.Tests` both green with the `Clipbin` flag ON and OFF (zero regression across browse/import/metadata/search + editor 15–32 suites)

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup — **blocks all user stories** (model, schema, server store, flag, client store, retired placeholder).
- **User Stories (Phases 3–7)**: all depend on Foundational. After it, they can proceed in priority order (P1 → P1 → P2 → P2 → P3) or in parallel by different developers.
- **Polish (Phase 8)**: depends on the desired stories being complete.

### User story dependencies

- **US1 (P1)**: after Foundational — no dependency on other stories (renders a minimal single-bin section).
- **US2 (P1)**: after Foundational — reuses US1's `ClipRow` as a drag source and the store's clips, but is testable on its own (a clip can be seeded via the store).
- **US3 (P2)**: after Foundational — adds preview controls to `ClipRow`; independent of US2.
- **US4 (P2)**: after Foundational — upgrades the section to accordion bins + collapse; independent of US2/US3.
- **US5 (P3)**: after Foundational — clip management + per-user reload; independent of US2/US3/US4.

### Within each story

- Tests are written and seen failing before implementation (Principle VIII).
- Pure model ops before UI wiring; store/apiClient before components that call them.
- Story complete and independently testable before moving to the next priority.

### Parallel opportunities

- Foundational: client model/schema (T002–T005), server domain (T006–T009), and OpenAPI (T017) are largely independent tracks; the two `[P]` test tasks in each track run together before their implementations.
- Within a story, all `[P]` test tasks run together; en+vi string tasks are independent of logic.
- Across stories (after Foundational), US1–US5 can be staffed in parallel.

---

## Parallel Example: Foundational server store

```bash
# Write these failing tests together (different files):
Task: "VO tests in tests/AudioMam.Tests/Domain/Editor/ClipbinDocumentTests.cs"        # T006
Task: "Aggregate tests in tests/AudioMam.Tests/Domain/Editor/ClipbinTests.cs"          # T007
Task: "Handler tests in tests/AudioMam.Tests/Application/Editor/{GetClipbin,SaveClipbin}Tests.cs"  # T010
```

## Parallel Example: User Story 1

```bash
# Launch all US1 tests together (different files):
Task: "Capture-helper tests in apps/web/tests/editor/clipbin/clipbinCapture.test.ts"   # T023
Task: "Collect-flow tests in apps/web/tests/editor/clipbin/collectFlow.test.tsx"        # T024
Task: "Catalog add-to-clipbin tests in apps/web/tests/catalog/addToClipbin.test.tsx"    # T025
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (CRITICAL — store + flag + retired placeholder) → 3. Phase 3 US1 → **STOP and VALIDATE** collect from all three sources → demo.

### Incremental delivery

Foundational → US1 (collect, MVP) → US2 (drag-insert) → US3 (preview) → US4 (bins + collapse) → US5 (manage + persist). Each story is demoable and adds value without breaking the previous ones; the `Clipbin` flag keeps in-progress work hidden.

---

## Notes

- [P] = different files, no dependency on an incomplete task.
- `clipbinModel.ts` is one file extended across phases (core in Foundational; capture in US1; `clipToNewSegment` in US2; bin ops in US4; clip-manage in US5) — so those model tasks are sequential, not `[P]`, with respect to each other.
- Every timeline mutation (US2 insert) is one `editorStore.commit`; Clipbin edits update `clipbinStore` and schedule a debounced `PUT` — the server is the source of truth on reload.
- Verify each test fails before implementing; commit after each task or logical group.
- Stop at any checkpoint to validate a story independently.
