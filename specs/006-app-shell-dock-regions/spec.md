# Feature Specification: App Shell & Dock Regions (Sprint 2)

**Feature Branch**: `006-app-shell-dock-regions`

**Created**: 2026-06-22

**Status**: Draft

**Input**: User description: "do sprint 2 in plan.md" — re-prioritized roadmap (`plan.md` v2,
"Layout-first") **Sprint 2 — App shell & dock regions**: stand up the skeleton layout from the
mockup. Build the two-tier header (app bar + toolbar row), the status bar, and a main area with
named dock regions (left / center / right / bottom); register every panel as an empty **placeholder**
so the app *looks and arranges* like the final mockup from the start, and later sprints just "fill a
panel." UI reference: `docs/mockup/edit-page.html`.

## Clarifications

### Session 2026-06-22

- Q: What does "Sprint 2" mean here? → A: The **rewritten v2 roadmap** (`plan.md`, "Layout-first")
  Sprint 2 — *App shell & dock regions*. The `(Sprint N)` labels inside earlier specs (001–005) refer
  to the superseded v1 roadmap and do not map to v2 numbering. v2 S0 (infrastructure) and S1 (Design
  system & Theme, spec `003-ui-foundation-theme`) are already delivered.
- Q: Is this a new, separate surface, or the app's primary workspace? → A: The **primary
  authenticated workspace**. After sign-in the user lands in this shell; every registered feature
  (folder tree, browser, search, clipbin, editor, effects, mixer, info form) lives as a **docked
  panel** inside it. The standalone editor route stood up earlier (spec `005-editor-layout-shell`) is
  absorbed into this shell as the **Editor placeholder panel** in the center region.
- Q: How much panel *interaction* is in scope for Sprint 2? → A: **None beyond a static arrangement.**
  The shell renders panels in their default regions only. Resize / show-hide (S3), tabs & drag-to-dock
  (S4), float & auto-hide (S5), toolbar & menu customization (S6), and saving/restoring layouts as
  Workspaces (S7) are explicitly **out of scope** here and arrive in later sprints.
- Q: What is inside each panel in Sprint 2? → A: A **labeled empty placeholder** — the panel's title
  and a neutral "coming soon / not yet available" state. No real data, no functional controls. The
  placeholders exist so the *populated* layout is previewable and the regions are exercised against the
  design tokens.
- Q: Where do panels go by default? → A: Per the mockup arrangement — **left**: navigation rail
  (folder tree, search entry, clipbin); **center**: the multitrack editor; **right**: effects rack /
  info (AM form) / segment, shown as a tab strip; **bottom**: mixer band; with the **two-tier header**
  on top and the **status bar** at the very bottom.
- Q: What goes in the left Folder panel, given the working folder-tree CRUD already shipped in spec
  `004-folder-tree-web`? → A: A **placeholder, and the separate `/folders` (management) route is
  retired** — the single shell becomes the only post–sign-in surface and every panel, folder tree
  included, is a placeholder. This **temporarily regresses** the folder-tree CRUD until its panel is
  filled in a later sprint; the regression is accepted in exchange for one consistent layout-first
  shell with no parallel surfaces.
- Q: Where does the **File browser** live, since the mockup shows no separate browser (only a folder
  tree on the left)? → A: It **folds into the left navigation** as a later display-mode of the folder
  view; it is **not** a separate region or a separate placeholder in Sprint 2. The rest of the
  region map is exactly as the mockup.
- Q: What is the minimum supported viewport width before the shell scrolls instead of reflowing? → A:
  **1024px**. At or above 1024px the four-region shell stays coherent; below 1024px the shell
  **scrolls** rather than reflowing or re-docking (responsive docking is not a Sprint 2 goal).
- Q: What does the center Editor panel show in Sprint 2, given spec `005` already built representative
  static mock content? → A: **Mock behind the flag.** By default the Editor panel is a plain
  placeholder like every other panel (FR-005); only when the existing editor feature flag is **on**
  does it render the representative static mock content (mock tracks, clip blocks, meters at rest,
  placeholder waveform) from `005` — visual-only and non-functional. No exception to the default
  empty-placeholder rule is needed.
