# Feature Specification: Toolbar & Menu Customization (Sprint 6)

**Feature Branch**: `010-toolbar-menu-customization`

**Created**: 2026-06-24

**Status**: Draft

**Input**: User description: "do sprint 6" — re-prioritized roadmap (`plan.md` v2, "Layout-first")
**Sprint 6 — Toolbar & menu customization**: turn the two placeholder command surfaces that the Sprint 2
shell (`006-app-shell-dock-regions`) put in the two-tier header into a working **command surface**. The
app bar's placeholder **top menu labels** become a functional **main menu bar** (dropdown menus of grouped
commands, folding in the show/hide **View menu** delivered in Sprint 3), and the placeholder **toolbar
row** beneath it becomes a **customizable toolbar** the user can rearrange: **add, hide, and reorder**
toolbar buttons and **change/replace a button's icon image**. The toolbar is populated with **transport +
tool placeholder** commands (real audio behavior arrives in the editor sprints). Customization **persists**
across reloads. UI reference: `docs/mockup/edit-page.html`.

## Clarifications

### Session 2026-06-24

- Q: Where does a replacement toolbar-button icon image come from? → A: **The shell's built-in icon set.**
  Changing a button's icon means picking a different icon from the existing shipped icon library;
  **uploading/providing a custom image file is out of scope** for S6 (deferred as a later upgrade). This
  satisfies "replace an icon → shows new image" while keeping these web-client-only shell sprints free of an
  image upload/validation/storage pipeline, aligned with the §XV minimal/flat philosophy. (Sets FR-006,
  US3, FR-015, Icon image entity.)
- Q: Is the menu bar itself user-customizable, or only the toolbar? → A: **Only the toolbar is
  customizable; the menu bar structure is shipped/fixed.** The main menu bar is a fixed, functional command
  surface (hosting the S3 View menu + command placeholders); add / hide / reorder applies to **toolbar
  buttons only**. Menu-item add/hide/reorder is **out of scope** for S6 (deferrable later). (Sets FR-008,
  FR-015, "the toolbar is the user-customizable surface" assumption.)
- Q: How far does toolbar customization persist in S6? → A: **Client-side, per browser** (like the S1 theme
  preference) — a single configuration that survives reload. Server-side / per-user / cross-device sync and
  multi-named capture are **out of scope** (deferred to Workspaces, S7). This satisfies the roadmap
  "persists" test without a layout back-end, consistent with the web-client-only shell sprints. (Sets
  FR-007, persistence assumption.)
- Q: How should not-yet-active (transport/tool) placeholder commands behave when invoked? → A: **Visibly
  disabled / dimmed** — present and labelled but non-interactive, with an accessible "not yet available"
  state; they **cannot be invoked** and become enabled when their real action lands in the editor sprints
  (S22+). This is unambiguous, impossible to mistake for broken, and trivially testable. (Sets FR-010,
  SC-005, the "Placeholder command" edge case.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Customize the toolbar: add, hide, and reorder buttons (Priority: P1)

The user opens an explicit **"Customize toolbar"** affordance and rearranges the toolbar row: **adds** a
command button from a catalog of available commands, **hides/removes** a button that is currently shown,
and **reorders** the buttons into the sequence they prefer. The toolbar reflects every change immediately,
and the arrangement **persists** so it is still there after a reload.

**Why this priority**: A configurable toolbar is the headline of the sprint and the "item 13 toolbar"
goal — a customizable command surface. Add / hide / reorder is the core new value and the behavior the
roadmap's demo test exercises ("Hide an icon → persists; reorder → persists"). It is independently
demonstrable and is the foundation the icon-image and menu-bar stories build around.

**Independent Test**: With the shell loaded, open the customize-toolbar affordance, add a button, hide a
shown button, and reorder two buttons; confirm the toolbar updates immediately, then reload and confirm
the customized arrangement is restored. Delivers value on its own: the toolbar is user-configurable and
the configuration sticks.

**Acceptance Scenarios**:

1. **Given** the toolbar in its default arrangement, **When** the user opens the customize affordance and
   **adds** an available command, **Then** that button appears on the toolbar with its icon and accessible
   label, in the chosen position.
2. **Given** a toolbar button that is currently shown, **When** the user **hides/removes** it, **Then** it
   disappears from the toolbar and moves back into the catalog of available (hidden) commands.
3. **Given** two or more toolbar buttons, **When** the user **reorders** them, **Then** the toolbar shows
   the new left-to-right order immediately.
4. **Given** any add / hide / reorder change, **When** the user reloads the app, **Then** the customized
   toolbar arrangement is restored exactly as left (it persists), not reset to the default.
5. **Given** a customized toolbar, **When** the user invokes **"reset to default"**, **Then** the toolbar
   returns to its shipped default set and order.

---

### User Story 2 - Functional main menu bar (Priority: P1)

The user clicks a top-level label in the app bar's **menu bar** (e.g. *File*, *Edit*, *View*, *Tools*,
*Help*) and a dropdown menu opens listing that menu's commands grouped under it. The **View** menu
delivered in Sprint 3 (show/hide panels) is folded into this menu bar unchanged, so toggling a panel's
visibility still works; the remaining menus expose the transport / tool / editor command **placeholders**.
Invoking a command that has a real action (e.g. a View show/hide toggle) performs it; placeholder commands
are visibly present and labelled.

