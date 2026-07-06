# Feature Specification: Panel Resize & Show/Hide (Sprint 3)

**Feature Branch**: `007-panel-resize-show-hide`

**Created**: 2026-06-22

**Status**: Draft

**Input**: User description: "do sprint 3" — re-prioritized roadmap (`plan.md` v2, "Layout-first")
**Sprint 3 — Panel resize & show/hide**: add VS Code-style sizing to the static shell delivered in
Sprint 2 (`006-app-shell-dock-regions`). Splitters let the user resize regions/panels by dragging
their borders, honoring per-region minimum/maximum sizes; regions can be collapsed and expanded; and
each panel can be shown or hidden from a menu, with the surrounding layout reflowing to fill the freed
space and restoring cleanly when the panel is shown again. UI reference: `docs/mockup/edit-page.html`.

## Clarifications

### Session 2026-06-22

- Q: What does "Sprint 3" mean here? → A: The **rewritten v2 roadmap** (`plan.md`, "Layout-first")
  Sprint 3 — *Panel resize & show/hide*, which depends on Sprint 2 (`006-app-shell-dock-regions`). The
  `(Sprint N)` labels inside specs `001`–`005` refer to the superseded v1 roadmap and do not map to v2
  numbering. v2 S0–S2 are already delivered; this sprint adds the first layer of panel interactivity on
  top of the static shell.
- Q: Which interactions are in scope for Sprint 3, given the larger panel-system roadmap? → A: Exactly
  three — **(1) resize** regions/panels by dragging splitters with min/max limits, **(2) collapse /
  expand** a region or panel, and **(3) show / hide** each panel from a menu with the layout reflowing.
  Tabs & drag-to-dock (S4), float & auto-hide (S5), toolbar/menu customization (S6), and saving layouts
  as Workspaces (S7) remain **out of scope**.
- Q: Is the resized / hidden layout state persisted across reloads or sign-out? → A: **No.** Persisting
  and restoring layout across sessions is the **Workspace** job (S7). In Sprint 3, layout changes live
  for the duration of the current session/visit; on a full reload the shell returns to the Sprint 2
  default arrangement. "Restore" within this sprint means re-showing a hidden panel or expanding a
  collapsed region back to a sensible size **during the same session**, not surviving a reload.
- Q: What gets resized — individual panels, or the regions that contain them? → A: **Regions**, via the
  splitters between them (left↔center, center↔right, main↔bottom). Within a region that stacks multiple
  panels, the splitters **between stacked panels** are also resizable. A region's panels share the
  region's width/height; the user sizes the region and, where panels are stacked, their relative split.
- Q: How is a panel shown or hidden? → A: From a **View menu** in the header listing every
  registered panel with a visibility toggle (checked = shown). Toggling off removes the panel and its
  region reflows to reclaim the space; toggling on restores it to its default region and a sensible
  size. A region with **no visible panels** collapses to a minimal state without breaking the frame.
- Q: What stops a user from resizing a region into uselessness? → A: Every resizable region has a
  **minimum** size (so its content stays legible / its splitter stays grabbable) and a **maximum** (so
  it cannot starve its neighbors). Dragging past a limit clamps at the limit; the splitter never allows
  a region to vanish by drag — vanishing is done via hide/collapse, which is reversible.
- Q: Must these interactions be keyboard- and assistive-tech-accessible? → A: **Yes.** Splitters are
  focusable and movable with the keyboard (arrow keys) with appropriate separator semantics; the
  show/hide menu and collapse/expand controls are keyboard-reachable and announce their state. This
  continues the accessibility posture established for the shell in S2.
- Q: Does collapse/expand differ from show/hide? → A: **Yes.** *Hide* removes a panel from the layout
  entirely (toggled from the menu) and its region reflows. *Collapse* keeps a region/panel in place but
  shrinks it to a minimal header-only strip that can be expanded back in one action, preserving its
  slot. Both are reversible within the session.
- Q: How are multiple panels that share one region presented in Sprint 3, since tab grouping/switching
  is S4? → A: **Stacked with splitters.** Co-located panels (left: folder tree / search / clipbin;
  right: effects / info / segment) are all visible at once, stacked within the region, with a draggable
  splitter between each (FR-003); show/hide removes one and the rest reflow. This **supersedes the S2
  static "tab strip" visual**, which becomes a stacked layout. Functional **tab grouping/switching
  remains S4** — it is the acknowledged future way to group these same panels, not delivered here.
