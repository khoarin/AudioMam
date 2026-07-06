# Feature Specification: Data Model Completion — Files, Reference Data & Permissions (Sprint 8)

**Feature Branch**: `014-data-model-completion`

**Created**: 2026-07-06

**Status**: Draft

**Input**: User description: "do sprint 8" (Sprint Plan v2.1 — Sprint 8: Data model, storage & Folder tree panel; the folder tree and its UI were already delivered in features 002/004, so this feature closes the sprint's remaining gaps: file catalog entries with metadata, the reference data they depend on — groups, categories, statuses — and per-folder permissions)

## Clarifications

### Session 2026-07-06

- Q: Who may manage permission grants and reference data (groups, categories, statuses) in this
  sprint? → A: The folder owner grants/revokes rights on their own folders; reference data is
  open to any authorized user for now (dedicated administrator roles arrive with the later
  multi-user/SSO work).
- Q: Is updating a file entry's metadata in scope this sprint? → A: No — create and read only;
  metadata mutation arrives with Sprint 10 (rename/move) and Sprint 11 (AM form / status).
- Q: Are statuses a fixed system-defined set or user-manageable reference data? → A: Fixed,
  system-defined set seeded at setup; listable but not user-manageable this sprint (the Sprint 11
  state-machine work owns any evolution of the set).
- Q: Is a restore-from-soft-delete operation exposed this sprint? → A: No — soft-deleted data is
  retained recoverably in storage, but no restore operation ships until the Sprint 10 trash
  feature.
- Q: May two file entries in the same folder share a name? → A: No — file names MUST be unique
  within their folder, using the same case-insensitive, Unicode-normalized comparison as folder
  names (supersedes the earlier duplicates-allowed default). Folder-name uniqueness within a
  parent remains as already delivered.
- Q: What is the maximum folder nesting depth? → A: **3 levels** (tightened from the depth-10
  tier carried from feature 002); creating a folder deeper than level 3 is rejected with a clear
  error. This sprint updates the existing folder rule accordingly.

## User Scenarios & Testing *(mandatory)*

Sprint 8 completes the platform's data backbone. The folder hierarchy — creating, renaming, deleting, browsing folders, in the UI and durably stored — already works (delivered by features 002 and 004). What is still missing is everything the rest of Phase R2 builds on top of that hierarchy:

1. **File catalog entries** — the records that represent audio assets inside folders, carrying descriptive metadata (name, title, owner, group, category, status). Sprint 9's file browser, and every later file operation, needs these records to exist and round-trip reliably.
2. **Reference data** — the values that metadata points at: user groups (with membership), a hierarchical classification taxonomy (categories), and a defined set of file lifecycle statuses, each with sensible defaults.
3. **Access permissions** — group-based rights (browse / read / write / delete) granted per folder, inherited down the tree, with owners never locked out, enforced on folder and file operations.

The primary actors are the authorized account from Sprint 0 (acting on behalf of end users) and the downstream engineering streams — the Sprint 9 file browser, search (S13), mobile, and AI — that consume this data model. This sprint delivers these capabilities at the service/contract level; the file browser **UI is Sprint 9** and is out of scope here. Actual audio media inside a file (import, decode, preview) is also Sprint 9.

The model follows the broadcast media-asset-management conventions this product interoperates with (Dalet, Netia), as already established and clarified in feature 002: classification distinct from storage location, group-based per-folder rights with action granularity, and an asset status lifecycle. Decisions clarified there — soft-delete, hierarchical taxonomy, "owner ⇒ allow" evaluation, creation defaults, Unicode-normalized uniqueness — carry forward unchanged (see Assumptions).

### User Story 1 - Catalog files with metadata inside folders (Priority: P1)

An authorized user creates a file entry inside a folder — giving at minimum a name — and the system stores it with its full descriptive metadata: name, optional title, the creating user as owner, and sensible defaults for group, category, and status when not supplied. The entry appears when its folder is browsed, is retrievable with every field intact in a later session, and is soft-deleted together with its folder.

**Why this priority**: File entries are the critical path — Sprint 9 (file browser, import, preview) cannot start without them, and the sprint's headline purpose is "the data backbone everything plugs into." This is the smallest slice that delivers standalone value: a working file catalog inside the existing folder tree.

**Independent Test**: Create a file entry in an existing folder supplying only a name; retrieve it and confirm owner, group, category, and status were defaulted correctly; browse the folder and see the entry listed; read it back in a fresh session with 100% field fidelity; soft-delete the folder and confirm the entry disappears with it (recoverably).

**Acceptance Scenarios**:

1. **Given** an existing folder, **When** an authorized user creates a file entry supplying only a name, **Then** the entry is stored in that folder with the creating user as owner and defaults applied for group (owner's primary group), category (the "uncategorized" node), and status (the initial status).
2. **Given** an existing folder, **When** a file entry is created with all metadata fields supplied (name, title, group, category, status), **Then** it is retrievable with every field exactly as supplied.
3. **Given** a folder containing file entries and subfolders, **When** the folder is browsed, **Then** its direct contents list both the subfolders and the file entries.
4. **Given** file entries created in one session, **When** they are read back in a later, separate session, **Then** every metadata field is returned intact.
5. **Given** a folder containing file entries, **When** the folder is soft-deleted, **Then** its file entries are soft-deleted with it (recoverable, nothing orphaned) and no longer appear anywhere a live folder is browsed.
6. **Given** a file-entry name that is empty, whitespace-only, or over-length, **When** creation is attempted, **Then** it is rejected with a clear, locale-independent error and nothing is stored.

---

### User Story 2 - Reference data: groups, category taxonomy, statuses (Priority: P2)

The system defines the reference data that file metadata points at: user groups with membership (each user having a primary group), a hierarchical parent/child category taxonomy distinct from the storage folder tree, and a defined set of file lifecycle statuses including a designated initial status. File metadata may only reference values that exist, and reference values that are in use cannot be removed out from under the files that point at them.

**Why this priority**: Reference data gives the P1 file entries meaning and integrity — defaults must come from somewhere, and dangling references would poison every later sprint (search facets, status workflow, permissions by group). It ranks below P1 only because a minimal seeded set of defaults is enough to make P1 testable on its own.

**Independent Test**: Build a small category taxonomy (parent with children), create a group with members, list the defined statuses; create files referencing each; then confirm invalid references are rejected and an in-use category cannot be deleted.

**Acceptance Scenarios**:

1. **Given** an authorized user, **When** they create category nodes under a parent node, **Then** the taxonomy is retrievable as a tree with the correct hierarchy and names, distinct from the storage folder tree.
2. **Given** a defined group with member users, **When** a member creates a file without specifying a group, **Then** the file's group defaults to that user's primary group.
3. **Given** the defined status set, **When** statuses are listed, **Then** the set is returned including the designated initial status, and a file can be created carrying any one of them.
4. **Given** a file-entry creation request referencing a group, category, or status that does not exist, **When** it is submitted, **Then** it is rejected with a clear error and nothing is stored.
5. **Given** a category node referenced by at least one live file, or one that has child nodes, **When** its deletion is attempted, **Then** the deletion is refused with a clear error explaining why.
6. **Given** category nodes created in one session, **When** the taxonomy is read back in a later session, **Then** the tree structure and names are returned intact.

---

### User Story 3 - Group-based access permissions on folders and files (Priority: P3)

Access rights (browse, read, write, delete) are granted per folder to groups. A folder's rights apply to the file entries inside it; child folders inherit their parent's rights unless explicitly overridden; the owner of a folder or file always implicitly holds full rights. Every folder and file operation exposed by the service enforces these rules, denying unpermitted actions without exposing protected content.

**Why this priority**: Permissions complete the sprint's "storage; permissions" scope and are groundwork for a multi-user system, but the P1/P2 capabilities are demonstrable without them under the current single-account authentication. Enforcement must land before real multi-user features arrive, not necessarily before the file catalog exists.

**Independent Test**: Grant a group browse/read (but not write/delete) on a folder; verify each action as an owner (all allowed), a group member (read allowed, delete denied), and a non-member (all denied, no content leaked); verify a child folder inherits the grant and that an explicit child grant overrides it.

**Acceptance Scenarios**:

1. **Given** a folder with read rights granted to a group, **When** a member of that group reads the folder or the file entries in it, **Then** the operation is allowed.
2. **Given** the same folder where the group lacks delete rights, **When** a member attempts to delete the folder or a file entry in it, **Then** the operation is denied.
3. **Given** the same folder, **When** an actor who is in no granted group attempts any action, **Then** the operation is denied with a defined result and no protected content is exposed.
4. **Given** a child folder with no explicit grants, **When** access is evaluated, **Then** it inherits its parent folder's rights; **and given** an explicit grant on the child, **Then** the child's grant overrides the inherited one for that subtree.
5. **Given** the owner of a folder or file, **When** they perform any action on it, **Then** it is allowed regardless of group grants (owner cannot be locked out).
6. **Given** an actor who belongs to several groups with different grants on a folder, **When** access is evaluated, **Then** the actor holds the union of those grants (any grant allows the action).

---

### Edge Cases

- What happens when two file entries in the same folder are given the same name (or names differing only by case/diacritic form)? → Rejected: file-name uniqueness within a folder uses the same case-insensitive, Unicode-normalized comparison as folder names, evaluated among live (non-deleted) entries; at most one succeeds under concurrent requests. The same name may exist in different folders.
- What happens when a folder is created at nesting level 4 (below three existing ancestor levels)? → Rejected with a clear error; the maximum folder depth is 3. Existing deeper folders cannot arise (the limit is enforced at creation).
- What happens when a category node's parenting would create a cycle, or nest beyond depth 10? → Rejected with a clear error; the taxonomy remains a tree with the same depth bound as the folder tree.
- What happens when two category nodes with the same name are created under the same parent (including case/diacritic variants)? → The same case-insensitive, Unicode-normalized sibling-uniqueness rule as folders applies; at most one succeeds, including under concurrent requests.
- What happens when a user is removed from a group? → Access derived from that group's grants ceases from that point on; content owned by the user remains fully accessible to them.
- What happens when a grant on a parent folder is revoked? → Children that inherited it lose it too; children with explicit overrides keep their own grants.
- What happens when a file entry's metadata is read while its referenced group or category still exists but was renamed? → The reference resolves to the current value; references are to the value's identity, not its display name. (Statuses are a fixed system-defined set and are not renamed this sprint.)
- What happens when an actor has browse but not read rights? → Action granularity is enforced independently: listing succeeds where browse is granted, while reading details is denied.
- What happens to Vietnamese names, titles, and category labels with diacritics? → Stored and returned without corruption, end to end.
- What happens when a folder containing files is soft-deleted — is it recoverable now? → The folder and its files are retained recoverably in storage as a unit, but **no restore operation is exposed this sprint**; restore (with its constraints and workflow) ships with the Sprint 10 trash feature.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST allow an authorized user to create a file entry inside an existing folder; every file entry belongs to exactly one folder.
- **FR-002**: Each file entry MUST carry metadata: a name (required at creation), an optional title, an owning user (the authenticated creator), a group, a category, and a status. When group, category, or status are omitted at creation, the system MUST apply defaults: the owner's primary group, the designated "uncategorized" category node, and the designated initial status.
- **FR-003**: File-entry names MUST be validated (non-empty, not whitespace-only, bounded length) and rejected with a clear, locale-independent error when invalid, and MUST be **unique within their folder** among live entries using the same case-insensitive, Unicode-normalized comparison as folder names (duplicates — including case/diacritic variants — are rejected; at most one succeeds under concurrency). Existing folder-name uniqueness rules are unchanged.
- **FR-004**: Browsing a folder MUST return its direct contents: child folders and the live (non-deleted) file entries it contains.
- **FR-005**: Soft-deleting a folder MUST soft-delete the file entries it contains together with it, recoverably, leaving nothing orphaned; soft-deleted entries MUST NOT appear in any live browse or retrieval. No restore operation is exposed this sprint (Sprint 10 trash owns restore); the data MUST simply remain recoverable.
- **FR-006**: File entries and all reference data MUST persist durably and round-trip intact across separate sessions and system restarts.
- **FR-007**: The system MUST define groups as reference data with user membership; each user MUST have a primary group used as the file-creation default.
- **FR-008**: The system MUST define categories as a hierarchical parent/child taxonomy tree, distinct from the storage folder tree, with: sibling-name uniqueness under the same case-insensitive Unicode-normalized comparison used for folders; a maximum nesting depth of 10; no cycles; and a designated "uncategorized" default node. Each file entry references exactly one category node.
- **FR-009**: The system MUST define the set of file lifecycle statuses as a **fixed, system-defined set** seeded at setup, including a designated initial status; statuses are listable through the contract but not user-manageable this sprint. Any defined status may be assigned to a file at creation; transition rules (the status state machine and folder-migration transitions) are a later sprint (S11) and MUST NOT be constrained here.
- **FR-010**: The system MUST enforce referential integrity for metadata: creating a file entry with a group, category, or status that does not exist MUST be rejected with a clear error, and reference-data values that are in use by live file entries (or, for categories, that have child nodes) MUST be protected from deletion with a clear error. (File entries are create-and-read only this sprint; metadata updates arrive in Sprints 10–11.)
- **FR-011**: The system MUST support granting access rights — with at least the action-level distinctions browse, read, write, and delete — on a folder to a group. Grants on a folder are managed (created/revoked) by that folder's owner. A folder's grants apply to the file entries it contains; child folders inherit their parent's grants unless explicitly overridden; explicit child grants override inherited ones for that subtree.
- **FR-012**: Permission evaluation MUST be: owner ⇒ allow (the owner of a folder/file always implicitly holds full rights and cannot be locked out); otherwise the actor holds the union of the grants of all groups they belong to; actions without a covering grant are denied.
- **FR-013**: Every folder and file operation exposed by the service contract MUST enforce these permissions, and denied operations MUST return a defined denied/not-found result without exposing protected content.
- **FR-014**: All textual data introduced by this feature (file names, titles, group names, category labels, status labels) MUST handle Unicode/UTF-8 end to end so Vietnamese text with diacritics is stored and retrieved without corruption.
- **FR-015**: All capabilities in this feature MUST be exposed through the project's documented API contract under `docs/api/` (OpenAPI source of truth) so Sprint 9 and later streams build against an agreed interface (constitution Principle VI).
- **FR-016**: The feature MUST ship with at least one automated test and at least one documented manual test scenario (`sample input → expected result`) per user story delivered, written test-first (constitution Principles I and VIII).
- **FR-017**: The maximum folder nesting depth MUST be **3 levels**; creating a folder deeper than level 3 MUST be rejected with a clear, locale-independent error. This tightens the existing folder rule (previously 10) and applies to the delivered folder capability as part of this feature.

### Key Entities *(include if feature involves data)*

- **File entry**: The catalog record for an audio asset; belongs to exactly one folder; carries name, optional title, owner, group, category, status; soft-deletable; identity independent of name. Audio media content itself arrives in Sprint 9.
- **Group**: A named collection of users used both as a metadata attribute of files and as the unit access rights are granted to. Each user has a primary group.
- **Group membership**: The association between a user and the groups they belong to; drives default group and permission evaluation.
- **Category**: A node in the hierarchical classification taxonomy (parent/child tree, depth ≤ 10), distinct from storage folders; includes a designated "uncategorized" default node; referenced by exactly one node per file.
- **Status**: A lifecycle value from the fixed, system-defined set (seeded at setup), including a designated initial status; assignable to a file at creation; transition rules are out of scope (S11).
- **Access right (grant)**: A per-folder grant of one or more actions (browse, read, write, delete) to a group; applies to contained files; inherited by child folders unless overridden.
- **Folder** *(existing)*: Unchanged in shape (delivered in features 002/004); this feature attaches file entries and permission grants to it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A file entry created with only a name is stored with 100% correct defaults (owner, primary group, uncategorized category, initial status), and a file entry created with all fields reads back with 100% field fidelity — in the same session, in a later session, and after a system restart.
- **SC-002**: Reference data (a category taxonomy of at least 3 levels, groups with membership, the status set) reads back with 100% structural and value fidelity across sessions.
- **SC-003**: 100% of file-entry operations referencing nonexistent reference data are rejected with a clear error and leave no partial state; 100% of attempts to delete in-use reference data are refused.
- **SC-004**: For every tested (actor, folder, action) combination across browse/read/write/delete — covering owner, group member, non-member, multi-group member, inherited grants, and explicitly overridden child folders — the allow/deny outcome matches the expected rights 100% of the time, and no denied response exposes protected content.
- **SC-005**: 100% of Vietnamese names, titles, and labels with diacritics round-trip without character corruption.
- **SC-006**: Browsing a folder holding up to ~100 items (subfolders + file entries) returns its direct contents within 2 seconds under normal staging conditions, with the catalog holding ~10,000 file entries and a folder tree up to 3 levels deep (scale tier carried from feature 002, depth tightened per clarification).
- **SC-007**: The system sustains at least 10 concurrent authorized users performing folder, file, and reference-data operations without errors or noticeable degradation.

## Assumptions

- **Sprint identity**: "Sprint 8" is Sprint Plan v2.1's merged sprint "Data model, storage & Folder tree panel" (formerly v2 S8+S9). The folder model, persistence, and folder-tree UI were already delivered (features 002 and 004, merged as commits 5655add and earlier); this feature closes the sprint's remaining gaps only: file entries, reference data (groups/categories/statuses), and permissions.
- **Carried-forward clarifications (feature 002)**: The decisions clarified in feature 002 apply — soft-delete as the deletion model; category as a hierarchical Dalet-style taxonomy distinct from storage folders; owner ⇒ allow permission evaluation; name-and-owner required at creation with defaults for group/category/status; case-insensitive Unicode-normalized sibling-name uniqueness; the small scale tier (~100 items/folder, ~10k files). **Exception**: folder depth is tightened from ≤10 to **≤3** by this feature's clarification (FR-017); the category taxonomy keeps its own ≤10 bound (FR-008).
- **Scope boundary — service level only**: No new end-user UI in this feature. The file browser UI (3 display modes) and media import/preview are Sprint 9; the trash-management UI is Sprint 10; the AM-form metadata editing UI is Sprint 11. Reference data (groups, categories, statuses) is managed through the documented service contract by any authorized user this sprint; dedicated administrator roles and an administration UI arrive with the later multi-user work.
- **Authentication**: The single-credential authentication from Sprint 0 carries forward. Users and groups exist as data-model entities for ownership, defaults, and permission evaluation; multi-user account provisioning and SSO remain out of scope. Permission scenarios are exercised programmatically against modeled users/groups.
- **File entries are create-and-read only**: No file-entry update operation ships this sprint; rename/move is Sprint 10 and AM-form metadata/status editing is Sprint 11. Referential-integrity validation therefore applies at creation.
- **File-name uniqueness**: File names are unique within their folder among live entries (same case-insensitive, Unicode-normalized comparison as folders, per clarification); soft-deleted entries do not block name reuse. Titles remain free-form and may duplicate.
- **Status semantics**: Statuses are plain reference values here. The status state machine, transition conditions, and folder-based migration rules are Sprint 11's scope and remain a "needs further investigation" item there.
- **Seed data**: The system provides an initial seeded set of reference data (at minimum: one default group, the "uncategorized" category node, and an initial status) so that P1 is independently testable before P2's management capabilities are exercised.
- **Media content**: File entries are catalog records only; no audio media, decoding, or the standard sample files (PCM/BWF/MPEG1L2) are consumed in this feature (constitution Principle II applies from Sprint 9 onward). Vietnamese Unicode text is the data-fidelity concern exercised here.
- **Dependencies**: Builds directly on the delivered folder tree (features 002/004) and the Sprint 0 foundation (auth skeleton, logging, CI, documented API contract under `docs/api/`).
