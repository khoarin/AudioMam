# Feature Specification: File Operations — Rename, Move, Copy, Link & Trash

**Feature Branch**: `017-file-operations`

**Created**: 2026-07-07

**Status**: Draft

**Input**: User description: "do sprint 10" (Sprint Plan v2.1 — Sprint 10: File operations: Rename / Move / Copy / Link / Trash, item 12; merges v2 S12 + S13 + S14; depends on S9)

## Clarifications

### Session 2026-07-07

- Q: The plan says "rename title", but a file carries both a unique *name* and a free-form *title* — what does Rename edit? → A: The **name only** (the unique label shown in the tree and browser). The title remains read-only in this feature and gets its editor with Sprint 11's metadata (AM) form.
- Q: Beyond a missing delete right, what blocks a file from being trashed? → A: **Being linked into other folders**: a root file with live links cannot be trashed until its links are removed. Status-based protection is deferred to Sprint 11's status workflow.
- Q: What happens to links when their root file is trashed? → A: Nothing — it cannot happen: **trashing a linked root is refused** (it is the deletion constraint above), so no broken or half-visible link state can exist.
- Q: Where does the Trash surface live in the Web client? → A: A **Trash node in the Folder panel's tree** — a system pseudo-folder; selecting it makes the File browser panel list the trashed files, where restore is offered. No new page or panel.
- Q: Who can see and restore a trashed file? → A: Anyone holding the **delete right on the file's original folder** (owners always included) — the same right that allowed trashing governs seeing and undoing it; trash is not siloed per person.
- Q: Which operations does a link row offer? → A: **Minimal** — preview (resolving the root) and **Remove link** only. Rename, move, and copy are performed on the root file's own row; they are unavailable on a link row.
- Q: What descriptive metadata does a copy carry? → A: The copy keeps the source's **title, group, and category**, but starts at the **designated initial status** — a new asset that hasn't been through any workflow yet (owner is the copying user, as already established).
- Q: Do link appearances occupy their root's name for folder-level name uniqueness (e.g., moving root "News.wav" into a folder holding a link to it)? → A: Yes, links reserve their root's name — but when the arriving file is that link's **own root**, the now-redundant link is **automatically replaced**: the link is removed, the root moves in, and the replacement is reported. A clash with a link to a *different* file is refused like any other collision.
- Q: Which folder right does each operation require — specifically, does taking a file out of a folder need write or delete? → A: **Write to reorganize**: rename = write; move = write on source + write on destination; copy and link-create = read on source + write on destination; remove link = write on the link's folder; trash and restore = delete on the original folder. The delete right stays reserved for trashing; reorganizing is not destruction.

## User Scenarios & Testing *(mandatory)*

Sprint 9 (feature 015) made files visible and got them into the system: the File browser panel shows a folder's files in three display modes, files can be imported and previewed, and named empty files can be created. Sprint 10 completes **day-to-day file management**: an authorized user can rename a file, move files between folders, copy a file (with its audio or as metadata only), link a file into another folder so it appears in both places, send multiple files to a recoverable trash — subject to deletion constraints — and restore them.

The primary actor is the authorized user working in the Web client's catalog surfaces (File browser panel, Folder panel tree). All operations respect the group-based permissions delivered in Sprint 8 (browse / read / write / delete per folder, owner never locked out) and follow the catalog's refresh-on-action freshness rule — changes are visible on the next listing refresh, no live push.

### User Story 1 - Rename a file (Priority: P1)

A user picks a file in the File browser panel and renames it: they invoke Rename on the file, edit the value, confirm, and every catalog surface shows the updated file from then on — including after signing out and back in.

**Why this priority**: Renaming is the smallest, most frequent file operation and the first thing missing once files exist (imported files carry whatever name the source file had). It is independently valuable and exercises the write path all other operations build on.

**Independent Test**: Rename an imported sample file → the new value shows in all three browser display modes and in the folder tree's file nodes → reload the app → the value persists.

**Acceptance Scenarios**:

