# Feature Specification: Float & Auto-hide Panels (Sprint 5)

**Feature Branch**: `009-panel-float-autohide`

**Created**: 2026-06-24

**Status**: Draft

**Input**: User description: "do sprint 5" — re-prioritized roadmap (`plan.md` v2, "Layout-first")
**Sprint 5 — Float & auto-hide panels**: add the next layer of VS Code-style panel rearrangement on top
of the tabs/drag-dock shell delivered in Sprint 4 (`008-panel-tabs-drag-dock`). The user can **detach a
panel into a movable, resizable floating window** that overlays the shell, **drag it around and resize
it**, and **re-dock** it back into a region; and can **auto-hide** a docked panel so it collapses to a
thin edge strip and reveals on hover/click, then pins back. These are the Dockview floating-group
capabilities that Sprint 4 deliberately kept disabled (S4 FR-015); Sprint 5 turns floating on (bounded
to the shell viewport) and adds a collapse-to-edge auto-hide layer. UI reference:
`docs/mockup/edit-page.html`.

## Clarifications

### Session 2026-06-24

- Q: How far should panel "floating" go on web in Sprint 5 (the plan's S5 NFI: cost vs value, fallback
  scope)? → A: **Bounded within the shell.** A floated panel becomes a movable + resizable window that
  is **clipped to the shell viewport** (the shell's main area), using the layout engine's built-in
  floating groups. It can be drag-moved, resized, and re-docked. **True OS-window-level float beyond the
  browser/shell viewport is out of scope** and treated as a later upgrade (the multiple-editor-windows
  story is Sprint 43). This keeps S5 aligned with S4's bounded/minimal pattern. (Sets FR-001, FR-002,
  FR-008, FR-014.)
- Q: The sprint is titled "Float & auto-hide panels" but plan.md marks auto-hide as "optional" — include
  it in Sprint 5? → A: **Include it (collapse-to-edge), as a lower-priority story.** A docked panel can
  be **auto-hidden**: it collapses to a thin labelled edge strip, **reveals on hover/click** as an
  overlay, and **pins back** into its region. Auto-hide is delivered as P3 so float + re-dock stays the
  sprint headline; it completes the sprint title. (Sets US3, FR-009–FR-011.)
- Q: How does a user trigger "float" on a docked panel in S5? → A: **Explicit affordance only.** Float is
  invoked via an explicit action on the panel's tab header (menu item / button) that is also keyboard-
  reachable (FR-013). **Dragging a tab out of the dock into empty space to float is NOT provided in S5**
  (deferred) — keeping the surface minimal, accessible, and free of extra drag/drop cancel edge cases,
  aligned with §XV and S4's bounded pattern. (Updates FR-001, US1 AS1, FR-016.)
- Q: Which regions can be auto-hidden to an edge strip in S5? → A: **Left, right, and bottom.** The left
  and right rails auto-hide to a **vertical** edge strip; the **bottom** region auto-hides to a
  **horizontal** edge strip along its edge. The center Editor is excluded (it is pinned, FR-012). (Updates
  FR-009, US3, SC-004.)
- Q: When a floating panel is re-docked via the no-drag "re-dock" command, where does it land? → A: **Its
  S3/S4 default region/group.** The no-drag re-dock always returns the panel to its **fixed S3/S4 default
  region/group**, regardless of where it was floated from. (A drag re-dock, FR-005, still lands wherever
  the user drops it.) (Updates FR-006.)
- Q: Since S4's default is "one tab group per region", what does "auto-hide" collapse — the whole
  region/tab-group or a single panel? → A: **A single panel.** Auto-hide removes **one panel** from its tab
  group into its own labelled edge strip; the panel's former group **keeps its remaining tabs and stays
  docked**. Multiple auto-hidden panels each get their own strip, stacked along the region/shell edge; if
  the **last** panel of a region is auto-hidden, the region collapses per FR-003. (Updates FR-009, US3,
  Auto-hide state entity.)
