# Feature Specification: Native Dockview Shell (Remove Custom Dock Layer)

**Feature Branch**: `012-dockview-native-shell`

**Created**: 2026-06-25

**Status**: Draft

**Input**: User description: "right now the UI has lots of issues for dockview. Deep-research dockview (https://dockview.dev/docs/core/overview), read the docs and demos to learn how to organize dockview. Only using dockview should be enough — no need for too much spec. Follow the docs and remove all the customizations we have right now."

## Summary

The workspace dock area currently sits on top of a large bespoke layer that overrides and fights Dockview's own behavior (fixed left/center/right/bottom region geometry enforced with min/max constraints, drag guards that veto drops, a custom auto-hide rail + peek overlay, custom collapse controls, custom "move panel" menus, custom tabs, custom floating-group accessibility decoration, and a custom theme). This bespoke layer is the source of the current UI issues.

This feature replaces that layer with Dockview's documented, built-in behavior: native drag-and-drop docking, native tab groups, native floating (and popout) groups, and a built-in Dockview theme. The goal is a dock that behaves exactly as the Dockview documentation describes, with the custom dock-internal code removed.

## Clarifications

### Session 2026-06-25

- Q: Should the layout persist across full page reloads in this feature? → A: No — defer cross-reload persistence to a future Workspaces feature. This feature keeps layout in memory only (resets to default on reload) plus a reset-to-default action, per the front-end constitution's "no persist unless persistence is an intended Workspaces feature" rule.
- Q: How should the dock be themed? → A: Use a built-in Dockview theme as the base, but remap its `--dv-*` CSS variables to the app's existing semantic design tokens (no raw hex, no forked CSS), so the dock follows the app's minimal light/dark look — per front-end constitution §I and §XV.
- Q: When removing custom dock code, what happens to accessibility (keyboard/ARIA)? → A: Keep a minimal keyboard/ARIA layer as an explicit, allowed exception to "remove all customizations" — keyboard-reachable move/float/close and accessible names for floating windows — because accessibility is a non-negotiable constitution gate (§VI) and §I sanctions a keyboard/ARIA layer where the engine falls short. Everything else bespoke is removed.
- Q: Is the Editor still pinned/always-present, or a normal panel? → A: The Editor is a fully native panel like any other — closable, draggable, and floatable, with no pinning. The "workspace is never permanently empty" guarantee is provided solely by the view menu (FR-009) re-adding panels, not by any pin/guard.
- Q: What happens to capabilities with no native Dockview equivalent (auto-hide rails/peek, region collapse-to-strip)? → A: Drop both as out of scope. Closing and floating panels natively replaces them. They may return later as a deliberate feature if needed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Arrange panels with native docking (Priority: P1)

A user opens the workspace and sees their panels (Editor plus the supporting panels — folder tree, inspector, etc.) arranged in Dockview tab groups. They drag a panel by its tab and drop it to split the layout, move it into another group, or reorder tabs — using Dockview's own drag-and-drop with its standard drop overlays, with no custom rules vetoing where panels may go.

**Why this priority**: This is the core of the request — the dock must behave like standard Dockview. It is the foundation every other behavior builds on.

**Independent Test**: Load the workspace, drag panels between/within groups and split the grid. Verify panels dock wherever Dockview's native overlay allows, tabs reorder, and no custom guard blocks a legal drop.

**Acceptance Scenarios**:

1. **Given** the workspace is open with the default panels, **When** the user drags a panel tab over another group, **Then** Dockview's native drop overlay appears and the panel docks where dropped.
2. **Given** two panels in one group, **When** the user drags one tab out and drops it to the side, **Then** the grid splits into two groups using native behavior.
3. **Given** a group with multiple tabs, **When** the user drags a tab to reorder it, **Then** the tab order updates natively.

---

### User Story 2 - Float and pop out groups natively (Priority: P2)

A user lifts a group into a floating window over the dock, and (where supported) pops a group out into a separate browser window, using Dockview's built-in floating/popout features rather than any custom overlay or auto-hide rail.

**Why this priority**: Floating/auto-hide is one of the most heavily customized and buggy areas today; replacing it with the native feature removes a large class of issues.

**Independent Test**: Float a group via the native control, move/resize it, and re-dock it. Confirm behavior matches the Dockview docs with no custom rail/peek overlay involved.

**Acceptance Scenarios**:

1. **Given** a docked group, **When** the user floats it, **Then** Dockview's native floating group appears and can be moved, resized, and re-docked.
2. **Given** a floating group, **When** the user re-docks it, **Then** it returns to the grid via native behavior.

---

### User Story 3 - Consistent native look and recoverable layout (Priority: P3)

The dock uses a built-in Dockview theme that matches the app's light/dark mode. The user can freely rearrange the layout during a session and reset it back to the default arrangement at any time. (Persisting the arrangement across full page reloads is intentionally out of scope — see Clarifications.)

**Why this priority**: Theming and recoverability are quality-of-life; they depend on the native dock (US1) already being in place.

**Independent Test**: Switch app theme and confirm the dock theme follows; rearrange the layout, trigger reset, and confirm the default arrangement returns.

**Acceptance Scenarios**:

1. **Given** the app is in dark mode, **When** the dock renders, **Then** it uses the matching built-in Dockview theme.
2. **Given** the user has rearranged panels, **When** they trigger reset-to-default, **Then** the default arrangement is restored.
3. **Given** a fresh load (no in-memory layout), **When** the workspace loads, **Then** a sensible default arrangement is created.

---

### Edge Cases

