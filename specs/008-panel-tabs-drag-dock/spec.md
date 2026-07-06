# Feature Specification: Panel Tabs & Drag-to-Dock (Sprint 4)

**Feature Branch**: `008-panel-tabs-drag-dock`

**Created**: 2026-06-23

**Status**: Draft

**Input**: User description: "do sprint 4" — re-prioritized roadmap (`plan.md` v2, "Layout-first")
**Sprint 4 — Panel tabs & drag-to-dock**: add the next layer of VS Code-style panel rearrangement on top
of the resize/show-hide shell delivered in Sprint 3 (`007-panel-resize-show-hide`). The user can group
co-located panels into a **tabbed container** and switch between tabs, and can **drag a panel by its tab
header** to move it into another region (left / right / bottom / center) with a live **drop
preview/highlight** showing where it will land. These are the Dockview capabilities that Sprint 3
deliberately kept disabled (S3 FR-014); Sprint 4 turns them on and wires them up. UI reference:
`docs/mockup/edit-page.html`.

## Clarifications

### Session 2026-06-23

- Q: When a panel is dropped onto the always-on center (Editor) region, how should it land? → A:
  **Dock beside the Editor (split).** Dropping onto the center region splits it so the Editor and the
  docked panel sit **side-by-side**; the panel is **never tab-grouped with the Editor**, so the Editor is
  never hidden behind a tab. This keeps S3's "center always-on, always-visible" rule intact. The Editor
  panel stays pinned (cannot be torn out, closed, hidden, or placed behind a tab); a panel docked beside
  it can be dragged back out, restoring the center to Editor-only. (Updates FR-005, FR-010, SC-005.)
- Q: How far should drag-dock rearrangement go, given Dockview can produce arbitrarily nested layouts? →
  A: **Bounded.** The drop targets are the four named regions (left / right / bottom / center); within a
  region, a **center-drop adds a tab** to that group and an **edge-drop splits the region into two
  adjacent groups (one level; orientation set by the drop edge — see the split-orientation clarification
  below)**. Arbitrarily deep / multi-level nested splitting is **not** exposed in
  S4 — it stays disabled like float (FR-015) — keeping the surface independently testable and aligned with
  the minimal philosophy (§XV). (Updates FR-005, US3, FR-015.)
- Q: What is the default panel arrangement on load (the baseline a reload resets to)? → A: **Each region
  is one tab group.** On load, each multi-panel region presents its panels as a single tab group with the
  first/primary panel active — the left rail groups folder-tree / search / clipbin (folder tree active),
  the right rail groups effects / info / segment (effects active); the bottom and center regions are as
  in S3. This realizes the originally-intended S2 "tab strip" for real. A full reload resets to **this**
  tab-grouped default (not the S3 stacked-with-splitters layout). (Updates FR-001, FR-014, US1.)
