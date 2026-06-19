# Feature Specification: Folder Tree on Web (Sprint 3)

**Feature Branch**: `004-folder-tree-web`

**Created**: 2026-06-19

**Status**: Draft

**Input**: User description: "do sprint 3" — master roadmap (`plan.md`) Sprint 3 "Folder tree on
Web (item 12)": create/delete/open folders from the UI. Work: folder tree UI (using shared
components); create root tree, create personal folder, delete, open. Deliverable: users manage
folders directly on the Web. Independent test: create → rename → delete folder, reload still
correct. Depends on S1 (data model & folder management) and S2 (UI foundation & theme).

## Clarifications

### Session 2026-06-19

- Q: How should the tree's top level present the Sprint 1 "root/shared" vs "personal" folder
  distinction? → A: **Free top-level nodes** — a user creates one or more top-level (root) folders
  directly; there is **no fixed system-provided root or personal anchor**. Whether a folder is
  shared or personal is a **per-folder property** (ownership/permissions carried from Sprint 1),
  not a separate fixed top-level area.
- Q: When a folder is opened, does Sprint 3 list the file entries inside it or show folders only? →
  A: **Basic file list** — an opened folder lists its contained file entries by name (a plain
  list) in addition to its subfolders. The richer file-display modes (detail/mosaic/snippet) remain
  **Sprint 12**, and audio media/import remain **Sprint 4**.
- Q: Is moving/reparenting a folder to a different parent in scope for Sprint 3? → A: **Out of
  scope** — Sprint 3 covers create/open/rename/delete only (matching the roadmap work list and
  independent test). Folder move/reparenting is deferred (file move is already Sprint 5).

## User Scenarios & Testing *(mandatory)*

Sprint 3 puts a **human face on the folder model** built in Sprint 1. Sprint 1 delivered the
folder data model and its create/open/browse/delete capabilities at the service level only;
Sprint 2 delivered the shared component library and the dark/light theme. Sprint 3 is the first
sprint where an end user **directly manages folders from the Web interface**, with no developer
tooling or raw API calls — they see the folder hierarchy as a navigable tree, open folders to
see what is inside, and create, rename, and delete folders, with every change persisting so the
tree is correct after a reload.

The interface is assembled **only** from the Sprint 2 shared component library and design tokens
(app shell, side navigation, lists, dialogs, buttons, inputs, notifications, icons) — Sprint 3
adds no bespoke one-off styling and is the first real consumer that proves the Sprint 2 reuse
promise. It honors the Sprint 1 rules already enforced by the service: a navigable folder tree
distinct from the classification (category) taxonomy, the root/shared vs. personal-folder
distinction, case-insensitive Unicode-normalized name uniqueness within a parent, the nesting
depth limit, soft-delete (recoverable) deletion, and group/role-based per-folder access rights
(with the owner always allowed). Sprint 3 does **not** redefine any of those rules; it surfaces
them in the UI and gives clear feedback when one is violated.

The primary actor is the authorized user from Sprint 0 (acting through the Web client). This
sprint covers folder management only. Bringing actual audio media into folders (drag-drop
import, decode, preview/playback) is **Sprint 4**; renaming/moving **files**, copying, and
linking are **Sprint 5–6**; the full multi-file **trash** management and restore workflow is
**Sprint 7**; the different **file-list display modes** (detail/mosaic/snippet) are **Sprint 12**.
Within an opened folder, contained files are shown only as a **basic name list** (their rich
display modes are Sprint 12); **moving/reparenting a folder** to a different parent is **out of
scope** this sprint. Sprint 3 delivers the folder tree and the create/open/rename/delete folder
operations on the Web.

### User Story 1 - Browse and open folders in a tree on the Web (Priority: P1)

An authorized user opens the Web app and sees the folder hierarchy presented as a navigable tree
of one or more top-level (root) folders. They expand and collapse branches, select a folder to
open it, and see that folder's direct contents — its subfolders and a basic list of the file
entries it contains (file entries are shown by name only; their rich display modes come in Sprint
12). Navigating the tree never loses or misrepresents the structure: what is shown matches what
the service holds, and reloading the page shows the same tree.

