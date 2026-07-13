# Phase 1 Data Model: Editor Crossfade & Merge, Save File & Virtual EDL (Sprint 22, spec 032)

Two layers this sprint: the **client-owned EDL envelope** goes **v6 → v7** (crossfade + fade curves +
asset sources — still opaque to the server), and the **server** gains a catalog file-kind
discriminator, virtual-EDL storage + references, and editor-owned rendered assets (migrations
**V12**, **V13**). All time values are integer **sample frames**; curves are closed-enum strings.

## 1. Envelope v7 — new per-segment fields

Added to `Segment` (`edlModel.ts` / `segmentSchema`; all **optional**):

| Field | Type | Range / rule | Default (absent) | Meaning |
| --- | --- | --- | --- | --- |
| `crossfadeCurve` | `'linear'│'logarithmic'│'sinusoidal'` | Only meaningful when this segment overlaps its predecessor | none (no crossfade) | Marks + shapes the crossfade between this (incoming) segment and the previous segment on the track. **Duration = the geometric overlap** (no stored length). |
| `fadeInCurve` | same enum | Applies to the existing `fadeInFrames` | `'linear'` | Curve shape of the Sprint-21 fade-in. |
| `fadeOutCurve` | same enum | Applies to the existing `fadeOutFrames` | `'linear'` | Curve shape of the Sprint-21 fade-out. |
| `sourceKind` | `'file'│'asset'` | `'asset'` ⇒ `sourceFileId` is an **edit-asset id** (§5), resolved via `/api/editor/assets/{id}/media` | `'file'` (catalog file) | Lets a merged segment reference the edit-owned bounce. |

All v1–v6 fields unchanged. Track fields unchanged. Version: `EDL_VERSION = 7`; parse accepts stored
`1..7` (chained upgrades), writes v7; serialize/parse identity for v7; canonicalization drops a
`crossfadeCurve` whose overlap is zero. Full wire shape: [contracts/edl-envelope-v7.md](contracts/edl-envelope-v7.md).

## 2. The invariant change — overlap-iff-crossfade

`validateTrackSegments` (per track, segments sorted by `positionFrames`):

- For each **consecutive** pair `(prev, next)` with `overlap = prevEnd − next.positionFrames`:
  - `overlap ≤ 0` → legal (gap or abut), as today.
  - `overlap > 0` → legal **iff** `next.crossfadeCurve` is present **and**
    `overlap ≤ min(segmentLength(prev), segmentLength(next))` (FR-002 clamp bound); otherwise
    `SegmentOverlapError` exactly as today.
- Overlap with any **non-consecutive** segment stays illegal. Chains (A⤬B⤬C) are legal iff B's
  head-overlap region and tail-overlap region do not meet (`overlapIn + overlapOut ≤
  segmentLength(B)`).
- **Fade exclusivity at a crossfaded join**: while `next` has a head crossfade, `next.fadeInFrames`
  must be 0 over that join (`createCrossfade` clears it) and `prev.fadeOutFrames` likewise — enforced
  in `validateSegmentProcessing` alongside the existing `fadeIn + fadeOut ≤ length` rule
  (`crossfadeIn + fadeOut ≤ length` for the incoming segment; `fadeIn + crossfadeOut ≤ length` for
  the outgoing one).
- **Zero-regression guard**: a document with no `crossfadeCurve` validates under exactly the v6 rules
  (explicit identity test over the existing edlModel suites).

Placement/move/paste helpers (`earliestFreePosition`, `nearestFreePosition`, `occupiedIntervals`,
snap paths) still treat every segment as an opaque `[position, position + segmentLength)` interval —
they never create overlap; only the deliberate flows below do.

## 3. Pure operations (new/changed in `engine/edlModel.ts`)

All return a new `Edl`; all refuse/skip **locked** segments; each store gesture = one `commit`.