- Q: What does the app-bar session/document-title area display in Sprint 2, when nothing is actually
  open? → A: A **static sample title** (as in the mockup) so the header matches the final look — it is
  clearly a placeholder, not real document state.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The full application shell is on screen (Priority: P1)

After signing in, the user lands on a single workspace that already *looks and arranges* like the
final product: a two-tier header across the top, a main working area divided into clearly-bounded
regions (left, center, right, bottom), and a status bar across the very bottom. Nothing inside the
regions works yet, but the frame is complete and recognizable.

**Why this priority**: This is the foundation the entire re-prioritized roadmap depends on. Once the
shell exists, every later feature is "fill a panel" inside a stable frame instead of a new screen.
Without it nothing else in R1–R4 has a home.

**Independent Test**: Sign in and confirm the header (both tiers), all four named regions, and the
status bar are present and laid out like `docs/mockup/edit-page.html`. Delivers value on its own: the
team and stakeholders can see and agree on the final layout before any feature is built.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** the workspace loads, **Then** a two-tier header, a main area
   with left / center / right / bottom regions, and a bottom status bar are all visible in the mockup
   arrangement.
2. **Given** the workspace is displayed, **When** the user inspects each region, **Then** every region
   is visually bounded (its edges/dividers are discernible) and occupies its default position.
3. **Given** the workspace is displayed, **When** the user toggles between light and dark themes,
   **Then** the entire shell — header, regions, status bar, and every placeholder — restyles uniformly
   with no unstyled or mismatched areas.

---

### User Story 2 - Every panel is present as a labeled placeholder (Priority: P1)

Each panel that the product will eventually contain is already registered and shown in its default
region as a clearly-labeled, empty placeholder, so the populated layout is previewable from day one.

**Why this priority**: The "layout-first" strategy requires that the *shape* of the populated app is
visible immediately. Placeholders make the arrangement reviewable and give every future sprint a
predetermined slot, preventing layout churn later.

**Independent Test**: Confirm that all registered panels — Folder tree, Search, Clipbin, Editor
(multitrack), Effects rack, Mixer, Info / AM form — appear as titled placeholders in their default
regions, each indicating it is not yet available. (File browser folds into the left navigation; it is
not a separate placeholder — see FR-014.)

**Acceptance Scenarios**:

1. **Given** the workspace is displayed, **When** the user looks at each region, **Then** the expected
   panels appear there: navigation panels (folder tree, search, clipbin) on the left, the editor in
   the center, effects / info / segment on the right, and the mixer in the bottom band.
2. **Given** any placeholder panel, **When** the user views it, **Then** it shows a recognizable title
   and a neutral "not yet available" state, and exposes no working data or controls.
3. **Given** a panel whose feature flag is off, **When** the workspace loads, **Then** that panel is
   represented consistently (placeholder shown) without breaking the surrounding layout.

---

### User Story 3 - Header chrome is present and identifiable (Priority: P2)

The two-tier header shows the brand/app identity, the top menu labels, the current session/document
title area, a workspace selector, and the account/utility cluster (notifications, theme toggle,
account indicator), plus a toolbar row beneath the app bar — matching the mockup. Controls are present
and identifiable; their deeper behaviors are added in later sprints.

**Why this priority**: The header frames the whole app and anchors orientation, but the shell is
viable (US1/US2) even before each header control is wired, so it ranks just below the frame itself.

**Independent Test**: Confirm the app bar shows brand identity, menu labels, a centered
session/document title region, a workspace selector, and the account/utility cluster, and that a
toolbar row is present beneath it.

**Acceptance Scenarios**:

1. **Given** the workspace, **When** the user inspects the top tier, **Then** brand identity, top menu
   labels, a session/document title area, a workspace selector, and the account/utility cluster
   (notifications, theme toggle, account indicator) are all visible.
2. **Given** the workspace, **When** the user inspects the second tier, **Then** a toolbar row is
   present beneath the app bar as a recognizable command surface (its commands are placeholders here).

---

### User Story 4 - Status bar reflects shell state (Priority: P3)

A status bar across the bottom shows shell-level status indicators (e.g., save state, current
selection summary, panel/dock status, and a format/sample-rate readout), mirroring the mockup, so the
frame feels complete and there is a designated place for live status later.

**Why this priority**: It completes the visual frame and reserves space for future live status, but
carries no functional dependency for other sprints, so it is the lowest priority of the four.