1. **Given** a live file the user may modify, **When** the user renames it and confirms, **Then** the file's name (its unique label within the folder, per clarification) is updated and shown on every catalog surface after refresh, and persists across sessions. The title is not edited by Rename.
2. **Given** a rename that would collide with another live file's unique name in the same folder, **When** the user confirms, **Then** the rename is rejected with a clear message and nothing changes.
3. **Given** a file name or title containing Vietnamese diacritics, **When** it is renamed to another Vietnamese value, **Then** the value round-trips without corruption.
4. **Given** a user without the write right on the file's folder, **When** they view the file's actions, **Then** Rename is unavailable, and a direct attempt is denied without changing anything.

---

### User Story 2 - Move files between folders (Priority: P2)

A user selects one or more files in a folder and moves them to another folder they may write to. The files leave the source folder and appear in the destination with all metadata and audio intact.

**Why this priority**: Moving is the core re-organization operation — imported material lands in one folder and must be filed where it belongs. It builds directly on P1's write path and the existing folder tree.

**Independent Test**: Import a sample into folder A → move it to folder B → A no longer lists it, B lists it, its preview still plays and matches the source sample.

**Acceptance Scenarios**:

1. **Given** one or more selected files and a destination folder the user may write to, **When** the move is confirmed, **Then** the files no longer appear in the source folder and appear in the destination folder with every metadata field and the audio unchanged.
2. **Given** a moved file, **When** it is previewed in the destination folder, **Then** playback is identical to before the move.
3. **Given** a multi-file move where one file's unique name collides with a live file in the destination, **When** the move runs, **Then** the colliding file stays in the source folder and is reported with a reason, while the non-colliding files move — the outcome is clearly reported per file.
4. **Given** a user lacking the write right on the source or the destination folder, **When** they attempt a move, **Then** the operation is denied and nothing changes.

---

### User Story 3 - Multi-delete to trash and restore (Priority: P3)

A user selects several files and deletes them. After a confirmation, the eligible files disappear from all live catalog surfaces into a trash the user can open later to restore any of them to where they came from. Files that may not be deleted stay put, with the reason reported.

**Why this priority**: Safe deletion with recovery is the remaining pillar of day-to-day management and the sprint's explicit acceptance test ("multi-delete → blocked item → restore"). It ranks below rename/move only because those unlock organizing; this unlocks cleanup.

**Independent Test**: Select three files, one of which is blocked from deletion (a root file linked into another folder) → delete → two land in trash and vanish from the browser and tree, the blocked one remains with a reported reason → open trash → restore one file → it reappears in its original folder with metadata and audio intact.

**Acceptance Scenarios**:

1. **Given** a multi-selection of deletable files, **When** the user deletes and confirms, **Then** all of them disappear from every live catalog surface and appear in the trash.
2. **Given** a selection containing a file that may not be deleted (it is a root file linked into other folders, or the user lacks the delete right — per clarification), **When** the user deletes, **Then** the blocked file remains live and its reason is reported, while the deletable files are trashed — the per-file outcome is clearly presented.
3. **Given** the Trash node in the Folder panel's tree (per clarification), **When** the user selects it, **Then** the File browser panel lists the trashed files with at least their label, original folder, and deletion time.
4. **Given** a trashed file, **When** the user restores it, **Then** it reappears in its original folder with every metadata field and its audio intact, and disappears from the trash.
5. **Given** a trashed file whose original folder has since been deleted, or whose unique name now collides with a live file in that folder, **When** the user restores it, **Then** the restore is refused with a clear reason and the file stays in the trash.
6. **Given** a user without delete rights on a folder, **When** they select its files, **Then** Delete is unavailable, and a direct attempt is denied.

---

### User Story 4 - Copy a file (metadata + media, or metadata only) (Priority: P4)

A user copies a file to a folder (or into the same folder) in one of two modes: a **full copy** duplicating metadata and audio, or a **metadata-only copy** creating a new empty entry carrying the same descriptive metadata — like a named empty file, ready to receive audio later.

**Why this priority**: Copying supports reuse workflows (templates, variants) but is less frequent than rename/move/delete. The metadata-only mode complements the Sprint 9 "named empty file" concept.

**Independent Test**: Full-copy a BWF sample into another folder → the copy previews identically to the source; metadata-only-copy the same file → the new entry shows the empty-file distinction and carries the same descriptive metadata; rename the copy → the original is untouched.

**Acceptance Scenarios**:

