# Feature Specification: AM Form Metadata, File Status & History

**Feature Branch**: `018-metadata-status-history`

**Created**: 2026-07-07

**Status**: Draft

**Input**: User description: "do sprint 11" (Sprint Plan v2.1 — Sprint 11: AM form / Metadata, File status & History, item 12; merges v2 S15 + S16; depends on S9, S10)

## Clarifications

### Session 2026-07-07

- Q: Which fields does the AM form edit — only what the catalog already stores, or does Sprint 11 add new descriptive fields? → A: The **full item-12 field set**. The requirements document is not in the repository, so the spec uses a broadcast-standard (Dalet/Netia-style) interpretation agreed with the user: on top of the existing editable fields (title, group, category), the AM form adds **description/comment, author (reporter), editor, keywords, source (agency), language, and air/broadcast date** — to be validated against the requirements document at plan review.
- Q: Are manual status changes constrained by a lifecycle order (New → Ready → OnAir → Archived)? → A: **Free-form** — any user with the write right may set any status from any status. History records everything; discipline comes from audit, not transition rules. A state machine can be tightened in a later sprint without breaking this contract.
- Q: What defines a status migration rule (the plan's "move → auto status")? → A: **Deferred to Sprint 12** — this sprint ships manual status changes only; automatic migration on move lands with the Sprint 12 watch-folder/export work. The plan's own NFI note ("state machine & migration rules") is thereby resolved for S11 scope.
- Q: (follow-up) Where does the item-12 AM field list come from? → A: Use the broadcast-standard set above, documented as the item-12 interpretation and adjustable when the requirements document is checked.
- Q: What does a metadata-edit history entry record for each changed field? → A: The field's **previous and new value** — full audit detail, not just field names.
- Q: How is the keywords field shaped? → A: A **list of discrete keyword tags** — added/removed per term, duplicates within a file rejected (not one free-text string); enables precise keyword facets in Sprint 13 search.
- Q: Where does the user view a file's history? → A: In a **dialog opened from the file's actions** (context menu → History), independent of the Info panel; the Info panel carries the AM form only.
- Q: What precision does the air/broadcast date field carry? → A: **Date and time** — the exact scheduled/actual air moment, displayed consistently in the user's local time.
- Q: What values may the language field carry? → A: A **fixed choice list** — a system-seeded set of languages, pick-only (like statuses: listable, not user-manageable this sprint).

## User Scenarios & Testing *(mandatory)*

Sprints 9 and 10 made files visible, playable, and manageable: the File browser panel shows a folder's files, imports and previews them, and files can be renamed, moved, copied, linked, trashed, and restored. But a file's descriptive metadata is still write-once: except for the name (Sprint 10's Rename), no field can be edited after creation, a file's lifecycle status never changes, and nothing records who did what to a file. Sprint 11 closes this: it fills the Info panel with the **AM form** — open a file, see its full descriptive record, edit it, save it — introduces **manual status changes**, and starts the **file history**, the auditable trail of edits and status changes with their actor. (Automatic, move-triggered status migration is deferred to Sprint 12 per clarification.)

The primary actor is the authorized user working in the Web client's catalog surfaces (File browser panel, Folder panel tree, Info panel). All operations respect the group-based per-folder rights delivered in Sprint 8 (browse / read / write / delete, owner never locked out) as refined by Sprint 10 ("write to reorganize"), and follow the catalog's refresh-on-action freshness rule.

### User Story 1 - Open, edit & save a file's metadata (AM form) (Priority: P1)

A user selects a file in the File browser panel and opens its AM form in the Info panel. The form shows the file's full descriptive record — name, title, owner, group, category, status, the new descriptive fields (description, author, editor, keywords, source, language, air date), and the audio's technical properties. The user edits the editable fields (at last including the title, which has been read-only since it was introduced), saves, and every catalog surface reflects the change from then on — including after signing out and back in.

**Why this priority**: "Fill the Info panel: AM form fields; open/edit/save" is the sprint's headline. Editing the title was explicitly deferred here from Sprint 10, and every later feature (search facets in S13, status workflow, mobile browsing) reads this record. It is the smallest slice that delivers standalone value.

**Independent Test**: Import a sample file → open its AM form → edit the title to a Vietnamese value, fill in description and author, change its category → save → reopen the form and browse the folder: the new values show → reload the app → the values persist.

**Acceptance Scenarios**:

1. **Given** a live file the user may read, **When** they open its AM form, **Then** the form shows the file's current descriptive metadata (name, title, owner, group, category, status, description, author, editor, keywords, source, language, air date) and its technical audio properties (read-only), matching what the catalog stores.
2. **Given** a live file the user may modify, **When** they edit one or more editable fields and save, **Then** the saved values are shown on every catalog surface that displays them after refresh and persist across sessions with 100% fidelity.
3. **Given** a title, or any editable text field, containing Vietnamese diacritics, **When** it is saved, **Then** the value round-trips without corruption.
4. **Given** an edit that references a group, category, or language that does not exist, **When** the save is attempted, **Then** it is rejected with a clear message and the file is unchanged.
5. **Given** a user without the write right on the file's folder, **When** they open the AM form, **Then** the fields are visible but not editable, and a direct save attempt is denied without changing anything.
6. **Given** a save with a value that violates a field's rules (e.g. an over-length title, a malformed air date), **When** it is submitted, **Then** it is rejected with a clear, field-specific message and nothing is stored.
7. **Given** a file created before this feature (its new descriptive fields empty), **When** its AM form is opened, **Then** the empty fields show as empty and can be filled and saved like any other.

---

### User Story 2 - Change a file's status manually (Priority: P2)

A user picks a file and changes its lifecycle status (e.g. from New to Ready) from the file's actions or its AM form. The new status is visible everywhere the file appears, and the change is recorded with who made it and when.

**Why this priority**: The status is the workflow backbone of a broadcast catalog — downstream sprints (multi-mode open in S12, search in S13) filter and act on it. It builds directly on P1's editing path and gives the history (P3) its first mandatory event source.

**Independent Test**: Create a file (status New) → change its status to Ready → the file shows Ready in the browser and the AM form → the file's history shows the change with the acting user → reload → both persist.

**Acceptance Scenarios**:

1. **Given** a live file the user may modify, **When** they change its status to any other defined status and confirm, **Then** the file carries the new status on every catalog surface after refresh, and the change persists across sessions — transitions are free-form (any defined status from any status, per clarification).
2. **Given** a requested status change to a value that is not one of the defined statuses, **When** it is attempted, **Then** it is refused with a clear message and the file keeps its current status.
3. **Given** a file in a protected status (the on-air status, per assumption), **When** a user attempts to trash it, **Then** the operation is refused with a clear reason — completing the status-based deletion protection deferred from Sprint 10.
4. **Given** a user without the write right on the file's folder, **When** they view the file's actions, **Then** status change is unavailable, and a direct attempt is denied without changing anything.
5. **Given** a status change to the status the file already carries, **When** it is submitted, **Then** nothing changes and no history entry is produced.

---

### User Story 3 - View a file's history (Priority: P3)

A user opens a file's history from the file's actions (context menu → History, shown as a dialog, per clarification) and sees, in chronological order, what happened to the file: metadata edits and status changes, each with the acting user, the time, and — for status changes — the previous and new status.

**Why this priority**: History is the sprint's "track every file" half and turns the other stories' events into an auditable record. It is last only because it consumes the events the other stories produce — it is independently testable as soon as any one of them exists.

**Independent Test**: Edit a file's title, then change its status → open the file's history → both events are listed in order with the acting user and timestamps → reload → the history is unchanged.

**Acceptance Scenarios**:

1. **Given** a file that has had metadata edits and status changes, **When** its history is viewed, **Then** every change appears in chronological order, each entry carrying the acting user, the time, and — for status changes — the previous status and the new status.
2. **Given** a metadata save that changed several fields at once, **When** the history is viewed, **Then** the save appears as one entry identifying each changed field with its previous and new value.
3. **Given** a user with the read right on the file's folder, **When** they open the file's history, **Then** it is viewable; **and given** a user without the read right, **Then** it is not.
4. **Given** history entries recorded in one session, **When** they are read in a later session, **Then** they are returned intact — history entries are never edited or deleted by users.
5. **Given** a copy created from a source file (Sprint 10), **When** the copy's history is viewed, **Then** it starts with the copy's own creation — it does not inherit the source file's history.

---

### Edge Cases

- What happens when the AM form is opened on a link row (Sprint 10 links)? → It shows the **root file's** record; there is only one record however many folders it appears in. Whether edits are offered follows the root file's folder rights, consistent with Sprint 10's "operations happen on the root" rule.
- What happens when a trashed file's metadata or status is edited? → Refused: trashed files are immutable until restored. Their history remains viewable to whoever can see them in the trash.
- What happens when two users save the AM form for the same file at nearly the same time? → Both saves are applied in arrival order (last write wins per field-set saved) and **both** appear in the history with their actors, so nothing is lost silently.
- What happens when a file is renamed (Sprint 10 Rename)? → The name is edited by the Rename operation, not the AM form (the form shows it read-only); the rename is recorded in the file's history like any other metadata change.
- What happens to the history when its file is trashed and restored? → Trash and restore themselves are visible as history events, and the history survives the round trip intact.
- What happens when a status is changed on a file whose group/category references were edited concurrently to invalid values? → Reference validity is checked at each save independently; an invalid save is rejected without affecting the other.
- What happens to files that existed before this feature? → Their history starts empty and accumulates from the first post-release change; their new descriptive fields start empty; the AM form and status changes work on them like on any file.
- What happens to Vietnamese values in history entries (e.g. an old title in a fields-changed record)? → Stored and displayed without corruption, end to end.
- What happens when a file is moved between folders? → Its status does not change (automatic migration is Sprint 12); the move is recorded in the file's history.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST present, for any live file the user may read, a single descriptive record (the AM form) showing the file's current metadata — name, title, owner, group, category, status, description, author, editor, keywords, source, language, air date — and its technical audio properties; technical properties, name, and owner are read-only in the form.
- **FR-002**: Users with the write right on the file's folder MUST be able to edit and save the AM form's editable fields: title, group, category, description/comment, author (reporter), editor, keywords, source (agency), language (picked from the system's seeded language list), and air/broadcast date-time (the exact air moment, date and time, shown in the user's local time). The new descriptive fields are optional (may be empty). Keywords are a list of discrete tags: terms are added and removed individually, and the same term (case-insensitive, Unicode-normalized, consistent with the catalog's name rules) MUST NOT appear twice on one file.
- **FR-003**: A saved edit MUST be visible on every catalog surface that displays the field on the next refresh and persist across sessions with 100% fidelity, including Vietnamese diacritics.
- **FR-004**: A save MUST be rejected as a whole, with a clear field-specific message and no change stored, when any submitted value violates its field rules (over-length, malformed date, empty where required) or references a group, category, or language that does not exist.
- **FR-005**: Users with the write right MUST be able to change a file's status manually to any other defined status (free-form transitions, per clarification); a value outside the defined status set MUST be refused with a clear message.
- **FR-006**: Trashing a file in a protected status MUST be refused with a clear reason (the status-based deletion constraint deferred from Sprint 10); restore and other rights-checks are unchanged.
- **FR-007**: Every effective status change MUST be recorded with the previous status, the new status, the acting user, and the time. A change to the status the file already carries is a no-op and records nothing.
- **FR-008**: Every effective metadata change — AM form saves and Sprint 10 renames — MUST be recorded as one history entry per save, with the acting user, the time, and, for each changed field, its previous and new value.
- **FR-009**: The system MUST present a file's history in chronological order to users with the read right on the file's folder; history entries MUST NOT be user-editable or user-deletable.
- **FR-010**: All Sprint 11 operations MUST enforce the established rights model — read to view the AM form and history, write to edit metadata and change status, owner always allowed — denying unpermitted attempts without changing or exposing anything.
- **FR-011**: The AM form, status changes, and history MUST resolve link appearances to the root file's single record; trashed files MUST be immutable (no metadata or status edits) until restored, while remaining viewable to whoever may see them in the trash.
- **FR-012**: A copy (Sprint 10) MUST begin its own history at its creation and MUST NOT inherit the source file's history.
- **FR-013**: Moving a file MUST NOT change its status (automatic status migration is out of scope, deferred to Sprint 12) and MUST be recorded in the file's history.

### Key Entities

- **File entry (extended)**: the existing catalog record for an audio asset; this feature makes its descriptive fields editable after creation, adds the new optional descriptive fields (description, author, editor, keywords, source, language, air date), and makes its status mutable.
- **Status lifecycle**: the fixed, seeded set of statuses (initial status designated); transitions are free-form for authorized users, and the protected status blocks trashing.
- **Language (reference value)**: a fixed, system-seeded set of languages the AM form's language field picks from; listable but not user-manageable this sprint (same regime as statuses).
- **History entry**: an immutable record of one change to one file — its kind (metadata edit, status change, rename, move, trash, restore, creation), the acting user, the time, and kind-specific detail (changed fields with previous/new values; previous/new status).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can open a file's AM form, edit a field, and save in under 1 minute, and 100% of saved values are returned intact — including Vietnamese text — in the same and in later sessions.
- **SC-002**: 100% of effective status changes appear in the file's history with the correct actor, time, and previous/new status; no status change ever occurs without a matching history entry.
- **SC-003**: 100% of unpermitted attempts (view without read; edit or status change without write) are denied without any stored change and without exposing protected content.
- **SC-004**: 100% of files in a protected status refuse trashing with a reason the user can act on; no protected file reaches the trash.
- **SC-005**: Opening the AM form or the history for a file shows current data within 2 seconds under normal working conditions.

## Assumptions

- The AM field set (description, author, editor, keywords, source, language, air date, on top of the existing fields) is the agreed broadcast-standard interpretation of item 12; it MUST be checked against the requirements document at plan review and adjusted there if it differs (see Clarifications).
- The rights model carried from Sprints 8/10 applies unchanged: read = view AM form and history; write = edit metadata and change status; delete stays reserved for trash/restore; the owner is never locked out. No new right is introduced.
- The catalog's refresh-on-action freshness rule (no live push) continues to apply to metadata, status, and history.
- The file's **name** remains edited exclusively through the Sprint 10 Rename operation (with its uniqueness rules); the AM form shows it read-only. The **title** becomes editable here, as deferred from Sprint 10.
- The status set remains the fixed, system-defined seeded set from Sprint 8 (initial status designated); this sprint does not make the set user-manageable and imposes no transition order (per clarification).
- The language list is seeded with Vietnamese and English initially; extending the list is later administrative work, not user-facing this sprint.
- "Protected status" is the on-air status; only it blocks trashing this sprint.
- Automatic, move-triggered status migration is out of scope and deferred to Sprint 12 (per clarification); the plan's S11 acceptance item "move → auto status" moves with it.
- History starts at this feature's release: pre-existing files begin with an empty history; creation, move, trash, and restore events are recorded from now on where the operations run through the catalog.
- The single authorized account from Sprint 0 continues to act on behalf of end users; "actor" in history means the authenticated user identity available today.
- The Info panel already exists as a registered placeholder in the shell (right-side inspector); this sprint fills it with the AM form, consistent with the plan's fill-panels-in-place principle. History is not part of the Info panel — it opens as a dialog from the file's actions (per clarification).