**Independent Test**: Confirm the status bar is present along the bottom and shows labeled status slots
consistent with the mockup, styled from the design tokens.

**Acceptance Scenarios**:

1. **Given** the workspace, **When** the user looks at the bottom of the screen, **Then** a status bar
   is present with recognizable, labeled status slots.
2. **Given** a theme switch, **When** the user toggles theme, **Then** the status bar restyles with the
   rest of the shell.

---

### Edge Cases

- **Narrow viewport**: When the window is smaller than the comfortable layout width, the shell remains
  coherent — regions stay identifiable and content does not overlap illegibly (a defined minimum-width
  behavior; full responsive docking is not a Sprint 2 goal).
- **Long / Vietnamese labels**: Panel titles, menu labels, and the session title with diacritics and
  longer Vietnamese strings render without breaking the layout or clipping in a way that loses meaning.
- **Empty region**: A region whose panels are all flagged off still renders as a valid (empty or
  collapsed-to-minimal) region without collapsing the overall frame.
- **Keyboard & assistive tech**: The shell exposes landmark regions and the header/status controls are
  reachable and announced; a keyboard-only user can move through the shell's interactive elements.
- **Theme at first load**: The shell honors the established theme behavior from S1 (OS preference on
  first visit, remembered explicit choice thereafter) with no flash of an unstyled or wrong-theme
  shell.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST present a single primary workspace shell as the post–sign-in landing
  surface, composed of a two-tier header, a main area, and a bottom status bar.
- **FR-002**: The header MUST have two tiers — an **app bar** (brand identity, top menu labels, a
  centered session/document title area, a workspace selector, and an account/utility cluster
  comprising notifications, a theme toggle, and an account indicator) and a **toolbar row** beneath it
  (a command surface whose commands are placeholders in this sprint).
- **FR-003**: The main area MUST expose four named dock regions — **left**, **center**, **right**, and
  **bottom** — each visually bounded and positioned per the mockup arrangement.
- **FR-004**: The system MUST register and render every product panel as a placeholder in its default
  region per the mockup: Folder tree, Search, Clipbin (left navigation), Editor / multitrack (center),
  Effects rack and Info / AM form and Segment (right, as a tab strip), and Mixer (bottom). (File
  browser is not a separate placeholder — see FR-014.)
- **FR-005**: Each placeholder panel MUST display a recognizable title and a neutral "not yet
  available" state, and MUST NOT expose working data or functional controls.
- **FR-006**: The system MUST present a status bar along the bottom with labeled, shell-level status
  slots (e.g., save state, selection summary, panel/dock status, format/sample-rate readout).
- **FR-007**: The shell MUST be built exclusively from the shared component library and design tokens
  delivered in S1 (no one-off styling), and the theme toggle MUST restyle the entire shell uniformly.
- **FR-008**: The shell MUST honor the existing feature-flag mechanism so that panels for not-yet-built
  features are represented consistently (placeholder shown) without breaking the surrounding layout.
- **FR-009**: The shell layout MUST be **static** in this sprint: it MUST NOT provide panel resizing,
  show/hide, tab grouping, drag-to-dock, floating, toolbar customization, or layout persistence (these
  are deferred to S3–S7).
- **FR-010**: The shell MUST expose accessible landmark regions and keyboard-reachable header/status
  controls, and MUST render correctly with Vietnamese text (diacritics and longer labels) reusing the
  existing locale mechanism.
- **FR-011**: The shell MUST remain coherent at viewport widths **≥ 1024px** — regions stay
  identifiable and content does not overlap illegibly. **Below 1024px the shell MUST scroll** rather
  than reflow or re-dock (responsive docking is not a Sprint 2 goal).
- **FR-012**: The shell MUST be the **only** post–sign-in surface: it absorbs the standalone editor
  route (spec `005-editor-layout-shell`) as the **center Editor placeholder panel**, and the separate
  folder/management route (`/folders`, spec `004-folder-tree-web`) MUST be **retired** in favor of the
  shell's left Folder placeholder panel. There are no parallel editor or management surfaces.
- **FR-013**: Retiring the `/folders` route **temporarily removes** the working folder-tree CRUD from
  the product (it returns when the Folder panel is filled in a later sprint). This regression MUST be
  accepted knowingly: the spec records it, and no requirement here re-implements folder CRUD inside the
  Sprint 2 placeholder.
