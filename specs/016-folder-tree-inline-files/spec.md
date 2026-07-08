# Feature Specification: Folder Panel — Inline Files in the Tree, No Contents Pane

**Feature Branch**: `016-folder-tree-inline-files`

**Created**: 2026-07-06

**Status**: Draft

**Input**: User description: "For the folder panel, i don't need right content (file in the folder). File should show in tree folder when it's expand" (with a screenshot of the current Folder panel showing the tree on the left and a folder-contents pane on the right)

## Clarifications

### Session 2026-07-06

- Q: What should clicking a file node in the tree do? → A: Tree focus/selection only — no browser-panel effect, no preview, no actions (confirms the spec's default; file operations are Sprint 10, preview stays in the File browser panel).
- Q: Where does this change apply? → A: The dockable Folder panel in the editor shell ONLY. The standalone "Folders" management page keeps its current tree + contents layout unchanged.
- Q: Should subfolder ordering become Vietnamese-aware like files? → A: Yes — folder listings adopt the same Vietnamese-aware alphabetical ordering as files, so every catalog surface follows one alphabet (supersedes "ordered as today" for folders; a small service-side ordering change).

## User Scenarios & Testing *(mandatory)*

The Folder panel today (delivered by features 004/015) splits into two areas: the navigable folder tree on the left and a contents pane on the right that lists the selected folder's files. Since Sprint 9, that right-hand pane is redundant — the dedicated File browser panel is where folder contents are viewed, in three display modes. This feature simplifies the Folder panel to what its name says: **a tree, and only a tree** — with a folder's files appearing inline as child nodes when the folder is expanded, the way desktop file managers present a tree view.

The primary actor is the authorized user navigating the catalog in the Web client. Nothing changes at the service level — the folder-contents information the tree needs is already available; this is a presentation change to the Folder panel only. The File browser panel, import, preview, and all folder operations (create/rename/delete/select) behave exactly as before.

### User Story 1 - The Folder panel is just the tree (Priority: P1)

A user opens the Folder panel and sees the folder tree filling the whole panel. The right-hand contents area is gone. Selecting a folder still drives the File browser panel (which shows that folder's files in the chosen display mode); creating, renaming, and deleting folders work unchanged.

**Why this priority**: This is the stated need — removing a duplicated, space-wasting surface. It stands alone: even without inline files (P2), the panel is immediately cleaner and nothing functional is lost because the File browser panel owns content viewing.

**Independent Test**: Open the Folder panel → no contents pane exists and the tree occupies the full panel width; select a folder → the File browser panel updates as before; create/rename/delete a folder → all work as before.

**Acceptance Scenarios**:

1. **Given** the Folder panel is open, **When** the user looks at it, **Then** it contains only the tree (plus its header/actions) — no per-folder contents listing appears inside the Folder panel.
2. **Given** a folder is selected in the tree, **When** the selection is made, **Then** the File browser panel shows that folder's contents exactly as it does today.
3. **Given** the tree, **When** the user creates, renames, or deletes a folder, **Then** the flows behave exactly as before this change.

---

### User Story 2 - Files appear inline under an expanded folder (Priority: P2)

When a user expands a folder in the tree, its files appear as leaf nodes underneath it — subfolders first, then files — so the tree gives a file-manager-style overview of where content lives without switching panels. Collapsing the folder hides them again.

**Why this priority**: The second half of the request. It depends on P1 only in the sense that the tree becomes the single surface; it delivers the "see files in place" value.

**Independent Test**: Expand a folder holding both subfolders and files → subfolders list first, then the files, each visually distinct as a file (not expandable); collapse → they disappear; expand an empty folder → no children and no error.

**Acceptance Scenarios**:

1. **Given** a folder containing subfolders and files, **When** it is expanded, **Then** its subfolders appear first, followed by its files — both groups in the same Vietnamese-aware alphabetical order the File browser panel uses (đ after all d-names, in folders and files alike).
2. **Given** file nodes in the tree, **When** rendered, **Then** each is visually distinguishable from folders (file icon, no expand affordance) and shows its name; entries without audio keep their empty-file distinction.
3. **Given** an expanded folder, **When** it is collapsed and re-expanded, **Then** the file nodes hide and show accordingly.
4. **Given** an empty folder, **When** expanded, **Then** it simply shows no children (no error, no placeholder row required).
5. **Given** a file is imported into (or created in) a folder via the File browser panel, **When** the user re-expands that folder or triggers the existing refresh, **Then** the new file appears in the tree (consistent with the Sprint 9 refresh-on-action freshness rule — no live push).
6. **Given** file nodes, **When** navigating the tree by keyboard, **Then** file nodes are focusable like other tree items, and folder-only actions (rename/delete/create-child menus) are not offered on them.

---

### Edge Cases

- What happens when an expanded folder holds ~100 files (the supported scale)? → All render; the tree remains responsive and scrollable within the panel.
- What happens with browse-only rights on a folder? → Its files list in the tree exactly as they list in the File browser panel (listing is browse-level, per the Sprint 8 rule); detail-level surfaces are unaffected by this feature.
- What happens to soft-deleted entries? → Never shown, same as everywhere else.
- What happens when the user clicks a file node? → It receives selection/focus in the tree only; it does not change the File browser panel's folder, and no file actions are offered this feature (file operations arrive with Sprint 10).
- What happens with Vietnamese file names? → Rendered intact, ordered by the same collation as the File browser panel, so both surfaces always agree.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The dockable Folder panel (editor shell) MUST consist of the folder tree only; the per-folder contents listing inside that panel MUST be removed. The standalone "Folders" management page keeps its existing tree + contents layout unchanged (per clarification). Folder selection MUST continue to drive the File browser panel unchanged.
- **FR-002**: Expanding a folder in the dock panel's tree MUST show its live (non-deleted) files as non-expandable leaf nodes beneath its subfolders — subfolders first, then files, BOTH in the Vietnamese-aware alphabetical order the File browser panel uses (per clarification, folder listings adopt the same collation service-side, so every surface orders identically).
- **FR-003**: File nodes MUST be visually distinct from folder nodes (file iconography, no expand affordance) and MUST preserve the existing empty-file distinction for entries without audio.
- **FR-004**: File nodes MUST participate in the tree's keyboard navigation and accessibility semantics, but MUST NOT offer folder actions (create child / rename / delete) or any file actions this feature.
- **FR-005**: File nodes MUST reflect the folder's current contents on expand and on the existing refresh paths (re-expand / explicit refresh); no live push is introduced (Sprint 9 freshness rule carries forward).
- **FR-006**: All existing folder-tree capabilities (create, rename, delete, select, expand/collapse, error and loading states) and all other panels MUST behave exactly as before this change.
- **FR-007**: All new or changed user-facing text MUST be localized (English and Vietnamese), and Vietnamese names MUST render without corruption.
- **FR-008**: The change MUST ship test-first with at least one automated test and one documented manual scenario per user story (constitution Principles I and VIII). The folder-listing ordering change MUST be reflected in the documented API contract's ordering guarantee (Principle VI); no contract shape change is expected.

### Key Entities *(include if feature involves data)*

- **Folder tree node** *(existing, extended)*: Now one of two kinds — a folder (expandable, with folder actions) or a **file leaf** (non-expandable, display-only this feature), sourced from the same folder-contents information the File browser panel already consumes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The dockable Folder panel contains no contents pane; the tree uses 100% of the panel's content area. The standalone Folders page renders exactly as before.
- **SC-002**: Expanding a folder with mixed contents shows subfolders-then-files in the agreed order within 2 seconds at the supported scale (~100 items per folder); the tree and the File browser panel always list the same files in the same relative order.
- **SC-003**: 100% of existing folder operations (create, rename, delete, select) and File browser behaviors continue to pass their existing automated tests unchanged.
- **SC-004**: 100% of Vietnamese file and folder names render intact in the tree.
- **SC-005**: Keyboard-only users can traverse folder and file nodes in the tree without encountering unreachable or mis-labeled items.

## Assumptions

- **Scope — dock panel presentation, plus one ordering adjustment**: This is a Web-client change to the dockable Folder panel in the editor shell (per clarification; the standalone Folders management page is untouched). The existing folder-contents information (already served for the File browser panel) is sufficient; the only service-side change is adopting the Vietnamese-aware collation for folder listings (ordering behavior, not a new capability or contract shape — the documented ordering guarantee is updated).
- **The contents pane is removed from the dock panel, not relocated**: Within the shell, the File browser panel (Sprint 9) is the sole surface for viewing folder contents in display modes; the Folder panel's inline file nodes are a navigation aid, not a replacement browser.
- **File nodes are display-only this feature**: No preview, open, drag, or context actions on file nodes — file operations are Sprint 10's scope and the browser panel already offers preview. Selection of a file node is local tree focus only.
- **Ordering**: Subfolders before files mirrors common file-manager convention; both groups use the clarified Sprint 9 ordering (Vietnamese-aware alphabetical, ascending). Folder listings change to that collation service-side (per clarification) — a small, additive ordering adjustment that also improves the standalone Folders page and the File browser's folder rows for free.
- **Freshness**: The tree's file nodes follow the same refresh-on-action model as the rest of the catalog UI (Sprint 9 clarification) — re-expanding a folder or using existing refresh paths shows new files; no polling or push.
- **Screenshot context**: The screenshot shows the current Folder panel with the selected folder's contents ("Bản tin phục hồi") duplicated on the right — exactly the surface this feature removes.