- Q: Should a group containing only one panel show its tab header? → A: **Always show the tab header.**
  Every group renders a tab header with one tab per panel, **including single-panel groups** — the tab
  header is the drag handle (FR-004) and the grouping/drop target, so it must always be present (matching
  Dockview's default). This is a functional affordance, not decorative chrome, so §XV's chrome-reduction
  does not remove it. (Updates FR-001.)
- Q: When a region is split by an edge-drop (one level), which split orientation is allowed? → A: **The
  split orientation follows the drop edge.** Dropping on a region's **left or right** edge creates a
  **vertical divider** (the two groups sit side-by-side); dropping on its **top or bottom** edge creates a
  **horizontal divider** (the two groups stack). Each of the four edges produces its natural split, shown
  by the drop preview, and the result is still **one level** of splitting (no deeper nesting, FR-015).
  This supersedes the earlier "side-by-side only" wording. (Updates FR-005, US3, SC-003.)
- Q: Can the user relocate an entire tab group in one drag, or only one panel/tab at a time? → A: **Single
  tab at a time only.** A drag moves exactly **one panel**, grabbed by its tab header (FR-004); relocating
  several panels means dragging their tabs one at a time. Whole-group drag (grabbing the group's header
  strip to move all its tabs at once) is **not** provided in S4 — it is left unwired alongside float and
  deep nesting (FR-015) to keep the surface minimal and independently testable. (Updates FR-004, FR-015.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Group panels into tabs and switch between them (Priority: P1)

Co-located panels in a region (for example the folder tree, search, and clipbin sharing the left rail)
are presented as a **tabbed group**: one panel fills the region at a time, with a tab header per panel
across the top of the group. The user clicks a tab to bring that panel forward, and can drop one panel's
tab onto another panel's group to add it to that tab group.

**Why this priority**: Tab grouping is the headline of the sprint and the natural successor to S3's
"stacked with splitters" presentation — it lets several panels share one region without each one being
squeezed, which is the primary space-saving win. It is independently demonstrable and is the foundation
the drag-to-dock interaction reuses.

**Independent Test**: With the shell loaded, confirm a region containing more than one panel shows a tab
header per panel, clicking each tab brings its panel forward while the others are hidden behind their
tabs, and dragging one panel's tab onto another group adds it as a new tab in that group. Delivers value
on its own: multiple panels coexist in one region without crowding.

**Acceptance Scenarios**:

1. **Given** the default arrangement, **When** the shell loads, **Then** each region presents its panels
   as a single tab group with one active tab (folder tree on the left, effects on the right) and a
   clickable tab header for every panel, including any single-panel group.
2. **Given** a tab group, **When** the user clicks an inactive tab, **Then** that panel comes forward and
   fills the group while the previously active panel is hidden behind its tab, with no resize of the
   region.
3. **Given** two separate panels, **When** the user drops one panel's tab onto the other panel's group,
   **Then** the two become a single tab group and the dropped panel becomes the active tab.
4. **Given** a tab group with several tabs, **When** a tab is activated, **Then** the active tab is
   visually distinct from the inactive tabs and the active panel's content is the one displayed.

---

### User Story 2 - Drag a panel into another region (drag-to-dock) (Priority: P1)

The user grabs a panel by its tab header and drags it across the shell; as the pointer moves over a
region, a **drop preview** highlights the zone where the panel will land (a region edge to dock beside,
or a group center to join as a tab). Releasing the panel moves it to that location and the source and
target regions reflow.

**Why this priority**: Drag-to-dock is the second pillar of the sprint and what makes the layout feel
fully rearrangeable — the user composes their own workspace by moving panels where they want them. With
US1 it completes the sprint's "tabs + drag-dock" deliverable.

**Independent Test**: Grab a panel in the right rail by its tab, drag it over the bottom region, confirm
a drop preview highlights the target, release, and confirm the panel now lives in the bottom region while
the right rail reflows to reclaim the freed space. Delivers value on its own: panels can be relocated.

**Acceptance Scenarios**:

1. **Given** a panel in any region, **When** the user starts dragging its tab header, **Then** a drag
   affordance appears and the candidate drop zones become discoverable as the pointer moves.
2. **Given** a drag in progress over a target region, **When** the pointer hovers a region edge or a
   group center, **Then** a drop preview/highlight clearly shows whether the panel will dock beside the
   target (splitting the region) or join it as a tab, before the user commits.
3. **Given** a drop preview shown over the bottom region, **When** the user releases the panel, **Then**
   the panel moves to the bottom region, the source region reflows to reclaim the space, and no empty gap
   or broken boundary remains.
4. **Given** a drag in progress, **When** the user releases outside any valid drop zone or presses the
   cancel key, **Then** the panel returns to its original location unchanged.

---

### User Story 3 - Reorder tabs and split a region by edge-drop (Priority: P2)

Within a tab group the user reorders tabs by dragging a tab left or right of its siblings. Dropping a
panel onto a region's **edge** (rather than its center) splits the region into two groups — the split
orientation following the edge (left/right → side-by-side, top/bottom → stacked) — so two panels can be
seen at once within what was one region.

**Why this priority**: Reordering and edge-split refine the rearrangement story and give finer control,
but the shell already delivers its core value with US1 and US2, so this ranks below them.

**Independent Test**: Drag a tab to a new position within its group and confirm the order changes; drag a
panel onto the left edge of a region and confirm the region splits into two side-by-side groups with a
splitter between them (resizable per S3).

**Acceptance Scenarios**:

1. **Given** a tab group with multiple tabs, **When** the user drags one tab to a new position among its
   siblings, **Then** the tab order updates to match and the active tab is preserved.
2. **Given** a region with one group, **When** the user drops a panel on a region's **left/right** edge,
   **Then** the region splits into two **side-by-side** groups (one level) with a vertical resizable
   splitter (reusing S3 resize); dropping on the **top/bottom** edge instead splits into two **stacked**
   groups with a horizontal splitter. No deeper nested split is offered.
3. **Given** a region split into two groups, **When** the last panel is dragged out of one of the two
   groups, **Then** the now-empty sub-group is removed and the remaining group expands to fill the region.

---

### User Story 4 - Rearrangement is keyboard- and assistive-tech-accessible (Priority: P3)

A keyboard-only user can move keyboard focus across tabs and activate a tab to bring its panel forward,
and can relocate a panel between regions through a keyboard-reachable command (since pointer drag is not
keyboard-operable), with assistive technology announcing each tab's role, selected state, and the
panel's new location.

**Why this priority**: Accessibility is required by the shell's established posture (carried from S2/S3)
and broadens who can rearrange the workspace, but the interactions are demonstrable for pointer users
first, so it is the lowest priority of the four while remaining in scope.

**Independent Test**: Using only the keyboard, move focus along a group's tabs, activate a tab to switch
panels, then invoke the keyboard "move panel to region" command and confirm the panel relocates — with
assistive technology announcing the tab list, the selected tab, and the move result.

**Acceptance Scenarios**:

1. **Given** keyboard focus in a tab group, **When** the user navigates with the arrow keys and activates
   a tab, **Then** focus moves across the tabs with correct tablist semantics and the activated tab's
   panel comes forward and is announced as selected.
2. **Given** a focused panel, **When** the user invokes the keyboard "move to region" command and chooses
   a target, **Then** the panel relocates to that region (mirroring a drag-to-dock move) and the new
   location is announced.
3. **Given** any rearrangement performed by keyboard, **When** assistive technology inspects the result,
   **Then** each tab's role and selected state and each group's contents are exposed accurately.

---

### Edge Cases

- **Drag onto the always-on center**: Dropping a panel onto the center docks it **beside** the Editor
  (the center splits into Editor + panel side-by-side); the panel is never tab-grouped with the Editor, so
  the Editor stays visible. The Editor panel is **pinned** — it cannot be torn out, closed, hidden, or put
  behind a tab (carried from S3's always-on center) — so the center is never left without the Editor.
- **Last panel dragged out of a side region**: When the final panel leaves a left/right/bottom region,
  that region collapses to the same valid minimal/empty state defined in S3 (no broken or zero-size gap)
  and reappears when a panel is docked back into it.
- **Drag cancelled mid-flight**: Releasing outside any valid drop zone, pressing the cancel key, or
  dropping a tab back onto its own group leaves the layout exactly as it was — no accidental move.
- **Tab overflow**: When a group has more tabs than fit across its header width, the tab header MUST
  remain usable (e.g., overflow affordance) so every panel's tab stays reachable without breaking the
  region frame.
- **Show/hide interaction (S3)**: Hiding a panel that is one tab of a group removes just that tab and the
  group keeps its other tabs; re-showing it (View menu) returns it to its default region/group per S3
  FR-005, not to wherever it was last dragged.
- **Resize after rearrange (S3)**: After a panel is docked into a new region or a region is edge-split,
  the resulting splitters resize per S3 (min/max clamp, no zero-size, no neighbor starvation).
- **Reload during a session**: After a full reload the shell returns to the **S4 default arrangement**
  (one tab group per region, FR-001/FR-014) — not the S3 stacked layout and not the user's last
  rearrangement (no cross-session persistence — that is Workspaces, S7); a user's tab grouping and
  drag-dock moves do not survive a reload.
- **Long / Vietnamese labels**: Tab labels render Vietnamese diacritics and longer titles without
  breaking the tab header or losing meaning, including under tab overflow.
- **Theme switch mid-interaction**: Toggling theme while a drag is in progress or a tab group is active
  keeps the layout state intact and restyles tab headers, drop previews, and splitters uniformly.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The shell MUST present co-located panels in a region as a **tabbed group** — one active
  panel filling the group with a clickable tab header per panel — superseding the S3 "stacked with
  splitters" presentation of co-located panels (S3 FR-003). A region MAY contain one or more groups.
  Every group MUST render its tab header **including a single-panel group** (the tab header is the drag
  handle per FR-004 and the grouping/drop target, so it is always present). The **default arrangement on
  load** is **one tab group per region**: the left rail groups folder-tree / search / clipbin with the
  folder tree active, the right rail groups effects / info / segment with effects active, and the bottom
  and center regions are as in S3 — realizing the originally-intended S2 "tab strip".
- **FR-002**: The user MUST be able to **switch the active tab** within a group by activating its tab
  header, bringing that panel forward and hiding the others behind their tabs, without changing the
  region's size.
- **FR-003**: The user MUST be able to **group panels into a tab container** by dropping one panel onto
  another panel's group; the dropped panel joins as a new tab and becomes active.
- **FR-004**: The user MUST be able to **drag a single panel by its tab header** and move it to another
  region; during the drag the system MUST show a **drop preview/highlight** indicating the exact landing
  zone (dock beside a target by splitting, or join a target group as a tab) before the user commits. A
  drag moves exactly **one panel**; relocating several means dragging their tabs one at a time. **Whole-
  group drag** (moving all of a group's tabs at once via the group header strip) is NOT provided in S4
  (see FR-015).
- **FR-005**: Drag-to-dock MUST support all four regions — **left, right, bottom, and center** — as drop
  targets. Dropping onto a region **edge** docks the panel beside the existing content, splitting the
  region into **two groups — one level only**, with the **split orientation following the drop edge**:
  the **left/right** edge yields a **vertical divider** (groups side-by-side) and the **top/bottom** edge
  yields a **horizontal divider** (groups stacked). Dropping onto a group **center** adds the panel as a
  tab in that group. The rearrangement surface is **bounded**: arbitrarily deep / multi-level nested
  splitting MUST NOT be exposed (it stays disabled per FR-015). Dropping onto the **center region is the
  one exception to center-tab-grouping** — a panel dropped on the center **docks beside the Editor
  (split, orientation following the drop edge)** and is never tab-grouped with it (see FR-010).
- **FR-006**: Completing a drag MUST **move** the panel to the previewed location, reflow the **source**
  region to reclaim the freed space (leaving no empty gap or broken boundary), and reflow the **target**
  region to accommodate the panel.
- **FR-007**: A drag MUST be **cancellable**: releasing outside any valid drop zone, pressing the cancel
  key, or dropping a panel back onto its own group MUST leave the layout unchanged.
- **FR-008**: The user MUST be able to **reorder tabs** within a group by dragging a tab among its
  siblings; the new order MUST hold and the active tab MUST be preserved.
- **FR-009**: When the **last panel leaves a group**, the empty group MUST be removed and its space
  reclaimed by the remaining group(s) or region; when the **last panel leaves a left/right/bottom
  region**, that region MUST collapse to the same valid minimal/empty state defined in S3 (no broken or
  zero-size gap) and reappear when a panel is docked back in.
- **FR-010**: The **center Editor is always-on and always-visible**: the Editor panel MUST be **pinned** —
  it cannot be dragged out, closed, hidden, or placed behind a tab. A panel dropped onto the center MUST
  dock **beside** the Editor (splitting the center into Editor + panel side-by-side), **not** as a tab in
  the Editor's group, so the Editor stays visible at all times; the docked panel can be dragged back out,
  restoring the center to Editor-only.
- **FR-011**: Splitters created by edge-split or by docking beside existing content MUST resize per S3
  (min/max clamp, no zero-size region, no neighbor starvation) and reuse the same splitter behavior and
  chrome.
- **FR-012**: Tab switching MUST be **keyboard-operable** with correct tablist/tab/tabpanel semantics
  (focus moves across tabs by arrow keys; the selected tab and its panel are announced to assistive
  technology). Because pointer drag is not keyboard-operable, the system MUST provide a
  **keyboard-reachable command to move a panel to another region** (mirroring drag-to-dock) that
  announces the result.
- **FR-013**: All new controls (tab headers, drop previews/highlights, and any move/menu affordances)
  MUST be styled from the S1 design tokens and MUST restyle uniformly on theme toggle. Where the layout
  engine renders its own chrome (tab headers, drop targets, splitters), that chrome MUST be themed by
  mapping the engine's style variables to the S1 design tokens — the single documented exception to the
  "shared component library only" rule established in S3 (S3 FR-012).
- **FR-014**: Layout changes from this sprint (tab grouping, tab order, drag-dock moves) MUST NOT be
  persisted across reloads or sign-out; on a full reload the shell MUST return to the **S4 default
  arrangement defined in FR-001** (one tab group per region), not the S3 stacked-with-splitters layout.
  Cross-session layout persistence is out of scope (delivered by Workspaces, S7).
- **FR-015**: This sprint MUST NOT introduce **floating / auto-hide panels** (S5), **toolbar/menu
  customization** (S6), or **Workspace save/restore** (S7). The layout engine is capable of floating out
  of the box, so floating, **arbitrarily deep / multi-level nested splitting** (beyond the one-level
  edge-split of FR-005), and **whole-group drag** (moving all of a group's tabs at once) MUST remain
  **deliberately disabled / unwired**, so the delivered S4 surface exposes only tabs + single-panel
  bounded drag-to-dock on top of the S3 resize/show-hide/collapse surface and stays independently
  testable.
- **FR-016**: The feature MUST extend the existing Sprint 3 shell **without regressing** S3's resize,
  show/hide, collapse/expand, the View menu, the always-on center, fixed-side-rails/fluid-center sizing,
  region min/max clamps, feature-flag gating, or the ≥1024px coherence / <1024px scroll behavior carried
  from S2.
- **FR-017**: A tab header that holds **more tabs than fit** MUST remain fully usable (e.g., via an
  overflow affordance) so every panel's tab stays reachable without breaking the region frame, including
  with longer / Vietnamese labels.
- **FR-018**: The keyboard and assistive-technology behavior of the layout engine's tabs and drag-dock
  MUST be **verified, not assumed**. Any gap (tablist semantics or the keyboard move command per FR-012,
  or token-mapped chrome per FR-013) MUST be closed by **building the missing layer on top of the chosen
  engine** — custom keyboard/ARIA handling or token overrides — **not** by switching engines or deferring
  the requirement. The sprint is not done until FR-012, FR-013, and FR-018 are met.

### Key Entities *(include if feature involves data)*

- **Tab group**: An ordered set of panels sharing one slot in a region, with exactly one **active** tab
  shown at a time; the rest are reachable via their tab headers. Lives for the current session only.
- **Panel placement**: For each panel, which region and group it currently occupies and its tab order
  within that group, as changed by drag-to-dock and reorder. Lives for the current session only; resets
  to the S3 default on reload.
- **Drag/drop state**: The transient state of an in-progress drag — the panel being moved and the
  currently previewed drop zone (region edge vs. group center) — used to render the drop preview and
  resolve the move on release. Exists only during a drag.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can group two or more panels into a single tab container and switch between every
  tab, with 100% of tab activations bringing the correct panel forward and leaving the region size
  unchanged.
- **SC-002**: A user can drag any movable panel from its region into each of the other three regions
  (and beside the Editor in the center via a split), with a drop preview shown before release and the
  panel landing in the previewed location 100% of the time; the source region reflows with no leftover
  gap.
- **SC-003**: A user can reorder tabs within a group and split a region by edge-drop, with the split
  orientation following the drop edge (left/right → side-by-side, top/bottom → stacked) and the resulting
  two groups separated by an S3-style resizable splitter — verified in a quick walkthrough of each region.
- **SC-004**: A keyboard-only user can move focus across a group's tabs, activate a tab, and relocate a
  panel to another region using only the keyboard, and assistive technology announces each tab's selected
  state and the panel's new location.
- **SC-005**: The center Editor is pinned and **always visible** in 100% of attempts — it cannot be
  dragged out, closed, hidden, or placed behind a tab; a panel dropped on the center docks beside it
  (split) rather than tab-grouping with it, and the center is never left without the Editor.
- **SC-006**: After a full reload the shell returns exactly to the S4 default arrangement (one tab group
  per region, FR-001) with no partial or stale tab grouping or drag-dock state, confirming no
  cross-session persistence was introduced.
- **SC-007**: The Sprint 3 baseline does not regress: resize, show/hide, collapse/expand, the View menu,
  the always-on center, and the ≥1024px / <1024px behavior all remain intact alongside the new tab and
  drag-dock interactions.
- **SC-008**: Cancelling a drag (release outside a drop zone or press cancel) returns the panel to its
  origin with the layout unchanged in 100% of attempts; no accidental moves occur.
- **SC-009**: Tab headers, drop previews, and splitters render with Vietnamese labels and longer strings,
  and under tab overflow, at every permitted size with no layout breakage or meaning-losing truncation,
  and restyle uniformly on theme toggle.

## Assumptions

- "Sprint 4" refers to the rewritten **v2** roadmap (`plan.md`, "Layout-first") Sprint 4 — *Panel tabs &
  drag-to-dock* — which depends on Sprint 3 (`007-panel-resize-show-hide`). v2 S0–S3 are already
  delivered and reused; this spec does not re-deliver them.
- This sprint builds **directly on the Sprint 3 shell** (`007`) and the **Dockview** layout engine
  already adopted there. S3 deliberately disabled Dockview's tab-grouping and drag-to-dock (S3 FR-014);
  Sprint 4 **enables and wires** exactly those two capabilities, while keeping floating/auto-hide (S5)
  and layout persistence (S7) disabled.
- Co-located panels, which S3 presented "stacked with splitters," become **functional tab groups** in S4
  — the originally intended grouping (the S2 "tab strip" delivered for real). The user can split them
  apart again via drag-to-dock / edge-drop.
- The **center Editor region is always-on and always-visible** and the Editor panel is **pinned** (carried
  from S3); the center is a valid **drop target**, but a dropped panel docks **beside** the Editor (a
  one-level split), never tab-grouped with it, so the Editor is never hidden behind a tab and the center
  is never without the Editor.
- **Drag-dock is bounded** (clarified 2026-06-23): drop targets are the four named regions; a drag moves
  one panel at a time by its tab header; within a region, center-drop adds a tab and edge-drop splits into
  two groups (one level) with the **split orientation following the drop edge** (left/right → side-by-side,
  top/bottom → stacked). Arbitrarily deep nested splitting and whole-group drag are not exposed in S4 (kept
  disabled alongside float, FR-015).
- **Drag-to-dock is pointer-centric**; the keyboard/assistive-tech path for relocating a panel is a
  separate keyboard-reachable "move to region" command rather than a keyboard simulation of drag, to keep
  the accessible path robust (S3 a11y posture continued; FR-012, FR-018).
- The shared component library and design tokens from S1 (`003-ui-foundation-theme`), the S2 shell
  chrome, and the S3 resize/show-hide/collapse behaviors and feature-flag mechanism are reused; no new
  design-system or flag infrastructure is introduced.
- Layout state (tab grouping, tab order, panel placement) is **session-scoped only**; cross-session
  save/restore is intentionally deferred to Workspaces (S7), so reloading resets to the S3 default.
- The minimum supported viewport width (1024px) and the below-1024px scroll behavior carry over unchanged
  from S2/S3; exact drop-zone hit areas, drop-preview styling, tab-overflow affordance, and keyboard
  step/command bindings are implementation details for planning, guided by the mockup
  (`docs/mockup/edit-page.html`) and the front-end constitution's minimal/flat philosophy (§XV).