- Q: Can the center Editor region be hidden or collapsed like the others? → A: **No — the center is
  always-on.** The center Editor region is always visible and has no hide toggle and no collapse
  control; it is the stable anchor of the shell. Only the left, right, and bottom regions and their
  panels are hideable/collapsible. The View menu therefore lists every panel **except** the
  center Editor. This prevents a user from collapsing the workspace into a blank shell.
- Q: When the browser window is resized (staying ≥ 1024px), how do user-set region sizes behave? → A:
  **Fixed side rails, fluid center.** The left, right, and bottom regions retain their set sizes when
  the window resizes; the always-on center region absorbs the growth or shrink. Region minimums/maximums
  still clamp, and below 1024px the established scroll behavior takes over.
- Q: What is the dock geometry — how do the left/right rails relate to the bottom region? → A:
  **Full-width bottom, rails above it.** The main area is split vertically into a **columns row** on top
  (left rail | center | right rail) and a **full-width bottom region** beneath it spanning the entire
  width. The **main↔bottom splitter** resizes the height of the whole columns row vs. the bottom region
  at once (a horizontal splitter across the full width). The left/right rails span the height of the
  **columns row only** (not down past the bottom region). On window resize, the center absorbs width and
  the columns row absorbs height; the side rails and the bottom region keep their set sizes (FR-016).
- Q: Where/what is the "View menu" for show/hide? → A: A **"View" menu in the app bar**, among the
  existing S2 top menu labels. It opens a dropdown listing every panel except the center Editor with a
  checkmark visibility toggle (checked = shown). This reuses the established header chrome; no new
  header element is added, and toolbar customization remains S6. Canonical term hereafter: **View menu**.
- Q: When a collapsed region is expanded again (same session), does it restore its pre-collapse size or
  open to the default? → A: **Expand restores the pre-collapse size.** Collapse/expand remembers the
  region's size from just before collapsing and restores it on expand (within the session); this keeps
  collapse a reversible-in-place action. **Hide/show is different**: re-showing a hidden panel returns it
  to its **default** size, not its last size. This distinguishes the two actions (collapse = restore in
  place, hide = reset to default).
