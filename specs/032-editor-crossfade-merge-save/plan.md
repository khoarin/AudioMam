# Implementation Plan: Editor Crossfade & Merge, Save File & Virtual EDL

**Branch**: `032-editor-crossfade-merge-save` | **Date**: 2026-07-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/032-editor-crossfade-merge-save/spec.md`

## Summary

Give the editor the operations that **join, consolidate, and commit** an edit. Across five prioritized stories: **(US1 / P1) crossfade** — blend two overlapping adjacent same-track segments over their overlap with an adjustable duration and a selectable curve (**linear / logarithmic / sinusoidal equal-power**); abutting segments auto-create the overlap by pulling the incoming segment earlier (clamped to the room before it); the same three curves become selectable on the plain Sprint-21 fade-in/out; **(US2 / P1) merge** — flatten a multi-segment selection, a whole track, or several tracks into **one segment** that plays identically (gains/fades/crossfades/pan/stretch baked in), referencing **one newly-rendered edit-owned asset** (not a catalog file), landing on the topmost involved track, single undo restores the originals; **(US3 / P2) save into the catalog** — render the whole edit, a multi-track time-range mixdown, or one segment to a **new managed catalog file** in a chosen folder (user picks **PCM WAV or BWF**), with standard metadata + a Created history event, browsable/searchable; **(US4 / P2) virtual EDL file** — save the edit as a **new catalog file kind** whose content is the EDL (no rendered media), visibly flagged virtual, reopenable to the exact edit, **re-saved in place** (Save-as-new mints another), participating in source **delete-constraints** (warn-then-confirm); **(US5 / P3) overwrite** — when a move/paste/drop creates an overlap, an **inline chooser** offers Crossfade / Overwrite (trim/split the covered region away) / cancel. Locked segments refuse everything; every timeline gesture is one undo step; all originals stay untouched (Principle IV).

Technical approach — **one engine invariant change, then maximal reuse of proven seams.** The EDL envelope bumps **v6 → v7** (still client-owned opaque `jsonb` the server never parses) with four optional per-segment fields: `crossfadeCurve` (presence marks a crossfade with the *previous* segment; **the crossfade duration IS the geometric overlap** — one degree of freedom, no drift), `fadeInCurve`/`fadeOutCurve` (Sprint-21 fades gain shapes; absent ⇒ linear), and `sourceKind: 'file' | 'asset'` (segments can reference an edit-owned merged asset). The **one invasive change** relaxes the strict no-overlap invariant: two consecutive segments on a track may overlap **iff** the later carries `crossfadeCurve`, validated in `validateEdl` and respected by placement/move/paste snapping; `buildSchedule` then translates a crossfade into **two complementary curved fades** on the pair's schedule entries — after which playback and export render need only curve-shaped gain automation (`setValueCurveAtTime` for log/sinus alongside the shipped linear ramps), since the schedule already plays overlapping entries natively. **Merge and save-into-catalog reuse spec 029's proven pipeline** — client `OfflineAudioContext` render → PCM WAV master → multipart upload — with two new sinks: `POST /api/editor/assets` stores a merge bounce as an **edit asset** (new `editor.edit_assets` table + `IMediaStore` blob, streamed back via `GET /api/editor/assets/{id}/media`), and `POST /api/folders/{id}/files/from-edit` creates a **catalog file** (BWF via the existing `FfmpegAudioTranscoder`/`BroadcastWav`; PCM WAV stored as-is), then follows `ImportFileHandler`'s stage→read→commit discipline + `FileHistoryEntry.Created`. The **virtual EDL** becomes a first-class catalog concept: `catalog.files` gains a `kind` discriminator (`audio` default | `edl`), a `catalog.file_edl` table holds the document verbatim (server still never parses it), and a `catalog.file_edl_references` table — maintained from a **client-supplied** referenced-file-id list — powers the warn-then-confirm trash constraint (409 + `confirm=true` retry). Migrations **V12** (edit assets — ships with US2) and **V13** (file kind + EDL tables — ships with US4), numbered in story-delivery order so incremental deploys never present Flyway an out-of-order version; OpenAPI updated in the same change set (Principle VI). Behind the `Editor` flag; faults contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web` — the engine/UX bulk. Back end C# / .NET 10 (DDD onion) under `src` — a **moderate, additive** delta (five endpoints + one endpoint change, three handlers + repos, one new file-kind concept, two migrations). Unchanged stack from features 002–031.