**Why this priority**: The tree view is the foundation the whole sprint stands on — every other
action (create, rename, delete) happens *in the context of* a selected folder in the tree.
Browsing/opening is also the smallest viable slice that delivers visible value on its own: a user
can finally *see* the Sprint 1 folder structure on the Web instead of only through the API. The
plan's deliverable ("users manage folders directly on the Web") begins with being able to see and
open them.

**Independent Test**: With a pre-existing folder tree (created via the service), open the Web app
and confirm the tree renders with the correct hierarchy and names; expand and collapse branches;
open a folder and confirm its direct subfolders and contained file entries are listed by name;
reload the page and confirm the same structure is shown.

**Acceptance Scenarios**:

1. **Given** a folder hierarchy exists, **When** the user opens the Web app, **Then** the folder
   tree is displayed with the correct parent-child structure and folder names (including
   Vietnamese names with diacritics rendered without corruption).
2. **Given** the folder tree is displayed, **When** the user expands or collapses a branch,
   **Then** that branch's children show or hide accordingly and the rest of the tree is unaffected.
3. **Given** the folder tree is displayed, **When** the user selects/opens a folder, **Then** the
   folder's direct contents (its child folders and a basic by-name list of its file entries) are
   shown and the selected folder is visually indicated as active.
4. **Given** the user has navigated and opened a folder, **When** they reload the page, **Then**
   the tree is shown again with the same structure and names, intact.
5. **Given** the user lacks browse rights to a particular folder, **When** the tree is displayed,
   **Then** that folder is not shown (or is shown without exposing its protected contents),
   consistent with the Sprint 1 permission rules.

---

### User Story 2 - Create folders from the Web (Priority: P2)

An authorized user creates folders directly in the UI: a new **top-level (root) folder** and
nested child folders under an existing folder. They give the new folder a name, and the new folder
appears in the tree immediately in the correct place.
If the name breaks a rule (empty/whitespace-only, too long, a duplicate within the same parent
under the case-insensitive Unicode-normalized rule, or beyond the nesting depth limit), the UI
shows a clear, localized message and does not create an invalid or ambiguous folder.

**Why this priority**: Creating folders is the headline of the sprint's deliverable — "create
root tree, create personal folder." It is the first *write* capability a user gets over the
folder structure on the Web and the start of the create → rename → delete independent-test path.
It ranks below browsing because creation is performed *within* the tree view (you select where to
create), so the tree (P1) must exist first.

**Independent Test**: From the Web UI, create a top-level (root) folder and a nested child folder;
confirm each appears in the tree in the correct location with the given name;
attempt to create a folder with a duplicate name under the same parent and with an empty name, and
confirm each is rejected with a clear message and no folder is created; reload and confirm the
created folders persisted.

**Acceptance Scenarios**:

1. **Given** the folder tree is displayed, **When** the user creates a new top-level (root) folder
   and provides a valid name, **Then** the folder is created, appears in the tree at the correct
   location, and persists across reload.
2. **Given** an existing folder is selected, **When** the user creates a child folder inside it
   with a valid name, **Then** the new child appears nested under that folder.
3. **Given** the user is creating a folder, **When** they enter a name that already exists under
   the same parent (including one differing only by letter case or Vietnamese diacritic encoding),
   **Then** the creation is rejected with a clear, localized message and no duplicate is created.
4. **Given** the user is creating a folder, **When** they enter an empty, whitespace-only, or
   over-length name, **Then** the creation is rejected with a clear, localized validation message
   and no folder is created.
5. **Given** the user attempts to create a folder deeper than the supported nesting limit, **When**
   they confirm, **Then** the creation is rejected with a clear message explaining the depth limit.
6. **Given** the user lacks write rights on the target parent folder, **When** they attempt to
   create a child there, **Then** the create action is unavailable or denied without creating
   anything.

---

### User Story 3 - Rename and delete folders from the Web (Priority: P3)

An authorized user renames a folder (giving it a new valid name, subject to the same uniqueness
and validity rules as creation) and deletes a folder they no longer need. Deletion is the Sprint 1
**soft-delete**: the folder and its contents are removed from the tree (recoverable later via the
Sprint 7 trash) and no longer appear when their parent is browsed. The user is asked to confirm a
deletion before it happens. After rename or delete, the tree reflects the change immediately and
stays correct after a reload.