- Q: What layout engine implements the shell's docking/resize behavior? → A: **Dockview** is adopted now
  as the layout engine for the whole panel system (a deliberate early adoption to de-risk S4 tabs/
  drag-dock, S5 float, and S7 serialize-layout, per `plan.md`'s R1 risk note), rather than a
  resize-only library scoped to S3. Consequences recorded here: (1) **Sprint 3 scope is unchanged** — the
  engine's tab-grouping, drag-to-dock, floating, and layout-persistence capabilities MUST stay **disabled
  / not wired** so S3 ships only resize + show/hide + collapse and stays independently testable (FR-014).
  (2) The engine renders its **own chrome** (tab headers, splitters, drop targets) themed via its CSS
  variables mapped to the S1 design tokens — a documented exception to the "shared component library
  only" rule (FR-012). (3) The engine's keyboard/assistive-tech behavior MUST be **verified**, not
  assumed (FR-018). (4) The S2 shell is **re-housed** inside the engine without regressing S2 (FR-019).
  Requirements and success criteria below remain behavior-focused; the engine name is recorded as a
  dependency in Assumptions.
- Q: If the Dockview spike fails verification (keyboard/AT gaps vs FR-010/FR-018, or chrome that can't be
  cleanly token-mapped per FR-012), what is the Sprint 3 fallback? → A: **Stay on Dockview and build the
  gap.** The engine commitment holds; any shortfall is closed within S3 by building the missing layer on
  top of Dockview (custom keyboard handling / ARIA for splitters, token overrides for chrome) rather than
  switching engines or blocking the sprint. Sprint 3 is **not considered done** until FR-010/FR-012/
  FR-018 are met this way. This accepts that S3 may take longer if the gaps are large, in exchange for
  keeping the single-engine strategy intact.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Resize regions by dragging splitters (Priority: P1)

The user drags the divider between two regions (for example, the boundary between the left navigation
and the center editor, or between the main area and the bottom mixer band) and the regions grow and
shrink in response, down to a minimum and up to a maximum, so the workspace can be tuned to the task at
hand.

**Why this priority**: Resizing is the core, most-requested sizing behavior and the foundation the rest
of the panel system builds on. A shell whose regions cannot be sized is the single biggest limitation
left from Sprint 2, so this is the primary value of the sprint.

**Independent Test**: With the shell loaded, drag each region splitter and confirm the adjacent regions
resize smoothly, clamp at sensible minimum and maximum sizes, and that panel content reflows to the new
size without overlap or clipping. Delivers value on its own: the layout becomes adjustable.

**Acceptance Scenarios**:

1. **Given** the shell with its default arrangement, **When** the user drags the splitter between two
   regions, **Then** the region on each side resizes continuously to follow the pointer and the change
   is visible immediately.
2. **Given** a region being resized, **When** the user drags past its minimum or maximum size, **Then**
   the size clamps at the limit and the region never collapses to nothing or starves its neighbor.
3. **Given** a region that stacks more than one panel, **When** the user drags the splitter between two
   stacked panels, **Then** the panels' relative split changes while the region's overall size is
   unchanged.
4. **Given** any region resized to a new size, **When** the user releases the splitter, **Then** the new
   size holds for the rest of the session and panel content remains legible at that size.

---

### User Story 2 - Show or hide any panel from a menu (Priority: P1)

The user opens a View menu in the header, sees every registered panel with a visibility toggle,
and switches a panel off or on. Hiding a panel removes it and the surrounding layout reflows to use the
freed space; showing it again restores it to its place.

**Why this priority**: Show/hide is the second pillar of the sprint and the one that makes the shell
feel uncluttered — users keep only the panels they need on screen. It is independently demonstrable and,
with US1, completes the sprint's headline "resize + show/hide" deliverable.

**Independent Test**: Open the View menu, toggle a panel off, confirm it disappears and its region
reflows to reclaim the space, then toggle it back on and confirm it returns to its default region at its
default size. Delivers value on its own: the user controls which panels are visible.

**Acceptance Scenarios**:

1. **Given** the shell, **When** the user opens the View menu, **Then** every registered panel is
   listed with a clear shown/hidden state.
2. **Given** a visible panel, **When** the user toggles it off, **Then** the panel is removed and its
   region reflows so no empty gap or broken boundary remains.
3. **Given** a hidden panel, **When** the user toggles it on, **Then** it reappears in its default region
   at its default size (not its last size; see FR-008) and the layout re-accommodates it.
4. **Given** a region whose panels are all hidden, **When** the last one is toggled off, **Then** the
   region collapses to a minimal state without breaking the overall frame, and reappears when a panel is
   shown again.

---

### User Story 3 - Collapse and expand a region (Priority: P2)

The user collapses a region (for example, the bottom mixer band or the right rack) to a minimal
header-only strip to maximize working space, and expands it back in a single action when needed,
without losing its place in the layout.

**Why this priority**: Collapse/expand is a fast, reversible way to reclaim space that complements
resize and hide, but the shell is already valuable with US1 and US2 alone, so it ranks just below them.

**Independent Test**: Collapse a region and confirm it shrinks to a minimal strip while keeping its
slot, the neighbors reflow to use the space, and a single expand action restores it to a usable size.

**Acceptance Scenarios**:

1. **Given** an expanded region, **When** the user activates its collapse control, **Then** the region
   shrinks to a minimal header-only strip and its neighbors reflow to use the reclaimed space.
2. **Given** a collapsed region, **When** the user activates its expand control, **Then** the region
   returns to its pre-collapse size (within the session) and its panel content is shown again.
3. **Given** a collapsed region, **When** the user inspects the layout, **Then** the region's slot is
   preserved (it has not been removed like a hidden panel) and its identity remains recognizable.

---

### User Story 4 - Interactions are keyboard- and assistive-tech-accessible (Priority: P3)

A keyboard-only user can focus a splitter and move it with the arrow keys, open the View menu and
toggle visibility, and collapse/expand regions, with assistive technology announcing each control's
role and state.

**Why this priority**: Accessibility is required by the shell's established posture and broadens who can
use the new interactions, but the interactions are demonstrable for pointer users first, so it is the
lowest priority of the four while still being in scope.

**Independent Test**: Using only the keyboard, focus a region splitter and resize it with arrow keys,
open the View menu and toggle a panel, and collapse/expand a region — confirming each control is
reachable, operable, and announced with the correct role and current state.

**Acceptance Scenarios**:

1. **Given** keyboard focus on a region splitter, **When** the user presses the arrow keys, **Then** the
   region resizes in discrete steps and clamps at its min/max, mirroring the drag behavior.
2. **Given** the View menu, **When** a keyboard or assistive-tech user navigates it, **Then** each
   panel's visibility toggle is reachable and its shown/hidden state is announced.
3. **Given** a region's collapse/expand control, **When** it is operated by keyboard, **Then** the action
   succeeds and the control's expanded/collapsed state is announced.

---

### Edge Cases

- **Resize at the viewport floor**: At the minimum supported viewport width (1024px, per S2), region
  minimums may sum close to the available width; because side rails are fixed and the center is fluid
  (FR-016), the center absorbs the squeeze down to its minimum. The shell MUST keep splitters grabbable
  and content legible, clamping resize so regions do not overlap. Below 1024px the shell scrolls (as in
  S2) rather than reflowing.
- **All panels hidden in a region**: Hiding the last panel in a region leaves a valid minimal/collapsed
  region, not a broken or zero-size gap; showing any panel restores the region.
- **Hide then show repeatedly**: Toggling a panel off and on repeatedly returns it to a consistent
  default placement and size each time, with no drift or accumulation of empty space.
- **Collapse vs hide distinction**: A collapsed region is visually distinct from a hidden panel — the
  collapsed region keeps a recognizable strip/slot, whereas a hidden panel is absent from the layout.
- **Reload during a session**: After a full reload the shell returns to the Sprint 2 default arrangement
  (no cross-session persistence — that is Workspaces, S7); the user is not surprised by a half-restored
  layout.
- **Long / Vietnamese labels**: Panel titles in the menu and on collapsed strips render Vietnamese
  diacritics and longer labels without breaking the control or losing meaning.
- **Theme switch mid-interaction**: Toggling theme while a panel is hidden or a region collapsed keeps
  the layout state intact and restyles splitters, menu, and collapsed strips uniformly.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The shell MUST let the user resize regions by dragging the splitter between adjacent
  regions: the vertical **left↔center** and **center↔right** splitters within the columns row, and the
  horizontal, **full-width columns-row↔bottom** splitter (see FR-017), with the adjacent regions resizing
  continuously to follow the pointer.
- **FR-002**: Every resizable region MUST honor a **minimum** and a **maximum** size; dragging past a
  limit MUST clamp at the limit, and a splitter MUST NOT be able to reduce a region to zero or starve a
  neighboring region.
- **FR-003**: Co-located panels in a region MUST be presented **stacked and all visible** (superseding
  the S2 static "tab strip" visual), and the system MUST provide a splitter between the stacked panels
  so the user can adjust their relative split without changing the region's overall size. Functional tab
  grouping/switching of these same panels remains deferred to S4 (see FR-014).
- **FR-004**: The system MUST provide a **View menu** in the app bar (among the existing S2 top menu
  labels) that lists every registered panel **except the center Editor** with a checkmark visibility
  toggle indicating its current shown/hidden state. The center Editor is always-on and MUST NOT appear as
  a hideable item.
- **FR-005**: Toggling a panel **off** MUST remove it from the layout and reflow its region to reclaim
  the freed space, leaving no empty gap or broken boundary; toggling it **on** MUST restore it to its
  **default region, order, and size** (per the registry; not its last size — see FR-008).
- **FR-006**: A region whose panels are **all hidden** MUST collapse to a minimal state without breaking
  the overall frame, and MUST reappear when one of its panels is shown again.
- **FR-007**: The system MUST let the user **collapse** a region (left, right, or bottom) to a minimal
  header-only strip that preserves the region's slot, and **expand** it back to a usable size in a
  single action; collapse is distinct from hide (the slot is retained, not removed). The **center
  Editor region is always-on** and supports neither collapse nor hide.
- **FR-008**: All layout interactions (resize, show/hide, collapse/expand) MUST be reversible within the
  current session. **Expanding** a collapsed region MUST restore the size it had just before collapsing
  (within the session). **Re-showing** a hidden panel MUST return it to its **default** placement and
  size (not its last size). This keeps collapse a reversible-in-place action and hide a reset-to-default
  action.
- **FR-009**: Layout changes from this sprint MUST NOT be persisted across reloads or sign-out; on a full
  reload the shell MUST return to the Sprint 2 default arrangement. Cross-session layout persistence is
  out of scope (it is delivered by Workspaces, S7).
- **FR-010**: Splitters MUST be **keyboard-operable** (focusable, moved in discrete steps by arrow keys,
  clamped at min/max) with appropriate separator semantics; the View menu and collapse/expand
  controls MUST be keyboard-reachable and MUST announce their current state to assistive technology.
- **FR-011**: The system MUST keep panel content **legible and non-overlapping** at every permitted
  size; content reflows to the new region size rather than overflowing or clipping in a way that loses
  meaning.
- **FR-012**: All new controls (splitters, menu, collapse/expand affordances) MUST be styled from the S1
  design tokens and MUST restyle uniformly on theme toggle, with no one-off styling. Where a third-party
  layout engine renders its own chrome (tab headers, splitters, drop targets), that chrome MUST be
  themed by **mapping the engine's style variables to the S1 design tokens** so it is visually
  indistinguishable from native components in both themes. This token-mapping is the **one documented
  exception** to the "shared component library only" rule, allowed solely for the layout engine's chrome;
  all other new controls remain shared-library components.
- **FR-013**: The feature MUST extend the existing Sprint 2 shell and its placeholder panels **without
  regressing** the static arrangement, header, status bar, feature-flag gating, or the ≥1024px coherence
  / <1024px scroll behavior established in S2.
- **FR-014**: This sprint MUST NOT introduce tab grouping, drag-to-dock, floating/auto-hide panels,
  toolbar/menu customization, or Workspace save/restore — these are deferred to S4–S7. Because the chosen
  layout engine is **capable** of these out of the box, they MUST be **deliberately disabled or left
  unwired** (e.g., drag-to-dock and floating turned off, layout serialization not persisted) so the
  delivered S3 surface exposes only resize + show/hide + collapse and remains independently testable
  against this spec. Co-located panels are presented stacked with splitters (FR-003), not as switchable
  tab groups.
- **FR-015**: Region minimums MUST keep the shell coherent at the minimum supported viewport width
  (1024px); where region minimums would exceed available width, the shell MUST clamp resize and fall
  back to the established below-1024px scroll behavior rather than overlapping regions.
- **FR-016**: The sizing model MUST be **fixed side rails, fluid center**: the left, right, and bottom
  regions retain their user-set sizes when the browser window is resized (≥ 1024px), and the always-on
  center Editor region absorbs the remaining growth or shrink. Region minimum/maximum limits still apply,
  and below 1024px the scroll behavior (FR-015) takes over.
- **FR-017**: The dock geometry MUST be **full-width bottom, rails above it**: the main area splits
  vertically into a top **columns row** (left rail | center | right rail) and a **full-width bottom
  region** beneath it. The full-width columns-row↔bottom splitter resizes the height of the whole columns
  row vs. the bottom region; the left and right rails span the height of the columns row only. On window
  resize the center absorbs width and the columns row absorbs height (FR-016).
- **FR-018**: The keyboard and assistive-technology behavior of the chosen layout engine MUST be
  **verified, not assumed**: splitter focus/arrow-key resize and separator semantics (FR-010), and the
  accessibility outcomes in SC-004 and SC-006, MUST be confirmed against the engine's actual output. Any
  gap (in a11y per FR-010/FR-018 or token-mapping per FR-012) MUST be closed by **building the missing
  layer on top of the chosen engine** — custom keyboard/ARIA handling or token overrides — **not** by
  switching engines or deferring the requirement. The sprint is not done until these are met.
- **FR-019**: The existing Sprint 2 shell (app bar, toolbar row, status bar, region frame, and registered
  placeholder panels) MUST be **re-housed inside the layout engine** without regressing the S2 baseline
  (FR-013): the header and status bar remain the bespoke two-tier chrome, and the engine governs only the
  main dock area and its regions/panels.

### Key Entities *(include if data involved)*

- **Region size state**: The current size of each resizable region (and the relative split of stacked
  panels within it), bounded by per-region minimum and maximum limits. Lives for the current session
  only.
- **Panel visibility state**: Per registered panel, whether it is currently shown or hidden, surfaced
  and toggled from the View menu. Lives for the current session only.
- **Region collapse state**: Per region, whether it is expanded or collapsed to a minimal strip, with
  its slot preserved while collapsed and its **pre-collapse size remembered** for restoration on expand.
  Lives for the current session only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can resize every region boundary (left↔center, center↔right, columns-row↔bottom) by
  dragging its splitter, and 100% of resizes clamp at sensible minimum/maximum sizes with no region
  collapsing to zero or overlapping a neighbor.
- **SC-002**: A user can hide and re-show 100% of registered panels from the View menu; each hide
  reflows the region with no leftover gap, and each re-show returns the panel to its default region at its
  default size.
- **SC-003**: A user can collapse and expand each collapsible region in a single action each way, with
  the region's slot preserved while collapsed and restored on expand — verified for every region in a
  quick walkthrough.
- **SC-004**: A keyboard-only user can resize a splitter, toggle a panel's visibility, and collapse /
  expand a region using only the keyboard, and assistive technology announces each control's role and
  state.
- **SC-005**: Toggling theme while panels are hidden or regions collapsed preserves the layout state and
  restyles all new controls with zero unstyled or inconsistently-themed areas.
- **SC-006**: After a full reload the shell returns exactly to the Sprint 2 default arrangement (no
  partial or stale layout), confirming no cross-session persistence was introduced.
- **SC-007**: The Sprint 2 shell baseline does not regress: both header tiers, all four regions, the
  status bar, placeholder content, feature-flag gating, and the ≥1024px / <1024px behavior all remain
  intact alongside the new interactions.
- **SC-008**: Region content (placeholders, menu, collapsed strips) renders with Vietnamese labels and
  longer strings at every permitted size with no layout breakage or meaning-losing truncation.

## Assumptions

- "Sprint 3" refers to the rewritten **v2** roadmap (`plan.md`, "Layout-first") Sprint 3 — *Panel resize
  & show/hide* — which depends on Sprint 2 (`006-app-shell-dock-regions`). v2 S0–S2 are already delivered
  and reused; this spec does not re-deliver them.
- This sprint builds **directly on the Sprint 2 static shell** (`006`) and its registered placeholder
  panels; it adds interactivity to that exact frame and region map rather than introducing new panels or
  regions.
- The shared component library and design tokens from S1 (`003-ui-foundation-theme`) and the existing
  feature-flag mechanism are reused; no new design-system or flag infrastructure is introduced.
- **Layout engine = Dockview.** The team has chosen Dockview as the docking/resize engine for the entire
  panel system and adopts it **now**, in S3, to de-risk the heaviest front-end piece early (per
  `plan.md`'s R1 risk note) and avoid re-architecting at S4/S5/S7. The trade-off accepted: Dockview ships
  its own chrome (themed via CSS-variable→token mapping, FR-012) and is *capable* of tabs/float/dock/
  persistence, which are kept disabled for S3 (FR-014). Requirements and success criteria are written
  engine-agnostically; only this dependency names the library. (Alternative considered and set aside: a
  resize-only library such as react-resizable-panels scoped to S3, which would have required adopting a
  docking engine later anyway.)
- Layout state (region sizes, panel visibility, collapse state) is **session-scoped only**; cross-session
  save/restore is intentionally deferred to Workspaces (S7), so reloading resets to the S2 default.
- Tabs & drag-to-dock (S4), float & auto-hide (S5), toolbar/menu customization (S6), and Workspaces (S7)
  are out of scope and arrive in later sprints; Sprint 3 delivers only resize + show/hide +
  collapse/expand.
- The minimum supported viewport width (1024px) and the below-1024px scroll behavior carry over
  unchanged from S2; exact minimum/maximum region sizes and splitter step increments are implementation
  details for planning, guided by the mockup and the front-end constitution's minimal/flat philosophy
  (§XV).