**Primary Dependencies**: Existing only — **no new package on either side**. Front end: Web Audio API (`OfflineAudioContext`, `GainNode`, `StereoPannerNode`, `AudioParam.linearRampToValueAtTime` + **`setValueCurveAtTime`** for log/sinus curves), the pure `edlModel`/`playbackSchedule`/`renderEdit`/`wavEncoder`, `sampleCache`, Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react; the folder picker reuses `DestinationPickerDialog`. Back end: `IMediaStore`/`FileSystemMediaStore`, `IAudioFormatReader`, `IAudioTranscoder`/`FfmpegAudioTranscoder` (existing `BroadcastWav` target; PCM WAV needs **no transcode**), `IFileHistoryRepository`, Dapper/Npgsql.

**Storage**: Two migrations, **numbered in story-delivery order** (US2/P1 ships before US4/P2, and Flyway default `outOfOrder=false` refuses a lower version arriving after a higher one is applied). **V12__editor_edit_assets.sql** (US2) — `editor.edit_assets` (`id`, `owner_id`, `format`, `duration_ms`, `sample_rate_hz`, `channels`, `bit_depth`, `size_bytes`, `created_at`); asset bytes live in the existing `IMediaStore` keyed by the asset id (same `{root}/{2-hex}/{guid}.bin` layout). **V13__file_kinds_and_edl.sql** (US4) — `catalog.files` + `kind text NOT NULL DEFAULT 'audio'` (check `kind IN ('audio','edl')`); new `catalog.file_edl` (`file_id` PK/FK → files, `document jsonb`, `updated_at`) storing the envelope **verbatim** (opaque; 32 KB cap enforced in the domain VO like `EditDocument`); new `catalog.file_edl_references` (`file_id`, `source_file_id`, PK both, index on `source_file_id`) maintained from the client-supplied reference list — the server never parses the envelope to derive it. The EDL envelope goes **v6 → v7** (four optional per-segment fields — client-only Zod/`edlModel` upgrade, same class as v4/v5/v6). `editor.edits` (V10) and `editor.edit_history` (V11) are untouched. Both migrations are appended to the test factory's ordered `ApplyMigrationAsync` list (`CatalogApiFactory`).

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL + MSW, injected audio deps)**: pure `edlModel` v7 first — the **relaxed overlap invariant** (`validateEdl` allows overlap iff the later segment has `crossfadeCurve`, exactly two consecutive segments, crossfade+own-fade exclusivity, regression: no-crossfade docs behave byte-identically), `createCrossfade` (existing overlap; abutting auto-pull incl. clamp/refuse when no room), `setCrossfadeDuration`/`setCrossfadeCurve`/`removeCrossfade`, `setFadeCurve`, `clearRegion` + `placeWithOverwrite` (edge trim / interior split / full cover / locked refusal), `mergeExtent` + `applyMerge` (replace refs with one asset-backed segment on the topmost track; refuse on unselected-overlap; crossfade with outside neighbour baked to the merged edge), v6→v7 upgrade + parse/serialize identity; `playbackSchedule` translates a crossfade into complementary curved fades on both entries; `curves.ts` sample tables (equal-power sums to unity power; log/linear shapes); `renderEdit` range-render (`renderRange`) span-exact mixdown + curve parity with playback. **Flow/component**: crossfade create/adjust/curve-switch + locked refusal + save/reopen; overlap inline chooser (Crossfade/Overwrite/cancel, keyboard); merge selection/track/cross-track (MSW asset upload; undo restores; failure leaves timeline unchanged); save-to-catalog dialog (folder picker + name + PCM/BWF radio; selection-range file; segment file; refusal without write right); virtual EDL save/save-as-new/reopen (badge in browser; missing source reported; in-place re-save), trash-warn 409→confirm flow in `FileActionsMenu`; i18n guard. **Back end (xUnit/FluentAssertions/NSubstitute + Testcontainers)**: `FileEntry` kind + `CreateVirtualEdl` + `EdlDocument` VO (32 KB, well-formed) domain tests; `SaveRenderedEditHandler` (stage→read→commit; BWF transcode invoked / PCM not; history `Created`; name uniquify; 2 GiB cap; permission refusal); `SaveVirtualEdlHandler`/`UpdateVirtualEdlHandler`/`GetVirtualEdlHandler` (create + kind + references upsert + history; in-place update; owner/read scope); `TrashFileEntryHandler` warn-then-confirm (referenced ⇒ `FileReferencedByEdlException` unless confirm); `EditAsset` domain + `SaveEditAssetHandler`/`GetEditAssetMediaHandler` (cap, owner scope, stream); WebApplicationFactory contract tests for all five new endpoints + the trash `confirm` param (404 flag-off, 409, 413/422, 403); V12/V13 apply in the factory; architecture tests stay green.