**Why this priority**: The menu bar is the other half of the sprint deliverable ("Configurable toolbar +
menu") and the canonical command surface that frames the whole app. It carries the already-working S3
View menu and gives every command a discoverable home, so it ranks alongside the toolbar as P1. It is
independently testable from toolbar customization.

**Independent Test**: Click each top-level menu label and confirm a grouped dropdown opens; toggle a panel
from the **View** menu and confirm the panel shows/hides (S3 behavior intact); confirm the transport / tool
/ editor commands are present as labelled menu items. Delivers value on its own: a working, discoverable
menu bar.

**Acceptance Scenarios**:

1. **Given** the app bar, **When** the user clicks a top-level menu label, **Then** a dropdown menu opens
   showing that menu's grouped commands, and clicking the label again (or clicking away / pressing Escape)
   closes it.
2. **Given** the **View** menu, **When** the user toggles a panel's visibility, **Then** the panel shows or
   hides exactly as in Sprint 3 (no regression to the show/hide behavior).
3. **Given** a menu containing transport / tool / editor commands, **When** the user opens it, **Then**
   those commands are present as clearly-labelled menu items; placeholder commands that have no real action
   yet are shown as **visibly disabled (dimmed), non-interactive** items rather than missing.
4. **Given** an open menu, **When** the user moves to an adjacent top-level label, **Then** the adjacent
   menu opens and the previous one closes (standard menu-bar behavior).

---

### User Story 3 - Replace a toolbar button's icon (Priority: P2)

The user changes the **icon** displayed on a toolbar button by picking a different one from the built-in
icon set, and the toolbar shows the new icon. The replacement **persists** across reloads.

**Why this priority**: Changing a button's icon is explicitly called out in the sprint deliverable ("incl.
custom icon image") and in the demo test ("replace an icon image → shows new image") — satisfied here by
picking from the built-in icon set (clarified 2026-06-24; no custom upload) — but it is a refinement of the
toolbar that is only meaningful once add / hide / reorder (US1) exists, so it ranks below the core
customization.

**Independent Test**: Open a toolbar button's icon-change affordance, choose a different icon from the
built-in set, and confirm the button immediately shows the new icon; reload and confirm the new icon is
still shown. Delivers value on its own: a button's icon can be changed and the change sticks.

**Acceptance Scenarios**:

1. **Given** a toolbar button with its default icon, **When** the user opens the button's "change icon"
   affordance and selects a different icon from the built-in icon set, **Then** the button immediately
   displays the new icon in place of the old one.
2. **Given** a button whose icon was changed, **When** the user reloads the app, **Then** the button still
   shows the replacement icon (it persists).
3. **Given** a button whose icon was changed, **When** the user resets that button's icon (or resets the
   toolbar to default), **Then** the button returns to its shipped default icon.

---

### User Story 4 - Menu and toolbar customization are keyboard- and assistive-tech-accessible (Priority: P3)

A keyboard-only user can open and navigate the main menu bar and invoke its commands, and can open the
customize-toolbar flow to add / hide / reorder buttons and change a button's icon, entirely from the
keyboard. The menu bar, its menus, and the toolbar expose the correct roles to assistive technology, and
each change (a command invoked, a button added/hidden/reordered, an icon changed) is announced.

**Why this priority**: Accessibility is required by the shell's established posture (carried from
S2/S3/S4/S5) and broadens who can configure the workspace, but the interactions are demonstrable for
pointer users first, so it is the lowest priority of the four while remaining in scope.

**Independent Test**: Using only the keyboard, open the menu bar, navigate between menus and into items,
invoke a View toggle; then open the customize-toolbar flow and add, hide, reorder a button and change a
button's icon — confirming roles/labels are exposed and each state change is announced. Delivers value on
its own: the whole command surface is operable without a pointer.