- Q: Should a click-revealed peek behave differently from a hover-revealed one? → A: **Hover transient,
  click sticky.** A **hover**-revealed peek slides back when the pointer leaves it; a **click**-revealed
  peek stays open (sticky) until the user **clicks outside it, presses Escape, or re-triggers the strip**.
  (Updates FR-010, US3 AS3.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Float a panel out into a movable window (Priority: P1)

The user detaches a docked panel — for example the Effects panel — into a **floating window** that
overlays the shell's main area. The floating window shows the panel's tab header and content, and floats
above the docked regions so the panel is usable while detached. The rest of the layout reflows to reclaim
the space the panel left behind.

**Why this priority**: Floating is the headline of the sprint and the capability S4 deliberately left
disabled (S4 FR-015). Detaching a panel into its own window is the primary new value — it lets the user
pull a panel out of the dock grid entirely. It is independently demonstrable and is the foundation the
move/resize and re-dock interactions build on.

**Independent Test**: With the shell loaded, invoke "float" on a docked panel (e.g. Effects) and confirm
it detaches into a floating window overlaying the main area, the panel's content renders inside it, and
the region it left reflows to reclaim the freed space with no empty gap. Delivers value on its own: a
panel can be pulled out of the dock.

**Acceptance Scenarios**:

1. **Given** a docked panel, **When** the user invokes "float" on it via the explicit float affordance on
   its tab header (menu item / button; also keyboard-reachable), **Then** the panel detaches into a
   floating window that overlays the shell's main area and shows the panel's content, and its former
   region reflows to reclaim the space.
2. **Given** a floating panel, **When** it overlays a docked region, **Then** the floating window renders
   above the docked panels (it is not clipped behind them) and the docked content beneath remains visible
   around it.
3. **Given** more than one floated panel, **When** both are open, **Then** each is an independent floating
   window and the most recently interacted-with window is brought to the front.

---

### User Story 2 - Move, resize, and re-dock a floating panel (Priority: P1)

The user **drags the floating window by its header** to reposition it anywhere within the shell's main
area and **resizes it** by dragging its edges/corner, with the window staying clipped to the shell
viewport. The user then **re-docks** the floating panel back into a region (left / right / bottom /
center) using the same drag-to-dock drop preview from Sprint 4, returning it to the dock grid.

**Why this priority**: A float that cannot be moved, resized, or put back is not usable. Move/resize/
re-dock complete the floating lifecycle and, with US1, deliver the sprint's core "Float + re-dock +
drag-move a floating panel" deliverable. Re-dock reuses the S4 drag-dock drop preview, so it is the
natural completion of the floating story.

**Independent Test**: Float the Effects panel, drag its header to move the window and drag its corner to
resize it (confirming it stays within the shell bounds), then drag it onto the right region and confirm a
drop preview appears and the panel re-docks into the right rail. Delivers value on its own: the full
float → move → resize → re-dock round trip works.

**Acceptance Scenarios**:

1. **Given** a floating panel, **When** the user drags its header, **Then** the window follows the pointer
   and stays clipped to the shell's main area (it cannot be moved so its header leaves the viewport and
   becomes unreachable).
2. **Given** a floating panel, **When** the user drags an edge or corner, **Then** the window resizes
   within min/max bounds and its content reflows to the new size, staying within the shell viewport.
3. **Given** a floating panel dragged over a region, **When** the pointer hovers a region edge or a group
   center, **Then** the same S4 drop preview/highlight shows where it will land, and releasing re-docks
   the panel there (splitting beside, or joining as a tab) and removes the floating window.
4. **Given** a floating panel, **When** the user invokes "re-dock" / close-float without dragging, **Then**
   the panel returns to its **S3/S4 default region/group** and the floating window is removed.

---

### User Story 3 - Auto-hide a docked panel to a thin edge strip (Priority: P3)

