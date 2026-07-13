# Phase 0 Research: Editor Crossfade & Merge, Save File & Virtual EDL (Sprint 22, spec 032)

All unknowns from the Technical Context are resolved below. Codebase references were verified against
the current tree (post-Sprint-21: envelope v6, `edlModel.ts` 1387 lines, migrations through V11).

## §1. Crossfade model — overlap-iff-crossfade, duration = geometry

**Decision**: Relax the strict per-track no-overlap invariant to **overlap-iff-crossfade**: two
*consecutive* segments on a track may overlap **iff** the later (incoming) segment carries the new
optional `crossfadeCurve` field. The **crossfade duration IS the geometric overlap** — no stored
length. `createCrossfade(edl, trackIndex, incomingSegmentId, frames, curve)` covers both entry paths:
if the pair already overlaps, it sets the curve (duration = existing overlap); if they merely abut, it
**pulls the incoming segment earlier** by the requested duration (clarification Q4), clamped to the
free room before it (its own preceding gap) and to the shorter of the two segments (FR-002), refusing
with feedback when there is no room. `setCrossfadeDuration` moves the incoming segment;
`removeCrossfade` clears the curve and pushes the incoming segment back to abut (or refuses if pushing
would collide). Exclusivity: while a crossfade covers the incoming segment's head, its own
`fadeInFrames` is cleared/disallowed over that region, and the outgoing segment's `fadeOutFrames`
likewise — the crossfade *is* the fade at that join (`crossfadeFrames + fadeOutFrames ≤ length` style
mutual clamp, mirroring the shipped fadeIn+fadeOut rule at `validateSegmentProcessing`).

**Rationale**:
- The clarified spec (Q4, Session 2026-07-13) defines the crossfade region as the *timeline overlap*
  and the abutting-case behavior as *pull the incoming segment earlier* — a physical-overlap model.
- Duration-as-geometry keeps **one degree of freedom**. A stored `crossfadeFrames` could disagree with
  positions after any move/trim/split; spec 031 rejected the same two-sources shape for stretch
  (`timelineLengthFrames` vs `sourceWindow × stretch`) for the same reason.
- Storing the curve on the **incoming** segment makes the crossfade a property of adjacency that
  travels correctly: split/trim/move of either side re-derives the overlap; deleting either side
  dissolves the crossfade naturally (validation then sees no overlap, or the curve simply describes a
  zero overlap = no crossfade, which is harmless).

**Invariant details** (enforced in `validateTrackSegments`, edlModel ~1269):
- Sort by `positionFrames`; for each consecutive pair, overlap `> 0` requires `next.crossfadeCurve`
  present and overlap `≤ min(segmentLength(prev), segmentLength(next))`.
- Overlap across **non-consecutive** segments stays illegal (a segment may overlap only its immediate
  neighbours, one crossfade per join; the incoming segment's head-crossfade region plus its tail
  regions must fit inside it — three-segment chains are legal as long as the two overlap regions do
  not meet).
- `crossfadeCurve` present with zero overlap is legal and inert (no crossfade) — tolerated so that
  moves that close a gap don't have to clear fields atomically; canonicalized away on serialize.
- Placement helpers (`earliestFreePosition`, `nearestFreePosition`, `occupiedIntervals`, paste/move
  snapping) keep treating segments as opaque intervals — they never *create* overlap; only
  `createCrossfade`/`placeWithOverwrite`-adjacent flows do, deliberately. **Regression guard**: a
  document with no `crossfadeCurve` anywhere validates and behaves byte-identically to v6 (explicit
  identity test over the existing edlModel suites, like the Sprint-21 `stretch=1` guard).

**Alternatives considered**:
- *Abutting geometry + stored crossfade length, render reads extra source frames*: rejected — it
  contradicts the clarified user-visible model (segments visibly overlap), and the outgoing segment
  may not *have* extra source frames past `sourceOutFrames`.
- *A per-track crossfade entity list keyed by segment-id pairs*: rejected — id-pair bookkeeping
  across split/move/paste/undo for what is fundamentally adjacency state.

## §2. Curve shapes & Web Audio automation