| Function | Signature (sketch) | Rules |
| --- | --- | --- |
| `createCrossfade` | `(edl, trackIndex, incomingSegmentId, frames, curve) → Edl` | Pair = incoming + its predecessor. Already overlapping ⇒ set curve (duration = overlap). Abutting ⇒ pull incoming earlier by `frames` (clamped to the free gap before it and to `min(len(prev), len(incoming))`); no room ⇒ refuse (return edl). Clears `fadeInFrames` (incoming) / `fadeOutFrames` (prev) over the join. Locked on either side ⇒ refuse. |
| `setCrossfadeDuration` | `(edl, trackIndex, incomingSegmentId, frames) → Edl` | Moves the incoming segment (clamps as above; 0 ⇒ `removeCrossfade`). |
| `setCrossfadeCurve` | `(edl, trackIndex, incomingSegmentId, curve) → Edl` | Curve swap only. |
| `removeCrossfade` | `(edl, trackIndex, incomingSegmentId) → Edl` | Clears curve + pushes incoming back to abut; refuses if pushing collides with the following segment. |
| `setFadeCurve` | `(edl, refs, which: 'in'│'out', curve) → Edl` | Batch; writes `fadeInCurve`/`fadeOutCurve`; locked skipped. |
| `clearRegion` | `(edl, trackIndex, startFrames, endFrames) → Edl` | Extracted core of `replaceRegionWithRecording`: trims edge overlaps, splits interior straddlers, drops fully-covered segments; throws `LockedRegionError` when the region touches a locked segment. |
| `placeWithOverwrite` | `(edl, trackIndex, segment, positionFrames) → Edl` | `clearRegion` over the incoming extent, then insert at exactly `positionFrames`. |
| `mergeExtent` | `(edl, refs) → { spanStart, spanEnd, targetTrackIndex } │ refusal` | Span = `[min position, max end]` over members; target = **topmost involved track**; refuses on locked member, <2 members, or unselected-segment overlap on the target track within the span. |
| `applyMerge` | `(edl, refs, asset: {id, frames}, extent) → Edl` | Removes members; inserts one segment `{sourceKind:'asset', sourceFileId: asset.id, sourceIn: 0, sourceOut: asset.frames, positionFrames: spanStart}` on the target track; emptied tracks kept; a boundary crossfade with an unselected neighbour is inherited by the merged edge. |
| `upgradeV6ToV7` | `(raw) → Edl` | `version = 7`; new fields stay absent ⇒ defaults. |
| `validateEdl` | — | §2 rules + enum checks for the three curve fields and `sourceKind`. |

New pure `engine/curves.ts`: `fadeTable(curve, direction, n) → Float32Array` — `sinusoidal` =
equal-power cos/sin (out² + in² = 1), `logarithmic` = normalized exponential amplitude, `linear` =
identity ramp; 1k-sample tables, cached per (curve, direction).

`engine/playbackSchedule.ts`: `ScheduleEntry` += `fadeInCurve`, `fadeOutCurve`. `buildSchedule`
compiles a crossfaded pair into complementary curved fades (outgoing `fadeOut = D` + curve, incoming
`fadeIn = D` + curve); mid-fade-start slicing applies to curved tables too. Overlapping entries play
natively (both graphs).

`engine/renderEdit.ts`: same curve automation offline; new **`renderRange(edl, startFrames,
endFrames, deps)`** (all-tracks mixdown of the span — clarification Q9) and **`renderSegment(edl,
trackIndex, segmentId, deps)`** (the segment **solo** with its own processing/fades — a boundary
crossfade with a neighbour is **not** included); both share the schedule-driven graph, 2 GiB cap,
channel-layout rules.

## 4. Server model — Catalog bounded context

### 4.1 `FileKind` discriminator

- Domain: `enum FileKind { Audio, Edl }` (wire `'audio' | 'edl'`); `FileEntry.Kind` (default
  `Audio`; carried through `Reconstitute`/`CopyFrom`); factory
  `FileEntry.CreateVirtualEdl(id, folderId, name, title?, owner, group, category, status)` — no
  media, kind = Edl.
- Rules: an Edl file never has media (`AttachRecordedMedia` refuses); an Audio file never has an EDL
  document; copy of an Edl file copies document + references (kind preserved); links/move/rename/
  metadata/status/trash behave as for any file.
- DTOs: `FileDto` + client `FileEntry` gain `kind` (additive).

### 4.2 Virtual EDL document + references

- VO `EdlDocument` (Catalog-owned): well-formed JSON, **32 KB** cap — mirrors the Editor
  `EditDocument` rules; contexts do not share the type.
- Port `IFileEdlRepository`: `UpsertDocumentAsync(fileId, document)`,
  `ReplaceReferencesAsync(fileId, sourceFileIds)`, `GetDocumentAsync(fileId)`,
  `HasReferencesToFileAsync(sourceFileId)`, `ListReferencingAsync(sourceFileId)` (names for the 409
  detail).
- References are **client-supplied** (distinct `sourceFileId`s with `sourceKind ≠ 'asset'`) — the
  server never parses the document. Edit-asset ids are deliberately excluded (owner-scoped editor
  concern, not catalog files).
- History: creation appends `FileHistoryKind.Created`; in-place re-save appends **new
  `FileHistoryKind.EdlUpdated`** (wire `'edlUpdated'`).