The user **auto-hides** a docked **left, right, or bottom** panel so that single panel leaves its tab
group and collapses to a thin, labelled strip along its region edge — a **vertical** strip for the
left/right rails and a **horizontal** strip for the bottom region — while the panel's former group keeps
its remaining tabs and stays docked. **Hovering** the strip peeks the panel out as a transient overlay
that slides back when the pointer leaves; **clicking** the strip peeks it as a sticky overlay that stays
until the user clicks outside it, presses Escape, or re-triggers the strip. The user can **pin** the panel
to restore it as a normal docked panel in its group. (The center Editor is excluded — it is pinned,
FR-012.)

**Why this priority**: Auto-hide completes the sprint title and adds a space-saving affordance, but the
shell already delivers its core S5 value with floating (US1/US2), so this ranks below them. It is marked
"optional" in `plan.md` and is scoped here to the minimal collapse-to-edge / reveal-on-hover / pin
behavior.

**Independent Test**: Auto-hide a left or right rail panel (vertical strip) and the bottom region
(horizontal strip), and confirm each collapses to a thin labelled edge strip and the layout reclaims the
space; hover/click the strip and confirm the panel slides out as an overlay; click away and confirm it
slides back; pin it and confirm it returns to a normal docked panel. Delivers value on its own: a panel
can be tucked away and peeked.

**Acceptance Scenarios**:

1. **Given** a docked left, right, or bottom panel in a tab group, **When** the user invokes "auto-hide",
   **Then** that single panel leaves its group and collapses to a thin labelled strip on its region edge —
   vertical for left/right, horizontal for bottom — the former group keeps its remaining tabs and stays
   docked, and the layout reflows (the region collapses only if this was its last panel).
2. **Given** an auto-hidden panel's strip, **When** the user hovers or clicks it, **Then** the panel
   slides out as an overlay above the docked content without permanently reflowing the layout.
3. **Given** a **hover**-revealed peek, **When** the pointer leaves the panel, **Then** it slides back to
   its strip; **given** a **click**-revealed (sticky) peek, **When** the user clicks outside it, presses
   Escape, or re-triggers the strip, **Then** it slides back — a sticky peek does **not** close merely on
   pointer-leave.
4. **Given** an auto-hidden panel, **When** the user pins it, **Then** it returns to a normal docked panel
   in its region and the layout reflows accordingly.

---

### User Story 4 - Float, re-dock, and auto-hide are keyboard- and assistive-tech-accessible (Priority: P3)

A keyboard-only user can **float** a focused panel, **re-dock** it, and **auto-hide / reveal / pin** a
panel through keyboard-reachable commands (since pointer drag is not keyboard-operable), with assistive
technology announcing the panel's new state (floating, docked at a region, auto-hidden, revealed) and a
floating window exposing a correct dialog/window role with a reachable, labelled close/re-dock control.

**Why this priority**: Accessibility is required by the shell's established posture (carried from
S2/S3/S4) and broadens who can rearrange the workspace, but the interactions are demonstrable for pointer
users first, so it is the lowest priority of the four while remaining in scope.

**Independent Test**: Using only the keyboard, invoke "float" on a focused panel, confirm focus moves into
the floating window and its role/label are announced, invoke "re-dock to region", and confirm the panel
docks and the move is announced; then auto-hide a panel, reveal it, and pin it by keyboard with each state
announced. Delivers value on its own: the float/auto-hide lifecycle is operable without a pointer.

**Acceptance Scenarios**:

1. **Given** a focused docked panel, **When** the user invokes the keyboard "float" command, **Then** the
   panel floats, keyboard focus moves into the floating window, and the window's role and label are
   exposed to assistive technology.
2. **Given** a floating panel, **When** the user invokes the keyboard "re-dock to region" command and
   chooses a target, **Then** the panel docks there (mirroring a drag re-dock) and the new location is
   announced.
3. **Given** a docked panel, **When** the user invokes the keyboard auto-hide / reveal / pin commands,
   **Then** the panel changes state accordingly and each state (auto-hidden, revealed, pinned) is
   announced.

---

### Edge Cases

