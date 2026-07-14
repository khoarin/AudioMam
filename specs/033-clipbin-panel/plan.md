# Implementation Plan: Editor Clipbin — Collapsible Bin in the Folder Panel

**Branch**: `033-clipbin-panel` | **Date**: 2026-07-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/033-clipbin-panel/spec.md`

## Summary

Fill the **Clipbin** as a **collapsible section inside the left Folder panel** (below the folder tree, per `docs/mockup/edit-page.html`), retiring the inert standalone `clipbin` dock placeholder. The Clipbin is the editor's reusable **staging library** of single-lane, non-destructive **clips** organized into named **accordion bins**. Across five prioritized stories: **(US1 / P1) collect** — an "Add to Clipbin" action on the editor selection/segment, the folder-tree/browser file actions, and the search-results popup adds a clip to the active bin (name + color + source-kind), copying no media and mutating nothing; **(US2 / P1) drag-to-track** — drag a clip onto a track and it inserts as **exactly one segment** referencing the clip's source at the drop position, reusing the Sprint-22 overlap chooser, as one undo step; **(US3 / P2) preview** — audition a clip in place (play/stop) independent of the timeline transport/playhead, single active preview; **(US4 / P2) bins + collapse** — create/rename/reorder/delete named bins presented as **accordion sub-sections**, with the whole Clipbin section expandable/collapsible within the Folder panel; **(US5 / P3) manage + persist** — rename/recolor/reorder/remove clips, and persist the whole Clipbin (bins, clips, active bin, collapsed state) **per user, server-backed** across reload/re-login.

Technical approach — **maximal reuse of proven seams; one small additive server store; zero new DSP.** A **clip is a single audio lane**: a reference mirroring the existing `ClipboardItem` shape (`sourceFileId`, `sourceKind: 'file'|'asset'`, `sourceInFrames`/`sourceOutFrames`, `gainDb`/`pan`/`fade*`/`stretch`, `name`, `color`) plus a Clipbin `id` and `sourceKind` origin marker — it stores **no rendered media**. The Clipbin is a **per-user singleton document** modeled exactly on the Sprint-15 `editor.edits` store: a new `editor.clipbin` table (one row per `owner_id`) holds the whole bins/clips tree as an opaque `jsonb` the server **never parses** (like `EditDocument`), fronted by `GET /api/editor/clipbin` and `PUT /api/editor/clipbin` (upsert). The client owns the model: a pure `clipbinModel.ts` (add/remove/rename/recolor/reorder clips; add/rename/reorder/delete bins; default-bin invariant; active bin; collapsed state) validated by a Zod `clipbinDocumentSchema`, held in a `clipbinStore` (Zustand) that hydrates from the server via TanStack Query and writes back through a **debounced** `PUT` mutation (frequent reorder/collapse edits coalesce). **Collect** reads the current selection (`selectionStore.selected` for a segment; `transportStore.selection` + `activeTrackIndex` for a single-track time slice; a genuine multi-track selection captures the focused track or is refused → Merge, Sprint 22) and mirrors the `ClipboardItem` capture; folder/search adds a whole-file clip. **Preview** adds one new `scrub`-class method to `playbackEngine` (`previewClip(sourceId, format, inFrames, outFrames, processing)`) — a one-shot `AudioBufferSourceNode` through a gain/pan chain with its own start/stop, **not** the transport RAF clock (unlike `playRange`); starting a second preview halts the first. **Drag-to-track** defines a clipbin DnD MIME (mirroring `FILE_DND_MIME`), converts the drop x to frames, builds a fresh-id segment from the clip via a `pasteSegments`-style pure op, registers its source in `sourceInfo` (+ `registerAssetSource` for `'asset'`), then calls the existing `commitPlacement(track, newSegId, dropFrame)` so the shipped `OverlapChooser` resolves overlap — one `commit`, one undo step. **Bins render as shadcn `Accordion` sub-sections and the section as a shadcn `Collapsible`** (neither primitive exists yet — added via the shadcn skill), styled with the folder-panel item classes and existing clip color tokens. One migration **V14** (ships with US1); OpenAPI updated in the same change set (Principle VI). Behind a new **`Clipbin`** feature flag; drag-to-track additionally needs the `Editor` surface; faults contained to the Folder panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web` — the bulk (Clipbin model, store, folder-panel section, collect/preview/insert UX). Back end C# / .NET 10 (DDD onion) under `src` — a **small, additive** delta (two endpoints, one aggregate + VO + repo, two handlers, one migration). Unchanged stack from features 002–032.

