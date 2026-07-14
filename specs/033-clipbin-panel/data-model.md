# Phase 1 Data Model: Editor Clipbin Panel

**Feature**: 033-clipbin-panel | **Date**: 2026-07-14

Two layers: (1) the **client-owned** Clipbin document (the source of truth for bins/clips, opaque to the server), and (2) the **server** singleton store that persists it verbatim per user. Nothing here renders or copies media — every clip is a reference (Principle IV).

---

## 1. Client model (pure, `apps/web/src/features/editor/clipbin/clipbinModel.ts`)

### 1.1 Types

```text
CLIPBIN_VERSION = 1

MediaSourceKind = 'file' | 'asset'          // where the audio lives (catalog file vs edit asset)
ClipOrigin      = 'editor-selection' | 'editor-segment' | 'folder-file' | 'search-result'
SegmentColor    = existing token union ('clip-default' | 'clip-amber' | … | 'clip-cyan')

Clip {
  id: string                    // Clipbin-local uuid (crypto.randomUUID)
  name: string                  // display name (default from source; ≤ 80 chars)
  color: SegmentColor           // reuses editor clip color tokens
  origin: ClipOrigin            // source-kind marker (badge/icon)
  // --- single-lane audio reference (ClipboardItem-shaped) ---
  sourceFileId: string
  mediaSourceKind: MediaSourceKind
  sourceInFrames: number        // half-open [in, out)
  sourceOutFrames: number
  // --- optional Sprint-21 processing carried from a captured segment ---
  gainDb?: number
  pan?: number
  fadeInFrames?: number
  fadeOutFrames?: number
  fadeInCurve?: FadeCurve
  fadeOutCurve?: FadeCurve
  stretch?: number
  polarityInverted?: boolean
}

Bin {
  id: string                    // uuid
  name: string                  // ≤ 60 chars
  clips: Clip[]                 // ordered
  open?: boolean                // accordion open/closed (default open)
}

ClipbinDocument {
  version: 1
  bins: Bin[]                   // never empty (default-bin invariant)
  activeBinId: string           // the bin new clips go into; always references an existing bin
  collapsed: boolean            // whole-section collapse state (default false)
}
```

A clip stores **no rendered media** and **no timeline position** (position is chosen at drop). `sourceFileId` + `mediaSourceKind` resolve to media via the existing `assetSources`/`useSourceResolver` path; a source that no longer resolves makes the clip **dangling** (shown unavailable, not auto-removed).

### 1.2 Pure operations (all return a new `ClipbinDocument`; caller persists)

| Operation | Rule |
|---|---|
| `emptyClipbin()` | one default bin (`name` = localized "Clips"/"Bin 1"), `activeBinId` = its id, `collapsed=false`, `version=1` |
| `addClip(doc, clip, binId?)` | append `clip` to `binId ?? activeBinId`; duplicates allowed (no dedupe) |
| `removeClip(doc, binId, clipId)` | drop the clip; never touches source or any inserted segment |
| `renameClip` / `recolorClip` | update `name`/`color` (name trimmed, ≤ 80) |
| `reorderClip(doc, binId, from, to)` | reorder within the bin |
| `addBin(doc, name)` | append a bin (name trimmed, ≤ 60, non-empty); becomes active |
| `renameBin` / `reorderBin(doc, from, to)` | update / reorder bins |
| `deleteBin(doc, binId)` | remove the bin; **default-bin invariant**: if it was the last bin, recreate an empty default; if it was active, activate the first remaining bin |
| `setActiveBin(doc, binId)` | set `activeBinId` (must exist) |
| `toggleSectionCollapsed(doc)` | flip `collapsed` |
| `toggleBinOpen(doc, binId)` | flip that bin's `open` |
| `upgrade(raw)` | accept any `version ≤ 1`; fill defaults; future-proof for later versions |

### 1.3 Capture helpers (single-lane; pure)

| Helper | Input → Clip |
|---|---|
| `captureFromSegment(seg, origin='editor-segment')` | copy `ClipboardItem` fields (`sourceFileId`, `sourceKind→mediaSourceKind`, in/out, `gainDb`/`pan`/`fade*`/`stretch`/`polarityInverted`), `name` from `seg.name ?? source`, `color` from `seg.color ?? 'clip-default'` |
| `captureFromTimeSlice(edl, trackIndex, inFrames, outFrames)` | resolve the active-track window to one source region; `origin='editor-selection'`; refuse (return null) if the range spans a gap/multiple sources |
| `captureFromFile(file, origin)` | whole-file clip: `sourceFileId=file.id`, `mediaSourceKind='file'`, in=0/out=media length (resolved lazily for search rows lacking `media`), no processing |
| `clipToNewSegment(clip, newId)` | a `NewSegment`/`ClipboardItem` for `pasteSegments`/`commitPlacement` (fresh id, source + in/out + processing) |

Multi-track guard (in the UI action, not the model): if `selectionStore.selected` spans >1 `trackIndex`, capture only the focused track or disable with feedback → Merge (Sprint 22).

### 1.4 Zod schema (`clipbinSchema.ts`)

`clipbinDocumentSchema` validates a server payload on load (enums range-checked, numbers finite, `bins` non-empty, `activeBinId` ∈ bins, `version` ≤ 1). Invalid/absent → `emptyClipbin()` (never strand the user). Serialization is the inverse; `JSON.stringify(doc)` is the `document` sent to the server (must stay ≤ 256 KB — the store guards before PUT and warns if exceeded).

### 1.5 Store (`clipbinStore.ts`, Zustand) + IO (`io/api.ts`, TanStack Query)

