# Research — AM Form Metadata, File Status & History (018)

Phase 0 output. Resolves the design unknowns for Sprint 11 on top of the delivered 014–017
catalog stack (files + reference data + permissions, media import/preview, inline tree files,
file operations). No NEEDS CLARIFICATION markers remained in the Technical Context; the items
below are the technology/pattern decisions the plan depends on.

## 1. History storage model

- **Decision**: One append-only table `catalog.file_history` — `id`, `file_id`, `kind`
  (`metadata_edited` | `status_changed` | `renamed` | `moved` | `trashed` | `restored` |
  `created`), `actor_id`, `occurred_at`, and a JSONB `detail` document (per-field previous/new
  values for metadata edits; previous/new status ids for status changes; source/destination
  folder for moves). Indexed on `(file_id, occurred_at)`.
- **Rationale**: The spec needs an immutable per-file chronological trail with kind-specific
  detail (clarification: previous **and** new values). A single table with a typed `kind` and a
  JSONB detail column covers every kind without a table per event, stays append-only by
  construction (no UPDATE/DELETE path is ever written), and reads back with one indexed query.
  JSONB keeps Vietnamese values intact and lets kinds evolve (S12 adds export events) without
  migrations.
- **Alternatives considered**: (a) A table per event kind — more DDL, a UNION for the
  chronological read, no gain at this scale. (b) Full event sourcing (history as the write
  model) — rejected: the catalog's write model is the aggregate row; replay machinery is
  unjustified for an audit-trail requirement. (c) Generic audit via DB triggers — see §2.

## 2. Where history entries are written

- **Decision**: Inside each use case, in the **same transaction** as the state change, through a
  new domain port `IFileHistoryRepository.AppendAsync(...)`. The Sprint 10 use cases that mutate
  files (rename, move, trash, restore) and the creation paths (create, import, copy) are extended
  to append their entry; the new Sprint 11 use cases (metadata save, status change) do the same.
- **Rationale**: SC-002 demands "no status change without a matching history entry" — only a
  shared transaction guarantees that atomically. The use case is also the only place that knows
  the acting user (single DB login makes trigger-derived actors impossible) and the domain
  meaning of the change (a move vs a generic UPDATE). Explicit calls match the back-end
  constitution (no hidden pipeline behaviors).
- **Alternatives considered**: PostgreSQL triggers (no actor, no domain semantics, splits logic
  across SQL and C#); async/event-bus recording (breaks atomicity — an entry could be lost after
  a committed change); a MediatR-style cross-cutting behavior (project deliberately has no such
  pipeline; explicitness preferred).

## 3. Storage of the new AM fields

- **Decision**: Typed columns on `catalog.files` — `description text`, `author text`,
  `editor text`, `source text`, `language_id uuid` (FK → `catalog.languages`),
  `air_at timestamptz` — plus a child table `catalog.file_keywords` (`file_id`, `keyword`,
  `keyword_key`; PK `(file_id, keyword_key)`) for the tag list. Migration `V7`.
- **Rationale**: Columns keep validation, FK integrity (language), and future S13 indexing
  straightforward; `keyword_key` reuses the catalog's case-insensitive Unicode-normalized key
  convention (same as `name_key`) so per-file duplicate tags are refused by the primary key,
  including under concurrency. `timestamptz` stores the exact air moment (clarification:
  date + time); the client renders local time.
- **Alternatives considered**: One JSONB `metadata` blob (no FK for language, weaker validation,
  harder S13 facets); keywords as a delimited text column (defeats the discrete-tag
  clarification); a separate `file_metadata` 1:1 table (an extra join for every read with no
  benefit — the fields are small and always read with the file).

## 4. Language reference data

- **Decision**: New read-only reference table `catalog.languages` (`id`, `code`, `name`),
  seeded with fixed UUIDs for Vietnamese and English; exposed via `GET /api/languages` and an
  `ILanguageReader` port — the same regime as statuses (listable, not user-manageable).
- **Rationale**: Clarification chose a fixed pick-list. Mirroring the statuses pattern (fixed
  seed, `IStatusReader`) keeps the reference-data story uniform and gives FR-004 a real FK to
  reject dangling references.
- **Alternatives considered**: Free-text column (rejected by clarification); ISO-639 codes
  without a table (no FK integrity, no display names for the picker).

## 5. Protected status

- **Decision**: Add `is_protected boolean NOT NULL DEFAULT false` to `catalog.statuses`; set it
  for `OnAir`. `TrashFileEntry` (017) gains a guard: trashing a file whose status is protected
  fails with a new stable error code (`file_status_protected`, HTTP 409).
- **Rationale**: Data-driven like `is_initial`, so the rule reads from the same seeded set and a
  future admin sprint can re-designate protection without code. Completes the constraint 017
  explicitly deferred here.