**Why this priority**: Rename and delete complete the create → rename → delete → reload
independent test in the plan and round out "manage folders directly on the Web." They rank last
because they operate on folders that must already exist (created in P2) and be visible in the
tree (P1); they are the smallest of the three increments but are required to call folder
management complete for this sprint.

**Independent Test**: From the Web UI, rename an existing folder to a new valid name and confirm
the tree shows the new name (and reload confirms it persisted); attempt to rename to a duplicate
or empty name and confirm rejection; delete a folder, confirm a confirmation prompt appears,
confirm the folder (and its contents) disappears from the tree, and confirm after reload it is
still gone (recoverable via trash in Sprint 7, not permanently destroyed).

**Acceptance Scenarios**:

1. **Given** a folder is selected, **When** the user renames it to a new valid name, **Then** the
   tree shows the new name, the change persists across reload, and the folder keeps its place and
   contents.
2. **Given** the user is renaming a folder, **When** the new name would duplicate a sibling (under
   the case-insensitive Unicode-normalized rule) or is empty/whitespace-only/over-length, **Then**
   the rename is rejected with a clear, localized message and the original name is kept.
3. **Given** a folder is selected, **When** the user requests to delete it, **Then** the UI asks
   for confirmation before deleting, indicating that the folder and its contents will be removed.
4. **Given** the user confirms a deletion, **When** the delete completes, **Then** the folder and
   its subfolders/files are soft-deleted together (recoverable), disappear from the tree and from
   the parent's contents, and remain gone after reload.
5. **Given** the user cancels the deletion confirmation, **When** they dismiss the prompt, **Then**
   nothing is deleted and the tree is unchanged.
6. **Given** the user lacks write/delete rights on a folder, **When** the tree is shown, **Then**
   the rename/delete actions for that folder are unavailable or denied without changing anything.

---

### Edge Cases

- What happens when the folder tree is empty (a brand-new system with no folders yet)? → The
  UI shows a clear empty state with an obvious way to create the first top-level folder, not a
  blank or broken screen.
- What happens when a create/rename/delete request fails at the service (validation error,
  permission denied, conflict, or the service is unavailable)? → The UI surfaces a clear,
  localized message mapped from the service's stable error code, leaves the tree in its
  last-known-good state, and does not show a partial/optimistic change as if it succeeded.
- What happens when the tree is large (up to ~100 children in a folder, nesting up to depth 10,
  ~10k folders/files total per the Sprint 1 scale tier)? → The tree remains responsive to expand,
  collapse, select, and the create/rename/delete actions within the Sprint 1 performance targets.
- What happens with very long folder names or names with Vietnamese diacritics in the tree? →
  Names render without corruption and without breaking the tree layout (truncating/wrapping per
  the shared component rules), and the full name remains discoverable (e.g., via tooltip).
- What happens when a deletion targets a non-empty folder? → The confirmation makes clear the
  folder *and its contents* will be removed together (soft-deleted, recoverable); nothing is left
  orphaned or partially deleted.
- What happens if two actions race (e.g., the tree changed on the server since it was loaded, such
  as a sibling with the same name was just created)? → The conflicting action is rejected with a
  clear message and the user is shown the current state rather than silently overwriting.
- How does the user know where a new folder will be created? → The UI clearly indicates the target
  parent (the selected folder, or the top level when creating a new root folder) before the folder
  is created.
- What happens when the user navigates the tree with the keyboard or a screen reader? → The tree
  is fully keyboard-operable (expand/collapse/select) with a visible focus indicator and exposes
  its structure and the active node to assistive technology.
- How is the active theme handled? → The entire folder-management UI renders correctly in both
  light and dark themes (Sprint 2), with no element left in the previous theme when toggled.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST present the folder hierarchy on the Web as a **navigable tree** that
  reflects the Sprint 1 folder structure — correct parent-child relationships and names. Users MAY
  create **one or more top-level (root) folders** directly; there is **no fixed system-provided
  root or personal anchor**. Whether a folder is shared or personal is a **per-folder property**
  (ownership/permissions carried from Sprint 1), surfaced in the tree, not a separate fixed
  top-level area.