**Decision**: A new pure `engine/curves.ts` produces `Float32Array` gain tables:
`fadeTable(curve, direction, n)` where `sinusoidal` = **equal-power** (fade-out `cos(t·π/2)`, fade-in
`sin(t·π/2)`; out² + in² = 1 — constant summed power through a join), `logarithmic` = exponential-shape
amplitude curve (fade-out `10^(−k·t)` normalized to reach 0, fade-in mirrored; perceptually "slow then
fast"), `linear` = the shipped ramp. Playback (`playbackEngine.connectProcessed`) and export
(`renderEdit.connectProcessed`) apply non-linear fades via **`AudioParam.setValueCurveAtTime(table,
when, duration)`**; linear fades keep the existing `linearRampToValueAtTime` path untouched (zero
regression). `buildSchedule` compiles a crossfaded pair into **complementary curved fades** on the two
`ScheduleEntry`s — outgoing gets `fadeOutSeconds = D, fadeOutCurve = curve`, incoming gets
`fadeInSeconds = D, fadeInCurve = curve` — because schedule entries already play overlapping-in-time
natively (overlap is forbidden by the *model*, not the scheduler) and both the live and offline graphs
consume the same pure schedule, join fidelity is structural (the spec-029/031 argument).

**Rationale**: `setValueCurveAtTime` is the native sample-accurate mechanism for arbitrary ramp
shapes, same cost class as the shipped linear ramps (one automation event, precomputed table) — **no
new DSP**, hence no new Principle-V spike; the existing mid-fade-start clamp logic in `buildSchedule`
(lines ~82) extends to curved fades by slicing the table.

**Alternatives considered**: `exponentialRampToValueAtTime` for the log curve — rejected (cannot reach
0; no sinusoidal shape). Chained linear micro-ramps — rejected (many automation events, no accuracy
gain). A crossfade mixer node — rejected (§1; duplicates the fade path in both graphs).

**Curve table size**: fixed 1k samples per table (interpolated by the audio engine), computed once per
(curve, direction) and cached — negligible memory/CPU.

## §3. Overwrite & the inline overlap chooser

**Decision**: Generalize the shipped punch primitive. `replaceRegionWithRecording` (edlModel ~865)
already splits straddling segments, drops the covered span, and refuses on locked regions — extract
its region-clearing core as **`clearRegion(edl, trackIndex, startFrames, endFrames)`** (throws
`LockedRegionError` exactly as today) and add **`placeWithOverwrite(edl, trackIndex, segment,
positionFrames)`** = `clearRegion` over the incoming extent + insert. The interactive path: when a
move/paste/drop's *intended* (un-snapped) position overlaps existing content, the store parks the
gesture in a new `pendingOverlap` state `{ trackIndex, segments, targetPositionFrames, anchor }` and
the UI shows **`OverlapChooser`** — a small popover at the drop point offering **Crossfade** /
**Overwrite** / cancel (clarification Q5: inline chooser, no mode, no modifier). `resolveOverlap`
commits exactly one undo step (crossfade ⇒ `createCrossfade` at the overlap; overwrite ⇒
`placeWithOverwrite`; cancel ⇒ discard, timeline unchanged). Crossfade is offered only when the
overlap is a simple head/tail overlap of **one** neighbour (FR-001's two-consecutive-segments rule);
multi-segment or interior overlaps offer Overwrite/cancel only. Existing non-overlapping drops keep
today's snap behavior unchanged.

**Rationale**: the punch primitive is proven (edge trim, interior split, full cover, locked refusal —
all tested in `edlModelReplaceRegion.test.ts`); the chooser reuses the editor's established inline
popover pattern (`PhaseFixAction`, `SegmentColorPicker`) — keyboard-operable, ARIA-labeled, en+vi.

**Alternatives considered**: persistent Insert/Overwrite mode and drop-time modifier keys — both
rejected by clarification Q5. Auto-crossfade on every overlap — rejected: destructive intent
(overwrite) and blending intent (crossfade) are different user goals; the spec demands a choice.

## §4. Merge → edit-owned asset (`editor.edit_assets` + `sourceKind: 'asset'`)

**Decision**: Merge renders the selected extent client-side and uploads it as an **edit asset** —
internal, owner-scoped, *not* a catalog file (clarification Q2). Flow (`mergeEdit.ts` glue):
1. `mergeExtent(edl, refs)` (pure) computes the merged span `[min position, max end]`, the target
   track (**topmost involved**, clarification Q10), and **refuses** when the merged extent would
   overlap an *unselected* segment on the target track, or when any member is locked (FR-007).
2. Render the selected segments only over that span via the range renderer (§5's `renderRange` with a
   segment filter) — per-track levels applied for cross-track merges, straight sum + hard-clip
   (matches playback/029), all v6 processing + crossfades baked in; 2 GiB cap enforced.
3. `POST /api/editor/assets` (multipart master) → server stages via `IMediaStore`, reads facts via
   `IAudioFormatReader`, inserts `editor.edit_assets` row (**V12** — numbered before US4's V13
   because US2 ships first and Flyway refuses out-of-order versions), commits the blob keyed by the
   asset id (same `{root}/{2-hex}/{guid}.bin` layout) → returns `{ id, durationMs, sampleRateHz,
   channels, sizeBytes }`.
4. `applyMerge(edl, refs, assetId, …)` (pure) replaces the members with **one segment**
   `{ sourceKind: 'asset', sourceFileId: assetId, sourceIn: 0, sourceOut: assetFrames, position:
   spanStart }` on the target track — fully-emptied tracks are **kept** (Q10). One `commit` = one
   undo step; upload failure ⇒ **no commit**, timeline unchanged (FR-016).
   Edge rule: a crossfade shared with an *unselected* neighbour at the span boundary is **baked into
   the merged edge** — the render includes the member's ramp, and the merged segment inherits the
   neighbour-facing `crossfadeCurve`/overlap so the join still plays identically (spec edge case).
5. Playback/render/waveform resolve `sourceKind: 'asset'` via `GET /api/editor/assets/{id}/media`
   (the resolver/sampleCache key space is the id string — asset guids and file guids never collide).

**Undo/GC**: undo restores the pre-merge segments; the uploaded asset may become unreferenced. Assets
are small relative to sources and owner-scoped; **garbage collection is deferred** (documented):
a later sweep mirroring `IMediaStore.SweepOrphansAsync` can drop assets referenced by no saved edit —
out of Sprint-22 scope, recorded in `docs/architecture/overview.md`.

**Rationale**: clarification Q2 explicitly rejected catalog-file merges; the asset must survive
save/reopen (the envelope references it), so client-only buffers are insufficient; reusing
`IMediaStore` + the import stage→read→commit discipline keeps one storage mechanism and one format
validator.

**Alternatives considered**: merge → catalog file (rejected by clarification); reusing
`catalog.file_media` with a hidden file row (rejected: a "hidden catalog file" contradicts the
catalog's browse/search semantics and pollutes constraints); client-side only (rejected: cannot
reopen).

## §5. Save file / selection / segment into the catalog

**Decision**: One new multipart endpoint **`POST /api/folders/{folderId}/files/from-edit`** (fields:
`master` PCM-WAV blob, `name`, `format = pcm_wav | bwf`), handler `SaveRenderedEditHandler` mirroring
`ImportFileHandler`: write-permission check → `IMediaStore.StageAsync` (2 GiB cap) → **if `bwf`**:
transcode the staged master via the existing `IAudioTranscoder.BroadcastWav` (FFmpeg `pcm_s16le
-write_bext 1`) and re-stage; **if `pcm_wav`**: keep the master as-is (no transcode — the client's
`encodeWav` output *is* canonical PCM WAV) → `IAudioFormatReader.ReadAsync` → `MediaInfo.Create` →
auto-uniquified name → `FileEntry.CreateImported` + `catalog.file_media` row + **`FileHistoryEntry.
Created`** (clarification Q7) → blob committed before DB commit, compensated on failure. Client side
(`saveToCatalog.ts` + `SaveToCatalogDialog`): scope picker (whole edit / selection / segment), folder
via the Sprint-10 `DestinationPickerDialog`, name, **PCM WAV | BWF radio** (clarification Q6),
progress + cancel (`AbortController`), success toast + `catalogKeys.contents(folderId)` invalidation.
Render scopes: whole edit = existing `renderEditToWav`; **selection = new `renderRange(edl,
startFrames, endFrames, deps)`** — an **all-tracks mixdown of the time-range** (clarification Q9),
frame-accurate span; **segment = `renderSegment`** (that segment solo with its processing). All three
share the schedule-driven offline graph (029) so output ≡ playback.

**Rationale**: the mirror-image of Export (029) with the delivery sink swapped for the import sink;
every piece is a proven seam — no new encoder, no new transcode target (`TranscodeFormat` stays
`{Mp3, BroadcastWav}`), no server-side EDL parsing.

**Alternatives considered**: reuse `POST /files/import` unchanged (rejected: no BWF choice — Q6 put
the format chooser in scope); a new `TranscodeFormat.PcmWav` pass-through value (rejected: a
no-op transcode spawning FFmpeg for nothing); server-side render (rejected since 029: the server never
parses the envelope).

## §6. Virtual EDL file kind, reopen, in-place re-save & delete-constraint

**Decision**: Make the virtual EDL a **catalog-native file kind** (clarification Q3):
- **Migration V13** (numbered after US2's V12__editor_edit_assets — story-delivery order):
  `catalog.files` + `kind text NOT NULL DEFAULT 'audio'` (CHECK `IN ('audio','edl')`);
  `catalog.file_edl (file_id PK/FK → files ON DELETE CASCADE, document jsonb NOT NULL, updated_at)`;
  `catalog.file_edl_references (file_id FK CASCADE, source_file_id, PK(file_id, source_file_id),
  INDEX(source_file_id))`.
- **Domain**: `FileKind { Audio, Edl }` on `FileEntry` (+ `CreateVirtualEdl` factory — no media,
  standard defaults); Catalog-owned VO **`EdlDocument`** (well-formed JSON, **32 KB** cap — mirrors
  the Editor VO; contexts don't share internals); port `IFileEdlRepository` (upsert document, replace
  references, `HasReferencesToFileAsync`, `ListReferencingAsync` for dialog detail); new
  `FileHistoryKind.EdlUpdated` for in-place re-saves.
- **Endpoints** (all `Editor`-flag-gated, standard `OwnerId` actor):
  `POST /api/folders/{id}/files/edl` `{ name, title?, document, referencedFileIds[] }` → create
  kind=edl entry + document + references + history **Created**;
  `GET /api/files/{id}/edl` → `{ document }` (read-scoped; 409/422 `NotAnEdlFileException` on audio
  files); `PUT /api/files/{id}/edl` `{ document, referencedFileIds[] }` → **in-place** update
  (clarification Q8) + history **EdlUpdated**.
- **References are client-supplied**: the editor derives `referencedFileIds` = distinct
  `sourceFileId`s of segments with `sourceKind ≠ 'asset'` and sends them alongside the verbatim
  document — the server **still never parses the envelope**. (Edit-asset references are owner-scoped
  editor concerns, not catalog files — excluded by design.)
- **Delete-constraint (warn-then-confirm, clarification Q11)**: `TrashFileEntryHandler` (and
  `DeleteFolderHandler` for subtree deletes) check `HasReferencesToFileAsync(fileId)` **after** the
  existing link/status constraints; referenced ⇒ throw `FileReferencedByEdlException` (carrying
  referencing EDL names) → endpoint maps to **409 problem-details**; retrying `DELETE
  /api/files/{id}?confirm=true` bypasses *this* check only (link/status hard blocks still apply).
  Client: `FileActionsMenu` catches the 409, shows a confirm dialog listing the referencing virtual
  EDLs, retries with `confirm=true`. Reopening an EDL whose source was deleted then reports the
  missing source (FR-012) — the existing `openEdit` unresolved-source path.
- **Client**: `FileEntry.kind` ('audio'|'edl'); tree/browser render a **virtual badge** (icon +
  localized label) for kind=edl; preview/download hidden; "Open in editor" → `openVirtualEdl(fileId)`
  = `GET /files/{id}/edl` → `edlDocumentSchema.parse` (v-upgrade) → `loadDocument` with a new
  `virtualFileId` association in `editorStore`; **Save** with `virtualFileId` set ⇒ `PUT` in place;
  **Save as new** ⇒ `POST` (Q8). The private `editor.edits` store and `SavedEditsMenu` are unchanged
  and coexist.
- **Search**: the generated `search_name/title` columns index EDL files automatically (they live in
  `catalog.files`); duration/format/import-date filters naturally exclude them (no `file_media` row) —
  **accepted behavior**, documented in quickstart.

**Rationale**: the kind column buys browse, search, permissions, history, and trash for free; the
references table gives the constraint an indexed query without envelope parsing; 409+confirm keeps the
endpoint stateless and the decision with the user.

**Alternatives considered**: link/pointer to `editor.edits` (rejected by clarification Q3); EDL JSON
as a media blob in `file_media` (rejected: `file_media` semantics — format/duration/decode — are
audio-specific, and every media consumer would need kind-guards); hard-block delete (rejected by Q11);
server-derived references (rejected: parses the envelope).

## §7. Envelope v7 (client-owned; no server parsing change)

**Decision**: `EDL_VERSION = 7`. Segment gains **four optional fields**: `crossfadeCurve?`,
`fadeInCurve?`, `fadeOutCurve?` (all `'linear' | 'logarithmic' | 'sinusoidal'`; absent ⇒ linear /
no crossfade) and `sourceKind?: 'file' | 'asset'` (absent ⇒ `'file'`). `upgradeV6ToV7` chains after
the existing upgrades; parse accepts stored `1..7`, writes v7; serialize/parse identity for v7;
canonicalization drops a `crossfadeCurve` with zero overlap. Zod (`editorSchemas.ts`): enum-typed
optionals + version union `1..7`. The envelope stays a client-owned, Zod-validated, 32 KB-capped
opaque `jsonb` — `editor.edits` persistence and the `/api/editor/edits` contract are untouched; the
same document (verbatim) is what `file_edl.document` stores for virtual EDL files. Full shape:
`contracts/edl-envelope-v7.md`.

**Rationale/size**: same change class as v4/v5/v6; four short optional strings per segment keep
realistic edits far under 32 KB.

## §8. Performance & containment

**Decision**: No new Principle-V spike. Curved fades/crossfades are precomputed-table automation on
the shipped path (§2) — quickstart verifies **glitch-free joins on the ≥8-track Sprint-17 load
target** for all three curves. Merge/save renders run on the 029 render path off the transport thread,
inherit the **≤ 10 s typical-edit budget** with progress + cancel beyond it, and enforce the 2 GiB cap
up front. One merge/save in flight at a time (dialog/action-owned state, like Export). Failure
containment (FR-016): merge/save failures roll back cleanly — no `commit` client-side; staged blobs
compensated server-side (import discipline); a failed virtual-EDL save leaves no partial file (single
transaction).

## §9. Resolved minor items

| Item | Resolution |
| --- | --- |
| Crossfade duration UI | Drag the overlap edge on the join (`SegmentBlock` handle) + numeric field in `CrossfadeControls`; both call `setCrossfadeDuration`. |
| Curve default on create | `sinusoidal` (equal-power — the click/dip-free broadcast default); user switches per join/fade. |
| Fade-curve UI | Curve select added beside the existing fade fields in `ProcessingControls` (writes `fadeInCurve`/`fadeOutCurve`). |
| Merged segment defaults | Fresh id, unlocked, no name/color (user renames via Sprint-18 ops); gain/pan/fades/stretch all unity/absent — processing was baked into the asset. |
| Merge of a single segment / empty selection | Unavailable/disabled with feedback (FR-007); no render round-trip. |
| Save-scope availability | "Selection" enabled only with a non-empty time-range selection; "Segment" only with exactly one selected segment; else whole-edit. |
| Save dialog naming | Default name = edit name (or segment name for segment scope), auto-uniquified server-side like import (`name (2)`). |
| Virtual EDL badge | `FileTreeLeaf`/browser modes render a distinct icon + `catalog.browser.kind.edl` label; tooltip explains "virtual — opens in editor". |
| Trash `confirm` reachability | Multi-delete: per-file 409s aggregated into one confirm dialog listing all referenced files, retried with confirm individually. |
| `kind` in DTOs | `FileDto` + client `FileEntry` gain `kind`; older API consumers unaffected (additive field). |
| Asset auth | `GET /api/editor/assets/{id}/media` is owner-scoped (assets are private to the editing user, like edits). |
| Envelope in two stores | Verbatim-identical document format in `editor.edits.document` and `catalog.file_edl.document`; one Zod schema, one upgrade chain. |
| CatalogApiFactory | V12+V13 appended to `ApplyMigrationAsync`; `ResetAsync` truncates `file_edl`, `file_edl_references`, `edit_assets`. |
| MSW handlers | New handlers for `/editor/assets*`, `/folders/*/files/from-edit`, `/files/*/edl`, trash 409 — mock defaults keep existing tests green. |
