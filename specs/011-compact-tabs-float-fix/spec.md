# Feature Specification: Compact Tabs & Floating-Panel Actions Fix

**Feature Branch**: `011-compact-tabs-float-fix`

**Created**: 2026-06-25

**Status**: Draft

**Input**: User description: "i want make tab small like mockup, UI should look like that — and when panel float
right now there have issue when click into ... icon, nothing show"

Two shell refinements on top of the delivered tabs (`008`) and float/auto-hide (`009`) layers:
1. **Compact panel tabs** that match the reference mockup (`docs/mockup/edit-page.html`) — the current dock
   tabs are visibly larger than the mockup's small, underline-style tabs.
2. **Fix the floating-panel actions menu** — when a panel is **floated**, clicking its **"…" (panel
   options)** affordance currently shows **nothing**; it must open the panel's actions menu (so the user
   can re-dock it and use the other panel actions) just like a docked panel.

This is a **front-end-only** polish + defect-fix increment — no back-end, data, or routing change.

## Clarifications

### Session 2026-06-25

- Q: What actions should the floating panel's "…" menu contain once it opens? → A: **The full docked
  action set, including Auto-hide.** The floating-panel actions menu offers the **same panel actions a
  docked panel's menu offers** — Re-dock, Move-to-region, and **Auto-hide** — not a reduced subset.
  Choosing **Auto-hide** on a floating panel **re-docks it and collapses it to its edge strip** (auto-hide
  acts on a docked panel, so the panel returns to the dock first, then auto-hides). (Sets FR-002, US1.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Floating panel's "…" actions menu opens (Priority: P1)

A user floats a panel (e.g. Effects) and clicks the **"…" panel-options** affordance on the floating
window's header. Today **nothing happens** — no menu appears — so the only way to put the panel back is…
unclear. After this fix, the affordance **opens the panel actions menu**, presented within the floating
window, exposing the **full panel action set** (Re-dock, Move-to-region, Auto-hide — the same actions a
docked panel offers), so the user can return the panel to the dock or auto-hide it from the float.

**Why this priority**: This is **broken functionality** — a floated panel's primary control surface is
dead, which can strand the panel in a floating state. Restoring it is the highest-value item; it is
independently demonstrable and unblocks the float → re-dock round trip from the floating window itself.

**Independent Test**: Float a panel, click the "…" options affordance on the floating window, confirm the
actions menu opens (and is keyboard-reachable), choose **Re-dock**, and confirm the panel returns to the
dock and the floating window closes. Delivers value on its own: the floating panel is controllable again.

**Acceptance Scenarios**:

1. **Given** a floating panel, **When** the user clicks (or keyboard-activates) the "…" panel-options
   affordance on its header, **Then** the panel actions menu opens, rendered within/over the floating
   window (not clipped, off-screen, or behind other chrome).
2. **Given** the open floating-panel actions menu, **When** the user chooses **Re-dock**, **Then** the
   panel returns to its dock placement and the floating window closes (the S5 re-dock behavior).
3. **Given** the open floating-panel actions menu, **When** the user clicks away or presses Escape,
   **Then** the menu closes and the floating window stays put.
4. **Given** a keyboard-only user on a floating panel, **When** they reach and activate the "…" affordance,
   **Then** the menu opens with focus moved into it and each action is reachable and announced.

---

### User Story 2 - Compact tabs matching the mockup (Priority: P2)

A user looks at the panel tab strips (left rail, right inspector, bottom mixer, editor). The tabs are
**smaller and tighter**, matching the reference mockup: small (~12px) labels, reduced padding/height, with
the mockup's **underline-style active indicator** (a subdued inactive tab, an emphasized active tab marked
by an accent underline) instead of the current larger, card-filled tabs.

**Why this priority**: This is a visual-polish alignment with the agreed design; the shell is fully
functional without it, so it ranks below the broken-control fix. It is independently demonstrable by visual
comparison against the mockup.

**Independent Test**: Open the shell, compare a tab strip against `docs/mockup/edit-page.html`, and confirm
tab label size, padding/height, and the active/inactive treatment (accent underline on the active tab)
match the mockup; confirm selecting tabs, keyboard navigation, and drag-to-dock still work.

**Acceptance Scenarios**:

1. **Given** a region with panel tabs, **When** the shell renders, **Then** the tabs are compact — small
   label text and reduced padding/height — visually matching the mockup's tab size.
2. **Given** a tab strip, **When** one tab is active, **Then** the active tab is emphasized with the
   mockup's accent **underline** indicator and the inactive tabs are subdued, matching the mockup.
3. **Given** the compact tabs, **When** the user selects tabs, navigates by keyboard, or drags a tab to
   dock, **Then** all Sprint 4 tab behavior continues to work unchanged.
4. **Given** a long or Vietnamese tab label, **When** it exceeds the tab width, **Then** it truncates
   gracefully within the compact tab without breaking the strip layout.

---

### Edge Cases

- **Floating panel that is the only/last panel of its region**: the "…" menu still opens and Re-dock
  returns it correctly (carrying S5 re-dock-to-default behavior).
- **"…" menu near a viewport edge**: the menu repositions to stay fully visible within the shell viewport,
  never clipped off-screen.
