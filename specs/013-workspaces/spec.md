# Feature Specification: Workspaces — Save & Restore the Whole Layout

**Feature Branch**: `013-workspaces`

**Created**: 2026-07-05

**Status**: Draft

**Input**: User description: "do sprint 7" — Sprint 7 of the roadmap (item 14): capture full layout state (panel placement, sizes, tab groups, float positions, visibility, toolbar, theme); create/save/delete multiple workspaces; open a saved workspace; default workspace at login.

## Summary

Users invest effort arranging the editing shell — docking and floating panels, grouping them into tabs, sizing regions, customizing the toolbar, picking a theme. Today that arrangement lives only in the current browser session: a reload resets the panel layout to the default, and the toolbar/theme survive only as a single unnamed preference in one browser.

This feature introduces **Workspaces**: named snapshots of the entire shell arrangement that belong to the signed-in user. A user can save the current arrangement under a name (e.g. "Mix", "Edit") and switch between saved workspaces at any time from the workspace selector in the app bar. Signing in reopens whatever workspace was last active — on any device — with a user-designated default workspace as the starting point when no last-active exists. A workspace stores **layout only** (Adobe-style) — it never owns folders, files, or search context, and the theme remains a standalone personal preference outside workspaces.

This completes two deferrals from earlier sprints: cross-reload layout persistence (deferred by the native-shell feature) and server-side, per-user, multi-named capture of toolbar customization (deferred by the toolbar feature).

## Clarifications

### Session 2026-07-05

- Q: Where do workspaces live? → A: Server-side, per user account — workspaces follow the user across browsers/devices (adds API + database scope to this sprint).
- Q: What does a plain page reload (F5) restore mid-session? → A: The active workspace's saved snapshot — the active selection is remembered across reloads, unsaved layout tweaks are lost. (Sign-in behavior refined by the "active selection" clarification below.)
- Q: Switching away with unsaved layout changes — guard or silent? → A: Prompt with Save / Discard / Cancel when (and only when) unsaved changes exist; no prompt on reload (browser-limited), where unsaved changes are simply lost.
- Q: Is the theme (dark/light) part of a workspace? → A: No — theme stays a standalone per-user preference (Sprint 1); a workspace captures layout + toolbar only. Deliberate deviation from the roadmap's item-14 list.
- Q: Where is the active workspace selection remembered? → A: Server-side, per user — the last active workspace follows the account across browsers/devices. Sign-in restores the last active workspace; the designated default applies only when no last-active exists (first sign-in, or it was deleted). The roadmap's "default workspace at login" is thereby satisfied as the fallback path (recorded deviation).
- Q: Signing out with unsaved layout changes — same guard as switching? → A: No prompt on sign-out; unsaved changes are silently lost, same as reload. The Save / Discard / Cancel guard applies only to workspace switching.
- Q: Does the workspace model supersede Sprint 6's per-browser toolbar persistence? → A: Yes, fully — toolbar edits are unsaved workspace changes everywhere; to keep them, save a workspace. The S6 per-browser persistence is deliberately superseded (recorded deviation, not a silent regression); existing per-browser customizations are not migrated.
- Q: Are popped-out browser windows part of a workspace snapshot? → A: Captured as floating groups — saving records a popped-out panel as floating; applying the workspace restores it as a floating group inside the page (no browser-window restore, no popup-blocker failure mode).
- Q: Deleting the active workspace mid-session — which fallback applies? → A: The unified fallback chain everywhere: designated default first, built-in default only if none is designated — same chain as sign-in.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Save the current arrangement and switch between workspaces (Priority: P1)

A user arranges the shell for a mixing session — floats the effects panel, enlarges the editor, groups supporting panels into tabs, hides what they don't need, adjusts the toolbar. They save this arrangement as "Mix". Later they switch to their "Edit" workspace to do cut-and-paste work, and when they switch back to "Mix", every detail of the mixing arrangement returns exactly as saved.

**Why this priority**: This is the core of the feature — named capture and exact restore of the whole layout. Without it nothing else in this sprint has value. It is also the roadmap's demo test.

**Independent Test**: Arrange the layout distinctly → save as "Mix" → rearrange and save as "Edit" → switch back to "Mix". Verify the arrangement (panel placement, sizes, tabs, floats, visibility, toolbar) is restored exactly.