**Acceptance Scenarios**:

1. **Given** a focused menu bar, **When** the user navigates with the keyboard, **Then** menus open/close
   and items receive focus following standard menu-bar semantics, with menubar/menu/menuitem roles exposed
   to assistive technology.
2. **Given** the customize-toolbar flow opened from the keyboard, **When** the user adds, hides, or reorders
   a button, **Then** the action is keyboard-operable (no pointer-only drag required) and the result is
   announced.
3. **Given** a toolbar button, **When** the user changes its icon from the keyboard, **Then** the
   change is keyboard-operable and the new icon's label/state is announced.

---

### Edge Cases

- **Empty toolbar**: When the user hides every button, the toolbar row remains present (it does not
  collapse or disappear) and still exposes the customize affordance so buttons can be added back; it does
  not leave a broken or zero-height gap in the header.
- **Reset to default**: Resetting the toolbar restores the shipped default set, order, and icons,
  discarding all add / hide / reorder / icon-replacement changes; a confirmation prevents accidental loss.
- **Duplicate / re-add**: Hiding a button then adding the same command again restores it without creating a
  duplicate entry; a command already shown is not offered again in the "add" catalog (or adding it is a
  no-op).
- **Placeholder command**: A transport / tool / editor command that has no real action yet renders as a
  **visibly disabled (dimmed), non-interactive** control with an accessible "not yet available" state — it
  cannot be invoked (no click/keyboard activation), so it never throws or appears broken; it becomes
  enabled when its real behavior arrives in the editor sprints.
- **Long / Vietnamese labels**: Menu labels, menu items, toolbar button tooltips/labels, and the
  customize-UI text render Vietnamese diacritics and longer strings without breaking the menu bar, dropdown,
  toolbar row, or customize dialog.
- **Theme switch**: Toggling the theme while a menu is open or the customize flow is active restyles the
  menu bar, dropdowns, toolbar, customize UI, and any icon picker uniformly, with the current customization
  intact.
- **Icon picker dismissed without choosing**: Opening a button's "change icon" picker and closing it
  without selecting leaves the button's current icon unchanged; no blank or broken icon is shown.
- **Reload / sign-out**: After a reload the customized toolbar and menu configuration is restored from the
  persisted user preference; behavior across sign-out and across different browsers/devices follows the
  persistence scope (see Assumptions — server-side, per-user, multi-named capture is Workspaces, S7).
- **Narrow viewport (< 1024px)**: At widths below the supported minimum the header (menu bar + toolbar)
  follows the same scroll/overflow behavior established in S2 rather than breaking the layout.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The placeholder **toolbar row** from the Sprint 2 shell (S2 FR-002 / FR-009) MUST become a
  **functional, customizable toolbar** populated with command **buttons**, each rendering an **icon** and
  carrying an **accessible label**. The toolbar is seeded with a shipped **default** set/order of buttons.
- **FR-002**: The user MUST be able to **add** a button to the toolbar by choosing a command from a
  **catalog of available commands** (the transport / tool / editor placeholders plus any real commands);
  the added button appears on the toolbar in the chosen position.
- **FR-003**: The user MUST be able to **hide/remove** a shown toolbar button; the button leaves the toolbar
  and returns to the catalog of available (not-shown) commands.
- **FR-004**: The user MUST be able to **reorder** toolbar buttons; the new left-to-right order is reflected
  on the toolbar immediately.
- **FR-005**: Add / hide / reorder MUST be reachable through an **explicit "Customize toolbar" affordance**
  (e.g. a menu entry and/or a toolbar overflow control) that is **keyboard-reachable** (FR-012); the
  customize interactions MUST NOT depend on a pointer-only gesture (a keyboard path exists for each).
- **FR-006**: The user MUST be able to **change/replace the icon** of a toolbar button by selecting a
  different icon from the shell's **built-in icon set**; the new icon MUST display immediately in place of
  the old one. **Uploading/providing a custom image file is out of scope** for S6 (deferred, see FR-015).
- **FR-007**: Toolbar customization (button set, order, and replaced icons) MUST **persist across reloads**
  as a **client-side, per-browser user preference** (mirroring how the theme preference persists from S1) —
  a single configuration restored on next load. Server-side / per-user / cross-device sync is out of scope
  (deferred to Workspaces, S7). The feature MUST provide a way to **reset to the shipped default**.