- **FR-002**: Users MUST be able to **expand and collapse** branches of the tree and **select/open**
  a folder to view its **direct contents** — its child folders **and a basic by-name list of the
  file entries it contains**. File entries are shown by name only this sprint; their richer display
  modes (detail/mosaic/snippet) are deferred to **Sprint 12** and their audio media/import to
  **Sprint 4**.
- **FR-003**: Users MUST be able to **create a folder** from the Web — as a new **top-level (root)
  folder** or as a **nested child** of an existing folder — providing a name, with the new folder
  appearing in the tree at the correct location upon success.
- **FR-003a**: **Moving/reparenting a folder** to a different parent is **out of scope** for Sprint
  3 (create/open/rename/delete only); folder move is deferred to a later sprint (file move is
  Sprint 5).
- **FR-004**: Users MUST be able to **rename** an existing folder from the Web to a new name, with
  the tree reflecting the new name on success.
- **FR-005**: Users MUST be able to **delete** a folder from the Web. Deletion MUST be the Sprint 1
  **soft-delete** (the folder and its contents are removed from the tree and become recoverable via
  the Sprint 7 trash, not permanently destroyed) and MUST require an explicit **confirmation** before
  it is performed.
- **FR-006**: The UI MUST enforce/surface the Sprint 1 **name rules** on create and rename:
  reject empty, whitespace-only, and over-length names, and reject names that duplicate a sibling
  under the **case-insensitive, Unicode-normalized** comparison — showing a clear, localized message
  and making no change when a rule is violated.
- **FR-007**: The UI MUST surface the Sprint 1 **nesting depth limit** (depth 10): attempts to
  create a folder beyond the limit MUST be rejected with a clear, localized explanation rather than
  failing silently or unexpectedly.
- **FR-008**: All folder-management changes (create, rename, delete) MUST be **durably persisted**
  via the service so that after a **page reload or a later session** the tree reflects the changes
  exactly (the create → rename → delete → reload independent test passes).
- **FR-009**: The UI MUST honor the Sprint 1 **group/role-based per-folder access rights** as
  surfaced by the service: folders the user cannot browse are not exposed, and create/rename/delete
  actions the user is not permitted to perform are **unavailable or denied** without changing
  anything (the owner is always permitted, per Sprint 1).
- **FR-010**: The UI MUST give **clear, localized feedback** for every outcome — success
  confirmation (e.g., a notification/toast) and errors mapped from the service's **stable
  locale-independent error codes** to localized (en/vi) messages — and MUST keep the tree in its
  last-known-good state on failure (no false-positive optimistic change left on screen).
- **FR-011**: The folder-management UI MUST be assembled **only** from the Sprint 2 shared component
  library and design tokens (app shell/navigation, lists/tree, dialogs, buttons, inputs, validation
  messages, notifications, icons) — **no bespoke one-off styled elements** — extending the shared
  library if a needed building block (e.g., a tree component) is missing rather than bypassing it.
- **FR-012**: The folder-management UI MUST render correctly in **both light and dark themes**
  (Sprint 2), switching uniformly with no element left in the previous theme.
- **FR-013**: All folder names and messages MUST handle **Unicode/UTF-8 end to end**, so Vietnamese
  folder names with diacritics are entered, displayed, and persisted without corruption, and labels
  use the existing **en/vi locale** mechanism (no new translation scope beyond this feature's
  strings).
- **FR-014**: Every interactive element of the folder tree and its actions MUST be **accessible**:
  fully keyboard-operable (expand/collapse/select, invoke create/rename/delete), with a visible
  focus indicator and role/state exposed to assistive technology (per Sprint 2 / constitution),
  never overridden by the minimal/flat visual style.
- **FR-015**: The folder-management UI MUST remain **responsive and usable** at the Sprint 2
  desktop-first viewport range — primary target **≥1024px**, usable and legible down to **~768px
  (tablet)** — and MUST stay responsive at the Sprint 1 **small-tier scale** (up to ~100 children
  per folder, nesting depth ≤10, ~10k items total).