- **Reset to default**: The user must be able to restore the default arrangement if the layout is dragged into an unusable state.
- **Empty dock**: Since no panel is pinned (FR-013), the user can close every panel — including the Editor. The view menu (FR-009) MUST always be able to re-add any closed panel so the workspace is never permanently empty.
- **Small viewport**: The dock remains usable on small screens via Dockview's native behavior rather than custom minimum-size clamping.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The dock MUST present panels using Dockview's native panels-and-groups model, registering panel components through Dockview's standard configuration.
- **FR-002**: Panel docking, splitting, moving, and tab reordering MUST use Dockview's built-in drag-and-drop with its standard drop overlays.
- **FR-003**: The system MUST remove the custom dock-internal layer that overrides Dockview behavior, including: forced region geometry/locking via min/max constraints, drag/drop guards that veto drops, the custom auto-hide rail and peek overlay, custom collapse/expand controls, and custom tab components. The ONLY sanctioned exception is the minimal keyboard/ARIA layer in FR-012. Any other genuinely useful behavior these modules provided MUST be re-expressed through a native Dockview equivalent or dropped.
- **FR-004**: Floating groups MUST use Dockview's built-in floating-group feature; popout windows MAY use Dockview's built-in popout feature where supported by the target browsers.
- **FR-005**: Group headers MUST use Dockview's default tab rendering and built-in header controls (e.g., its native maximize/float/close affordances) rather than bespoke header chrome. No panel disables these controls (see FR-013).
- **FR-006**: The dock MUST use a built-in Dockview theme as its base with the theme's `--dv-*` variables remapped to the app's semantic design tokens (no raw hex, no forked CSS), and MUST follow the app's light/dark mode and minimal visual style.
- **FR-007**: Layout state MUST be held in memory only for this feature (it resets to the default arrangement on a full page reload). Cross-reload persistence is deferred to a future Workspaces feature, per the front-end constitution. The system MUST always be able to construct a sensible default arrangement on load.
- **FR-008**: The user MUST be able to reset the dock to its default arrangement.
- **FR-009**: Users MUST be able to show/hide (open/close) the supporting panels and bring closed panels back, using native panel add/remove rather than a custom visibility engine — so the workspace can always be recovered to a usable state.
- **FR-010**: Application chrome that legitimately lives outside the dock engine (top app bar, status bar, primary side navigation) MAY remain as-is; this feature's removal scope is limited to the dock-internal customizations in FR-003. (See Assumptions.)
- **FR-011**: The resulting dock MUST behave consistently with the Dockview documentation, with no remaining custom code that contradicts documented Dockview behavior (the FR-012 a11y layer complements, and does not contradict, native behavior).
- **FR-012**: The dock MUST retain a minimal keyboard/ARIA layer (a sanctioned exception to FR-003): every drag-based layout action a user can perform (move panel between groups, float, close) MUST also be reachable by keyboard, and floating windows MUST expose an accessible role and name. This layer MUST sit on top of native Dockview without re-introducing the removed bespoke geometry/guard behavior.
- **FR-013**: The Editor MUST be a standard native Dockview panel with no pinning — it is closable, draggable, floatable, and movable exactly like any other panel. No panel is locked or always-present. The "never permanently empty" guarantee is provided solely by FR-009 (the view menu re-adding closed panels), not by pinning or guards.

### Key Entities *(include if data involved)*

- **Panel**: A single content unit (e.g., Editor, folder tree, inspector) registered with Dockview by component name and shown inside a group.
- **Group**: A Dockview container holding one or more panels with a native tab bar; can be split, floated, or popped out.
- **Default Arrangement**: The known-good starting layout (which panels appear in which groups) constructed on load and restorable via reset.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of dock layout operations a user performs (dock, split, move, reorder tabs, float, close) are handled by Dockview's built-in behavior, with zero custom guards vetoing a documented operation.
- **SC-002**: The bespoke dock-internal modules listed in FR-003 are removed from the codebase (net reduction in dock-area code), and the remaining dock code maps directly to documented Dockview APIs.
- **SC-003**: The default arrangement loads without error 100% of the time on a fresh load, and reset-to-default restores it 100% of the time after any in-session rearrangement.
- **SC-004**: The dock visually matches the app's light/dark theme on first paint with no flash of an unthemed dock.
- **SC-005**: The previously reported dock UI issues are no longer reproducible after the change.
- **SC-006**: 100% of drag-based layout actions (move, float, close) have a working keyboard-reachable equivalent, and every floating window exposes an accessible role and name (FR-012).

## Assumptions

- **Scope of "remove all customizations"**: Interpreted as the dock-internal bespoke layer that overrides Dockview (FR-003). The surrounding application chrome outside the dock engine (top app bar, status bar, side navigation) is retained, since Dockview does not own that chrome. If the intent is to also strip that chrome, scope expands in planning.
- **Default panel set**: The existing set of panels (Editor and its supporting panels) is preserved; only how they are arranged/managed changes.
- **Persistence**: Out of scope for this feature (deferred to a future Workspaces feature, per Clarifications). Layout is in-memory only and resets to default on reload.
- **Theme choice**: A built-in Dockview theme is used as the base, with its `--dv-*` variables bound to the app's semantic tokens (per Clarifications); the exact base theme name is an implementation detail chosen during planning to best fit the app's minimal design.
- **Popout support**: Native popout windows are best-effort and depend on browser support; floating groups are the primary "detach" mechanism.
- **No new panel types**: This feature does not add new panels or panel content; it changes only the dock mechanics.

### Out of Scope

- **Auto-hide edge rails + peek overlay**: removed, not re-created (no native Dockview equivalent). Users close or float panels instead.
- **Region collapse-to-a-header-strip**: removed, not re-created. May return later as a deliberate feature.
- **Cross-reload layout persistence**: deferred to a future Workspaces feature (per Clarifications).
- **Forced left/center/right/bottom region geometry and panel pinning**: removed; layout is whatever native Dockview docking produces from the default arrangement.