- **FR-008**: The app bar's placeholder **top menu labels** (S2 FR-002) MUST become a **functional main
  menu bar**: clicking/activating a top-level label opens a **dropdown menu** of that menu's **grouped
  commands**, and standard menu-bar behavior applies (open/close, move between adjacent menus, close on
  click-away / Escape). The menu bar's **structure is shipped/fixed** in S6 — it is a functional command
  surface and is **not** itself user-reorderable; add / hide / reorder applies to **toolbar buttons only**
  (FR-002–FR-004).
- **FR-009**: The **View menu** delivered in Sprint 3 (show/hide panels) MUST be **incorporated into the
  menu bar without regressing** its show/hide behavior; toggling a panel from the menu bar shows/hides it
  exactly as in S3.
- **FR-010**: The menu bar and toolbar catalog MUST expose the **transport** (e.g. play / pause / stop /
  record) and **tool** (e.g. selection / edit tools) commands as **placeholders**: present and labelled,
  but performing **no real audio/editor behavior yet** (deferred to the editor sprints). Placeholder
  commands MUST render as **visibly disabled (dimmed), non-interactive** controls with an accessible "not
  yet available" state — they MUST NOT be invocable (no click/keyboard activation) and MUST NOT appear
  broken; commands that do have a real action (e.g. View toggles, theme toggle, account actions) MUST
  perform it.
- **FR-011**: All new chrome (menu bar, dropdown menus, toolbar buttons, the customize-toolbar UI, and any
  icon picker/upload UI) MUST be styled from the **S1 design tokens** and MUST **restyle uniformly on theme
  toggle**, consistent with the shell's existing themed surfaces.
- **FR-012**: The menu bar, its menus, and the toolbar MUST be **keyboard-operable** and expose correct
  assistive-technology roles (menubar / menu / menuitem for the menu bar; a toolbar role for the toolbar),
  and each customization change (command invoked, button added / hidden / reordered, icon changed) MUST be
  **announced** to assistive technology.
- **FR-013**: The feature MUST be **feature-flag gated** and MUST extend the existing shell **without
  regressing** any S2–S5 behavior carried forward (the two-tier header structure, the four dock regions and
  status bar, resize / show-hide / collapse, tabs / drag-dock, float & auto-hide, the always-on center
  Editor, region clamps, ≥1024px coherence / <1024px scroll behavior, and theme toggle).
- **FR-014**: When **all** toolbar buttons are hidden, the toolbar row MUST remain present and still expose
  the customize affordance (no collapse to a broken/zero-size gap); **reset to default** MUST restore the
  shipped set, order, and icons.
- **FR-015**: This sprint MUST NOT introduce **Workspace save/restore** (S7) — i.e. no multiple named
  layout snapshots and no capture of toolbar config into a workspace — and MUST NOT implement **real
  transport / editing behavior** for the placeholder commands (editor sprints). Those capabilities MUST
  remain **deliberately disabled / unwired**, so the delivered S6 surface exposes only a working menu bar
  plus an add / hide / reorder / replace-icon customizable toolbar that persists as a single user
  preference, and stays independently testable. **Replacing a button's icon with an uploaded/custom image
  file is also out of scope** (icon changes pick from the built-in icon set only, FR-006).
- **FR-016**: Menu labels, menu items, toolbar button labels/tooltips, and customize-UI text MUST render
  **Vietnamese diacritics and longer strings** at every permitted size without layout breakage or
  meaning-losing truncation.

### Key Entities *(include if feature involves data)*

- **Command**: A named, invocable action exposed in the menu bar and/or the toolbar catalog — has a label,
  an icon, and either a real action or a not-yet-active placeholder marker (transport, tool, editor, View,
  theme, account, etc.). The fixed source set commands are drawn from.
- **Toolbar configuration**: The user's customization of the toolbar — which commands are **shown**, their
  **order**, and any **replaced icon** (from the built-in set) per button. Persists as a user preference across reloads;
  resettable to the shipped default. (Capturing this into multiple named layouts is Workspaces, S7.)
- **Menu bar**: The structured set of top-level menus (e.g. File / Edit / View / Tools / Help) and the
  commands grouped under each; incorporates the S3 View menu. Its structure is shipped/fixed in S6 (the
  user-customizable surface is the toolbar — see Assumptions).
- **Icon**: The icon displayed on a toolbar button — the shipped default, or a replacement the user picks
  from the shell's built-in icon set (custom uploaded images are out of scope, FR-006).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can add a command to the toolbar, hide a shown button, and reorder buttons, with the
  toolbar reflecting each change immediately, in 100% of attempts.
