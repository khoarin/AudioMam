# Feature Specification: Data Model & Folder Management (Sprint 1)

**Feature Branch**: `002-data-model-folder-management`

**Created**: 2026-06-18

**Status**: Draft

**Input**: User description: "read sprint 1 in plan.md and do the sprint" + "you can refer to
Dalet software to know how to organize that"

## Clarifications

### Session 2026-06-18

- Q: When deleting a non-empty folder (containing subfolders/files), what should happen? → A:
  Soft-delete to a recoverable trash — the folder and its contents are removed from their
  location but remain recoverable (a minimal non-destructive delete is brought into Sprint 1;
  the full multi-file trash management UI/workflow remains Sprint 7).
- Q: Is "category" (classification) a flat value or a hierarchical taxonomy? → A: A hierarchical
  parent/child taxonomy tree (Dalet-style), distinct from the storage folder tree; a file
  references exactly one category node. (Modeled as a tree now to avoid a later data migration;
  early UI MAY present it flat.)
- Q: How does a folder/file owner's access relate to the granted access rights? → A: The owner
  always implicitly holds full rights (browse/read/write/delete) and cannot be locked out;
  permission evaluation is "owner ⇒ allow; otherwise evaluate granted/inherited rights."
- Q: Which file metadata fields are required at creation vs optional? → A: Name and owner are
  required; group, category, and status are optional and take sensible defaults (e.g., the
  owner's primary group, an "uncategorized" category node, and an initial status).
- Q: What scale should Sprint 1 target for acceptance? → A: Small tier — up to ~100 items per
  folder, folder-tree nesting depth ≤10, ~10k files total. Larger-scale load targets remain the
  Hardening phase (H1).
- Q: How is folder-name uniqueness within a parent compared? → A: Case-insensitive and
  Unicode-normalized — names that differ only by letter case, or that are canonically-equivalent
  diacritic forms (composed vs. decomposed Vietnamese), are treated as the same name.

## User Scenarios & Testing *(mandatory)*

Sprint 1 builds the data foundation the whole system plugs into. It defines how content is
organized (folders), what content is (files and their metadata), and who the actors are
(users, groups) along with basic access rules — and it makes those structures durable so they
can be created, read back, and reused by every later sprint. The primary actors are the
authorized account from Sprint 0 (acting on behalf of end users) and the engineering streams
(Web UI in Sprint 3, search in Sprint 15, mobile, AI) that build on this data model.

This sprint delivers the data model and folder-management capabilities at the system's service
level, exercised programmatically and through the documented contract. The end-user folder-tree
**user interface is delivered in Sprint 3** and is out of scope here; bringing actual audio
media into files (import/decode) is **Sprint 4**.

The organization of folders, classification, metadata, permissions, and status follows the
conventions of the broadcast media-asset-management systems this product interoperates with —
notably **Dalet** (referenced throughout `plan.md` for Dalet Galaxy PCM formats, Dalet-standard
XML export, and watch-folder interop) and **Netia**. Concretely, the model borrows four
Dalet-style organizing ideas: (1) a navigable **folder tree** for storing and browsing content,
distinct from (2) a **classification** value (category) that lets the same asset be found by
how it is classified; (3) **group/role-based access rights granted per folder** with
action-level granularity (browse, read, write, delete); and (4) an asset **status lifecycle**.
These conventions are adopted at the data-model level so the system maps cleanly onto Dalet/Netia
when real interoperability and watch-folder XML export are built later (S11). This sprint does
**not** build any Dalet/Netia integration; it only shapes the data so that integration is
unobstructed.

### User Story 1 - Organize content in a folder hierarchy (Priority: P1)

An authorized user creates a tree of folders (a root structure and nested child folders),
opens any folder to see what it contains, and deletes folders that are no longer needed — and
when the structure is read back later, it returns with the exact same shape and names.

**Why this priority**: This is the Sprint 1 deliverable and independent test in the plan
("Create/delete/open/browse folders works" → "Create a folder tree → read it back with correct
structure"). It is the smallest viable slice that delivers value: without a durable folder
hierarchy, files have nowhere to live and no later file-management, search, or editing sprint
can proceed.

**Independent Test**: Create a multi-level folder tree, then retrieve it in a fresh session and
confirm every parent-child relationship and name matches what was created; delete a folder and
confirm it (and its handling of contents) behaves as specified.

**Acceptance Scenarios**:

1. **Given** an authorized user, **When** they create a root folder and several nested child
   folders, **Then** the folders are created and the resulting tree is retrievable with the
   correct hierarchy and names.
2. **Given** an existing folder tree, **When** the user opens/browses a folder, **Then** the
   system returns that folder's direct contents (its subfolders and files).
3. **Given** an existing folder (possibly non-empty), **When** the user deletes it, **Then** it
   and its contents are soft-deleted together (recoverable) and no longer appear when its parent
   is browsed.
4. **Given** a folder tree was created earlier, **When** it is read back in a later/separate
   session, **Then** its structure and names are returned intact with no loss or corruption.

---

### User Story 2 - Represent files and their metadata (Priority: P2)

The system records files as data entries that live inside folders and carry descriptive
metadata — at minimum a name/title, an owning user, a group, a category, and a status — so that
later sprints (import, search, status lifecycle, the editor) have a consistent shape of data to
read and extend.

**Why this priority**: "Data model (file, folder, metadata, user, group, category, status)" is
core to this sprint, but the demoable acceptance test centers on the folder tree (P1). The file
and metadata model is the foundation later sprints depend on, so it ranks just below folders.
Actual audio media inside a file (decode/playback) arrives in Sprint 4; this sprint covers the
file record and its metadata, not its audio content.

**Independent Test**: Create a file entry inside a folder with all its metadata fields, then
retrieve it and confirm every field (name, title, owner, group, category, status) is returned
intact; confirm the file is listed when its containing folder is browsed.

**Acceptance Scenarios**:

1. **Given** an existing folder, **When** a file entry is created within it with its metadata,
   **Then** the file is stored, associated with that folder, and retrievable with all metadata
   fields intact.
2. **Given** a stored file entry, **When** its containing folder is browsed, **Then** the file
   appears in that folder's contents.
3. **Given** a file's metadata references a user, group, category, and status, **When** the file
   is retrieved, **Then** those references resolve to valid, defined reference values.

---

### User Story 3 - Basic access permissions (Priority: P3)

Access to folders and files is governed by basic rules based on ownership and group membership,
so a user can only view or modify content they are permitted to, and unauthorized attempts are
denied.

**Why this priority**: "Basic permissions" is listed in the sprint's work, but the headline
deliverable and demo (folder create/read-back) do not require it, and full multi-user account
management/SSO remains a later concern. It is necessary groundwork for a multi-user system but
the lowest of the three priorities for this sprint.

**Independent Test**: Grant a group browse/read rights (but not write/delete) on a folder,
then attempt each action as a member (read allowed, delete denied) and as a non-member (all
denied), and confirm each outcome — including that a child folder inherits the parent's rights.

**Acceptance Scenarios**:

1. **Given** a folder with read rights granted to a group, **When** a member of that group reads
   the folder or its files, **Then** the operation is allowed.
2. **Given** the same folder where the group lacks delete rights, **When** a member attempts to
   delete it, **Then** the operation is denied.
3. **Given** the same folder, **When** an actor who is not in any granted group requests any
   action, **Then** the operation is denied and the content is not exposed.
4. **Given** a child folder with no explicit rights, **When** access is evaluated, **Then** it
   inherits its parent folder's rights.

---

### Edge Cases

- What happens when a user tries to delete a non-empty folder (one containing subfolders or
  files)? → The folder and its contents are **soft-deleted together** (recoverable) and disappear
  from the parent listing as a unit; nothing is left orphaned or in a partial state.
- What happens when a folder is created with a name that already exists under the same parent
  (including a name differing only by case or by Unicode diacritic encoding)? → The
  case-insensitive, Unicode-normalized uniqueness check rejects it rather than silently creating
  an ambiguous duplicate.
- What happens with an empty, whitespace-only, or excessively long folder/file name? → It is
  rejected with a clear, locale-independent error rather than stored in an invalid state.
- How does the system handle Vietnamese folder/file names with diacritics? → They are stored and
  retrieved without character corruption (Unicode/UTF-8 end to end).
- What happens when a user browses or operates on a folder/file that does not exist or that they
  are not permitted to access? → The system returns a defined not-found / denied result without
  exposing protected content.
- How deep may a folder hierarchy nest, and what happens at the limit? → The system supports
  nesting up to **depth 10**; attempting to create a folder deeper than the limit is rejected
  with a clear error rather than failing unexpectedly.
- What happens when two requests try to create the same-named folder under the same parent at
  the same time? → The uniqueness rule still holds; at most one succeeds.
- What happens when a child folder defines its own access rights that differ from its parent? →
  The explicit child rights override the inherited parent rights for that subtree, predictably.
- What happens when an actor has read but not write/delete rights on a folder? → Read succeeds
  while write/delete are denied (action-level granularity is enforced, not all-or-nothing).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST allow an authorized user to create folders, including nested child
  folders, forming a multi-level hierarchy (tree) with parent-child relationships.
- **FR-002**: The system MUST distinguish a root/shared folder structure from personal folders,
  so later sprints can present "create root tree" and "create personal folder" behaviors.
- **FR-003**: The system MUST allow opening/browsing a folder to list its direct contents — its
  child folders and the file entries it contains.
- **FR-004**: The system MUST allow deleting a folder via **soft-delete**: the folder and all of
  its contents (subfolders and files) are removed from their location but remain **recoverable**
  rather than permanently destroyed. The deleted items MUST no longer appear when their former
  parent is browsed. (The full multi-file trash-management workflow and restore UI are Sprint 7;
  Sprint 1 provides the minimal recoverable-delete behavior the model needs.)
- **FR-005**: Folder structures MUST persist durably and be retrievable with their full
  hierarchy and names intact across separate sessions and system restarts (the create →
  read-back round trip).
- **FR-006**: The system MUST enforce folder-name uniqueness within the same parent folder using a
  **case-insensitive, Unicode-normalized** comparison (names differing only by letter case, or
  that are canonically-equivalent Vietnamese diacritic forms, count as duplicates), and MUST
  reject empty, whitespace-only, or over-length names with a clear, locale-independent error.
- **FR-007**: The system MUST represent files as data entries that belong to exactly one folder
  and can be retrieved as part of that folder's contents.
- **FR-008**: The system MUST associate metadata with each file entry, including at minimum: a
  file name and title, an owning user, a group, a category (classification), and a status. At
  creation, **name and owning user are required**; **group, category, and status are optional and
  MUST take sensible defaults** when omitted (e.g., the owner's primary group, an "uncategorized"
  category node, and an initial status). The metadata model MUST be extensible — fields can be
  added in later sprints without reshaping the model — following the schema-driven asset-metadata
  approach of the reference systems (Dalet).
- **FR-009**: The system MUST define the reference data the metadata depends on — users, groups,
  categories, and statuses — such that a file's metadata references resolve to valid values.
  **Categories MUST form a hierarchical (parent/child) taxonomy tree**, distinct from the storage
  folder tree; each file references exactly one category node.
- **FR-010**: The system MUST enforce access permissions on folders and files as **group/role-based
  access rights granted per folder**, with at least the action-level distinctions browse, read,
  write, and delete (Dalet-style per-node security). A folder's access rights MUST apply to the
  files it contains, and child folders MUST inherit their parent's rights unless explicitly
  overridden. The **owner of a folder/file always implicitly holds full rights**
  (browse/read/write/delete) and cannot be locked out; permission evaluation is "owner ⇒ allow;
  otherwise evaluate granted and inherited rights." Operations by actors without the required
  right MUST be denied without exposing protected content.
- **FR-011**: All folder and file textual data (names, titles, metadata) MUST handle
  Unicode/UTF-8 end to end so Vietnamese text with diacritics is stored and retrieved without
  corruption (carried forward from Sprint 0, FR-013).
- **FR-012**: The folder-management and data-model capabilities MUST be exposed through the
  project's documented API contract under `docs/api/` (OpenAPI source of truth) so the Sprint 3
  Web UI, search, mobile, and other streams build against an agreed interface rather than
  reshaping it (per constitution Principle VI).
- **FR-013**: The data model MUST be general enough to serve the broader multi-module system
  (not the Editing module alone), so later sprints extend it rather than redefine it (carried
  forward from Sprint 0, FR-012).
- **FR-014**: Sprint 1 MUST ship with at least one automated test and at least one documented
  manual test scenario covering the folder create → read-back path (per constitution
  Principle I), with tests written test-first (per constitution Principle VIII).
- **FR-015**: The folder, classification (category), metadata, and status model MUST be organized
  so it maps cleanly onto the Dalet/Netia conventions the product interoperates with, so that the
  later watch-folder export with Dalet-standard XML (S11) can be produced from this model without
  reshaping it. (This sprint defines the data shape only; no Dalet/Netia integration is built.)

### Key Entities *(include if feature involves data)*

- **Folder**: A named container in a hierarchy; has a parent (except a root), zero or more child
  folders, and zero or more files. Distinguishes root/shared from personal folders. Carries
  ownership for permission purposes.
- **File (entry)**: A data record that belongs to exactly one folder and carries metadata. In
  Sprint 1 this is the catalog record; actual audio media content (decode/playback) is Sprint 4.
- **Metadata**: The descriptive attributes of a file — name, title, owning user, group, category,
  and status.
- **User**: An actor that can own folders/files and to whom permissions apply. Full multi-user
  account provisioning/SSO remains out of scope; this is the data-model representation.
- **Group**: A collection of users used to grant shared access to folders/files (the unit that
  Dalet-style per-folder access rights are granted to).
- **Access Right**: A grant of an action (browse, read, write, delete) over a folder to a user or
  group; applies to the folder's files and is inherited by child folders unless overridden.
- **Category**: A node in a **hierarchical classification taxonomy** (parent/child tree),
  Dalet-style and distinct from the storage folder the file lives in. A file references exactly
  one category node; the taxonomy is reference data shared across files.
- **Status**: A lifecycle state value applied to a file via its metadata, modeling the asset
  workflow state of the reference systems (the status state machine and folder-based migration
  transitions are defined in a later sprint, S10).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can create a multi-level folder tree and read it back with 100% structural
  fidelity — every parent-child relationship and every name matches what was created (the
  documented Sprint 1 independent test passes).
- **SC-002**: Folders and file entries created in one session remain retrievable, intact, in a
  later separate session and after a system restart (durable persistence).
- **SC-003**: 100% of Vietnamese folder/file names and metadata with diacritics are stored and
  retrieved with no character corruption.
- **SC-004**: A file entry created with all of its metadata fields (name, title, owner, group,
  category, status) can be retrieved with 100% of those fields intact.
- **SC-005**: 100% of access attempts by non-permitted actors to a protected folder/file are
  denied, and no protected content is exposed in the response.
- **SC-008**: Action-level access rights are enforced correctly: for every (actor, folder,
  action) combination tested across browse/read/write/delete — including the owner (always
  allowed), inherited rights, and explicitly-overridden child folders — the allow/deny outcome
  matches the expected rights 100% of the time.
- **SC-006**: Browsing a folder containing up to ~100 items returns its direct contents within 2
  seconds under normal staging conditions, with the system holding a catalog of ~10,000 files and
  a folder tree up to 10 levels deep.
- **SC-007**: The system sustains at least 10 concurrent authorized users performing folder and
  file operations without errors or noticeable degradation (carried forward from Sprint 0,
  SC-007).

## Assumptions

- **Sprint identity**: "Sprint 1" is the master roadmap (`plan.md`) sprint "Data model & folder
  management (Platform)". An earlier Sprint 0 artifact referred to a later "Sprint 4" for the
  real database; this spec resolves that by requiring **durable round-trip persistence as a
  behavior** (SC-001/SC-002) and leaving the **storage technology and its introduction timing as
  a planning decision** (`/speckit-plan`). The spec stays technology-agnostic about how
  persistence is implemented.
- **Scope boundary — no end-user UI this sprint**: Sprint 1 delivers the data model and
  folder-management capabilities at the service/contract level. The Web folder-tree **UI is
  Sprint 3** (depends on S1 + S2) and the UI foundation/theme is Sprint 2. Bringing actual audio
  media into files (drag-drop import, decode, preview/playback) is **Sprint 4**.
- **Authentication**: The single hardcoded credential from Sprint 0 carries forward. "User" and
  "Group" exist in this sprint as data-model entities and for permission rules; full multi-user
  account management, provisioning, and SSO remain out of scope and are a later decision.
- **Status lifecycle**: This sprint defines "status" as a metadata field/value. The status state
  machine, transition conditions, and folder-based migration rules are defined in a later sprint
  (S10), not here.
- **Search**: Indexing and full-text/Vietnamese search are out of scope (Sprint 15); this sprint
  only ensures the data model can later be indexed.
- **Sample media**: Because Sprint 1 covers file catalog records and metadata rather than audio
  decoding, it does not consume the PCM/BWF/MPEG1L2 audio fixtures; the standard sample set
  applies from Sprint 4 onward when actual media is handled (constitution Principle II). Vietnamese
  text (Unicode/diacritics) in names and metadata is exercised in this sprint.
- **Non-destructive deletion**: Per the clarification, Sprint 1's folder deletion is a
  **soft-delete** (folder + contents become recoverable rather than permanently destroyed). Only
  the minimal recoverable-delete behavior is in scope here; the full multi-file trash management,
  selection, constraints, and restore UI/workflow remain Sprint 7.
- **Reference model (Dalet/Netia)**: The user directed that the organization "refer to Dalet
  software." Dalet is used here as a **conceptual reference** for the data model — a navigable
  folder tree, classification (category) separate from storage, schema-driven extensible asset
  metadata, group/role-based per-folder access rights with action granularity, and an asset
  status lifecycle. No Dalet/Netia product, API, or integration is built or required in this
  sprint; the only commitment is that the data shape maps cleanly onto these conventions so the
  later Dalet-standard XML / watch-folder export (S11) is unobstructed (FR-015). The concrete
  Dalet/Netia field mapping and integration depth remain a "Needs further investigation" item for
  S11, per `plan.md`.
- **Dependencies**: Sprint 1 depends on Sprint 0 (the authenticated skeleton, logging,
  feature-flag mechanism, repository layout, and CI gate are already in place).