- **Float the always-on center (Editor)**: The Editor panel is **pinned** (carried from S3/S4) — it
  cannot be floated, closed, hidden, or auto-hidden, so the center is never left without the Editor. The
  "float" and "auto-hide" affordances are not offered for the Editor.
- **Last panel floated out of a region**: When the final panel of a left/right/bottom region floats out,
  that region collapses to the same valid minimal/empty state defined in S3/S4 (no broken or zero-size
  gap) and reappears when a panel is re-docked into it.
- **Floating window dragged toward the viewport edge**: A floating window stays **clipped to the shell's
  main area** — it cannot be moved or resized so its header/content leaves the viewport and becomes
  unreachable; movement is constrained at the boundary.
- **Re-dock cancelled mid-flight**: Releasing a re-dock drag outside any valid drop zone or pressing the
  cancel key leaves the panel floating where it was — no accidental dock or loss.
- **Auto-hide reveal vs. theme/resize**: A revealed (peeked) panel — whether **hover-transient** or
  **click-sticky** — is an overlay; toggling theme or resizing a neighboring region while it is peeked
  keeps its auto-hidden state intact and restyles the overlay/strip uniformly.
- **Show/hide interaction (S3)**: Hiding (View menu, S3) a panel that is floating or auto-hidden removes
  it from view; re-showing it returns it to its **default docked region/group** per S3 FR-005, not to its
  floating position or auto-hidden strip.
- **Tabs / drag-dock interaction (S4)**: Floating **or auto-hiding** a panel that is one tab of a group
  removes just that tab and the group keeps its other tabs; re-docking reuses the S4 drop preview (dock
  beside / join as tab) and pinning returns the panel to its former group. Edge-split and tab grouping from
  S4 are unchanged.
- **Auto-hide the last tab of a region**: When the auto-hidden panel was the **only** tab left in its
  region, the region itself collapses (per FR-003/FR-009) and only the panel's strip remains on the edge;
  pinning it back re-establishes the region.
- **Reload during a session**: After a full reload the shell returns to the **S4 default arrangement**
  (one tab group per region) — floated windows, floating positions/sizes, and auto-hidden states do **not**
  survive a reload (no cross-session persistence — that is Workspaces, S7).
- **Long / Vietnamese labels**: Floating-window titles and auto-hide edge strips render Vietnamese
  diacritics and longer titles without breaking the window frame or strip.
- **Theme switch while floating**: Toggling theme while a panel is floating or peeked keeps the layout
  state intact and restyles the floating window chrome, edge strip, and re-dock drop preview uniformly.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The user MUST be able to **float a docked panel** into a movable window that overlays the
  shell's main area and renders the panel's tab header and content, using the layout engine's floating-
  group capability that S4 left disabled (S4 FR-015). Float MUST be invoked via an **explicit affordance
  on the panel's tab header** (menu item / button) that is keyboard-reachable (FR-013); dragging a tab out
  of the dock into empty space to float is **NOT** provided in S5 (deferred, see FR-016). The floating
  window MUST render **above** the docked regions (not clipped behind them).
- **FR-002**: A floating window MUST be **clipped to the shell's main area (viewport-bounded)**. True
  OS-window-level floating beyond the browser/shell viewport is **out of scope** for S5 (deferred as a
  later upgrade; multiple-editor-windows is S43). Move and resize MUST be constrained so the window's
  header stays reachable within the viewport.
- **FR-003**: When a panel floats out, its **former region MUST reflow** to reclaim the freed space
  (leaving no empty gap or broken boundary); when the **last panel leaves a left/right/bottom region**, the
  region MUST collapse to the same valid minimal/empty state defined in S3/S4 and reappear when a panel is
  re-docked into it.
- **FR-004**: The user MUST be able to **drag a floating window by its header to move it** and **drag its
  edge/corner to resize it**, within min/max bounds, with the content reflowing to the new size and the
  window staying clipped to the shell viewport.
- **FR-005**: The user MUST be able to **re-dock a floating panel** into any of the four regions (left,
  right, bottom, center) by dragging it over the region, reusing the **S4 drag-to-dock drop preview** (dock
  beside by splitting — orientation following the drop edge — or join a group as a tab); releasing
  re-docks the panel and removes the floating window.