**Acceptance Scenarios**:

1. **Given** a customized arrangement (moved panels, resized groups, a floating panel, a hidden panel, a customized toolbar), **When** the user saves it as a new workspace named "Mix", **Then** "Mix" appears in the workspace selector and is the active workspace.
2. **Given** two saved workspaces "Mix" and "Edit" with different arrangements, **When** the user switches from "Mix" to "Edit" and back to "Mix", **Then** the "Mix" arrangement is restored exactly — panel placement, sizes, tab grouping and active tabs, floating window positions/sizes, panel visibility, and toolbar configuration.
3. **Given** an active workspace with further unsaved layout changes, **When** the user saves the workspace (update in place), **Then** the workspace now holds the new arrangement and restores it on the next switch.
4. **Given** an active workspace with unsaved layout changes, **When** the user switches to another workspace, **Then** they are prompted to **Save / Discard / Cancel** — Save updates the previous workspace then switches, Discard switches without writing the unsaved changes into the previous workspace, Cancel stays put.
5. **Given** an active workspace with no unsaved layout changes, **When** the user switches to another workspace, **Then** the switch happens immediately with no prompt.

---

### User Story 2 - Pick up where you left off at sign-in, on any device (Priority: P2)

A user was working in their "Edit" workspace when they signed out. When they sign back in — even from a different browser or machine — the shell opens already arranged as "Edit", because both their workspaces and their last active selection belong to their account. For a first-ever sign-in (no last active recorded), the workspace they designated as default applies instead.

**Why this priority**: Persistence across sessions is what turns workspaces from a session convenience into a durable personal setup, and a starting workspace at login is an explicit roadmap requirement. It depends on US1 (something must be saved first).

**Independent Test**: Make a workspace active, sign out and sign back in — verify it is restored. Clear/absent last-active with a designated default — verify the default applies. Sign in from a second browser and verify the same workspaces are listed and the last active one is applied.

**Acceptance Scenarios**:

1. **Given** "Edit" was the active workspace when the user signed out, **When** they sign back in, **Then** the shell opens with "Edit" applied and shown as active in the selector.
2. **Given** a user with no recorded last-active workspace but a designated default, **When** they sign in, **Then** the shell opens with the default workspace applied.
3. **Given** a user who has never saved a workspace or designated a default, **When** they sign in, **Then** the shell opens with the built-in default arrangement.
4. **Given** workspaces saved and a workspace active in one browser, **When** the same user signs in from another browser, **Then** the same workspaces are available and the last active workspace is applied there.

---

### User Story 3 - Manage workspaces: rename, delete, set default, reset (Priority: P3)

A user keeps their workspace list tidy: they rename "Mix 2" to "Broadcast", delete workspaces they no longer use, change which workspace is the default, and can always fall back to the built-in default arrangement.

**Why this priority**: Housekeeping completes "create/save/delete multiple workspaces" from the roadmap but is valuable only once saving and switching (US1) and persistence (US2) exist.

**Independent Test**: Create several workspaces, rename one, delete one, change the default designation, and reset to the built-in default. Verify the list, the default marker, and the applied layout behave as expected after each action.

**Acceptance Scenarios**:

1. **Given** a saved workspace, **When** the user renames it, **Then** the new name appears in the selector and the workspace's arrangement is unchanged.
2. **Given** a saved workspace that is not active, **When** the user deletes it, **Then** it disappears from the selector and other workspaces are unaffected.
3. **Given** the active workspace is deleted, **When** the deletion completes, **Then** the shell falls back along the standard chain — the designated default workspace, else the built-in default — and the selector shows the fallback as active.
4. **Given** several workspaces, **When** the user marks one as default, **Then** the default marker moves to it, and it is what a sign-in with no recorded last-active workspace opens with.
5. **Given** any state, **When** the user chooses the built-in default workspace, **Then** the shipped default arrangement (default panel placement, default toolbar; theme unaffected) is applied.

---

### Edge Cases

