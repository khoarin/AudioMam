# Feature Specification: File Actions from the Folder Tree Panel

**Feature Branch**: `020-folder-tree-file-actions`

**Created**: 2026-07-08

**Status**: Draft

**Input**: User description: "for tree folder panel, when hover audio file, it also show the three dot icon like snipet tab in file brownser so we can do all behavior from folder panel"

## Clarifications

### Session 2026-07-08

- Q: Should the tree file row get a standalone preview (play) button too, or just the ⋯ actions menu? → A: **⋯ menu only** — the tree file leaf reveals just the three-dot actions menu on hover/focus; preview is reached through that menu's *Open ▸ Preview* item. No separate always-visible preview button is added (unlike the File browser snippet row, which shows both). Keeps the tree visually clean and the scope to a single added affordance.

## User Scenarios & Testing *(mandatory)*

Since feature 016, the Folder tree panel shows a folder's audio files **inline** as leaf rows beneath the expanded folder — but those rows are display-only: they show the file's name and its link/empty badges and can take keyboard focus, and nothing else. Every file operation (rename, move, copy, link, change status, view history, download, export, open in a working mode, delete — and preview) lives only in the **File browser panel**, reached through the three-dot (⋯) actions button on each file row there.

This feature closes that gap: a file leaf in the **Folder tree** gains the **same ⋯ actions button** the File browser exposes, revealed when the user hovers (or keyboard-focuses) the row, opening the **same file actions menu** with the same operations. The user can now act on a file directly from the tree — without first switching the File browser to that folder — so the tree becomes a full-fledged place to manage files, not just to navigate.

The primary actor is the authorized user working in the Web client's Folder tree panel. All operations reuse the existing file-actions behavior and its established rules: the group-based per-folder rights, link rows resolving to the root file, empty (no-media) entries, trashed-file handling, the refresh-on-action freshness rule, and the feature flags that gate each operation family. Nothing about *what* an operation does changes — only *where* it can be started.

### User Story 1 - Act on a file directly from the Folder tree (Priority: P1)

A user browsing the Folder tree hovers over an audio file leaf. A three-dot (⋯) actions button appears on that row. They open it and see the same actions menu the File browser offers for that file, and can perform any of those operations from the tree. When an operation changes the folder (e.g. rename, move, delete), both the tree and the File browser reflect the change after refresh.

**Why this priority**: This is the entire feature — it delivers the requested capability (do everything from the folder panel) in one slice. It reuses the existing actions menu wholesale, so it is the smallest change that fully satisfies the request and is independently demoable.

**Independent Test**: Expand a folder in the tree so its files show inline → hover a file → the ⋯ button appears → open it → the menu lists the same actions as the File browser for that file → run one (e.g. rename) → the tree row and the File browser (when showing that folder) both reflect it after refresh.

**Acceptance Scenarios**:

1. **Given** a folder expanded in the tree so its files show inline, **When** the user hovers (points at) a file leaf, **Then** a three-dot (⋯) actions button becomes visible on that row.
2. **Given** the ⋯ button on a tree file row, **When** the user opens it, **Then** the menu presents the same set of file actions available for that file in the File browser (rename, move, copy, link, change status, history, download, export, open in a mode, delete — subject to the same flags and rights), acting on that file.
3. **Given** an action run from the tree that changes the file's folder or existence (rename, move, copy, link, delete, restore), **When** it completes, **Then** the affected folder listings refresh in both the tree and the File browser so both show the current state, consistent with the catalog's refresh-on-action rule.
4. **Given** a file row that is **not** hovered and **not** focused and whose menu is closed, **When** the tree is at rest, **Then** the ⋯ button is not visibly obtrusive (it appears on hover/focus/when its menu is open), so the tree stays visually clean.
5. **Given** the ⋯ menu open on a tree file row, **When** the user activates an action, **Then** the outcome (success or a clear error message) is surfaced exactly as it is for the same action started from the File browser.
6. **Given** a **link** appearance of a file in the tree, **When** its ⋯ menu is opened, **Then** it offers the link-appropriate actions (as the File browser does for a link row) and any operation resolves to the root file.
7. **Given** an **empty** file (no audio) in the tree, **When** its ⋯ menu is opened, **Then** the media-requiring actions (download, export, preview) are unavailable/disabled with the same treatment as in the File browser, while metadata-oriented actions remain available.
8. **Given** a user without the right for a particular operation on the file's folder, **When** they open the ⋯ menu from the tree, **Then** the same allow/deny behavior applies as in the File browser (unpermitted attempts are refused without effect).

---

### User Story 2 - Reach the file actions without a mouse (Priority: P2)

A keyboard-only user moves focus to a file leaf in the tree. The ⋯ actions button is reachable and operable by keyboard, and opening it exposes the same menu with full keyboard navigation — so the new capability is not mouse-only.

**Why this priority**: The reveal-on-hover pattern must not lock keyboard and assistive-technology users out of the operations it exposes; accessibility parity is required by the front-end standards. It builds directly on P1 (same button, same menu) and is independently testable.

**Independent Test**: With the keyboard only, focus a file leaf in the tree → the ⋯ actions control is reachable and shows when the row is focused → open it with the keyboard → navigate and activate an action entirely by keyboard → focus returns sensibly when the menu closes.

**Acceptance Scenarios**:

1. **Given** keyboard focus on a file leaf in the tree, **When** the user tabs/keys to the row's actions control, **Then** the ⋯ button is visible and focusable while the row is focused (not hidden behind hover only).
2. **Given** the ⋯ button focused via keyboard, **When** the user opens it and navigates, **Then** the menu and its items are fully operable by keyboard, matching the File browser menu's keyboard behavior, and each control has an accessible name.
3. **Given** the ⋯ menu opened by keyboard, **When** it is closed (action chosen or dismissed), **Then** keyboard focus returns to a sensible location on the originating file row, so tree navigation is not lost.