- **FR-016**: The folder-management capabilities MUST be driven through the project's **documented
  API contract** (the OpenAPI source of truth under `docs/api/`, per constitution Principle VI) —
  the Web client builds against the agreed interface rather than reshaping it; any folder operation
  the UI needs that is not yet in the contract is added to the contract (and service) as part of
  this sprint.
- **FR-017**: Unfinished or out-of-scope adjacent capabilities MUST stay hidden behind the existing
  **feature-flag** mechanism so Sprint 3 ships a clean folder-management surface without exposing
  not-yet-built operations (e.g., file import, file rename/move, trash restore UI).
- **FR-018**: Sprint 3 MUST ship with at least one **automated test** and one documented **manual
  test scenario** covering the create → rename → delete → reload path on the Web (per constitution
  Principle I), written **test-first** (Principle VIII), including an automated check that the tree
  is correct after a reload.

### Key Entities *(include if feature involves data)*

- **Folder (tree node)**: The Web-side representation of a Sprint 1 folder — its name, its parent
  (or none, for a top-level/root folder), its child folders, the file entries it contains, its
  per-folder ownership/sharing (a property carried from Sprint 1, not a fixed top-level area), and
  the actions the current user is permitted to perform on it. The catalog data itself is owned by
  Sprint 1; Sprint 3 presents and manipulates it.
- **File entry (listed)**: A Sprint 1 file record shown by **name only** as a plain list item
  inside an opened folder in Sprint 3. Its audio media/import (Sprint 4), rich display modes
  (Sprint 12), and file operations such as rename/move/copy (Sprint 5–6) are out of scope here.
- **Folder Tree**: The overall navigable hierarchy shown in the UI, composed of folder nodes with
  expand/collapse and selection state; reflects the persisted Sprint 1 structure.
- **Selected/Active Folder**: The folder currently opened/targeted in the tree — the context in
  which create (as a child), rename, and delete actions apply, and whose direct contents are shown.
- **Folder Action Result**: The outcome of a create/rename/delete request — success (with the
  updated tree) or a failure carrying a stable error code the UI maps to a localized message
  (validation, permission-denied, conflict/duplicate, depth-limit, or service-unavailable).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can complete the full **create → rename → delete** folder flow entirely from
  the Web UI (no API tooling), and after a page **reload** the tree reflects the result with 100%
  fidelity — the documented Sprint 3 independent test passes.
- **SC-002**: The folder tree shown on the Web matches the persisted Sprint 1 structure with 100%
  structural fidelity — every parent-child relationship and name (including Vietnamese diacritics)
  is correct, and the file entries contained in an opened folder are listed by name — on initial
  load and after reload.
- **SC-003**: 100% of invalid folder operations are prevented with a clear, localized message and
  **no change** to the data: duplicate names (case-insensitive, Unicode-normalized), empty/
  whitespace-only/over-length names, and over-depth creation are each rejected with appropriate
  feedback.
- **SC-004**: A folder deletion always requires confirmation and is a recoverable soft-delete: in
  100% of tested cases the folder and its contents disappear from the tree, stay gone after reload,
  and are **not** permanently destroyed (recoverable in Sprint 7).
- **SC-005**: 100% of create/rename/delete actions the current user is **not permitted** to perform
  are unavailable or denied in the UI without altering any data, and folders the user cannot browse
  are not exposed.
- **SC-006**: The entire folder-management UI is composed of **100% Sprint 2 shared components and
  design tokens** with **zero** one-off styled elements (verified by inspection/review), and renders
  correctly in **both** light and dark themes with no element left in the previous theme on toggle.
- **SC-007**: 100% of the folder tree's interactive elements are **fully keyboard-operable** with a
  visible focus indicator and pass an automated accessibility (axe-style) check in both themes.
- **SC-008**: Expanding, collapsing, opening a folder, and create/rename/delete each complete within
  the Sprint 1 responsiveness target (browsing a folder of up to ~100 items returns within ~2
  seconds) at the small-tier scale (≤10 levels deep, ~10k items total).
- **SC-009**: Every operation outcome produces clear, localized (en/vi) feedback — a success
  confirmation or an error message mapped from the service's stable error code — in 100% of tested
  paths, with the tree left in its last-known-good state on failure.