### 4.3 Delete-constraint (warn-then-confirm)

`TrashFileEntryHandler` (and `DeleteFolderHandler` for subtree deletes), after the existing
link/status checks: `HasReferencesToFileAsync(fileId)` ⇒ throw **`FileReferencedByEdlException`**
(carries referencing EDL names) → **409** problem-details; `confirm = true` bypasses **only this
check** (link/status hard blocks unchanged). State transitions otherwise unchanged (soft-delete →
restore as today).

## 5. Server model — Editor bounded context: `EditAsset`

Small aggregate (immutable facts): `Id`, `OwnerId`, `Format` (`pcm_wav`), `DurationMs`,
`SampleRateHz`, `Channels`, `BitDepth?`, `SizeBytes` (≤ 2 GiB), `CreatedAt`. Port
`IEditAssetRepository`: `AddAsync`, `GetAsync(id, ownerId)`. Bytes live in the existing `IMediaStore`
keyed by the asset id (`{root}/{2-hex}/{guid}.bin`); stage → read (`IAudioFormatReader`) → commit,
compensated on failure — the import discipline. Owner-scoped streaming via
`GET /api/editor/assets/{id}/media`. **GC of unreferenced assets is deferred** (research §4).

## 6. Migrations

Numbered in **story-delivery order** (US2/P1 ships before US4/P2; Flyway default `outOfOrder=false`
refuses a lower version arriving after a higher one has been applied):

| Migration | Story | Contents |
| --- | --- | --- |
| **V12__editor_edit_assets.sql** | US2 | `CREATE TABLE editor.edit_assets (id uuid PK, owner_id uuid NOT NULL, format text NOT NULL, duration_ms bigint NOT NULL, sample_rate_hz int NOT NULL, channels int NOT NULL, bit_depth int NULL, size_bytes bigint NOT NULL, created_at timestamptz NOT NULL); CREATE INDEX ix_edit_assets_owner ON editor.edit_assets (owner_id, created_at DESC)` |
| **V13__file_kinds_and_edl.sql** | US4 | `ALTER TABLE catalog.files ADD kind text NOT NULL DEFAULT 'audio' CHECK (kind IN ('audio','edl'))`; `CREATE TABLE catalog.file_edl (file_id uuid PK REFERENCES catalog.files ON DELETE CASCADE, document jsonb NOT NULL, updated_at timestamptz NOT NULL)`; `CREATE TABLE catalog.file_edl_references (file_id uuid REFERENCES catalog.files ON DELETE CASCADE, source_file_id uuid NOT NULL, PRIMARY KEY (file_id, source_file_id)); CREATE INDEX ix_file_edl_refs_source ON catalog.file_edl_references (source_file_id)` |

Both appended to `CatalogApiFactory.ApplyMigrationAsync` (ordered) and `ResetAsync` truncation.

## 7. Runtime / non-persisted state (front end)

- `editorStore.pendingOverlap: { trackIndex, segment, targetPositionFrames, anchor } | null` — a
  parked **single-segment** move/paste/drop awaiting the inline chooser; resolved to exactly one
  commit or discarded. **Multi-segment (group) paste/move keeps today's whole-group snap** and never
  surfaces the chooser (it never creates overlap), so FR-004's chooser applies to single-segment
  gestures only.
- `editorStore.virtualFileId: string | null` — set when an edit was opened from (or saved as) a
  virtual EDL file; Save ⇒ `PUT` in place, Save-as-new ⇒ `POST` (clarification Q8). Distinct from
  `savedId` (private `editor.edits` store), which is unchanged.
- In-flight merge/save state (progress, `AbortController`) is dialog/action-local — never persisted;
  failure ⇒ no commit (FR-016).
- `sampleCache`/waveform/stretch caches key by the id string — works for asset ids unchanged;
  resolver maps `sourceKind: 'asset'` → `/api/editor/assets/{id}/media`.

## 8. Persistence & contracts summary

- **Envelope**: v7, client-owned, 32 KB, opaque — stored verbatim in `editor.edits.document`
  (unchanged contract) **and** in `catalog.file_edl.document` (virtual EDL files); one Zod schema,
  one upgrade chain.
- **HTTP**: five new endpoints + one changed (trash `confirm`) — see
  [contracts/catalog-save-and-edl.openapi.yaml](contracts/catalog-save-and-edl.openapi.yaml); merged
  into `docs/api/audiomam-api.openapi.yaml` in the same change set (Principle VI).
- **DB**: V12 + V13 (§6) under `infrastructure/postgres/migration/` (Principle VI).