- **Duplicate names**: Saving a workspace under a name the user already has is rejected with a clear message (names are unique per user, compared case-insensitively).
- **Empty/invalid names**: A workspace name must be non-empty after trimming and within a reasonable length limit; Vietnamese characters (Unicode, diacritics) are fully supported.
- **Deleting the default-designated workspace**: The default designation falls back to the built-in default.
- **Last-active workspace no longer exists at sign-in** (e.g. deleted from another session): the designated default applies; absent that, the built-in default.
- **Built-in default**: The built-in default workspace always exists, cannot be renamed or deleted, and cannot be overwritten by saving onto it (saving while it is active requires a new name).
- **Stale or invalid snapshot**: If a saved workspace can no longer be applied cleanly (e.g. it references a panel that no longer exists in a newer app version, or the stored snapshot is unreadable), the system applies as much as it validly can or falls back to the built-in default arrangement — it never leaves the user with a broken or empty shell, and it tells the user what happened.
- **Off-screen floating windows**: When restoring floating panels on a smaller screen than the one they were saved on, each floating panel is brought back within the visible viewport.
- **Popped-out panel open at save time**: recorded in the snapshot as a floating panel; applying the workspace never opens separate browser windows.
- **Two concurrent sessions**: If the same user saves workspaces from two open sessions, the last completed save wins; the list shown refreshes on next load or switch (no real-time sync required).
- **Sign-out with unsaved layout changes**: No prompt — the changes are lost (like reload); the next sign-in re-applies the active workspace's saved snapshot.
- **Pre-existing per-browser toolbar customization** (from the toolbar sprint): ignored once this feature is active — the active workspace's toolbar (or the shipped default) applies; users keep customizations by saving them into a workspace.
- **Save/switch failure**: If saving or loading fails (e.g. connectivity), the user is informed and the current on-screen arrangement is left untouched.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST be able to capture the complete current shell arrangement as a workspace snapshot, covering: panel placement (which group/region each open panel is in), panel/group sizes, tab grouping and the active tab per group, floating panel positions and sizes, which panels are open vs closed, and the toolbar customization (button set, order, and replaced icons). A panel popped out into a separate browser window is captured as a floating panel (position/size), and restores as a floating panel inside the page. The theme (dark/light) is NOT part of the snapshot — it remains a standalone user preference that workspaces never change.
- **FR-002**: Users MUST be able to save the current arrangement as a **new named workspace**, and to **update** an existing workspace in place with the current arrangement.
- **FR-003**: Workspace names MUST be unique per user (case-insensitive), non-empty after trimming, bounded in length, and MUST fully support Vietnamese (Unicode) characters.
- **FR-004**: Users MUST be able to see their workspaces and the active one in the workspace selector in the app bar, and switch to any saved workspace; switching MUST restore the selected workspace's saved arrangement exactly (all state listed in FR-001) without a full page reload.
- **FR-005**: Layout changes made after a workspace is applied are session-only until the user explicitly saves. Switching workspaces while unsaved changes exist MUST prompt the user with **Save / Discard / Cancel** (the prompt appears only when unsaved changes exist); unsaved changes MUST NOT be silently written into the previously active workspace. A page reload or sign-out re-applies/loses unsaved changes without a prompt — the guard applies only to workspace switching (unsaved changes do not survive reload or sign-out).
- **FR-013**: The active workspace selection MUST be recorded per user account and remembered across page reloads, sign-ins, and devices — a reload or sign-in re-applies the active workspace's saved snapshot (never unsaved changes). Switching workspaces updates the recorded selection; across concurrent sessions the last completed switch wins.
- **FR-006**: Users MUST be able to rename and delete their saved workspaces. Deleting the active workspace MUST fall back per the standard fallback chain (designated default, else built-in default — the same chain as FR-007). The built-in default workspace MUST always exist and MUST NOT allow rename, delete, or overwrite.
- **FR-007**: At sign-in the system MUST automatically apply the user's **last active workspace** (recorded per user account, so it follows the user across browsers/devices). Users MUST be able to designate one workspace as their **default**, which applies when no last-active workspace exists (first sign-in, or the last-active was deleted). If no default is designated either, the built-in default arrangement applies.
- **FR-008**: Workspaces MUST belong to the signed-in user and persist across sessions and browsers/devices: after signing out and back in — including from a different browser — the same workspaces MUST be available and applicable.
- **FR-009**: A workspace MUST store layout state only (FR-001 list). It MUST NOT store or affect folder selection, open files, search context, or any other content state.
- **FR-010**: Applying a workspace whose snapshot is stale or partially invalid MUST degrade gracefully: apply what is valid or fall back to the built-in default arrangement, inform the user, and never leave the shell unusable or empty.
- **FR-011**: Floating panels restored from a workspace MUST be repositioned into the visible viewport if their saved position falls outside it.
- **FR-012**: Saving, renaming, deleting, switching, and setting-default MUST each give clear feedback on success and on failure; on failure the current on-screen arrangement MUST remain untouched.
- **FR-014**: Toolbar customization MUST persist only as part of workspace snapshots, following the same unsaved-changes rules as layout (FR-005). The per-browser toolbar persistence introduced in the toolbar sprint MUST no longer apply once this feature is active; previously stored per-browser customizations are not migrated.