- **FR-006**: The user MUST also be able to **re-dock without dragging** (a "re-dock"/close-float
  command) that returns the panel to its **S3/S4 default region/group** (regardless of where it was floated
  from) and removes the floating window. (A drag re-dock, FR-005, instead lands wherever the user drops it.)
- **FR-007**: A re-dock drag MUST be **cancellable**: releasing outside any valid drop zone or pressing
  the cancel key MUST leave the panel floating where it was, with no accidental dock.
- **FR-008**: Multiple panels MAY be floated at once; each is an **independent floating window**, and the
  most recently interacted-with floating window MUST be brought to the front (correct stacking order).
- **FR-009**: The user MUST be able to **auto-hide a docked left, right, or bottom panel**: the **single
  panel** leaves its tab group and collapses to a thin, labelled strip on its region edge — a **vertical**
  strip for the left/right rails and a **horizontal** strip for the bottom region. The panel's former group
  MUST keep its remaining tabs and stay docked; **multiple auto-hidden panels** each get their own strip,
  stacked along the region/shell edge; and when the **last** panel of a region is auto-hidden the region
  MUST collapse per FR-003. The center Editor is excluded (FR-012).
- **FR-010**: Hovering or clicking an auto-hidden panel's strip MUST **reveal (peek)** the panel as an
  overlay above the docked content without permanently reflowing the layout. A **hover**-revealed peek MUST
  slide back when the pointer leaves the panel; a **click**-revealed peek MUST be **sticky** — staying open
  until the user clicks outside it, presses Escape, or re-triggers the strip — and MUST NOT close merely on
  pointer-leave.
- **FR-011**: The user MUST be able to **pin** an auto-hidden panel to restore it as a normal docked panel
  back into its former tab group/region, with the layout reflowing accordingly.
- **FR-012**: The **center Editor MUST remain pinned and always-visible** (carried from S3/S4): it cannot
  be floated, auto-hidden, closed, hidden, or placed behind a tab. The float and auto-hide affordances
  MUST NOT be offered for the Editor.
- **FR-013**: Floating, re-docking, and auto-hide/reveal/pin MUST be **keyboard-operable** via keyboard-
  reachable commands (since pointer drag is not keyboard-operable). A floating window MUST expose a correct
  window/dialog role with a labelled, focusable close/re-dock control, and each state change (floated,
  re-docked at a region, auto-hidden, revealed, pinned) MUST be announced to assistive technology.
- **FR-014**: All new chrome (floating-window header/border/resize handles, the auto-hide edge strip and
  peek overlay, and the reused S4 re-dock drop preview) MUST be styled from the S1 design tokens and MUST
  restyle uniformly on theme toggle. Where the layout engine renders its own floating-window chrome, that
  chrome MUST be themed by mapping the engine's style variables to the S1 design tokens — the same
  documented exception established in S3/S4 (S3 FR-012, S4 FR-013).
- **FR-015**: Layout changes from this sprint (floating windows, floating positions/sizes, auto-hidden
  states) MUST NOT be persisted across reloads or sign-out; on a full reload the shell MUST return to the
  **S4 default arrangement** (one tab group per region). Cross-session layout persistence is out of scope
  (delivered by Workspaces, S7).
- **FR-016**: This sprint MUST NOT introduce **toolbar/menu customization** (S6) or **Workspace
  save/restore** (S7), and MUST NOT introduce **OS-window-level / beyond-viewport floating or multiple
  detached browser windows** (deferred; S43), nor **drag-a-tab-out-of-the-dock-to-float** (float is
  invoked only by the explicit tab-header affordance per FR-001). Those capabilities MUST remain
  **deliberately disabled / unwired**, so the delivered S5 surface exposes only affordance-invoked,
  viewport-bounded float + re-dock + move/resize and collapse-to-edge auto-hide on top of the S4
  tabs/drag-dock surface, and stays independently testable.