**Target Platform**: Evergreen browsers (Web Audio incl. `setValueCurveAtTime` — universally supported). Back end unchanged; FFmpeg CLI already required (feature 019/029).

**Project Type**: Web application monorepo — touches **`apps/web/`** (engine invariant + curves + merge/save/virtual-EDL UX), **`src/`** (Catalog + Editor bounded contexts), **`infrastructure/postgres/migration/`** (V12, V13), **`docs/api/`** (five new paths + one changed), **`docs/architecture/`**.

**Performance Goals**: Principle V / SC-012 — crossfaded/curved playback causes **no perceptible glitch or dropout at a join** on the Sprint-17 ≥8-track load target (curve automation is precomputed `Float32Array` tables via `setValueCurveAtTime` — same cost class as the shipped linear ramps; **no new DSP**, so no new spike; verified in quickstart on the load target). Merge and save renders reuse the spec-029 render path and its **≤ 10 s typical-edit budget**, with progress + cancel beyond it; the Editor stays interactive throughout (renders are off the transport path).

**Constraints**: Non-destructive to original media (Principle IV) — crossfade/curve/overwrite are EDL state; merge/save render **new** artifacts, originals recoverable; timeline gestures are single undo steps; catalog-asset creation is reversible via trash, and the UI shows that distinction (FR-013). Crossfade only between two consecutive same-track segments, duration = overlap, clamped to the shorter segment; abutting pairs auto-pull the incoming segment (clamped/refused per the room before it) (FR-001/FR-002). Overlap resolution via inline chooser, no mode/modifier (FR-004). Merge lands topmost involved track, never auto-deletes tracks, refuses when the merged extent would overlap an unselected segment on the target track; bounded by the 2 GiB cap (FR-006/FR-007). Save selection = **all-tracks mixdown of the range**, frame-accurate; PCM/BWF chooser; refused up front without write right; Created history event (FR-008/FR-009). Virtual EDL: kind-flagged, no media row, in-place re-save + Save-as-new, missing sources reported on reopen, trash of a referenced source warns-then-confirms (FR-011/FR-012). `Editor` flag gates everything; faults contained; a failed merge/save leaves timeline + catalog consistent (FR-015/FR-016). en+vi i18n; keyboard-operable chooser/dialogs; theme-token crossfade/curve visuals (FR-017–FR-019, front-end constitution §XV).