- **Alternatives considered**: Hard-coding the OnAir UUID in the use case (works, but splits the
  status set's semantics between SQL seed and C# constant); a transition state machine enforcing
  it (transitions are free-form per clarification — protection is about *trash*, not
  transitions).

## 6. AM form save contract

- **Decision**: One `PATCH /api/files/{id}/metadata` accepting the full editable field set
  (title, groupId, categoryId, description, author, editor, keywords[], source, languageId,
  airAt). The server loads the current row inside the transaction, computes the per-field diff,
  applies the update, and appends a single `metadata_edited` history entry containing only the
  fields that actually changed (previous → new). Saving identical values is a no-op (200, no
  entry). Last write wins; both writers' entries exist (edge case honored).
- **Rationale**: The AM form is saved as a form (spec: "one entry per save, identifying each
  changed field"); server-side diffing is the only way the history is trustworthy regardless of
  client behavior. No optimistic-concurrency token this sprint — the spec explicitly chose
  last-write-wins + full audit.
- **Alternatives considered**: Per-field PATCH calls (N entries per form save — contradicts
  FR-008's "one entry per save"); PUT with client-supplied diff (client-trusted history is not
  audit); ETag/If-Match optimistic locking (spec chose last-write-wins; adds a failure mode the
  UX has no story for).

## 7. Status change contract

- **Decision**: Dedicated `POST /api/files/{id}/status` (`{ statusId }`) and a
  `ChangeFileStatus` use case, separate from the metadata save. Validates the status exists,
  requires the write right, no-ops on same status, appends a `status_changed` entry.
- **Rationale**: Status is workflow, not description — it has its own rules (protected/trash
  interplay, future S12 migration writes the same history kind) and its own UI affordance (file
  actions *and* AM form both call it). Keeping it out of the metadata PATCH keeps FR-007's diff
  semantics clean.
- **Alternatives considered**: Folding status into the metadata PATCH (blurs "one entry per
  save" when both change; couples workflow rules to form saving).

## 8. History read contract & UI surface

- **Decision**: `GET /api/files/{id}/history` returning newest-first entries
  (`kind`, `actorId`, `actorName`, `occurredAt`, `detail`). Web: a `FileHistoryDialog` opened
  from the file actions menu (017's `FileActionsMenu`), not part of the Info panel
  (clarification). Read right required (same evaluator rule as GET file).
- **Rationale**: Matches the clarified UX; reuses the actions-menu wiring 017 built. Newest-first
  is the natural audit reading order; the dialog renders kind-specific lines via i18n keys.
- **Alternatives considered**: Info-panel History tab (rejected by clarification); paging — the
  small tier (~tens of events/file) doesn't need it; noted as S13+ concern if volumes change.

## 9. Info panel (AM form) wiring

- **Decision**: Fill the registered `info` placeholder: new `InfoDockPanel` mapped in
  `dockPanels.tsx` (same pattern as `folderTree`/browser), rendering the AM form for the
  file selected in the browser/tree (shared selection state from 017's `selectionStore`), with
  React Hook Form + Zod, a keywords tag input, language/status/group/category selects fed by the
  existing reference queries, and read-only technical media fields. Gated by the new feature
  flag.
- **Rationale**: Constitution fill-panels-in-place principle; every building block (panel
  registry entry, selection store, reference-data queries, shadcn form primitives) already
  exists.
- **Alternatives considered**: A modal editor (contradicts the plan's "fill the Info panel");
  a new panel id (the `info` placeholder exists precisely for this).

## 10. Feature flag

- **Decision**: New `Metadata` flag in `FeatureManagement` (API) mirrored to the web client the
  same way `FileOps` is; gates the four new/changed endpoints' registration and the Info panel
  form + history action.
- **Rationale**: Principle III; identical pattern to Sprints 9–10.
- **Alternatives considered**: Reusing `FileOps` (couples unrelated release switches).

## 11. Item-12 field-set validation (T040 status)

- **Status at implementation (2026-07-07)**: the Module-3 requirements document (item 12) is not
  in the repository and was not available during implementation, so the AM field set and the
  length bounds ship exactly as specified here (§3, data-model §1: description ≤ 2000; author /
  editor / source ≤ 200; keyword ≤ 100) — the broadcast-standard interpretation agreed in the
  spec clarification. **Open item**: check the field set against the document before the
  `Metadata` flag comes off at sprint acceptance; bounds live in one place
  (`MetadataValues.cs` + the OpenAPI schema) if they need adjusting.

## 12. Rename/move/trash/restore history without double-writing

- **Decision**: Each existing 017 use case appends its own history entry with its specific kind
  (`renamed` carries previous/new name; `moved` carries source/destination folder ids and names).
  The metadata-edit kind is reserved for AM form saves — a rename is *not* additionally recorded
  as a `metadata_edited` entry.
- **Rationale**: FR-008 treats renames as metadata changes to *record*, but distinct kinds keep
  the dialog readable and the detail schema per kind simple; the spec's requirement (actor, time,
  previous/new value) is met by the `renamed` kind's detail.
- **Alternatives considered**: Normalizing everything to `metadata_edited` (loses the operation
  semantics the history dialog wants to show — "moved to Bản tin" reads better than a folder-id
  field diff).