- **FR-017**: The feature MUST extend the existing Sprint 4 shell **without regressing** S4's tab
  grouping, tab reorder, drag-to-dock, edge-split, drop preview, the always-on center, or any S3/S2
  behavior carried forward (resize, show/hide, collapse/expand, the View menu, region min/max clamps,
  feature-flag gating, ≥1024px coherence / <1024px scroll behavior).
- **FR-018**: The keyboard and assistive-technology behavior of the layout engine's floating windows and
  the auto-hide layer MUST be **verified, not assumed**. Any gap (window role/label or the keyboard
  float/re-dock/auto-hide commands per FR-013, or token-mapped chrome per FR-014) MUST be closed by
  **building the missing layer on top of the chosen engine** — custom keyboard/ARIA handling or token
  overrides — **not** by switching engines or deferring the requirement. The sprint is not done until
  FR-013, FR-014, and FR-018 are met.

### Key Entities *(include if feature involves data)*

- **Floating window**: A detached panel rendered as a movable, resizable overlay clipped to the shell's
  main area, with a position, size, and stacking order. Holds the panel's tab header and content. Lives
  for the current session only; resets (re-docks to default) on reload.
- **Auto-hide state**: For a docked left, right, or bottom panel, whether that **single panel** has left
  its tab group and collapsed to an edge strip, on which region edge (with strip orientation — vertical for
  left/right, horizontal for bottom), the former group it pins back into, and whether it is currently
  peeked — and if so whether the peek is **hover-transient** or **click-sticky** — or pinned back. Multiple
  panels may be independently auto-hidden, each with its own strip. Lives for the current session only.
- **Panel placement (extended)**: For each panel, whether it is docked (region + group + tab order, from
  S4), floating (with position/size), or auto-hidden (with edge), as changed by float/re-dock/auto-hide.
  Lives for the current session only; resets to the S4 default on reload.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can float any movable panel out of the dock into a window overlaying the main area
  in 100% of attempts, with the panel's content rendered in the window and its former region reflowing
  with no leftover gap.
- **SC-002**: A user can drag-move a floating window and resize it by its edge/corner, with the window
  staying clipped to the shell viewport (its header never becomes unreachable) in 100% of attempts.