**Scale/Scope**: Small tier carried forward — standard PCM/BWF/MP2 sample set; ≥8-track load target for the join-playback check; one merge/save in flight at a time (dialog-owned state, like export); envelope v7 adds a few short string fields per segment (32 KB cap unaffected); `MaxPerUser = 50` edits and the 2 GiB media cap unchanged.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 "3 crossfade types"; US2 "merge → 1 file"; US3 "save selection"; US4 "EDL reopen continues"; US5 overwrite chooser); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Crossfades/merges/saves built from the fixed PCM/BWF/MP2 set; join smoothness (curve shapes), merge/save audible-identity vs playback, frame-accurate selection spans, exact virtual-EDL reopen verified against those sources; Vietnamese names/labels exercised | PASS |
| III | Feature Flags & Zero Regression | Whole surface behind the existing `Editor` flag (FR-015); the overlap-invariant relaxation is **inert without `crossfadeCurve`** (no-crossfade documents validate/behave byte-identically — explicit regression test); all new endpoints/migrations additive; the one changed endpoint (trash `confirm`) is backward-compatible (absent param + no references ⇒ prior behavior); editor 15–21 + browse/import/metadata/search/export suites stay green | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — crossfade/curve/overwrite are EDL/segment state; merge renders a **new** asset and undo restores the pre-merge segments; save renders a **new** catalog file; virtual EDL stores only decisions; no source byte ever mutated; every timeline gesture is one undo step (FR-013); catalog-asset reversibility via trash is surfaced distinctly; auto-save/crash-recovery stays deferred to S24 | PASS |
| V | Performance Budgets | Crossfade/curved-fade playback = precomputed curve tables on the existing automation path — **no new DSP, no new spike**; glitch-free joins verified on the ≥8-track target in quickstart; merge/save renders inherit spec 029's ≤ 10 s budget + progress/cancel beyond it (FR-020) | PASS |
| VI | Repository Architecture & API-First | **Five new endpoints + one changed** documented in `contracts/catalog-save-and-edl.openapi.yaml` and merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; **migrations V12 + V13** under `infrastructure/postgres/migration/`; envelope v7 recorded in `contracts/edl-envelope-v7.md` (client-owned, no server parse); code lands under `apps/`, `src/`, `docs/`, `infrastructure/`, `tests/` per layout | PASS |
| VII | Living Documentation | research/data-model/quickstart + both contracts produced; `docs/architecture/overview.md` updated (crossfade overlap model + curve automation; edit assets; file kinds + virtual EDL + delete-constraint; save-into-catalog pipeline); manual UI checklist before done | PASS |
| VIII | Test-First | Pure `edlModel` v7 (invariant, crossfade ops, clearRegion/overwrite, merge) + curves + schedule translation red first; then back-end domain/application/contract tests per endpoint; then FE flow/component tests — ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: Additive, layered changes in **two bounded contexts**, dependencies inward only. **Catalog** — Domain: `FileKind` enum (`Audio`/`Edl`) + `FileEntry.Kind` (default Audio, factory `CreateVirtualEdl`), new VO `EdlDocument` (32 KB, well-formed JSON — Catalog-owned, mirroring the Editor VO rather than sharing across contexts), port `IFileEdlRepository` (document + references), new `FileHistoryKind.EdlUpdated`; Application: `SaveRenderedEdit`, `SaveVirtualEdl`, `UpdateVirtualEdl`, `GetVirtualEdl` handlers composing the **existing** ports (`IMediaStore` stage/commit, `IAudioFormatReader`, `IAudioTranscoder` for BWF, `IFileHistoryRepository`, `IUnitOfWork`, `TimeProvider`) exactly as `ImportFileHandler` does; `TrashFileEntryHandler` gains the reference check (`FileReferencedByEdlException` → 409 unless `confirm`) beside the existing link/status constraints. **Editor** — Domain: small `EditAsset` aggregate + `IEditAssetRepository`; Application: `SaveEditAsset` (stage→read→commit, 2 GiB cap) + `GetEditAssetMedia` (owner-scoped stream). Infrastructure: Dapper `FileEdlRepository`, `EditAssetRepository`; `FileEntryRepository` maps `kind`. Presentation: thin endpoints in `CatalogEndpoints`/`EditorEndpoints`, actor via the existing `OwnerId(ctx, users)` pattern. No logic in endpoints; persistence ignorance preserved. **No violation.**

**Front-end (constitution-frontend.md + §XV)**: New affordances are **inline, non-modal** where they act on the timeline: crossfade rendering + duration drag on the overlap in `SegmentBlock`/`EditTimeline`, curve select + crossfade/fade controls in the existing `SegmentActions`/`ProcessingControls` surfaces, the **overlap inline chooser** as a small keyboard-operable popover (pattern: `PhaseFixAction`/`SegmentColorPicker`); dialogs only where the platform already uses them — `SaveToCatalogDialog` and `SaveVirtualEdlDialog` reuse the shared shadcn dialog + the Sprint-10 `DestinationPickerDialog` folder picker; the browser shows a virtual-file badge and the trash flow surfaces the 409 warn-then-confirm. Engine work stays **pure vs glue**: invariant/crossfade/overwrite/merge geometry + curve tables + schedule translation are pure; the side-effecting parts (curve automation in `playbackEngine`, range render, asset upload) are injectable. Every timeline mutation is one `editorStore.commit`; in-flight merge/save state is dialog/action-local, not persisted. en+vi, screen-reader labeled, theme tokens. **No violations.**