**Primary Dependencies**: Existing only on the app side — **no new runtime package**. Front end: the pure `edl` model (`Segment`, `pasteSegments`, `earliestFreePosition`), `clipboardStore`/`engine/clipboard.ts` (capture shape precedent), `playbackEngine` (`scrub` as the preview precedent), `sampleCache`/`assetSources`/`useSourceResolver`, `editorStore.commit`/`commitPlacement`/`OverlapChooser`, `selectionStore`/`transportStore`, `timeline/dnd.ts` (`setFileDragData` precedent), Zustand, TanStack Query, Zod, react-i18next, lucide-react. **New dev/UI**: the shadcn **`collapsible`** and **`accordion`** primitives (Radix — added to `apps/web/src/components/ui/` via the shadcn skill; the repo has no disclosure primitive today). Back end: `IUnitOfWork`, Dapper/Npgsql (`CatalogSession`), `TimeProvider`, `IFeatureManager`, the `OwnerId(ctx, users)` actor pattern — all existing.

**Storage**: **One migration, `V14__editor_clipbin.sql`** (next after V13; appended to the test factory's ordered `ApplyMigrationAsync` list and `ResetAsync` truncation). Table `editor.clipbin` — `owner_id uuid PRIMARY KEY`, `document jsonb NOT NULL`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`. **One row per user** (singleton, not many-per-user like `editor.edits`); the document holds the whole bins/clips tree **verbatim** (opaque; the server never parses it — exactly the `editor.edits` boundary), size-capped in a `ClipbinDocument` VO (**256 KB**, well-formed JSON — larger than `EditDocument`'s 32 KB because a library holds many clips). No clip/bin columns, no references table: dangling clips are tolerated (shown unavailable) and there are **no delete-constraints** on clip sources (spec), so the server needs no derived reference data. `editor.edits`/`edit_assets`/`file_edl` (V10–V13) are untouched.

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL + MSW, injected audio deps)**: pure `clipbinModel` first — add/remove/rename/recolor/reorder clip; add/rename/reorder/delete bin with the **default-bin invariant** (never zero bins; last-delete recreates default), active-bin routing, collapsed toggle; **single-lane capture** from a segment ref and from a single-track time-slice (processing copied like `ClipboardItem`); **multi-track selection** → focused-track capture or refusal; whole-file capture (folder/search); `clipbinDocumentSchema` round-trip + version upgrade; `clipToNewSegment` (fresh id, source + in/out + processing). Then `playbackEngine.previewClip` (plays the source window; single active — second halts first; independent of transport status/playhead — with injected `AudioContext`). Then flow/component: collect from editor selection/segment + folder menu + search popup; drag clip → segment inserted at drop frame; overlap → `OverlapChooser`; locked target refuse; missing-source refuse (insert + preview report clearly); accordion bins create/rename/reorder/delete + warn-on-delete-with-clips; section collapse/expand persistence; clipbin store hydrate + **debounced save** (MSW) + per-user isolation + dangling clip loads unavailable; flag-off ⇒ no Clipbin section; i18n guard (en+vi). **Back end (xUnit/FluentAssertions/NSubstitute + Testcontainers)**: `ClipbinDocument` VO (256 KB cap, well-formed) + `Clipbin` aggregate (create/replace, owner) domain tests; `GetClipbinHandler` (returns the user's row or empty/null) and `SaveClipbinHandler` (upsert on owner; document round-trips verbatim; `TimeProvider`) application tests; WebApplicationFactory contract tests for `GET`/`PUT /api/editor/clipbin` (404 flag-off, 200 empty-then-persisted, 413/422 oversize, owner isolation between two users); V14 applies in the factory; architecture tests stay green.

**Target Platform**: Evergreen browsers (Web Audio `AudioBufferSourceNode`/`GainNode`/`StereoPannerNode` — the `scrub` path, universally supported). Back end unchanged.

**Project Type**: Web application monorepo — touches **`apps/web/`** (Clipbin model/store/section + collect/preview/insert + retire the dock placeholder), **`src/`** (Editor bounded context: Clipbin aggregate/handlers/repo/endpoints + `Clipbin` flag), **`infrastructure/postgres/migration/`** (V14), **`docs/api/`** (two new paths), **`docs/architecture/`**.

**Performance Goals**: Principle V / SC-011 — clip **preview** starts with **no perceptible delay** (a `scrub`-class one-shot buffer source — same cost class as the shipped scrub grain; **no new DSP, no new spike**; first play warms the decode cache via `ensureSamples`, subsequent plays are instant). The Clipbin **lists stay responsive** with a large clip count on the Sprint-17 ≥8-track load target (accordion virtualization not required at that scale; render is plain list items). **Drag-insert** reuses `pasteSegments` + `commitPlacement` (pure + one commit) and never freezes the Editor.

**Constraints**: Non-destructive (Principle IV) — a clip is a **reference**, never a media copy; collect/preview/organize/manage mutate no source and no edit; the **only** timeline change is the US2 insert, which is exactly one undo step and removing a clip never touches its source or an already-inserted segment (FR-011). Clip = **single audio lane**; multi-track selections are not captured as a mixdown (focused track or Merge, Sprint 22) (FR-002). Insert reuses Sprint-18 placement + the Sprint-22 overlap chooser; locked target / missing source refuse with clear feedback (FR-004/FR-005). Preview independent of transport, single active (FR-006). Bins are **accordion sub-sections**; the section is collapsible; a **default bin always exists** (FR-007/FR-019). Persistence **per-user server-backed**, another user's Clipbin never shown, dangling clip still loads unavailable (FR-010). New **`Clipbin`** flag gates the whole section (folder tree unchanged when off); drag-to-track needs `Editor`; faults contained to the Folder panel (FR-012/FR-013). en+vi i18n; keyboard-operable incl. a non-drag insert alternative and an accessible collapse/expand toggle; theme-token visuals reusing folder-panel item styling + clip color tokens (FR-015–FR-017).

**Scale/Scope**: Small tier — standard PCM/BWF/MP2 sample set (incl. Vietnamese names for search-sourced clips); one Clipbin document per user (256 KB cap ≈ hundreds of clips); ≥8-track load target for responsiveness; a clip references media bounded only by the platform's existing 2 GiB source cap (the clip itself stores only a reference). No per-user Clipbin count (it is a singleton).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 collect from 3 sources; US2 "drag to track inserts"; US3 preview; US4 accordion bins + collapse; US5 manage + per-user reload); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Clips collected/previewed/inserted from the fixed PCM/BWF/MP2 set; preview audibly matches the source, insert matches preview, per-user reload restores exactly — verified against those sources; Vietnamese names exercised via search-sourced clips | PASS |
| III | Feature Flags & Zero Regression | Whole section behind a **new `Clipbin` flag** (FR-012); with it off the Folder panel renders the tree exactly as before. Retiring the standalone `clipbin` dock placeholder is safe (it was an inert `PanelPlaceholder`); persisted workspace layouts referencing the old id are filtered on load (research §7). Store + endpoints + migration all additive; browse/import/metadata/search/editor 15–32 suites stay green | PASS |
| IV | Non-Destructive Editing by Default | A clip is a **reference** — collect/preview/organize/manage mutate no source and no edit; the only timeline change is the US2 insert (one undo step); removing a clip/bin never affects sources or already-inserted segments (FR-011). No rendering this sprint | PASS |
| V | Performance Budgets | Preview = a `scrub`-class one-shot buffer source — **no new DSP, no new spike**; instant after decode warm-up; lists responsive at the ≥8-track target; drag-insert is pure + one commit (FR-018) — verified in quickstart | PASS |
| VI | Repository Architecture & API-First | **Two new endpoints** (`GET`/`PUT /api/editor/clipbin`) documented in `contracts/clipbin.openapi.yaml` and merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; **migration V14** under `infrastructure/postgres/migration/`; the client-owned document recorded in `contracts/clipbin-document-v1.md` (server never parses); code lands under `apps/`, `src/`, `docs/`, `infrastructure/`, `tests/` per layout | PASS |
| VII | Living Documentation | research/data-model/quickstart + both contracts produced; `docs/architecture/overview.md` updated (Clipbin per-user store; folder-panel section replacing the dock placeholder; preview engine method; clip = single-lane reference); manual UI checklist before done | PASS |
| VIII | Test-First | Pure `clipbinModel` + `clipbinDocumentSchema` + `previewClip` engine red first; then back-end `ClipbinDocument`/aggregate/handlers/contract tests; then FE collect/insert/preview/bins/store flow tests — ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: Additive, layered changes in the **Editor** bounded context, dependencies inward only. Domain: small `Clipbin` aggregate (`OwnerId`, `ClipbinDocument`, `CreatedAt`/`UpdatedAt`; factory `Create`, method `ReplaceDocument`) + new VO `ClipbinDocument` (256 KB, well-formed JSON — opaque, mirroring `EditDocument`) + port `IClipbinRepository` (`GetAsync(owner)`, `UpsertAsync(clipbin)`). Application: `GetClipbin` query and `SaveClipbin` command handlers composing the **existing** ports (`IClipbinRepository`, `IUnitOfWork`, `TimeProvider`) exactly as the `editor.edits` handlers do — a singleton upsert keyed by owner, no `MaxPerUser`/name logic. Infrastructure: Dapper `ClipbinRepository` (upsert on `owner_id`, `document::jsonb` cast, `::text` read) registered in `AddEditorPersistence()`. Presentation: two thin endpoints in `EditorEndpoints.cs` behind a new `RequireClipbinFlag` filter (mirroring `RequireEditorFlag`), actor via `OwnerId(ctx, users)`; handlers registered in `EditorModule`. No logic in endpoints; persistence ignorance preserved. **No violation.**

**Front-end (constitution-frontend.md + §XV)**: The Clipbin renders **in place** in `FolderTreeDockPanel.tsx` (below the tree, gated by `useFeatureFlag('Clipbin')`) — a collapsible section (shadcn `Collapsible`) of accordion bins (shadcn `Accordion`), reusing the folder-panel item classes and the existing clip color tokens; no new dock panel. Engine work stays **pure vs glue**: `clipbinModel` (bin/clip algebra, single-lane capture, `clipToNewSegment`) and the Zod schema are pure; the side-effecting parts (`previewClip` audio, the debounced `PUT` mutation, source registration on insert) are injectable/isolated. Collect actions are added to the **existing** surfaces (`SelectionControls`, `SegmentActions`, `FileActionsMenu`/`useFileActions`, `SearchResultList`/`SearchDialog`) — no new browse/search UI. Clip drag uses a native HTML5 MIME mirroring `timeline/dnd.ts`; drop reuses `commitPlacement`/`OverlapChooser`. Every timeline mutation is one `editorStore.commit`; Clipbin edits update `clipbinStore` and schedule a debounced save (server is the source of truth; no client-only persistence). A **non-drag** keyboard/menu insert path and an accessible collapse/expand toggle satisfy a11y; en+vi throughout. **No violations.**

**Result**: No violations pre-design. Deliberate choices (per-user singleton opaque document vs relational bins/clips; single-lane clip reference vs rendered snapshot; new `previewClip` vs `playRange`; native-MIME clip DnD reusing `commitPlacement`; retire the dock placeholder for a folder-panel section; add shadcn Collapsible/Accordion) are recorded in Complexity Tracking, consistent with research §1–§7.

## Project Structure

### Documentation (this feature)

```text
specs/033-clipbin-panel/
├── plan.md              # This file
├── research.md          # Phase 0 output (store shape, clip model, preview, insert reuse,
│                         #   folder-panel integration, collapse/accordion, flag)
├── data-model.md        # Phase 1 output (Clip/Bin/ClipbinDocument; server aggregate/VO; V14)
├── quickstart.md        # Phase 1 output (manual validation per story + preview-latency check)
├── contracts/
│   ├── clipbin-document-v1.md    # Client-owned Clipbin document (bins/clips/active/collapsed; opaque to server)
│   └── clipbin.openapi.yaml      # NEW endpoints: GET/PUT /api/editor/clipbin
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify; clarified 2026-07-14)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/clipbin/            # NEW feature folder (Clipbin lives with the editor engine)
├── clipbinModel.ts                  # NEW pure: Clip/Bin/ClipbinDocument types; add/remove/rename/recolor/
│                                     #   reorder clip; add/rename/reorder/delete bin (default-bin invariant);
│                                     #   setActiveBin; toggleSectionCollapsed/toggleBinOpen; captureFromSegment/
│                                     #   captureFromTimeSlice/captureFromFile (single-lane, ClipboardItem shape);
│                                     #   clipToNewSegment; CLIPBIN_VERSION = 1; upgrade()
├── clipbinSchema.ts                 # NEW: Zod clipbinDocumentSchema (validate server payload on load)
├── clipbinStore.ts                  # NEW: Zustand store — hydrate from server, mutations + debounced save
├── io/api.ts                        # NEW: TanStack Query useClipbin() + useSaveClipbin() (debounced PUT)
├── previewClip.ts                   # NEW glue: resolve source (SourceResolver) → engine.previewClip(...)
├── clipDnd.ts                       # NEW: CLIP_DND_MIME + setClipDragData/readClipDragData (mirrors timeline/dnd)
├── ClipbinSection.tsx               # NEW: collapsible section (shadcn Collapsible) hosting the bins accordion
├── BinAccordion.tsx                 # NEW: shadcn Accordion of bins; create/rename/reorder/delete (DropdownMenu
│                                     #   like FolderTreeItem); delete-with-clips warns (AlertDialog)
├── ClipRow.tsx                      # NEW: one clip — name, color dot, preview play/stop, drag source,
│                                     #   rename/recolor/remove menu, unavailable badge for dangling source
└── clipInsert.ts                    # NEW glue: on track drop → clipToNewSegment → addSource(+registerAsset) →
                                      #   commitPlacement(track, id, dropFrame) (reuses OverlapChooser)

apps/web/src/components/ui/
├── collapsible.tsx                  # NEW (shadcn): Radix Collapsible primitive
└── accordion.tsx                    # NEW (shadcn): Radix Accordion primitive

apps/web/src/features/editor/engine/playbackEngine.ts   # EDIT: add previewClip(sourceId, format, inFrames,
│                                     #   outFrames, processing) — scrub-class one-shot; single active (halt prior);
│                                     #   NO transport RAF clock / no playhead move
apps/web/src/features/editor/panels/SelectionControls.tsx  # EDIT: "Add to Clipbin" (time-range → single-track slice)
apps/web/src/features/editor/panels/SegmentActions.tsx     # EDIT: "Add to Clipbin" (selected segment(s); multi-track
│                                     #   → focused track or disabled with feedback)
apps/web/src/features/editor/timeline/EditDropZone.tsx     # EDIT: also accept CLIP_DND_MIME → clipInsert at drop x
apps/web/src/features/editor/timeline/EditTimeline.tsx     # EDIT (if needed): per-track drop x→frames for clip drop

apps/web/src/features/catalog/FolderTreeDockPanel.tsx      # EDIT: render <ClipbinSection/> below the tree,
│                                     #   gated by useFeatureFlag('Clipbin')
apps/web/src/features/catalog/browser/FileActionsMenu.tsx  # EDIT: "Add to Clipbin" item
apps/web/src/features/catalog/browser/useFileActions.ts    # EDIT: addToClipbin handler (whole-file clip)
apps/web/src/features/catalog/search/SearchResultList.tsx  # EDIT: "Add to Clipbin" per result
apps/web/src/features/catalog/search/SearchDialog.tsx      # EDIT: wire add-to-clipbin callback

apps/web/src/features/shell/panelRegistry.ts   # EDIT: remove the 'clipbin' entry (retire the dock placeholder)
apps/web/src/features/shell/types.ts           # EDIT: remove 'clipbin' from the PanelId union
apps/web/src/features/shell/SideNav.tsx / mockSideNav.ts  # EDIT: drop clipbin references
apps/web/src/features/shell/WorkspaceDock.tsx  # EDIT: filter unknown panel ids from persisted layouts on load
apps/web/src/lib/api/editor.ts                 # EDIT: getClipbin(): ClipbinDto; saveClipbin(document): void
apps/web/src/i18n/locales/{en,vi}.json         # EDIT: clipbin section/bin/clip labels, add-to-clipbin, preview,
                                                #   collapse/expand, rename/recolor/remove, unavailable, warn-on-delete

apps/web/tests/editor/clipbin/                 # NEW: clipbinModel.test.ts, clipbinSchema.test.ts,
│                                     #   previewClip.test.ts, collectFlow.test.tsx, clipInsertFlow.test.tsx,
│                                     #   binAccordion.test.tsx, clipbinStore.test.ts (hydrate/debounced-save/per-user)
apps/web/tests/catalog/                        # NEW: addToClipbin-from-menu + from-search flow tests
apps/web/tests/shell/                          # EDIT: panel-registry test drops clipbin; layout-filter test

src/AudioMam.Domain/Editor/
├── Clipbin.cs                       # NEW: aggregate (OwnerId, ClipbinDocument, CreatedAt/UpdatedAt;
│                                     #   Create(owner, document, now); ReplaceDocument(document, now))
├── ValueObjects/ClipbinDocument.cs  # NEW: opaque JSON VO — well-formed, 256 KB cap
└── Ports/IClipbinRepository.cs      # NEW: GetAsync(owner), UpsertAsync(clipbin)

src/AudioMam.Application/Editor/
├── GetClipbin/GetClipbin.cs         # NEW: GetClipbinQuery(OwnerId) → ClipbinDto? (null/empty when none)
├── SaveClipbin/SaveClipbin.cs       # NEW: SaveClipbinCommand(OwnerId, DocumentJson) → upsert + UpdatedAt
└── EditorDtos.cs                    # EDIT: add ClipbinDto(JsonElement Document, DateTimeOffset UpdatedAt)

src/AudioMam.Infrastructure/Persistence/
├── ClipbinRepository.cs            # NEW: Dapper (editor.clipbin upsert on owner_id)
└── DependencyInjection.cs          # EDIT: register IClipbinRepository → ClipbinRepository in AddEditorPersistence

src/AudioMam.Api/
├── Endpoints/EditorEndpoints.cs    # EDIT: GET /api/editor/clipbin; PUT /api/editor/clipbin (behind Clipbin flag)
├── Endpoints/EditorEndpointExtensions.cs  # EDIT: RequireClipbinFlag filter (mirrors RequireEditorFlag)
├── Configuration/EditorModule.cs   # EDIT: register GetClipbin/SaveClipbin handlers
└── appsettings.json                # EDIT: FeatureManagement += "Clipbin": true

infrastructure/postgres/migration/
└── V14__editor_clipbin.sql         # NEW: editor.clipbin (owner_id PK, document jsonb, created_at, updated_at)

tests/AudioMam.Tests/
├── Domain/Editor/ClipbinTests.cs / ClipbinDocumentTests.cs        # NEW
├── Application/Editor/{GetClipbinTests,SaveClipbinTests}.cs        # NEW
├── Editor/ClipbinEndpointTests.cs                                  # NEW (WebApplicationFactory: 404 flag-off,
│                                     #   200 empty→persist, oversize, owner isolation)
└── Catalog/CatalogApiFactory.cs    # EDIT: apply V14; enable Clipbin flag; truncate editor.clipbin in ResetAsync

docs/api/audiomam-api.openapi.yaml  # EDIT: two new paths + Clipbin/SaveClipbinBody schemas
docs/architecture/overview.md       # EDIT: Clipbin per-user store; folder-panel section (retires dock placeholder);
                                     #   preview engine method; clip = single-lane reference
```

**Structure Decision**: The correctness burden is small and concentrated in **one pure model** (`clipbinModel`: bin/clip algebra with the default-bin invariant, single-lane capture, and `clipToNewSegment`) plus **one server singleton store** (`editor.clipbin`, an opaque per-user document mirroring `editor.edits` — the server never parses it, so there is no clip/bin schema and no reference table). Everything else is **reuse, not new machinery**: preview is a `scrub`-class one-shot on the existing audio path; insert is `pasteSegments` + the shipped `commitPlacement`/`OverlapChooser`; collect hangs off the existing selection/segment/folder/search surfaces; the section renders inside the existing `FolderTreeDockPanel` with two new shadcn primitives. Each story is an independent slice: US1 lands the store + capture + collect surfaces; US2 adds clip DnD + insert; US3 adds `previewClip`; US4 adds the accordion/collapsible UI; US5 adds clip management + is where per-user reload is proven.

## Complexity Tracking

> Six deliberate design choices, each consistent with the clarified spec and the existing engine/architecture (research §1–§7).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Per-user singleton opaque `jsonb` document (`editor.clipbin`, one row/owner), server never parses.** | Mirrors the proven `editor.edits`/`EditDocument` boundary; the client owns the model and PUTs the whole tree; no server-side query need (dangling clips tolerated, **no delete-constraints**). | Relational `bins` + `clips` tables — rejected: schema/ceremony (ordering columns, FKs, references) for zero server-side queries; the client would still own the shape. A `file_edl_references`-style table — rejected: the spec explicitly tolerates dangling clips (no warn-then-confirm), so no reference tracking is needed. |
| **A clip is a single audio lane (a reference), not a rendered snapshot.** | Clarified in the spec; keeps collect/insert render-free and non-destructive; reuses the `ClipboardItem` capture shape and `pasteSegments` insert verbatim — "insert = one segment" stays true. | Rendered snapshot at add-time — rejected by clarification (adds a render + stored media, and "add" stops being free). Multi-track mini-EDL — rejected (insert stops being one segment; multi-track is Merge, Sprint 22). |
| **Preview = a new `previewClip` engine method modeled on `scrub`, not `playRange`.** | `playRange` drives the transport (status + playhead) — the spec requires preview to be **independent** of the timeline. `scrub` is the existing one-shot-source precedent; `previewClip` extends it to a full source window with its own start/stop and single-active semantics. | Reuse `playRange` — rejected: moves the playhead and hijacks transport, violating FR-006. A second `AudioContext` — rejected: needless; the singleton engine already isolates one-shot sources from the RAF clock. |
| **Clip drag-to-track = native HTML5 MIME (mirror `FILE_DND_MIME`) + reuse `commitPlacement`/`OverlapChooser`.** | The catalog→editor drag already uses this exact pattern; `commitPlacement` already detects overlap and parks it for the shipped chooser — so clip insert inherits crossfade/overwrite for free as one undo step. | A bespoke overlap flow for clips — rejected: duplicates Sprint-22 logic. dnd-kit/react-dnd — rejected: not in the stack; native DnD is the established cross-surface pattern. |
| **Retire the standalone `clipbin` dock panel; render the Clipbin inside `FolderTreeDockPanel`.** | The user's explicit direction and the mockup: search + folders + clipbin stack in one left panel; the old registry entry was an inert `PanelPlaceholder`. | Keep the standalone panel — rejected: contradicts the mockup/decision and splits the left column. Persisted layouts referencing the old id are filtered on load (research §7) so removing it is safe. |
| **Add shadcn `Collapsible` + `Accordion` primitives (none exist); reuse folder-panel item styling + clip color tokens.** | The repo has no disclosure primitive; the frontend constitution prefers shared shadcn primitives over hand-rolled disclosures; Radix gives correct keyboard/ARIA for the section collapse and per-bin accordion. | Hand-roll a chevron disclosure (as `FolderTreeItem` does) — acceptable but rejected in favor of a reusable, accessible primitive that other features can share. |