## Assumptions

- **Sprint identity**: "Sprint 3" is the master roadmap (`plan.md`) sprint "Folder tree on Web
  (item 12)" — goal "create/delete/open folders from the UI"; deliverable "users manage folders
  directly on the Web"; independent test "create → rename → delete folder, reload still correct";
  depends on S1 and S2.
- **Rename is in scope for folders**: The roadmap's S3 *work* list names "create root tree, create
  personal folder, delete, open," but the S3 *independent test* explicitly includes **rename**
  ("create → rename → delete"). This spec therefore treats **folder rename** as in scope for
  Sprint 3. (Renaming/moving **files** — as opposed to folders — remains Sprint 5.) If the Sprint 1
  service does not yet expose a folder-rename operation, adding it to the contract and service is
  part of this sprint (FR-016).
- **Builds on S1 + S2, reuses both**: The folder data model and its create/open/browse/soft-delete
  rules (uniqueness, depth limit, permissions, soft-delete) come from **Sprint 1** and are not
  redefined here — Sprint 3 surfaces and respects them. The shared component library, design tokens,
  dark/light theming, app-shell/navigation primitives, accessibility baseline, and en/vi locale come
  from **Sprint 2** and are reused, not rebuilt. Sprint 3 may add a missing shared building block
  (e.g., a tree/disclosure component) to the Sprint 2 library rather than styling a one-off.
- **Single user, permissions surfaced not provisioned**: The single hardcoded credential from
  Sprint 0 carries forward; in practice one authorized user (effectively an owner with full rights)
  operates the UI. The UI honors the Sprint 1 permission model as surfaced by the service (hiding
  un-browsable folders, disabling disallowed actions), but full multi-user account management/SSO
  and a permissions-administration UI remain out of scope (later sprints).
- **Top-level folder model**: There is **no fixed system-provided root or personal anchor**. A user
  creates **one or more top-level (root) folders** directly, and whether a folder is shared or
  personal is a **per-folder property** (ownership/permissions carried from Sprint 1), surfaced in
  the tree rather than a separate fixed top-level area. (Clarified 2026-06-19.)
- **Scope boundaries — folders only this sprint**: Only folder management (tree view + create/open/
  rename/delete) ships. **Moving/reparenting a folder is out of scope** (FR-003a). Also out of scope
  and deferred: audio media import/decode/preview/playback (**Sprint 4**); file rename/move
  (**Sprint 5**); file copy/link (**Sprint 6**); the full multi-file **trash** selection/constraints/
  restore UI (**Sprint 7** — Sprint 3 only relies on the recoverable soft-delete behavior the model
  already provides); file-list **display modes** detail/mosaic/snippet (**Sprint 12**); panel/toolbar
  customization (**S13**); search (**S15+**). File entries **are** shown inside an opened folder, but
  only as a **basic by-name list** (clarified 2026-06-19); their rich presentation and operations are
  later sprints.
- **Contract-first**: The Web client consumes the documented OpenAPI contract under `docs/api/`
  (constitution Principle VI). The contract is extended (and the service implemented to match) for
  any folder operation this UI needs that Sprint 1 did not already expose (e.g., folder rename), as
  a test-first change within this sprint. The concrete API shape and client/state-management
  approach are `/speckit-plan` decisions; this spec stays technology-agnostic.
- **Scale and performance**: Targets the Sprint 1 small tier (≤~100 children per folder, nesting
  depth ≤10, ~10k items total) with the ~2s browse responsiveness target; larger-scale load targets
  remain the Hardening phase (H1).
- **Theming, accessibility, i18n, minimal/flat are binding**: The Sprint 2 dark/light theming, WCAG
  2.1 AA accessibility, en/vi localization, and the minimal/restrained/flat visual philosophy
  (front-end constitution §XV) all apply to this UI; accessibility is never overridden by the
  minimal/flat style.
- **Dependencies**: Sprint 3 depends on **Sprint 1** (folder data model + service capabilities, the
  contract, durable persistence) and **Sprint 2** (component library, tokens, theming, app shell,
  locale), and on the Sprint 0 skeleton (auth session, feature-flag mechanism, CI gate) already in
  place.