- **FR-014**: The **File browser** MUST NOT be a separate region or a separate placeholder in this
  sprint; it folds into the left navigation as a later display-mode of the folder view.
- **FR-015**: The center **Editor** panel MUST default to a plain empty placeholder consistent with
  FR-005. When the existing editor feature flag is **on**, it MAY instead render the representative
  static mock content from spec `005-editor-layout-shell` (mock tracks, clip blocks, meters at rest,
  placeholder waveform) — strictly visual and non-functional. The flag's default-off state keeps the
  shell uniform.
- **FR-016**: The app-bar session/document-title area MUST display a **static sample title** (per the
  mockup) in this sprint. It is a placeholder, MUST NOT imply a real open document, and reflects no
  live document state.

### Key Entities *(include if feature involves data)*

- **Workspace shell**: The overall frame — header (two tiers), the four dock regions, and the status
  bar — that hosts all panels. In Sprint 2 its arrangement is a fixed default.
- **Dock region**: A named slot in the main area (left / center / right / bottom) into which panels are
  placed by default.
- **Panel (registration)**: A registered product surface with a stable identity, a display title, a
  default region, and a visibility/flag state. In Sprint 2 every panel renders as an empty placeholder.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On first load after sign-in, 100% of the shell's structural elements — both header tiers,
  all four named regions, and the status bar — are visible and arranged as in
  `docs/mockup/edit-page.html`.
- **SC-002**: 100% of registered panels (Folder tree, Search, Clipbin, Editor, Effects rack, Info /
  AM form, Segment, Mixer) appear as labeled placeholders in their correct default regions. (File
  browser is intentionally excluded — it folds into the left navigation, FR-014.)
- **SC-003**: Toggling the theme restyles every part of the shell with zero unstyled or
  inconsistently-themed areas (0 visual regressions across header, regions, placeholders, status bar).
- **SC-004**: A reviewer can identify, from the shell alone, where each future feature will live —
  i.e., every region's purpose is recognizable without explanation in a quick walkthrough.
- **SC-005**: The shell renders with Vietnamese labels and the longest expected session/document title
  with no layout breakage or meaning-losing truncation.
- **SC-006**: A keyboard-only user can reach every interactive header and status control, and assistive
  technology announces the shell's landmark regions.
- **SC-007**: Adding a future feature requires only filling its designated panel — no change to the
  shell frame or region structure is needed (verified by the shell having no per-feature layout code).
- **SC-008**: At viewport widths ≥ 1024px all four regions and both header tiers are visible without
  scrolling; below 1024px the shell scrolls and no region content is clipped or overlapped illegibly.

## Assumptions

- "Sprint 2" refers to the rewritten **v2** roadmap (`plan.md`, "Layout-first"). v2 S0 (infrastructure,
  spec `001`) and v2 S1 (Design system & Theme, spec `003-ui-foundation-theme`) are already delivered
  and are reused here; this spec does not re-deliver them.
- This shell is the single primary authenticated workspace; the standalone editor route from
  `005-editor-layout-shell` is folded into it as the center Editor placeholder panel, and the separate
  folder/management route (`/folders`, `004-folder-tree-web`) is retired in favor of the left Folder
  placeholder panel — knowingly and temporarily regressing folder-tree CRUD until that panel is filled.
- Authentication/sign-in from S0 is reused; this spec does not change auth.
- Panel *interactions* — resize/show-hide (S3), tabs & drag-to-dock (S4), float & auto-hide (S5),
  toolbar/menu customization (S6), and Workspace save/restore (S7) — are out of scope and arrive in
  later sprints; Sprint 2 delivers only the static default arrangement.
- Default region assignments follow `docs/mockup/edit-page.html`; the mockup shows the eventual
  *populated* layout, whereas Sprint 2 shows the same arrangement filled with placeholders.
- The existing runtime feature-flag mechanism (server feature endpoint used by the Catalog/Editor
  flags) is reused to gate panels; no new flag infrastructure is introduced.
- Minimum supported viewport width and the exact status-bar slots follow the mockup and the front-end
  constitution's minimal/flat design philosophy (§XV); precise breakpoint values are an implementation
  detail for planning.