**Result**: No violations pre-design. Deliberate choices (overlap-iff-crossfade with duration-as-geometry; crossfade → complementary curved fades in the schedule; edit-owned assets vs catalog files; client-supplied EDL reference list; warn-then-confirm as 409+retry; Catalog-owned `EdlDocument` VO) are recorded in Complexity Tracking, consistent with research §1–§8.

## Project Structure

### Documentation (this feature)

```text
specs/032-editor-crossfade-merge-save/
├── plan.md              # This file
├── research.md          # Phase 0 output (crossfade model, curves, overwrite, merge assets,
│                         #   save-into-catalog, virtual EDL kind + constraints, envelope v7)
├── data-model.md        # Phase 1 output (v7 fields + invariant; pure ops; server entities;
│                         #   file kinds; migrations V12/V13)
├── quickstart.md        # Phase 1 output (manual validation per story + join/latency check)
├── contracts/
│   ├── edl-envelope-v7.md               # Client-owned envelope v7 (crossfade/fade curves, sourceKind)
│   └── catalog-save-and-edl.openapi.yaml # NEW endpoints: files/from-edit, files/edl (POST/GET/PUT),
│                                          #   editor/assets (POST/GET media), DELETE files?confirm=
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify, clarified ×11)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/
├── engine/edlModel.ts                 # EDIT: v7 — Segment += crossfadeCurve?/fadeInCurve?/fadeOutCurve?/
│                                       #   sourceKind?; FadeCurve type ('linear'|'logarithmic'|'sinusoidal');
│                                       #   RELAXED invariant (overlap iff later seg has crossfadeCurve;
│                                       #   exactly two consecutive; crossfade ∧ own-head-fade exclusive);
│                                       #   createCrossfade (overlap or auto-pull, clamp/refuse), setCross-
│                                       #   fadeDuration/Curve, removeCrossfade; setFadeCurve; clearRegion
│                                       #   (generalized from replaceRegionWithRecording) + placeWithOverwrite;
│                                       #   mergeExtent + applyMerge (topmost track; unselected-overlap refuse;
│                                       #   edge-crossfade bake rule); upgradeV6ToV7; EDL_VERSION = 7
├── engine/curves.ts                   # NEW pure: curve sample tables — fadeOutTable/fadeInTable(curve, n);
│                                       #   sinusoidal = equal-power (cos/sin), logarithmic, linear
├── engine/playbackSchedule.ts         # EDIT: ScheduleEntry += fadeInCurve/fadeOutCurve; buildSchedule
│                                       #   translates a crossfaded pair into complementary curved fades
│                                       #   (outgoing fade-out D, incoming fade-in D) — overlap plays natively
├── engine/playbackEngine.ts           # EDIT: connectProcessed applies curved ramps via setValueCurveAtTime
│                                       #   when curve ≠ linear (linear keeps linearRampToValueAtTime)
├── engine/renderEdit.ts               # EDIT: same curve automation in the offline graph; NEW renderRange
│                                       #   (edl, startFrames, endFrames) all-tracks mixdown + renderSegment
├── engine/sampleCache.ts / openEdit.ts / bringIn.ts  # EDIT: resolve sourceKind 'asset' →
│                                       #   ${API_BASE}/editor/assets/{id}/media (files unchanged)
├── editorStore.ts                     # EDIT: pendingOverlap state (drop/move/paste → chooser), resolve-
│                                       #   Overlap('crossfade'|'overwrite'|'cancel'); crossfade/curve actions;
│                                       #   mergeSelection/mergeTrack (render→upload asset→one commit; failure
│                                       #   = no commit); virtualFileId + saveVirtualEdl/saveAsNew/reopen wiring
├── mergeEdit.ts                       # NEW glue: render selection/track extent → WAV → POST asset → segment
├── saveToCatalog.ts                   # NEW glue: render edit/range/segment → WAV → POST from-edit
├── OverlapChooser.tsx                 # NEW: inline popover at the overlap (Crossfade / Overwrite / cancel;
│                                       #   keyboard + ARIA; crossfade disabled for multi-segment/interior)
├── CrossfadeControls.tsx              # NEW: duration field + curve select (in SegmentActions; also fade
│                                       #   curve select in ProcessingControls)
├── SaveToCatalogDialog.tsx            # NEW: DestinationPickerDialog + name + format radio (PCM WAV | BWF)
│                                       #   + scope (edit/selection/segment) + progress/cancel
├── SaveVirtualEdlDialog.tsx           # NEW: folder + name; Save in place vs Save as new
├── SegmentBlock.tsx / EditTimeline.tsx # EDIT: crossfade overlap rendering (curve shape on the join),
│                                       #   crossfade duration drag handle; drop/move path surfaces chooser
├── SegmentActions.tsx / EditorMenuBar.tsx / EditToolbar.tsx # EDIT: Merge, Save to catalog…,
│                                       #   Save virtual EDL…, crossfade actions (locked-aware, en+vi, a11y)
└── editorSchemas.ts                   # EDIT: segmentSchema += crossfadeCurve/fadeInCurve/fadeOutCurve/
                                        #   sourceKind (optional, enum-ranged); version union accepts 1..7

apps/web/src/lib/apiClient.ts          # EDIT: saveRenderedEdit(folderId, master, name, format) → FileEntry;
                                        #   saveVirtualEdl / updateVirtualEdl / getVirtualEdl; uploadEditAsset /
                                        #   editAssetMediaUrl; trashFile(id, confirm?) surfacing 409 reason;
                                        #   FileEntry += kind: 'audio' | 'edl'
apps/web/src/features/catalog/…        # EDIT: FileTreeLeaf/BrowserPanel modes show a virtual badge (kind
                                        #   'edl'); FileActionsMenu: open-in-editor for edl kind → openVirtualEdl,
                                        #   preview/download hidden for edl; trash 409 → confirm dialog → retry
apps/web/src/i18n/locales/{en,vi}.json # EDIT: crossfade, curves, overwrite chooser, merge, save-to-catalog,
                                        #   virtual EDL, badge, warn-then-confirm, progress/failure feedback

apps/web/tests/editor/                 # NEW: edlModelV7.test.ts (invariant + crossfade ops + clearRegion/
│                                       #   overwrite + merge geometry + upgrade/identity), curves.test.ts,
│                                       #   playbackScheduleV7.test.ts, renderRange.test.ts, crossfadeFlow.test.tsx,
│                                       #   overlapChooser.test.tsx, mergeFlow.test.tsx, saveToCatalog.test.tsx,
│                                       #   virtualEdl.test.tsx, envelopeV7RoundTrip.test.ts
apps/web/tests/catalog/                # NEW: virtualBadge + trashConfirm flow tests

src/AudioMam.Domain/Catalog/
├── FileEntry.cs                       # EDIT: FileKind Kind (Audio default); CreateVirtualEdl factory;
│                                       #   Reconstitute carries kind
├── FileKind.cs                        # NEW: enum Audio | Edl (+ wire mapping)
├── FileHistoryEntry.cs                # EDIT: FileHistoryKind += EdlUpdated (in-place virtual re-save)
├── ValueObjects/EdlDocument.cs        # NEW: Catalog-owned VO — well-formed JSON, 32 KB cap
├── Ports/IFileEdlRepository.cs        # NEW: Upsert/GetDocument/ReplaceReferences/HasReferencesTo/
│                                       #   ListReferencing (for the 409 detail)
└── Exceptions…                        # NEW: FileReferencedByEdlException; NotAnEdlFileException

src/AudioMam.Domain/Editor/
├── EditAsset.cs                       # NEW: small aggregate (id, owner, media facts, created)
└── Ports/IEditAssetRepository.cs      # NEW: Add/Get (owner-scoped)

src/AudioMam.Application/Catalog/
├── SaveRenderedEdit/SaveRenderedEdit.cs   # NEW: stage master → (BWF ⇒ transcode) → read format →
│                                           #   MediaInfo → CreateImported-style entry + history Created
├── SaveVirtualEdl/SaveVirtualEdl.cs       # NEW: create kind=Edl entry (no media) + document + references
│                                           #   + history Created
├── UpdateVirtualEdl/UpdateVirtualEdl.cs   # NEW: in-place document/references update + history EdlUpdated
├── GetVirtualEdl/GetVirtualEdl.cs         # NEW: owner/read-scoped document fetch
└── TrashFileEntry/TrashFileEntry.cs       # EDIT: EDL-reference check → FileReferencedByEdlException
                                            #   (bypassed by Confirm); DeleteFolderHandler same check

src/AudioMam.Application/Editor/
├── SaveEditAsset/SaveEditAsset.cs         # NEW: stage → read → cap → commit blob + row
└── GetEditAssetMedia/GetEditAssetMedia.cs # NEW: owner-scoped stream

src/AudioMam.Infrastructure/Persistence/
├── FileEntryRepository.cs             # EDIT: map kind column
├── FileEdlRepository.cs               # NEW: Dapper (catalog.file_edl + file_edl_references)
└── EditAssetRepository.cs             # NEW: Dapper (editor.edit_assets)

src/AudioMam.Api/Endpoints/
├── CatalogEndpoints.cs                # EDIT: POST /api/folders/{id}/files/from-edit (multipart);
│                                       #   POST /api/folders/{id}/files/edl; GET/PUT /api/files/{id}/edl;
│                                       #   DELETE /api/files/{id}?confirm= (409 problem-details w/ referrers)
└── EditorEndpoints.cs                 # EDIT: POST /api/editor/assets (multipart);
                                        #   GET /api/editor/assets/{id}/media
src/AudioMam.Api/Program.cs            # EDIT: register new handlers/repos

infrastructure/postgres/migration/
├── V12__editor_edit_assets.sql        # NEW (US2, ships first): editor.edit_assets
└── V13__file_kinds_and_edl.sql        # NEW (US4): files.kind + catalog.file_edl + catalog.file_edl_references

tests/AudioMam.Tests/
├── Domain/Catalog/{FileKindTests,EdlDocumentTests,FileEntryVirtualEdlTests}.cs   # NEW
├── Domain/Editor/EditAssetTests.cs                                               # NEW
├── Application/Catalog/{SaveRenderedEditTests,SaveVirtualEdlTests,UpdateVirtual-
│   EdlTests,TrashConstraintEdlTests}.cs                                          # NEW
├── Application/Editor/SaveEditAssetTests.cs                                      # NEW
├── Catalog/{SaveRenderedEditEndpointTests,VirtualEdlEndpointTests,EditAsset-
│   EndpointTests,TrashConfirmEndpointTests}.cs                                   # NEW (WebApplicationFactory)
└── Catalog/CatalogApiFactory.cs       # EDIT: apply V12 + V13; reset new tables

docs/api/audiomam-api.openapi.yaml     # EDIT: five new paths + DELETE /files/{id} confirm param + FileDto.kind
docs/architecture/overview.md          # EDIT: crossfade overlap model + curve automation; edit assets;
                                       #   file kinds/virtual EDL + delete constraint; save-into-catalog
```