1. **Given** a file with audio and a destination folder the user may write to, **When** the user makes a full copy, **Then** a new independent file exists in the destination whose title, group, and category match the source, whose status is the designated initial status (per clarification), and whose preview plays identically to the source.
2. **Given** the same file, **When** the user makes a metadata-only copy, **Then** the new entry carries the same metadata as a full copy (title, group, category; initial status) but no audio, and shows the catalog's existing empty-file distinction.
3. **Given** a copy whose unique name would collide in the destination (always the case when copying into the same folder), **When** the copy is made, **Then** the system gives the copy a distinct name derived from the source's by a predictable rule, and reports the name used.
4. **Given** a copy, **When** the copy or the original is later renamed, moved, or trashed, **Then** the other is unaffected.
5. **Given** the copying user, **When** the copy is created, **Then** that user is the copy's owner.

---

### User Story 5 - Link a file into another folder (Priority: P5)

A user links an existing file into a second folder. The file then appears in both folders, but there is only one real file: opening or previewing the link resolves to the root file, and metadata changes to the root show wherever it appears.

**Why this priority**: Linking enables shared material across folder structures without duplication, but depends conceptually on all prior operations and is the least frequent of the five.

**Independent Test**: Link a file from folder A into folder B → B lists it (visually marked as a link) → preview from B plays the root file's audio → rename the root in A → B shows the updated value after refresh → remove the link in B → the root file in A is untouched.

**Acceptance Scenarios**:

1. **Given** a file and a second folder the user may write to, **When** the user links the file there, **Then** the file appears in that folder's listings, visually distinguishable as a link, while remaining in its original folder.
2. **Given** a link, **When** it is opened or previewed, **Then** it resolves to the root file — the same audio and the same metadata, never a diverging copy.
3. **Given** a rename or metadata change to the root file, **When** any folder containing a link is refreshed, **Then** the updated values are shown there.
4. **Given** a link, **When** the user removes it, **Then** only that appearance disappears; the root file and any other links are untouched.
5. **Given** a root file that has links in other folders, **When** the user attempts to trash the root, **Then** the deletion is refused with the reason that links exist (per clarification — this is the deletion constraint); after the user removes every link, the root can be trashed normally.
6. **Given** a destination folder already holding a live entry with the root file's name, **When** the user attempts to link the file there, **Then** the link creation is refused with a clear reason — a link always displays its root's name and never carries a diverging one.

---

### Edge Cases

