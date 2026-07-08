# Research — File Operations (017)

Phase 0 output. All Technical Context unknowns resolved; each decision below records rationale
and rejected alternatives. Inputs: spec clarifications (9), the Sprint 8/9 implementation map
(endpoints, schema, permission chain, media store), and the constitutions.

## D1 — Link persistence: a separate appearance table

**Decision**: New table `catalog.file_links` — `id uuid PK`, `file_id → catalog.files`,
`folder_id → catalog.folders`, `created_at`, `created_by`, `UNIQUE (file_id, folder_id)`,
index on `folder_id`. Link rows are **hard** rows (no soft-delete columns): removing a link
deletes the row; folder-subtree soft-delete **hard-deletes** the link rows inside the subtree.

**Rationale**: A link carries no data of its own (FR-008 — resolves entirely to the root), so a
row referencing root + containing folder is the whole model. Hard deletion keeps the "no broken
or half-visible link state" invariant trivially true: a link either exists and resolves, or it
doesn't exist. Because a linked root can never be trashed (FR-010) and links die with their
folder, no dangling-reference state is reachable. `UNIQUE (file_id, folder_id)` forbids duplicate
appearances of the same file in one folder.

**Alternatives considered**: (a) Self-referencing rows in `catalog.files` (a `link_target_id`
column) — rejected: every existing query/index (name uniqueness, media join, browse) would need
link-awareness filters, and "never diverges" would depend on keeping duplicated columns empty.
(b) Soft-deleted link rows for symmetry with files — rejected: restore of links is never needed
(roots can't be trashed while linked), so soft rows only add filter clauses everywhere.

## D2 — Name reservation & cross-table uniqueness: application-level, in-transaction

**Decision**: The clarified rule "links reserve their root's name" is enforced in the Application
layer inside each use case's transaction, not by a database constraint. The existing partial
unique index `ux_files_folder_namekey` keeps guarding file↔file collisions; use cases add these
checks against `file_links` (by the root's current `name_key`):

- **Rename root**: refuse if the new name collides with a live file OR a link's shown name in the
  root's own folder **or in any folder holding a link to a different root with that name**;
  additionally refuse if any folder containing a link to *this* root already has a live entry
  with the new name (the rename would create a duplicate-looking listing there).
- **Move into a folder**: refuse on collision with live file or link shown-name — except the
  clarified **auto-replace**: when the colliding link's root IS the arriving file, delete that
  link row and complete the move (reported). **Restore** needs no auto-replace branch: a link
  requires a live root and a linked root cannot be trashed, so a trashed file can never have a
  link to itself — restore collisions are always with a different entry and are refused.
- **Copy**: derive a free name (D5) considering both live files and link shown-names.
- **Create link**: refuse when the root's name collides with a live entry or another link's shown
  name in the destination (spec US5-6).
- **Create/import (existing Sprint 8/9 endpoints)**: their uniqueness checks extend to link
  shown-names via the same shared check.

**Rationale**: A DB constraint can't span `files.name_key` and a join through `file_links` to the
root's name. The spec's concurrency posture (single-editor usage; simultaneous conflicts need only
safe failure) makes in-transaction application checks sufficient; the surviving DB index still
backstops the file↔file case. Centralize as one Domain-service-style check (e.g.
`ICatalogNameGuard` or a repository method `ExistsShownNameAsync(folderId, nameKey)`) so all seven
call sites share one definition.

**Alternatives considered**: (a) Materializing link shown-names into a mirrored column kept in
sync on root rename — rejected: write amplification and a denormalized invariant to maintain, for
a table expected to stay small. (b) `SERIALIZABLE` transactions — rejected as default (retry
complexity not warranted by the spec's concurrency assumption); the check runs inside the same
transaction as the write, which is enough here.

## D3 — Trash semantics: one rule over existing soft-delete state

**Decision**: The Trash lists **all** soft-deleted file entries (`is_deleted = true`) the actor
may see — visibility/restore governed by the delete right on the file's original folder evaluated
with the existing `IFolderAccessEvaluator` (owner bypass included). Restore flips
`is_deleted = false, deleted_at = NULL` after checking: original folder is live, and the name
passes the D2 reservation check. No purge, no retention, no new schema (V4's `is_deleted` /
`deleted_at` suffice). Files cascade-deleted with their folder DO appear in trash and are
restore-refused while the folder is deleted — which also covers "file trashed first, folder
deleted later" with zero special cases.

**Rationale**: FR-011's listing fields (label, original folder, deletion time) are all already on
`catalog.files`; a single `WHERE is_deleted` query joined to folder name is the whole read model.
Including cascade-deleted files gives one consistent rule and makes folder-deleted content
discoverable (a future folder-restore sprint can build on it).

**Alternatives considered**: A `deleted_by`/`trashed_explicitly` marker to hide cascade-deleted
files — rejected: extra schema and a second-class deletion state for cosmetic filtering; the
restore-refusal reason already explains these rows.

## D4 — Folder deletion gains the link constraint

**Decision**: `DeleteFolder` (existing Sprint 8 use case) is extended: deleting a folder subtree is
**refused** (`409 catalog.folder.contains_linked_files`) if any live file inside the subtree has a
link in a folder **outside** the subtree. Links wholly inside the subtree are hard-deleted by the
cascade (D1). The order inside the cascade transaction: check outward links → delete inside links →
soft-delete subtree.

**Rationale**: Derived requirement — the spec's invariant "no broken link state can exist"
(clarification Q3) would be violated if a folder cascade soft-deleted a root that is linked
elsewhere. Blocking mirrors the per-file rule the user chose; removing inside-subtree links mirrors
"links die with their folder".

**Alternatives considered**: Cascade-removing outward links silently — rejected: it deletes another
folder's content as a side effect, exactly what the user rejected when choosing "block the delete"
over "links vanish too".

## D5 — Copy: blob duplication + name derivation

**Decision**: Full copy creates a new `FileEntry` (new id; source title/group/category; **initial
status** from `catalog.statuses.is_initial`; owner = actor) plus, when media exists, a duplicated
`file_media` row (`imported_by` = actor, `imported_at` = now, other facts carried) and a blob copy
via a new port method `IMediaStore.CopyAsync(sourceFileId, targetFileId, ct)` —
`FileSystemMediaStore` implements it as `File.Copy` to the target's `{hh}/{id}.bin` path.
Metadata-only copy is the same without the media row/blob. Name derivation rule (FR-006's "single
predictable, documented rule"): keep the base name, insert ` (n)` before the final extension,
first free `n` starting at 2 — `News.wav` → `News (2).wav`; extensionless `Jingle` → `Jingle (2)`;
give up after `n = 99` with the existing `MediaNameExhaustedException` semantics (409). The
derivation considers live files AND link shown-names (D2) and is shared with import's collision
behavior where applicable.

**Rationale**: File.Copy keeps the store's atomic-commit layout untouched and the original bytes
immutable (Principle IV); byte-identical blobs make SC-002 ("copy previews identically") hold by
construction and testable by streaming both. The ` (n)` rule matches mainstream file-manager
expectations and survives Vietnamese names untouched (suffix is ASCII, collation irrelevant).
Initial status per clarification.

**Alternatives considered**: Copy-on-write/shared blobs between copies — rejected: Sprint 11+
editing would need reference counting; storage at this scale is not a constraint. `"Copy of X"`
prefix — rejected: breaks extension-based grouping and sorts away from the source.

## D6 — API shape: single-file operation endpoints; client orchestrates multi

**Decision**: New endpoints (all behind the `FileOps` flag, `Guard()`-wrapped, same auth pattern):

| Op | Route | Body → Response |
|---|---|---|
| Rename | `PATCH /api/files/{id}` | `{name}` → `FileDto` |
| Move | `POST /api/files/{id}/move` | `{targetFolderId}` → `FileDto` (+`replacedLink: bool`) |
| Copy | `POST /api/files/{id}/copy` | `{targetFolderId, mode: full\|metadataOnly}` → `FileDto` (201) |
| Create link | `POST /api/files/{id}/links` | `{folderId}` → `FileLinkDto` (201) |
| Remove link | `DELETE /api/links/{id}` | → 204 |
| Trash | `DELETE /api/files/{id}` | → 204 |
| Restore | `POST /api/files/{id}/restore` | → `FileDto` |
| List trash | `GET /api/trash` | → `TrashEntryDto[]` |

New stable error codes: `catalog.file.linked` (409, trash blocked), `catalog.file.duplicate_name`
(reused, 409 — now also covers link shown-name collisions), `catalog.file.restore_folder_deleted`
(409), `catalog.link.not_found` (404), `catalog.link.duplicate` (409, same file already linked
there), `catalog.link.same_folder` (409, link into the root's own folder),
`catalog.folder.contains_linked_files` (409). Multi-select move/delete = the client issues
sequential single-file calls and aggregates the per-file outcome report (FR-004/FR-010's
partial-completion semantics fall out naturally; each outcome is independent — no cross-file
transaction exists that a batch endpoint would protect).

**Rationale**: Mirrors the existing folder endpoints (PATCH rename / DELETE soft-delete), keeps
contracts small and individually documentable (Principle VI), and reuses the error-code → i18n
pipeline. 20 sequential calls comfortably meet SC-003's 5 s budget (each call is a short indexed
transaction). A batch endpoint can be added later without breaking these.

**Alternatives considered**: Batch endpoints (`POST /api/files/trash {ids[]}`) — rejected for now:
adds a per-item-result envelope contract for no atomicity gain; revisit if SC-003 ever fails at
larger scales.

## D7 — Browse contract: links as file rows with `linkId`

**Decision**: `FolderContentsDto.files` gains link appearances: the read model
(`FolderContentReader`) UNIONs the folder's live files with `file_links JOIN files` (root data),
each link row carrying the **root's** field values plus `linkId` (non-null marks a link; `folderId`
remains the root's home folder). Ordering: one combined `ORDER BY name COLLATE
catalog.vietnamese, id` over the displayed names. `FileDto`/front-end `FileEntry` gain
`linkId: string | null` (additive, backward-compatible). Trash listing is a separate
`TrashEntryDto` read model (`fileId, name, title, originalFolderId, originalFolderName, deletedAt,
hasMedia`).

**Rationale**: One shared row shape means the three browser modes, the 016 tree file leaves, and
selection logic render links with a badge and zero divergence risk — the root's current values are
read at query time, so FR-008's freshness holds with no sync machinery. Additive contract change
only (the documented OpenAPI schema gains one nullable property).

**Alternatives considered**: A separate `links[]` array in `FolderContentsDto` — rejected: every
consumer would re-implement merge + ordering; the combined Vietnamese-aware order across files and
links is a service-side guarantee (matching 016's ordering decision).

## D8 — Feature flag `FileOps`

**Decision**: New boolean flag `Features:FileOps` (appsettings + `/api/features`), same mechanism
as Sprint 9's `Media` flag. Gates: all D6 endpoints server-side; menus/dialogs/trash node
client-side. Removed once the sprint is accepted (constitution III's no-dead-flag rule).

**Rationale**: Constitution III; lets partial increments merge to main without exposing
half-wired UI.

**Alternatives considered**: Reusing the `Media` flag — rejected: file operations apply to empty
entries too and must be independently demonstrable.

## D9 — Front-end surfaces

**Decision**:
- **Selection**: a small Zustand `selectionStore` (ordered `Set<fileId>` + anchor id) scoped to the
  browser panel; click = single-select, Ctrl/Cmd-click = toggle, Shift-click = range (within the
  current listing order); selection clears on folder change. All three display modes render the
  same selection state; link rows are selectable (their only bulk action is remove-link per the
  minimal-link-row clarification).
- **Actions**: `FileActionsMenu` (shadcn dropdown / context menu) shown per row and for the
  selection; items filtered by the rights the listing already implies plus flag state; single-file
  rename opens `RenameFileDialog`; move/copy/link open `DestinationPickerDialog` (reuses the
  existing `FolderTree` in picker mode — no Trash node, disabled invalid targets).
- **Outcomes**: multi-file operations aggregate per-file results into `OutcomeReportDialog`
  (name → outcome/reason rows) — deterministic and testable, no toast dependency (none exists in
  the codebase today).
- **Trash node**: `FolderTreeDockPanel` appends a system Trash node (lucide `Trash2`, i18n label)
  after the root folders; selecting it sets a discriminated selection
  (`{kind: 'folder', folder} | {kind: 'trash'}`) in `selectedFolderStore`; `BrowserPanel` renders
  `TrashView` (list + restore + refusal reasons) for the trash selection. Standalone Folders page
  untouched.
- **Server state**: mutations invalidate `catalogKeys.contents(sourceFolderId)` (+ target folder
  for move/copy/link, + `catalogKeys.trash()`), preserving the shared-cache freshness-by-refresh
  model from 015/016.

**Rationale**: Follows §XV minimal-UI (no new chrome; actions live on the content), reuses the
tree and dialog patterns already reviewed in 004/015/016, and keeps every state concern in the
store type the front-end constitution assigns it (server data in Query, UI state in Zustand).

**Alternatives considered**: Drag-and-drop move onto tree folders — deferred as an enhancement
(the spec's Assumptions leave affordances open; dialogs are keyboard-accessible and testable
first). Toast notifications — rejected this sprint: would introduce a new dependency mid-sprint
for a worse audit trail than the report dialog.

## Resolved Technical Context items

No NEEDS CLARIFICATION markers existed in the Technical Context; the nine spec clarifications map
to D1–D9 as recorded above.
