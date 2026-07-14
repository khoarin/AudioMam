# Phase 0 Research: Editor Clipbin Panel

**Feature**: 033-clipbin-panel | **Date**: 2026-07-14

Purpose: resolve the design unknowns for a per-user Clipbin — a collapsible section in the Folder panel holding single-lane clip references collected from the editor/folder/search, previewed in place, and dragged into a track. All decisions reuse existing seams verified in the current codebase (features 002–032). No open NEEDS CLARIFICATION remain (the spec's three clarifications are already integrated).

---

## §1 — Clipbin persistence: per-user singleton opaque document

**Decision**: Store the whole Clipbin as **one per-user row** in a new `editor.clipbin` table whose `document jsonb` holds the entire bins/clips tree **verbatim**; the server never parses it. Front the store with `GET /api/editor/clipbin` (returns the user's document or empty) and `PUT /api/editor/clipbin` (upsert). Enforce a **256 KB** well-formed-JSON cap in a `ClipbinDocument` value object.

**Rationale**: This mirrors the proven Sprint-15 `editor.edits` store exactly (`Edit` aggregate + `EditDocument` VO + `IEditRepository` + Dapper repo + thin endpoints), which already keeps the editor's document opaque to the server. The Clipbin is a **singleton** per user (unlike `editor.edits`, which is many-per-user with a `MaxPerUser`/name-key), so it collapses to `owner_id`-keyed upsert — even simpler. Because the spec **tolerates dangling clips** (a deleted source shows a clip as unavailable) and imposes **no delete-constraints** on clip sources, the server needs no derived reference data, so there is no reason to model bins/clips relationally or track references. 256 KB (vs `EditDocument`'s 32 KB) comfortably holds hundreds of small clip records.

**Alternatives considered**:
- *Relational `editor.bins` + `editor.clips` tables* — rejected: ordering columns, FKs, and CRUD ceremony for data the server never queries; the client still owns the shape.
- *A `file_edl_references`-style references table* (as Sprint-22 virtual EDL used) — rejected: that existed only to power warn-then-confirm trash constraints; the Clipbin spec explicitly has none.
- *Client-only persistence (IndexedDB/localStorage)* — rejected by clarification (must survive across devices/re-logins; per-user).

**Reference**: `infrastructure/postgres/migration/V10__editor_edits.sql`; `src/AudioMam.Domain/Editor/{Edit.cs,ValueObjects/EditDocument.cs,Ports/IEditRepository.cs}`; `src/AudioMam.Application/Editor/SaveEdit`; `src/AudioMam.Infrastructure/Persistence/EditRepository.cs`; `src/AudioMam.Api/Endpoints/EditorEndpoints.cs`. Latest migration on disk is **V13**, so the Clipbin migration is **V14**.

---

## §2 — Clip model: single audio lane, ClipboardItem-shaped reference

**Decision**: A **Clip** is a single-lane, non-destructive reference carrying: `id` (Clipbin-local), `name`, `color` (a `SegmentColor` token), `sourceKind` origin marker (`'editor-selection' | 'editor-segment' | 'folder-file' | 'search-result'`), and the audio reference itself — `sourceFileId`, `mediaSourceKind: 'file' | 'asset'`, `sourceInFrames`, `sourceOutFrames`, plus optional processing `gainDb`, `pan`, `fadeInFrames`/`fadeOutFrames` (+ curves), `stretch`, `polarityInverted`. It stores **no rendered media**.

**Rationale**: This is exactly the shipped `ClipboardItem` shape (`engine/edl/editing.ts`) plus a Clipbin id/name/color/origin, so capture reuses `engine/clipboard.ts` and insert reuses `pasteSegments`. Keeping the clip a single lane keeps "insert = one segment" true (spec/clarification) and the whole feature render-free (Principle IV). A clip may reference a `'file'` (catalog media, `/api/files/{id}/media`) or an `'asset'` (an edit-owned merge bounce, `/api/editor/assets/{id}/media`) — both already resolved by `assetSources.ts`/`useSourceResolver`.

**Capture rules** (pure, in `clipbinModel.ts`):
- *From a selected segment* (`selectionStore.selected`, one ref) → copy the `ClipboardItem` fields from that `Segment`.
- *From a single-track time slice* (`transportStore.selection` + `activeTrackIndex`, no segment selection) → capture that lane's window (source + in/out over the range) with the active track's segment processing where the range sits on one segment.
- *Multi-track selection* (multiple `selected` refs across differing `trackIndex`) → capture the **focused** track only, or disable the Add action with feedback pointing to **Merge** (Sprint 22). Never a mixdown.
- *From a folder/search file* → a whole-file clip (`sourceFileId = fileId`, `mediaSourceKind = 'file'`, in/out = whole media, no processing).

**Alternatives considered**: rendered snapshot / multi-track mini-EDL — both rejected by clarification (§ spec Clarifications 2026-07-14).

**Reference**: `apps/web/src/features/editor/engine/edl/{core.ts,editing.ts}` (`Segment`, `ClipboardItem`, `pasteSegments`, `earliestFreePosition`); `engine/clipboard.ts`; `clipboardStore.ts`; `timeline/SegmentColorPicker.tsx` (color tokens `clip-default…clip-cyan`).

---

## §3 — Preview: a scrub-class one-shot, independent of the transport

**Decision**: Add one method to `playbackEngine` — `previewClip(sourceId, format, inFrames, outFrames, processing)` — that decodes/reuses the cached buffer and plays the `[inFrames, outFrames)` window through a one-shot `AudioBufferSourceNode` → `GainNode`(+pan) → master, with its own `stop()`. Starting a new preview halts the previous one (single active). It does **not** touch transport status, the RAF playhead clock, or `playRange`.

**Rationale**: `scrub(edl, resolve, frames)` already plays a short grain via a one-shot source **without** the RAF clock — the exact precedent. Extending it to a full source window with explicit start/stop and a `previewGeneration` token (halt-prior) satisfies FR-006 (independent of timeline; single active). `playRange` is unsuitable: it calls `setStatus('playing')` and `setPlayhead(...)`, i.e. it drives the transport. First preview warms `sampleCache.ensureSamples`; subsequent plays are instant → meets the audition latency budget with no new DSP and no spike.

**Alternatives considered**: reuse `playRange` (rejected — moves playhead/hijacks transport); a separate `AudioContext` (rejected — unnecessary; the singleton engine isolates one-shot sources already).

**Reference**: `apps/web/src/features/editor/engine/playbackEngine.ts` (`scrub`, `toAudioBuffer`, `ensureDecoded`, `masterBus`); `engine/sampleCache.ts` (`ensureSamples`/`getCachedSamples`); `hooks/useTransport.ts` (`useSourceResolver`, `playRange` — the anti-pattern to avoid).

---

## §4 — Drag-to-track insert: native MIME + reuse commitPlacement/OverlapChooser

**Decision**: Define `CLIP_DND_MIME = 'application/x-audiomam-clip'` with `setClipDragData`/`readClipDragData` (mirroring `timeline/dnd.ts`). `ClipRow` is the drag source; `EditDropZone`/`EditTimeline` accept the MIME, convert the drop x to timeline frames on the target track, then: `clipToNewSegment(clip, newId())` → `editorStore.addSource(...)` (register the clip's `sourceFileId`/format in `sourceInfo`; `registerAssetSource` when `mediaSourceKind==='asset'`) → `commitPlacement(trackIndex, newSegId, dropFrame)`. The shipped overlap flow (`pendingOverlap` + `OverlapChooser`) then resolves crossfade/overwrite; a clean drop is one `commit` (one undo step).

**Rationale**: The catalog→editor file drag already uses this native-MIME pattern (`setFileDragData`/`EditDropZone`), and `commitPlacement`/`resolveOverlap` (Sprint 22) already detect overlap and present the chooser as a single undoable step (`segmentActions.paste` is the exact single-item precedent). Reusing both means clip insert inherits crossfade/overwrite, locked-target refusal, and undo for free. Missing source (deleted since collected) is refused before commit (resolve returns null).

**Alternatives considered**: bespoke clip-overlap logic (rejected — duplicates Sprint-22); dnd-kit/react-dnd (rejected — not in the stack).

**Reference**: `apps/web/src/features/editor/timeline/{dnd.ts,EditDropZone.tsx,EditTimeline.tsx,SegmentBlock.tsx}`; `editorStore/crossfadeMergeActions.ts` (`commitPlacement`, `resolveOverlap`); `dialogs/OverlapChooser.tsx`; `editorStore/{helpers.ts (commit,newId),sourceTrackActions.ts (addSource)}`; `engine/assetSources.ts` (`registerAssetSource`).

---

## §5 — Collect entry points: hang off existing surfaces

**Decision**: Add an "Add to Clipbin" affordance to the **existing** surfaces, no new browse/search UI:
- Editor time-range selection → a button in `SelectionControls.tsx` (reads `transportStore.selection` + `activeTrackIndex`).
- Editor selected segment(s) → a `TooltipButton` in `SegmentActions.tsx` (reads `selectionStore.selected`).
- Folder tree / browser file → a `DropdownMenuItem` in `FileActionsMenu.tsx` with a handler in `useFileActions.ts` (appears in both browser rows and `FileTreeLeaf`).
- Search result → an action in `SearchResultList.tsx`, wired via `SearchDialog.tsx`.

Each resolves to a Clip per §2 and calls `clipbinStore.addClip(clip)` (into the active bin).

**Rationale**: These are the precise surfaces the spec names, and each already exposes the needed data (`FileEntry` with `id`/`name`/`media`; `SearchResult` with `fileId`/`name` — note: no `media`, so a search-add fetches media info lazily on preview/insert or resolves via the file media endpoint). Reuse keeps the footprint additive and consistent.

**Reference**: `apps/web/src/features/catalog/browser/{FileActionsMenu.tsx,useFileActions.ts}`; `FileTreeLeaf.tsx`; `apps/web/src/features/catalog/search/{SearchResultList.tsx,SearchDialog.tsx}` (`SearchResult` in `lib/api/search.ts` uses `fileId`, no `media`); `apps/web/src/features/editor/panels/{SelectionControls.tsx,SegmentActions.tsx}` (`TooltipButton`).

---

## §6 — Folder-panel integration, collapse & accordion bins

**Decision**: Render `<ClipbinSection/>` inside `FolderTreeDockPanel.tsx`, **below** the folder tree scroll region, gated by `useFeatureFlag('Clipbin')` — matching the mockup's search → tree → clipbin stack. The section is a shadcn **`Collapsible`** (header toggles the whole Clipbin, state persisted in the document); bins are a shadcn **`Accordion`** of sub-sections (create/rename/reorder/delete via a `DropdownMenu` like `FolderTreeItem`; delete-with-clips warns via an `AlertDialog`). Reuse the folder-panel item classes and the existing clip color tokens.

**Rationale**: `FolderTreeDockPanel` already composes the search box + tree in one dock panel, so the Clipbin slots in as designed with no new panel. No Collapsible/Accordion primitive exists in `apps/web/src/components/ui/` today; the frontend constitution prefers shared shadcn primitives over hand-rolled disclosures, and Radix gives correct keyboard/ARIA for both the section toggle (FR-015) and per-bin accordions.

**Retiring the dock placeholder**: remove the `clipbin` entry from `panelRegistry.ts` and `'clipbin'` from the `PanelId` union in `types.ts` (the registry→component map in `dockPanels.tsx` is a fall-through, so no branch change); drop clipbin references in `SideNav.tsx`/`mockSideNav.ts`; and **filter unknown panel ids from persisted workspace layouts on load** (`WorkspaceDock`) so saved workspaces that reference the old inert placeholder don't error — see §7.

**Reference**: `apps/web/src/features/catalog/FolderTreeDockPanel.tsx`; `apps/web/src/features/catalog/{FolderTree.tsx,FolderTreeItem.tsx}` (chevron/DropdownMenu pattern); `apps/web/src/components/ui/` (no disclosure primitive); `apps/web/src/features/shell/{panelRegistry.ts,types.ts,dockPanels.tsx}`.

---

## §7 — Feature flag & zero-regression for the retired panel

**Decision**: Add `"Clipbin": true` to `FeatureManagement` in `src/AudioMam.Api/appsettings.json` (auto-surfaced by `GET /api/features`); gate the section with `useFeatureFlag('Clipbin')` and the endpoints with a `RequireClipbinFlag` filter (mirroring `RequireEditorFlag`, 404 when off). Drag-to-track additionally requires the `Editor` surface to be present. On workspace-layout load, **filter panel ids not in the registry** before handing the layout to dockview, so removing `clipbin` never strands a saved workspace.

**Rationale**: Matches the established flag mechanism (`Editor`/`Catalog`/… in appsettings; `IFeatureManager`). The old `clipbin` panel was an inert `PanelPlaceholder`, so no behavior is lost; the only regression risk is a persisted dock layout referencing the removed id, which the load-time filter neutralizes (a good general hardening for any future panel removal).

**Reference**: `src/AudioMam.Api/FeatureFlags/FeatureEndpoints.cs`; `src/AudioMam.Api/appsettings.json` (`FeatureManagement`); `apps/web/src/features/featureFlags/useFeatureFlag.ts`; `src/AudioMam.Api/Endpoints/EditorEndpointExtensions.cs` (`RequireEditorFlag`); `apps/web/src/features/shell/WorkspaceDock.tsx`.

---

## Summary of decisions

| # | Topic | Decision |
|---|---|---|
| 1 | Persistence | Per-user singleton `editor.clipbin` row; opaque `jsonb`; `GET`/`PUT`; 256 KB VO cap; **V14** |
| 2 | Clip model | Single audio lane; `ClipboardItem`-shaped reference + id/name/color/origin; no media |
| 3 | Preview | New `previewClip` (scrub-class one-shot); independent of transport; single active |
| 4 | Insert | `CLIP_DND_MIME` + `clipToNewSegment` + `commitPlacement`/`OverlapChooser`; one undo |
| 5 | Collect | Add-to-Clipbin on `SelectionControls`/`SegmentActions`/`FileActionsMenu`/search |
| 6 | UI | `<ClipbinSection/>` in `FolderTreeDockPanel`; shadcn `Collapsible` + `Accordion`; retire dock placeholder |
| 7 | Flag / regression | New `Clipbin` flag; `RequireClipbinFlag`; filter unknown panel ids from saved layouts |

No new packages, no new DSP, no new spike. One migration (V14), two endpoints, additive throughout.