**Structure Decision**: The correctness burden concentrates in **one pure-model change**: the no-overlap invariant becomes *overlap-iff-crossfade* (later segment carries `crossfadeCurve`; the overlap **is** the duration — one degree of freedom), and every placement/move/paste/validate path is audited against it, with an explicit identity test proving no-crossfade documents behave exactly as v6. Everything downstream is translation, not new machinery: `buildSchedule` turns a crossfaded pair into two complementary curved fades, so playback and export need only **curve-shaped gain automation** (`setValueCurveAtTime`) on the already-shipped fade path — no new DSP, no node-graph change. **Overwrite** generalizes the shipped punch primitive (`replaceRegionWithRecording` → `clearRegion` + `placeWithOverwrite`). **Merge and save** are the spec-029 pipeline pointed at two new sinks — an owner-scoped **edit asset** (internal; `editor.edit_assets` + `IMediaStore` blob) and a **catalog file** (`from-edit` endpoint following `ImportFileHandler`'s stage→read→commit + `Created` history; BWF via the existing transcoder, PCM stored as-is). The **virtual EDL** is a catalog-native concept: a `kind` discriminator + a verbatim-document table + a client-supplied references table that powers the warn-then-confirm trash constraint — the server still never parses the envelope. Each story lands as an independent slice: US1 is engine+UI only; US5 is engine+UI only; US2 adds the asset seam; US3/US4 add the catalog seams.

## Complexity Tracking

> Seven deliberate design choices, each consistent with the clarified spec and the existing engine/architecture (research §1–§8).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Overlap-iff-crossfade invariant; duration = the geometric overlap; curve stored on the incoming segment** (`crossfadeCurve`). | The clarified spec defines a crossfade as the overlap of two adjacent same-track segments (auto-created by pulling the incoming one earlier). Deriving duration from geometry keeps **one degree of freedom** — no stored length that can disagree with positions; validation stays a pure geometric check. | A stored `crossfadeFrames` alongside positions — rejected: two sources of truth that drift (spec 031 rejected the same shape for stretch). A separate crossfade entity list keyed by segment-id pairs — rejected: id-pair bookkeeping across split/move/paste for what is fundamentally a property of adjacency. |
| **Crossfade compiles to two complementary curved fades in `buildSchedule`** — no engine node-graph change. | Schedule entries already play overlapping-in-time natively and already carry fade in/out; a crossfade *is* exactly "outgoing fades out over D with curve C, incoming fades in over D with complement of C". Playback and export both consume the same pure schedule, so join fidelity is structural. | A dedicated crossfade renderer/mixer node — rejected: duplicates the fade path, adds a node type both graphs must support, and buys nothing the two-fade translation doesn't. |
| **Curves as precomputed sample tables via `setValueCurveAtTime`; sinusoidal = equal-power.** | Log/sinus ramps aren't expressible as single linear ramps; `setValueCurveAtTime` is the native, sample-accurate mechanism at the same cost class as shipped ramps. Equal-power (cos/sin) is the industry-standard click/dip-free default for correlated material — the spec's "no mid-fade dip" test. | `exponentialRampToValueAtTime` for log — rejected: cannot reach 0 (must fudge epsilon) and gives no sinus shape; chaining many linear micro-ramps — rejected: more automation events, no accuracy gain. |
| **Merge bounce = owner-scoped `editor.edit_assets` (+ `IMediaStore` blob), not a catalog file; segments gain `sourceKind: 'asset'`.** | Clarified: the merged asset is internal — merge stays a pure timeline op with clean undo, no folder clutter, no metadata ceremony. Reusing `IMediaStore`'s guid-keyed layout and the import stage→commit discipline keeps one storage mechanism. | Merge → catalog file — rejected by clarification (couples a timeline gesture to file ceremony; undo vs. real file reconciliation). Client-only buffer — rejected: the merged segment couldn't survive save/reopen. Unreferenced-asset GC is deferred (documented) — an orphan sweep mirrors the existing `SweepOrphansAsync` pattern later. |
| **Save-into-catalog reuses the spec-029 client render + `ImportFileHandler` discipline via one new `from-edit` endpoint; BWF via existing `BroadcastWav` transcode, PCM WAV stored as-is.** | "Audibly identical to playback" is structural (same pure schedule renders both); stage→read→commit + auto-uniquified name + `Created` history is exactly the import path's proven behavior; no new `TranscodeFormat` value is needed. | Reusing `POST /files/import` unchanged — rejected: no BWF option (format chooser is clarified in-scope) and no way to distinguish provenance; server-side EDL render — rejected: the server never parses the envelope (029 decision stands). |
| **Virtual EDL = `kind` discriminator on `catalog.files` + verbatim `file_edl` document + client-supplied `file_edl_references`.** | Clarified: a first-class catalog file kind. The kind column gives browse/search/history/trash for free (search's generated columns index name/title automatically); the references table powers the warn-then-confirm constraint **without the server ever parsing the envelope** — the client (which owns the envelope) supplies the id list on save. | A separate `catalog.edl_files` table — rejected: forfeits all existing file machinery (permissions, history, trash, search) or duplicates it. Server-derived references — rejected: requires parsing the client-owned opaque envelope, breaking the architectural boundary held since Sprint 15. |
| **Warn-then-confirm trash = 409 problem-details (+ referrer names) → retry with `confirm=true`; Catalog-owned `EdlDocument` VO.** | Existing constraints are hard blocks; the spec wants confirmable. A 409-then-confirm round-trip keeps the endpoint stateless and the decision with the user; problem-details carry the referencing EDL names for the dialog. The Catalog context needs a document VO — bounded contexts don't share internals, so a small mirrored VO (same 32 KB/well-formed rules) beats a cross-context dependency. | A hard `FileLinkedException`-style block — rejected by clarification (traps users behind stale EDLs). A shared VO in SharedKernel — rejected: couples Catalog to Editor's persistence rules for ~20 lines of validation; mirroring is cheaper than coupling. |