- **Multiple floating panels**: each floating window's "…" affordance opens that window's own actions menu.
- **Compact tab overflow**: when tabs exceed the strip width, the existing overflow/more-tabs affordance
  still works at the smaller size.
- **Long / Vietnamese labels**: diacritics and longer titles render and truncate within the compact tab
  without overflowing or breaking the active underline.
- **Theme toggle**: compact tabs and the floating-panel menu restyle uniformly in light and dark.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The **"…" panel-options affordance on a floating panel** MUST **open the panel actions menu**
  when activated (it currently opens nothing). The menu MUST be rendered **within/over the floating window**
  and fully visible (not clipped, off-screen, or behind other chrome).
- **FR-002**: The floating-panel actions menu MUST offer the **full docked panel action set** — **Re-dock**,
  **Move-to-region**, and **Auto-hide** (the same actions a docked panel's menu offers). Choosing **Re-dock**
  MUST close the floating window and dock the panel (Sprint 5 behavior); choosing **Auto-hide** MUST
  re-dock the panel and then collapse it to its edge strip (auto-hide acts on a docked panel).
- **FR-003**: The floating-panel actions menu MUST be **dismissable** (click-away / Escape) leaving the
  floating window in place, and MUST be **keyboard-operable** with focus moved into it and each action
  announced to assistive technology (carrying the Sprint 5 a11y posture).
- **FR-004**: Panel **tabs MUST be compact**, matching the reference mockup (`docs/mockup/edit-page.html`):
  small (~12px) label text and reduced padding/height versus the current tabs.
- **FR-005**: The **active vs inactive tab treatment MUST match the mockup** — inactive tabs subdued, the
  active tab emphasized with the mockup's **accent underline** indicator.
- **FR-006**: The compact tabs MUST preserve **all Sprint 4 tab behavior without regression**: tab
  selection, keyboard roving/activation, drag-to-dock, tab overflow, the ARIA tab/tablist roles, and
  graceful truncation of long / Vietnamese labels.
- **FR-007**: All changed chrome (compact tabs and the floating-panel menu) MUST be styled from the design
  tokens and **restyle uniformly on theme toggle**, with no raw palette values, staying within the
  minimal/flat philosophy (§XV).
- **FR-008**: The change MUST NOT regress any Sprint 2–6 shell behavior (the dock regions, resize /
  show-hide / collapse, tabs / drag-dock, float / auto-hide / re-dock, the always-on center Editor, the
  menu bar / customizable toolbar, and theme toggle).

### Key Entities *(include if feature involves data)*

No new data entities. The change affects the presentation of existing **panel tabs** and the behavior of
the existing **floating-panel actions menu** — both already-delivered shell elements (Sprint 4 tabs,
Sprint 5 float).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Clicking (or keyboard-activating) the "…" options affordance on a floating panel **opens the
  actions menu in 100% of attempts** (up from 0% today), with the menu fully visible within the floating
  window.
- **SC-002**: From the floating-panel actions menu the user can invoke the full action set — **Re-dock**
  (closing the floating window and docking the panel) and **Auto-hide** (re-docking then collapsing the
  panel to its edge strip) — in 100% of attempts.
- **SC-003**: Panel tab label size and padding/height **match the mockup's compact tabs** (small ~12px
  labels, reduced height) on visual comparison.
- **SC-004**: The active tab is distinguishable by the mockup's **accent underline** with inactive tabs
  subdued, matching the mockup in both themes.
- **SC-005**: All Sprint 4/5 tab and float behavior (select, keyboard, drag-to-dock, overflow, float →
  re-dock) continues to pass with no regression.
- **SC-006**: Long and Vietnamese tab labels render and truncate within the compact tabs at every permitted
  width with no layout breakage, in both themes.

## Assumptions

- This builds **directly on the delivered tabs (`008`) and float/auto-hide (`009`)** shell layers and the
  S1 design tokens; it changes only the **tab presentation** and the **floating-panel actions-menu
  behavior**, not the dock/panel model.
- "Like the mockup" refers to `docs/mockup/edit-page.html`, whose tabs are small (~12px text, ~5–6px
  padding) with an **underline** active indicator (subdued inactive, accent-underlined active). The compact
  tabs adopt that visual treatment, replacing the current larger card-filled active style, while keeping the
  Sprint 4 tab semantics and accessibility (contrast, focus ring, roving tabindex) intact.
- The floating-panel "…" affordance is the **same panel actions menu** already used on docked panels
  (Sprint 5 `PanelActions`); the defect is that it does not open/show on a **floating** panel. The fix
  restores it there with the **full docked action set** (Re-dock, Move-to-region, Auto-hide — clarified
  2026-06-25); it is not a new menu. Auto-hide from a float re-docks then collapses to the edge strip, since
  auto-hide acts on a docked panel.
- The fix is **viewport-bounded** (consistent with Sprint 5): the menu repositions to stay within the shell
  viewport; no new beyond-viewport/OS-window behavior is introduced.
- Exact tab dimensions (px text size, padding, underline thickness/color token), the menu's
  trigger/placement details, and the keyboard bindings are implementation details for planning, guided by
  the mockup and the front-end constitution's minimal/flat philosophy (§XV). The accent underline uses an
  existing semantic/design token (no new palette value).