- What happens when an operation's target folder is deleted by another actor between selection and confirmation? → The operation fails with a clear message; nothing partial is left behind.
- What happens when a multi-file operation partially fails (some files blocked, some succeed)? → Eligible files complete, blocked files are reported per file with a reason; the user is never left guessing which files ended up where.
- What happens to an empty file (no audio) in each operation? → Rename/move/link/trash/restore behave identically; a "full copy" of an empty file simply produces another empty entry.
- What happens when a root file that has links is renamed or moved (from its own row)? → Allowed — links keep resolving to it; every folder listing a link shows the updated values on the next refresh.
- What happens when a root file is moved into a folder that already holds a link to it? → The redundant link is automatically removed and the root takes its place (per clarification); the replacement is reported. A name clash with a link to a *different* file is refused like any collision.
- What happens when a root file and its link are both selected in one multi-delete? → Each item is judged individually: removing the link is an appearance removal and succeeds; the root is trashed only if no other links remain after that removal, otherwise it is blocked and reported. The system never double-deletes or corrupts the root.
- What happens with Vietnamese names, titles, and folder labels in every operation? → Stored, displayed, and restored without corruption; collation and uniqueness follow the catalog's existing Vietnamese-aware rules.
- What happens at the supported scale (~100 files per folder, ~20 files in one multi-operation)? → Operations complete responsively and listings stay correct.
- What happens in the trash after a long time? → Nothing automatic this sprint — no auto-purge; permanent deletion is out of scope.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Authorized users MUST be able to rename a live file from the catalog surfaces where files are listed. Rename edits the file's **name** — its unique label within the folder (per clarification); the title is not editable in this feature. The renamed value MUST be visible on all catalog surfaces after refresh and persist across sessions.
- **FR-002**: A rename that would violate the catalog's existing uniqueness rule (live file names unique within a folder, case-insensitive, Unicode-normalized) MUST be rejected with a clear reason and MUST NOT change anything.
- **FR-003**: Authorized users MUST be able to move one or more selected files to another folder; moved files MUST keep their identity, all metadata, and their audio, and MUST appear only in the destination afterwards.
- **FR-004**: In a multi-file move, files whose unique name collides in the destination MUST stay in the source and be reported per file with a reason, while non-colliding files complete; the per-file outcome MUST be presented to the user. Exception (per clarification): when the collision is with a link whose root is the very file being moved, the redundant link MUST be removed automatically and the move MUST complete, with the replacement reported.
- **FR-005**: Authorized users MUST be able to copy a file to a chosen folder in two modes: **metadata + media** (audio is a faithful duplicate) and **metadata only** (no audio, showing the existing empty-file distinction). In both modes the copy carries the source's title, group, and category, starts at the designated initial status (per clarification), and is owned by the copying user.
- **FR-006**: A copy whose unique name would collide in the destination MUST be given a distinct name derived from the source's by a single predictable, documented rule, and the name used MUST be reported to the user. Copies MUST be fully independent of their source thereafter. A link, by contrast, always displays its root's name: creating a link where that name collides with a live entry MUST be refused with a clear reason. Link appearances reserve their root's name in the containing folder for uniqueness purposes (per clarification): a rename, move, or copy clashing with a link's shown name is refused like any collision — except when the arriving file is that link's own root, in which case the redundant link is removed automatically and the operation completes (reported to the user).
- **FR-007**: Authorized users MUST be able to link an existing file into another folder. The link MUST appear in that folder's listings on every catalog surface, visually distinguishable from ordinary files, while the root file remains in its own folder.
- **FR-008**: A link MUST always resolve to its root file — opening, previewing, or reading metadata through the link MUST reflect the root's current state (single source of truth; a link never diverges). A link row MUST offer only preview and **Remove link** (per clarification); rename, move, and copy MUST NOT be offered on a link row — they are performed on the root file's own row. Removing a link MUST remove only that appearance, leaving the root file and other links untouched.
- **FR-009**: Authorized users MUST be able to select multiple files and delete them to a recoverable trash (soft deletion). Trashed files MUST disappear from every live catalog surface (browser modes, folder tree, standalone pages) and MUST NOT block reuse of their unique name, consistent with the existing soft-delete rule.
- **FR-010**: Deletion MUST enforce the defined constraints (per clarification): a root file that is linked into other folders MUST NOT be trashable while any of its links exist, and files the user lacks the delete right for MUST NOT be trashable. A blocked file MUST remain live and be reported with its reason, without aborting the deletable remainder of the selection. Deleting a **link** from a listing removes only that appearance (per FR-008) — links themselves never enter the trash.
- **FR-011**: The trash MUST be presented as a dedicated **Trash node** in the Folder panel's tree (per clarification) — a system pseudo-folder, visually distinct from real folders, that cannot be renamed, deleted, moved, or used as a move/copy/link destination. Selecting it MUST make the File browser panel list the trashed files the user may see with at least their label, original folder, and deletion time. Visibility and restore of a trashed file are governed by the **delete right on its original folder** (owner always included, per clarification) — not by who performed the deletion. Restoring MUST return the file to its original folder with every metadata field and its audio intact. A restore whose original folder is deleted, or whose unique name now collides with a live entry, MUST be refused with a clear reason, leaving the file in the trash. No automatic purge occurs this sprint.
- **FR-012**: Every operation MUST enforce the Sprint 8 permission model with this mapping (per clarification): **rename** = write on the file's folder; **move** = write on the source folder + write on the destination folder; **copy** and **link creation** = read on the source folder + write on the destination folder; **remove link** = write on the folder holding the link; **trash** and **restore** = delete on the file's original folder. Owners are never locked out, and denied operations MUST return a defined denied result without exposing or changing protected content. Actions a user may not perform SHOULD not be offered on the surfaces they see.
- **FR-013**: All operations MUST follow the catalog's refresh-on-action freshness rule: outcomes are reflected on every catalog surface at the next listing refresh; no live push is introduced.
- **FR-014**: All textual values touched by these operations MUST handle Unicode/UTF-8 end to end (Vietnamese diacritics never corrupted), and all new user-facing text (menus, dialogs, trash surface, error and outcome reports) MUST be localized in English and Vietnamese.
- **FR-015**: The feature MUST ship test-first with at least one automated test and one documented manual scenario per user story (constitution Principles I and VIII), MUST be verified against the standard sample set — a full copy of the BWF and MPEG1L2 samples previews identically to its source (Principle II) — and every new or changed service interface MUST be reflected in the documented API contract in the same change set (Principle VI).