- **SC-002**: After any add / hide / reorder / icon-replace change, reloading the app restores the exact
  customized toolbar (set, order, icons) in 100% of attempts — the customization persists.
- **SC-003**: A user can change a toolbar button's icon (from the built-in set) and see the new icon
  displayed immediately, and still displayed after reload, in 100% of attempts.
- **SC-004**: A user can open every top-level menu from the menu bar and see its grouped commands, and
  toggling a panel from the **View** menu shows/hides it exactly as in Sprint 3 (no show/hide regression).
- **SC-005**: Transport and tool commands are present and labelled in the menu bar / toolbar catalog in
  100% of attempts, rendered as visibly disabled (dimmed), non-interactive controls that cannot be invoked
  and never error or appear broken.
- **SC-006**: A keyboard-only user can open and navigate the menu bar, invoke a command, and add / hide /
  reorder a toolbar button and change a button's icon — entirely from the keyboard — with correct roles
  exposed and each change announced to assistive technology.
- **SC-007**: A user can **reset** the toolbar to its shipped default and recover from any customization
  (including hiding all buttons) in 100% of attempts, with the toolbar row never left in a broken/empty
  state.
- **SC-008**: The S2–S5 baseline does not regress: the two-tier header, four regions, status bar, panel
  resize / show-hide / collapse, tabs / drag-dock, float & auto-hide, the always-on center Editor, and theme
  toggle all remain intact alongside the new menu bar and customizable toolbar.
- **SC-009**: Menu labels, menu items, toolbar labels/tooltips, and customize-UI text render with
  Vietnamese labels and longer strings at every permitted size with no layout breakage or meaning-losing
  truncation, and restyle uniformly on theme toggle.

## Assumptions

- "Sprint 6" refers to the rewritten **v2** roadmap (`plan.md`, "Layout-first") Sprint 6 — *Toolbar & menu
  customization (item 13 toolbar)* — which depends on Sprint 2 (`006-app-shell-dock-regions`). v2 S0–S5
  are already delivered and reused; this spec does not re-deliver them.
- This sprint builds **directly on the Sprint 2 shell** (`006`): it turns the **placeholder top menu
  labels** (app bar) into a functional menu bar and the **placeholder toolbar row** into a customizable
  toolbar — both surfaces S2 intentionally left unwired (S2 FR-009). It reuses the S1 design tokens /
  component library (`003-ui-foundation-theme`), the S3 **View menu** (show/hide), and the existing
  feature-flag mechanism; no new design-system or flag infrastructure is introduced.
- **The toolbar is the user-customizable surface; the menu bar's structure is shipped/fixed in S6.** The
  roadmap's customization verbs (add / hide / reorder / replace-icon) attach to "toolbar icons", so the
  main menu bar is delivered as a fixed, functional command surface (hosting the S3 View menu + command
  placeholders) and is not itself user-reorderable in S6. (Confirmed via clarification 2026-06-24;
  menu-item add/hide/reorder is deferrable to a later sprint.)
- **Customization persists as a user preference** (the roadmap S6 demo test requires "Hide an icon →
  persists; reorder → persists"). This is treated like the **theme preference** from S1 — a persisted
  single configuration — and is deliberately distinct from the **session-only** layout state of S3–S5
  (which resets on reload). It is **not** the multi-named layout capture of Workspaces (S7), which will
  later snapshot toolbar config alongside panel layout. Because the prior shell sprints are web-client-only
  with no layout back-end, persistence is assumed **client-side** (per browser); server-side / per-user /
  cross-device persistence is deferred with Workspaces (S7).
- **Transport + tool commands are placeholders** in S6: present and labelled in the menu/toolbar but
  performing no real audio or editing action yet (real behavior arrives in the editor sprints, S22+).
  Commands that already have a real action (View show/hide, theme toggle, account actions) keep working.
- The **two-tier header, four dock regions, status bar, and the always-on center Editor** are carried from
  S2–S5 unchanged; this sprint adds the menu/toolbar command layer on top without altering the dock/panel
  model.
- The minimum supported viewport width (**1024px**) and the below-1024px scroll/overflow behavior carry over
  unchanged from S2; exact menu-bar interaction details, customize-UI layout, icon-picker presentation,
  drag-vs-explicit reorder mechanics, persistence storage key, and keyboard bindings are implementation
  details for planning, guided by the mockup (`docs/mockup/edit-page.html`) and the front-end
  constitution's minimal/flat philosophy (§XV).