---

### Edge Cases

- What happens on a **touch device** (no hover)? → The ⋯ button is reachable without a hover state (e.g. it is present when the row is active/selected), so touch users can still open the menu. (Precise touch affordance is a design detail; the requirement is that it is not hover-only-and-therefore-unreachable.)
- What happens to the tree leaf's existing **click behavior** (feature 016: clicking a leaf only moves tree focus, never opens the file or starts playback)? → Unchanged. Opening the ⋯ menu is a separate affordance; clicking the row body still only focuses it. Activating the menu button does not also trigger row focus side effects that would surprise the user.
- What happens when an action **removes or moves** the file out of the expanded folder (delete/trash, move, or a rename that reorders it)? → The tree refreshes the affected folder; the row updates, disappears, or reorders consistent with how that folder's listing changes, the same as the File browser.
- What happens when the same file appears **both** as a link in the tree and as the root elsewhere? → The tree's link row behaves as a link row (root-resolving operations); this matches the File browser's link-row behavior.
- What happens when a **feature flag** for an operation family is off? → That operation is absent from the tree menu exactly as it is from the File browser menu (the tree does not expose anything the browser would hide).
- What happens if the user hovers rapidly across many rows? → Only the hovered/focused row shows its ⋯ button; there is no lingering or duplicated button, and the tree stays responsive.
- What happens for a **folder** row (not a file) in the tree? → Unchanged; this feature only adds the file-actions ⋯ button to file leaves. Folder rows keep their existing behavior.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A file leaf in the Folder tree panel MUST present a three-dot (⋯) actions control that is revealed when the row is hovered, focused, or has its menu open, and is otherwise unobtrusive — mirroring the reveal behavior of the File browser's file rows.
- **FR-002**: Opening a tree file row's ⋯ control MUST present the same file actions menu the File browser presents for that file — the same operations, gated by the same feature flags and per-folder rights — acting on that file.
- **FR-003**: Every operation started from the tree MUST behave identically to the same operation started from the File browser (same effect, same validation, same success/error messaging), reusing the established behavior rather than defining new behavior.
- **FR-004**: Operations that change a folder's contents (rename, move, copy, link, delete/trash, restore) MUST refresh the affected folder listings so both the Folder tree and the File browser show the current state after the action, consistent with the refresh-on-action freshness rule.
- **FR-005**: Link appearances in the tree MUST offer the link-appropriate actions and resolve operations to the root file, exactly as the File browser does for a link row.
- **FR-006**: Empty (no-media) files in the tree MUST disable/omit the media-requiring actions (download, export, preview) with the same treatment as the File browser, while keeping metadata-oriented actions available.
- **FR-007**: The tree's ⋯ actions control and its menu MUST be reachable and fully operable by keyboard, with accessible names and sensible focus return when the menu closes, at parity with the File browser menu.
- **FR-008**: Adding the ⋯ control MUST NOT change the tree leaf's existing behaviors from feature 016 — clicking the row body still only moves tree focus (it does not open the file or start playback), and folder rows are unaffected.
- **FR-009**: The tree menu MUST NOT expose any operation the File browser would hide for the same file and context (flags, rights, link/empty/trashed state); the two surfaces stay in lockstep on what is offered.

### Key Entities

- **File tree leaf (extended)**: the inline file row shown under an expanded folder in the Folder tree (feature 016). This feature adds a revealed-on-interaction ⋯ actions affordance to it; its identity, badges, and focus behavior are otherwise unchanged.
- **File actions menu (reused)**: the existing per-file operations menu from the File browser (rename/move/copy/link/status/history/download/export/open-modes/delete and preview access), unchanged; this feature makes it reachable from a second location.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the file operations available on a file in the File browser are reachable and produce the same result when started from that file's row in the Folder tree (no operation is browser-only).
- **SC-002**: A user can complete a file operation (e.g. rename or change status) entirely from the Folder tree — without first pointing the File browser at that folder — in a single interaction path.
- **SC-003**: The ⋯ actions control is reachable and operable by keyboard on 100% of tree file rows (no mouse-only path), meeting the same accessibility bar as the File browser menu.
- **SC-004**: After an action started from the tree changes a folder's contents, both the tree and the File browser reflect the change on the next refresh with 0 stale rows.
- **SC-005**: At rest (no hover, no focus, no open menu), the tree's visual density is unchanged from before — the ⋯ controls do not clutter the tree, so navigation readability is preserved.

## Assumptions

- The feature **reuses the File browser's existing file actions menu** as-is (the operations, their flags, rights, link/empty/trashed handling, and outcome messaging). No new operation is introduced; this is a second entry point to the same behavior.
- Since 019, that menu already covers rename, move, copy, link, change status, history, **download**, **export**, **open in a mode (metadata/preview/production/on-air)**, and delete — so "all behavior" means all of those. Preview is reachable via the menu's Open ▸ Preview; a separate always-visible preview button on the tree leaf is **out of scope** (per clarification — the tree leaf gets only the ⋯ menu, not the File browser snippet row's additional preview button).
- Actions started from the tree operate on the **single** hovered/focused file (the tree's model is single-focus, not the File browser's multi-select). Batch/multi-select from the tree is out of scope.
- The reveal pattern matches the File browser's file rows (visible on hover/focus/menu-open, unobtrusive otherwise); the exact styling reuses the shared component library and the minimal, content-first design.
- This is a **Web client, front-end-only** change: it adds no server operation and no data model change; it wires the existing menu into the existing tree leaf. It respects the same feature flags, so operations only appear where already enabled.
- The single authorized account continues to act on behalf of end users; rights and ownership behave exactly as in the File browser.