### Key Entities *(include if feature involves data)*

- **Workspace**: A named, user-owned snapshot of the shell arrangement. Attributes: name (unique per user), owner, layout snapshot (panel placement, sizes, tab groups & active tabs, float positions/sizes, panel visibility), toolbar configuration, default-designation flag, created/updated timestamps.
- **Built-in Default Workspace**: The shipped, always-available arrangement (default panel placement, default toolbar, theme untouched). Not user-owned; cannot be renamed, deleted, or overwritten; the universal fallback.
- **Active Workspace**: The workspace whose snapshot was most recently applied; recorded per user account so it follows the user across sessions and devices. On-screen deviations from it are unsaved until the user saves.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of attempts, saving an arrangement as a workspace, switching away, and switching back restores every captured aspect (panel placement, sizes, tabs, floats, visibility, toolbar) exactly as saved.
- **SC-002**: In 100% of attempts, signing out and back in opens the shell with the last active workspace already applied (designated default when no last-active exists; built-in default when neither exists).
- **SC-003**: A user's saved workspaces are available and applicable from a different browser or device in 100% of attempts.
- **SC-004**: Switching workspaces feels immediate — the new arrangement is fully applied in under 2 seconds without a page reload.
- **SC-005**: A user can arrange the layout, save it as a named workspace, and switch between two workspaces in under 1 minute total, without documentation.
- **SC-006**: A stale, invalid, or unreadable workspace snapshot never produces a broken or empty shell — in 100% of such cases the user lands on a usable arrangement and is informed.

## Assumptions

- **Per-user, account-level storage** (confirmed in Clarifications): workspaces are stored against the user account (not per browser) and therefore available across browsers/devices. The existing minimal sign-in from Sprint 0 identifies the user.
- **Workspace = layout only**: Confirmed earlier in the roadmap (Adobe-style). Folders, files, and search context are out of scope for a workspace.
- **Explicit-save semantics**: Workspaces do not auto-save live layout edits; users update a workspace deliberately (matching the roadmap test "back to 'Mix' restores exactly").
- **Theme is excluded from workspaces** (confirmed in Clarifications): the dark/light theme remains the standalone per-user preference from Sprint 1; applying a workspace never changes it. This is a deliberate, recorded deviation from the roadmap's item-14 list.
- **Toolbar persistence superseded** (confirmed in Clarifications): workspaces are the single persistence model for toolbar customization; the Sprint 6 per-browser preference is retired with this feature and existing per-browser customizations are not migrated. The S6 "customize → persists across reloads" acceptance behavior is deliberately superseded by explicit workspace saves — a recorded deviation, not a silent regression.
- **Built-in default exists from prior sprints**: The shipped default arrangement (from the native-shell feature) and shipped default toolbar (from the toolbar feature) serve as the built-in default workspace's content.
- **Scale**: A user keeps a small number of workspaces (order of tens, not thousands); no pagination or search of the workspace list is needed.
- **Concurrency**: Last completed save wins across concurrent sessions of the same user; real-time cross-session sync is out of scope.

### Out of Scope

- Sharing workspaces between users, team/role-based workspaces, or admin-managed presets.
- Import/export of workspaces as files.
- Auto-saving live layout changes into the active workspace.
- Real-time synchronization of workspace changes across concurrently open sessions.
- Any content state in a workspace (folders, files, selections, search context).
- Theme capture in workspaces — theme stays a standalone preference (see Clarifications).