- `useClipbin()` query → `getClipbin()`; on success hydrate the store via `upgrade`+schema (or `emptyClipbin()`).
- Store holds `doc`, plus actions wrapping the pure ops; each action updates `doc` and schedules a **debounced** `useSaveClipbin()` mutation (`saveClipbin(JSON.stringify(doc))`) so bursts of reorder/collapse coalesce into one PUT. Optimistic (local first; server is source of truth on reload).
- Per-user: the query is user-scoped by the authenticated session; another user's document is never fetched.

---

## 2. Server model (`editor` bounded context)

### 2.1 Aggregate & VO (`src/AudioMam.Domain/Editor/`)

```text
Clipbin (aggregate root)
  OwnerId    : UserId
  Document   : ClipbinDocument            // VO
  CreatedAt  : DateTimeOffset
  UpdatedAt  : DateTimeOffset
  Create(owner, document, now)            // new singleton
  ReplaceDocument(document, now)          // upsert path

ClipbinDocument (value object)            // ValueObjects/ClipbinDocument.cs
  const MaxBytes = 256 * 1024
  Create(string? raw): rejects empty; enforces UTF-8 byte cap; validates well-formed JSON (JsonDocument.Parse)
  Json : string                           // stored verbatim; NEVER parsed for meaning
```

The server treats `Document` as opaque, exactly like `EditDocument` (Sprint 15) — it validates only *well-formed* and *size*, never the bins/clips shape.

### 2.2 Port (`Ports/IClipbinRepository.cs`)

```text
GetAsync(UserId owner, ct)            -> Clipbin?      // null when the user has none
UpsertAsync(Clipbin clipbin, ct)                        // insert or update on owner_id
```

### 2.3 Application (`src/AudioMam.Application/Editor/`)

```text
GetClipbinQuery(Guid OwnerId)            -> ClipbinDto?           // GetClipbin/
   GetClipbinHandler(IClipbinRepository) : GetAsync → ToDto() (or null → caller returns empty)

SaveClipbinCommand(Guid OwnerId, string DocumentJson)  // SaveClipbin/
   SaveClipbinHandler(IClipbinRepository, IUnitOfWork, TimeProvider):
     doc = ClipbinDocument.Create(DocumentJson)
     existing = GetAsync(owner)
     existing is null ? Clipbin.Create(owner, doc, now) : existing.ReplaceDocument(doc, now)
     UpsertAsync(...) ; uow.SaveChangesAsync()

ClipbinDto(JsonElement Document, DateTimeOffset UpdatedAt)   // EditorDtos.cs; Document round-trips verbatim
```

No `MaxPerUser`, no name/uniqueness logic (singleton). Owner scoping via the command's `OwnerId` (wrapped `new UserId(...)`), identical to the `editor.edits` handlers.

### 2.4 Infrastructure (`src/AudioMam.Infrastructure/Persistence/ClipbinRepository.cs`)

Dapper on `CatalogSession`. `GetAsync`: `SELECT owner_id, document::text, created_at, updated_at FROM editor.clipbin WHERE owner_id=@owner`. `UpsertAsync`: `INSERT … VALUES (@owner, @document::jsonb, @created, @updated) ON CONFLICT (owner_id) DO UPDATE SET document=EXCLUDED.document, updated_at=EXCLUDED.updated_at`. Registered in `AddEditorPersistence()`.

### 2.5 Presentation (`src/AudioMam.Api/Endpoints/EditorEndpoints.cs`)

Both behind `RequireClipbinFlag` (404 when the `Clipbin` flag is off) and `RequireAuthorization`; actor via `OwnerId(ctx, users)`:

```text
GET /api/editor/clipbin              -> 200 ClipbinDto (empty default doc when none) | 404 (flag off)
PUT /api/editor/clipbin  body {document: JsonElement}  -> 204 | 400 (malformed) | 413/422 (oversize) | 404 (flag off)
```

Handlers registered in `EditorModule`. Endpoint bodies are thin translate-to-command + `Guard(...)` mapping (`editor.clipbin.invalid_request` → 400/422), matching the shipped editor endpoints.

---

## 3. Migration (`infrastructure/postgres/migration/V14__editor_clipbin.sql`)

```sql
CREATE TABLE editor.clipbin (
  owner_id   uuid        PRIMARY KEY,
  document   jsonb       NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
```

One row per user (PK = `owner_id`, so the upsert `ON CONFLICT (owner_id)` is natural). No index beyond the PK (always fetched by owner). Schema `editor` already exists (V10). Append `V14__editor_clipbin.sql` to the test factory's ordered `ApplyMigrationAsync` list and truncate `editor.clipbin` in `ResetAsync`.

---

## 4. Entities ↔ requirements trace

| Entity / field | Requirements |
|---|---|
| `Clip` (single-lane reference, no media) | FR-001, FR-002, FR-011; SC-001, SC-006 |
| `Clip.origin` (source kind) | FR-001; SC-001 |
| `clipToNewSegment` + insert | FR-004, FR-005; SC-002 |
| preview (uses `Clip` in/out + processing) | FR-006; SC-003 |
| `Bin` + accordion + default-bin invariant | FR-007, FR-019; SC-004 |
| `deleteBin` warn-with-clips | FR-008; SC-004 |
| clip manage (rename/recolor/reorder/remove) | FR-009; SC-005 |
| `ClipbinDocument` + `editor.clipbin` (per-user) + `collapsed`/`activeBinId` | FR-010, FR-019; SC-005 |
| `ClipbinDocument` VO (256 KB, well-formed) + endpoints + V14 | FR-014; SC-005 |
| `Clipbin` flag gating | FR-012; SC-009 |
| dangling clip loads unavailable | FR-010; SC-007 |