### Key Entities *(include if feature involves data)*

- **File entry** *(existing, extended)*: The catalog record for an audio asset. Gains lifecycle operations: rename, move (folder membership changes while identity is preserved), copy (spawns a new independent entry), soft-delete to trash, and restore. Uniqueness, ownership, permissions, and the empty-file distinction carry forward unchanged.
- **File link** *(new)*: An appearance of a root file in an additional folder. Carries no metadata or audio of its own — it resolves entirely to its root file. Can be created and removed independently; visually marked wherever listed.
- **Trash** *(new surface over existing soft-delete state)*: The collection of soft-deleted file entries, each remembering its original folder and deletion time, from which restore is possible while the entry remains trashed. Surfaced as a system **Trash node** in the folder tree whose contents are listed by the File browser panel; the node is not a real folder and accepts no file operations besides restore.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can complete any single-file operation (rename, move, copy, link, delete) from a file listing in at most 3 interactions before confirmation, and the outcome is visible on the acting surface within 2 seconds at the supported scale (~100 files per folder).
- **SC-002**: A full copy of each standard sample file (PCM, BWF, MPEG1L2) previews identically to its source; a metadata-only copy shows the empty-file distinction with 100% of descriptive metadata carried over.
- **SC-003**: A multi-delete of 20 files completes within 5 seconds; 100% of blocked files are reported with a reason and 0 blocked files are trashed.
- **SC-004**: 100% of restored files return to their original folder with every metadata field and their audio intact.
- **SC-005**: After any change to a root file, 100% of its link appearances show the updated values on the next refresh — links never display diverged data.
- **SC-006**: 100% of Vietnamese names and titles survive every operation (including trash and restore) without character corruption.
- **SC-007**: 100% of operations attempted without the required rights are denied without side effects, and all existing catalog capabilities (browse modes, import, preview, folder operations, workspaces) pass their existing automated tests unchanged.

## Assumptions

- **Sprint identity**: "Sprint 10" is Sprint Plan v2.1's "File operations: Rename / Move / Copy / Link / Trash" (item 12, merging v2 S12 + S13 + S14), dependent on Sprint 9 (feature 015, delivered). Feature 016 (folder tree inline files) explicitly deferred file actions to this sprint.
- **Surfaces**: The File browser panel is the primary surface for file operations (selection, context actions); the Folder panel's file nodes may expose the same actions where natural. Which exact affordance (context menu, toolbar, drag) is a design/planning decision, not fixed by this spec.
- **Multi-select scope**: Move and delete operate on multi-selections; rename is single-file; copy and link are specified single-file (multi-file copy/link may fall out naturally but is not required).
- **Name collisions**: Moves, renames, and link creations are rejected per colliding file (the user resolves manually); copies auto-receive a distinct derived name by one predictable rule — mirroring common file-manager behavior while respecting the catalog's uniqueness rule. Links never receive their own name because they always display the root's.
- **Trash granularity**: This sprint's trash covers **file entries**. Folder deletion keeps its existing Sprint 8 cascade behavior; a folder-level trash/restore UI is out of scope. Restoring a file whose folder is gone is refused rather than inventing a new location.
- **No purge, no retention policy**: Trashed files stay recoverable indefinitely this sprint; permanent deletion/emptying the trash is out of scope.
- **Rename vs title**: The plan's "rename title" wording is resolved (per clarification) as renaming the file's visible unique label — its name. Free-form title editing arrives with Sprint 11's metadata (AM) form, which is the natural editor for all descriptive fields.
- **History & status workflow are Sprint 11**: No operation history/audit surface and no status-driven automation ship here; status-based deletion protection was explicitly deferred to Sprint 11 (per clarification) — this sprint's deletion constraints are permissions and existing links only.
- **Ownership on copy**: The copying user owns the copy (it is a new asset they created — hence also its fresh initial status, per clarification); the original's owner is unchanged.
- **Concurrency**: Single-editor-style usage is assumed (consistent with the current single-account authentication); simultaneous conflicting operations by multiple actors only need safe failure (clear error, no partial corruption), not merge semantics.