- **SC-003**: A user can re-dock a floating panel into each of the four regions by dragging it onto the S4
  drop preview (landing at the dropped target), and re-dock it via the no-drag command (landing at the
  panel's S3/S4 default region/group), with the floating window removed 100% of the time.
- **SC-004**: A user can auto-hide a single docked left, right, or bottom panel to its own edge strip
  (vertical for the rails, horizontal for the bottom) while its former group stays docked, peek it by hover
  (transient, slides back on pointer-leave) and by click (sticky, stays until click-outside / Escape /
  re-trigger), and pin it back into its group — each transition working in a quick walkthrough of a left, a
  right, and the bottom panel.
- **SC-005**: The center Editor is pinned and **always visible** in 100% of attempts — it cannot be
  floated, auto-hidden, closed, hidden, or placed behind a tab, and no float/auto-hide affordance is
  offered for it.
- **SC-006**: A keyboard-only user can float a panel, re-dock it, and auto-hide / reveal / pin a panel
  using only the keyboard, with the floating window exposing a correct window role and labelled close/
  re-dock control and assistive technology announcing each state change.
- **SC-007**: Cancelling a re-dock drag (release outside a drop zone or press cancel) leaves the panel
  floating where it was with no accidental dock in 100% of attempts.
- **SC-008**: After a full reload the shell returns exactly to the S4 default arrangement (one tab group
  per region) with no stale floating windows, floating positions, or auto-hidden states, confirming no
  cross-session persistence was introduced.
- **SC-009**: The Sprint 4 baseline does not regress: tab grouping, tab reorder, drag-to-dock, edge-split,
  drop preview, the always-on center, and all carried S3/S2 behavior remain intact alongside the new float
  and auto-hide interactions.
- **SC-010**: Floating-window titles, auto-hide edge strips, peek overlays, and the re-dock drop preview
  render with Vietnamese labels and longer strings at every permitted size with no layout breakage or
  meaning-losing truncation, and restyle uniformly on theme toggle.

## Assumptions

- "Sprint 5" refers to the rewritten **v2** roadmap (`plan.md`, "Layout-first") Sprint 5 — *Float &
  auto-hide panels* — which depends on Sprint 4 (`008-panel-tabs-drag-dock`). v2 S0–S4 are already
  delivered and reused; this spec does not re-deliver them.
- This sprint builds **directly on the Sprint 4 shell** (`008`) and the **Dockview** layout engine
  already adopted in S3/S4. S4 deliberately disabled Dockview's floating groups (S4 FR-015); Sprint 5
  **enables and wires** floating (bounded to the shell viewport) and adds a collapse-to-edge auto-hide
  layer, while keeping toolbar customization (S6) and layout persistence (S7) disabled.
- **Float is viewport-bounded** (clarified 2026-06-24): a floated panel is a movable + resizable window
  clipped to the shell's main area; true OS-window-level / beyond-viewport floating and multiple detached
  browser windows are **out of scope** for S5 and deferred (multiple-editor-windows is S43).
- **Auto-hide is included** (clarified 2026-06-24) as a **lower-priority (P3)** collapse-to-edge / reveal /
  pin behavior for docked **left, right, and bottom** panels (vertical strip for the rails, horizontal
  strip for the bottom); it is the minimal interpretation of the plan's "optional auto-hide" and completes
  the sprint title. Auto-hide is not offered for the always-on Editor (center).
- **Auto-hide acts on a single panel** (clarified 2026-06-24): auto-hiding pulls **one panel** out of its
  S4 tab group into its own strip; the former group keeps its remaining tabs and stays docked, and each
  auto-hidden panel has its own strip. A **hover** peek is transient (closes on pointer-leave); a **click**
  peek is sticky (closes on click-outside / Escape / re-trigger). These mirror the float model (float is
  also per-panel, FR-001).
- **Float is invoked by an explicit tab-header affordance** (clarified 2026-06-24), not by dragging a tab
  out of the dock (that gesture is deferred, FR-016); the affordance is keyboard-reachable (FR-013). The
  **no-drag re-dock** returns a floating panel to its **S3/S4 default region/group**, while a **drag
  re-dock** lands it wherever the user drops it (FR-005/FR-006).
- The **center Editor region is always-on and always-visible** and the Editor panel is **pinned** (carried
  from S3/S4); it cannot be floated or auto-hidden.
- **Re-dock reuses the S4 drag-to-dock drop preview** and bounded docking rules (dock beside by one-level
  split with orientation following the drop edge, or join a group as a tab); no new docking model is
  introduced.
- **Float/re-dock/auto-hide are pointer-centric**; the keyboard/assistive-tech path uses separate
  keyboard-reachable commands (float, re-dock to region, auto-hide/reveal/pin) rather than a keyboard
  simulation of drag, to keep the accessible path robust (S3/S4 a11y posture continued; FR-013, FR-018).
- The shared component library and design tokens from S1 (`003-ui-foundation-theme`), the S2 shell chrome,
  the S3 resize/show-hide/collapse behaviors, the S4 tabs/drag-dock surface, and the feature-flag
  mechanism are reused; no new design-system or flag infrastructure is introduced.
- Layout state (floating windows, positions/sizes, auto-hidden states) is **session-scoped only**;
  cross-session save/restore is intentionally deferred to Workspaces (S7), so reloading resets to the S4
  default.
- The minimum supported viewport width (1024px) and the below-1024px scroll behavior carry over unchanged
  from S2/S3/S4; exact floating-window min/max sizes, resize-handle hit areas, auto-hide strip styling,
  peek timing, and keyboard command bindings are implementation details for planning, guided by the mockup
  (`docs/mockup/edit-page.html`) and the front-end constitution's minimal/flat philosophy (§XV).
