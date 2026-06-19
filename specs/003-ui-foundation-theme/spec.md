# Feature Specification: UI Foundation & Theme (Sprint 2)

**Feature Branch**: `003-ui-foundation-theme`

**Created**: 2026-06-19

**Status**: Draft

**Input**: User description: "do sprint 2" — master roadmap (`plan.md`) Sprint 2 "UI foundation &
Theme (item 13 — dark/light)": unify the Web UI from the start so later sprints reuse it. Work:
design system (color palette, typography, spacing, layout grid); shared component library (buttons,
panels, lists, forms, dialogs, notifications, icons); dark/light mode (item 13).

## Clarifications

### Session 2026-06-19

- Q: How many themes must Sprint 2 ship, and what is the initial theme on a first visit? → A: Two
  themes — **light and dark** (item 13). On first visit the system follows the operating-system
  preference; a user's explicit choice thereafter overrides the OS default and is remembered.
- Q: How "minimal" should the visual design be? → A: Follow the binding **minimal, restrained,
  flat** design philosophy already codified as front-end constitution §XV — content-first, low
  chrome, mostly-monochrome palette with a single accent, limited type scale, flat 2D shapes (no
  skeuomorphism/bevels/gloss), simple line icons. Minimal/flat never overrides accessibility.
- Q: Must the design tokens anticipate the later audio editor (S18+)? → A: Yes. Per §XV.a the
  Sprint 2 token set MUST also define **editor-ready tokens** (a dark surface/elevation scale, a
  functional content palette for tracks/clips/states, and waveform/meter colors) so the editor
  sprint reuses them rather than inventing a parallel system. The editor screens themselves are out
  of scope here.
- Q: What does the "1 sample screen" deliverable prove? → A: That a real screen can be composed
  **only** from shared components and design tokens (no one-off styling) and that the theme applies
  to it uniformly. (Refined below: the deliverable is realized as **two** demonstration artifacts —
  an app-shell reference screen and a component gallery — both demonstration artifacts, not product
  feature screens.)
- Q: Is multi-language (Vietnamese) part of this sprint? → A: The component library MUST render
  correctly with Vietnamese text (diacritics, longer labels) and reuse the existing locale
  mechanism, but no new translation scope is added; language switching as a feature is not a Sprint
  2 deliverable.
- Q: How should the user-facing theme control behave? → A: A **light/dark toggle only** (two
  states). "System" is the first-visit default only: with no saved choice the effective theme
  follows the OS; the first toggle records an explicit light-or-dark preference that persists and
  thereafter overrides the OS. There is **no selectable "follow system" mode** after an explicit
  choice.
- Q: What should the single reference/sample screen be? → A: **Both** — (a) an **app-shell preview**
  screen (header + side nav + content) assembled only from shared components, foreshadowing the
  Sprint 3 layout, and (b) a **component gallery/showcase** exhibiting each component in its states
  across both themes (which also serves the FR-015 documentation).
- Q: Beyond the named-minimum components, what else must Sprint 2 ship? → A: Also the **app-shell &
  navigation primitives** the sample screen and Sprint 3 need: an app shell/header, a side
  navigation, tabs, a dropdown menu, and a tooltip — so Sprint 3 does not have to backfill the kit.
- Q: What viewport range must the foundation support? → A: **Desktop-first**, primary target
  **≥1024px**, remaining usable and legible **down to ~768px (tablet)**; phones (<768px) are the
  separate **Mobile stream (M1–M5)**, out of scope here.
- Q: Should the design system define a chromatic accent, and which hue? → A: Yes — **one blue
  accent** for primary actions and focus; all other surfaces stay neutral/monochrome (the
  scaffold's current fully-monochrome palette gains a single blue accent). Color carries meaning
  (action/focus/state), never decoration (§XV).
- Q: Which semantic status/feedback colors must the token set define? → A: The **full four-status
  set** — success, warning, error/destructive, and info — defined now (used by notifications/toasts
  and form error states, and as a base for later editor states), so screens don't drift into ad-hoc
  status colors.
- Q: How are theme-uniformity (SC-001) and WCAG-AA contrast (SC-004) verified? → A: **Automated
  contrast/accessibility checks** (e.g., an axe-style audit across both themes) plus a theme-toggle
  assertion in the component/E2E tests, run in CI as part of Done; **pixel/visual-regression
  snapshots are deferred** to a later hardening sprint.

## User Scenarios & Testing *(mandatory)*

Sprint 2 establishes the **visual and interaction foundation** for the entire Web client before any
feature screens are built, so every later UI sprint (folder tree S3, file views S12–S14, search
S15–S17, the audio editor S18+) reuses one shared design system and one component library instead of
re-styling from scratch. It delivers three things: (1) a **design system** — the reusable design
decisions (color palette, typography, spacing, layout grid, corner radius, elevation) captured once
as named tokens; (2) a **shared component library** of the common building blocks (buttons, inputs
and forms, panels/cards, lists, dialogs, notifications, icons) built from those tokens; and (3)
**dark/light theming** (requirement item 13) that switches the whole UI between two coherent themes.
A single **sample screen**, assembled only from the shared components, proves the foundation works
end to end.

The primary actors are (a) the end user, who experiences a consistent, accessible, theme-able
interface and can switch between light and dark; and (b) the engineering streams that build every
later screen on top of this foundation. The visual language follows a **minimal, restrained, flat**
philosophy (front-end constitution §XV): content-first, low chrome, a mostly-monochrome palette with
a single accent, a limited type scale, and flat 2D shapes — chosen because a broadcast editing tool
is used all day under time pressure and a calm, low-noise interface reduces cognitive load.

This sprint delivers the foundation and a demonstration screen only. It does **not** build any
product feature screens — folder management on the Web is **Sprint 3**, file display modes are
**Sprint 12**, and the audio editor is **Sprint 18+**. Sprint 2 only ensures those later screens have
a ready, consistent, accessible kit (including editor-ready tokens) to build on.

### User Story 1 - Switch the whole UI between light and dark themes (Priority: P1)

A user can switch the entire Web interface between a light theme and a dark theme using a two-state
light/dark toggle. Their choice is remembered across page reloads and later sessions, and on a first
visit (before any explicit toggle) the interface matches their operating-system preference. The
switch applies uniformly: every part of the UI — backgrounds, text, borders, controls, panels,
dialogs, notifications — adopts the chosen theme with no element left in the previous theme and no
jarring flash of the wrong theme on load.

**Why this priority**: Dark/light mode is the explicit headline deliverable of this sprint
(requirement item 13) and the named independent test ("toggle dark/light applies uniformly across
all components"). Theming is also the constraint that shapes the design tokens, so it must be
established first: every component built afterward must be theme-aware by construction.

**Independent Test**: From any screen, switch from light to dark and back; confirm every visible
element changes theme consistently with no element retaining the old theme; reload the page and
confirm the chosen theme is restored without a visible flash; clear the stored preference and
confirm the interface follows the OS setting on next load.

**Acceptance Scenarios**:

1. **Given** the interface is in light theme, **When** the user activates the theme switch, **Then**
   the entire UI — including all shared components currently on screen — changes to the dark theme,
   with every element adopting the new theme and none left in the previous one.
2. **Given** the user has selected dark theme, **When** they reload the page or return in a later
   session, **Then** the dark theme is applied immediately on first paint, without a visible flash of
   the light theme.
3. **Given** a user with no saved theme preference, **When** they open the app for the first time,
   **Then** the interface matches their operating-system light/dark preference.
4. **Given** the user has an explicit theme choice saved, **When** the operating-system preference
   differs, **Then** the user's explicit choice takes precedence.
5. **Given** either theme is active, **When** any text or interactive element is displayed, **Then**
   its colors meet accessibility contrast requirements (legible in both themes).

---

### User Story 2 - Build any screen from one shared component library (Priority: P2)

An engineer building any later screen can assemble it from a single shared library of common UI
building blocks — buttons, text inputs and form fields, panels/cards, lists, dialogs/modals,
notifications/toasts, icons, and the app-shell/navigation primitives (app shell/header, side
navigation, tabs, dropdown menu, tooltip) — rather than creating one-off elements. Each component is consistent
with the design system (same palette, typography, spacing, radius, elevation), is theme-aware (works
in both light and dark automatically), is accessible (keyboard-operable with a visible focus
indicator), and behaves consistently everywhere it is used.

**Why this priority**: The shared component library is the core reuse asset of this sprint — it is
what prevents repeated UI rework across every later sprint. It ranks just below theming because the
components must be built on top of the design tokens and must be theme-aware, so the theming
foundation (P1) comes first; but the library is the larger and more reused deliverable.

**Independent Test**: Place one of each component category on a page in isolation, exercise each
(click a button, type in a field, open and dismiss a dialog, trigger a notification, scroll a list),
switch the theme, and confirm every component renders correctly and remains fully operable by
keyboard in both themes; confirm each renders correctly with Vietnamese (diacritic) text.

**Acceptance Scenarios**:

1. **Given** the shared component library, **When** an engineer needs a button, input, form field,
   panel, list, dialog, notification, or icon, **Then** a ready, documented shared component exists
   for that need and is the intended way to satisfy it (no one-off element required).
2. **Given** any shared component is placed on screen, **When** the theme is switched, **Then** the
   component updates to match the active theme automatically, with no per-use restyling.
3. **Given** any interactive shared component, **When** a user navigates with the keyboard only,
   **Then** the component is reachable, operable, and shows a visible focus indicator.
4. **Given** the same component is used on two different screens, **When** both are displayed,
   **Then** they look and behave identically (consistent sizing, spacing, states, and colors).
5. **Given** a component displays text, **When** that text is Vietnamese with diacritics or is longer
   than the typical label, **Then** the component renders it without corruption, clipping, or layout
   breakage.

---

### User Story 3 - Demonstrate the foundation with a reference screen and a component gallery (Priority: P3)

Two demonstration artifacts are assembled using only the shared components and design tokens — with
no bespoke, one-off styled elements: (a) an **app-shell reference screen** (a header, a side
navigation, and a content region) that proves real screens can be built entirely from the foundation, that the
components compose well together within the layout grid, and that the theme applies uniformly to a
complete screen — serving as the worked example and starting pattern for the Sprint 3 (and later)
feature screens; and (b) a **component gallery/showcase** that exhibits every shared component in its
states across both themes, doubling as the living documentation of the library.

**Why this priority**: These are the proof and demonstration artifacts of the sprint's independent
test ("build a sample screen using only shared components"), but they depend on both the theming
foundation (P1) and the component library (P2) existing first, so they are the lowest of the three
priorities. They deliver value as living documentation and the reuse pattern for later sprints.

**Independent Test**: Inspect both artifacts and confirm every visible element comes from a shared
component or design token (no one-off styling); switch the theme and confirm both change uniformly;
verify the app-shell screen follows the layout grid and spacing scale and that the gallery shows each
component's states in both themes.

**Acceptance Scenarios**:

1. **Given** the app-shell reference screen, **When** its composition is reviewed, **Then** 100% of
   its visible elements are shared components or design tokens, with no bespoke one-off styled element.
2. **Given** either artifact is displayed, **When** the theme is switched, **Then** every region and
   component changes theme uniformly with nothing left behind.
3. **Given** the app-shell reference screen, **When** it is viewed from ~768px (tablet) up to a wide
   desktop window, **Then** it follows the layout grid and spacing scale and remains legible and usable.
4. **Given** the component gallery, **When** it is reviewed, **Then** each shared component is shown
   in its relevant states (default/hover/focus/active/disabled) in both light and dark themes.

---

### Edge Cases

- What happens on the very first paint before the saved preference is known? → The correct theme is
  applied before content becomes visible, so the user never sees a flash of the wrong theme (no
  "flash of unstyled/incorrect theme").
- What happens if the stored theme preference is missing, unreadable, or invalid? → The system falls
  back to the operating-system preference, and if that is unavailable, to the light theme, without
  error.
- What happens when the operating-system theme changes while the app is open and the user has **not**
  made an explicit choice? → The interface follows the new OS preference; once the user makes an
  explicit choice, OS changes no longer override it.
- How is contrast handled for the single accent color in each theme? → The accent and its
  text/background pairings meet contrast requirements in both light and dark, or are adjusted per
  theme so they always do.
- What happens when a component is shown with no content, very long content, or Vietnamese
  diacritics? → It degrades gracefully — truncating/wrapping per its rules — without breaking layout
  or corrupting text.
- What happens when a user relies on the keyboard or a screen reader? → Every interactive component
  is reachable and operable by keyboard with a visible focus indicator, and conveys its role/state to
  assistive technology.
- What happens if a later screen needs an element the library does not yet provide? → The gap is
  filled by adding a new shared component to the library (extending the system), not by creating a
  one-off styled element — so the system stays the single source of truth.
- How do motion/transitions behave for users who prefer reduced motion? → Theme changes and component
  transitions respect a reduced-motion preference and avoid unnecessary animation.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide a **design system** — a single set of named, reusable design
  decisions covering at least color palette, typography (type scale and font roles), spacing scale,
  layout grid, corner radius, and elevation — that every component and screen draws from, so visual
  decisions are defined once and reused rather than repeated per screen. The color palette MUST be a
  neutral/monochrome surface set with **exactly one chromatic accent (blue)** for primary actions and
  focus, plus a **four-status semantic set** — **success, warning, error/destructive, and info** —
  where color carries meaning (action/focus/state), never decoration.
- **FR-002**: The design system MUST express its color decisions as **theme-able tokens** with a
  coherent value set for each of a **light** and a **dark** theme — including the blue accent and all
  four status colors — such that switching the theme re-resolves those tokens across the entire UI,
  and each status/accent token keeps adequate contrast in both themes.
- **FR-003**: The system MUST let a user **switch the whole Web UI between light and dark themes**
  (requirement item 13) via a **two-state light/dark toggle control**, and the switch MUST apply
  **uniformly** to every component and screen region with no element left in the previous theme.
  There is **no selectable "follow system" mode** exposed in the control (see FR-004 for first-visit
  behavior).
- **FR-004**: The system MUST **persist the user's theme choice** (light or dark) so it is restored
  across page reloads and later sessions; on a first visit (no saved choice) the effective theme MUST
  follow the operating-system light/dark preference, and the first toggle MUST record an explicit
  preference that thereafter **takes precedence over the OS preference**.
- **FR-005**: The system MUST apply the correct theme **before content is first visible**, so the
  user never sees a flash of the wrong theme on initial load.
- **FR-006**: The system MUST provide a **shared component library** covering at least: buttons,
  text inputs and form fields (with labels, help, and error states), panels/cards, lists, dialogs/
  modals, notifications/toasts, and icons; **plus the app-shell and navigation primitives** the
  reference screen and Sprint 3 require: an **app shell/header**, a **side navigation**, **tabs**, a
  **dropdown menu**, and a **tooltip**. Each component MUST be built from the design tokens and be
  theme-aware so it renders correctly in both themes without per-use restyling. Components that convey
  state — notifications/toasts and form field error/help states — MUST use the four-status semantic
  tokens (FR-001), not ad-hoc colors.
- **FR-007**: Every interactive shared component MUST be **accessible**: fully operable by keyboard,
  with a visible focus indicator, adequate target size, and role/state exposed to assistive
  technology; this requirement is never overridden by the minimal/flat visual style.
- **FR-008**: All text and meaningful interactive elements MUST meet **WCAG 2.1 AA color-contrast**
  in **both** light and dark themes.
- **FR-009**: Shared components MUST behave and appear **consistently wherever reused** — identical
  sizing, spacing, states (default/hover/focus/active/disabled), and theming for a given component
  across all screens.
- **FR-010**: The system MUST deliver **two demonstration artifacts**, both assembled **only** from
  shared components and design tokens with no one-off styled elements: (a) an **app-shell reference
  screen** (header + side navigation + content region) that demonstrates composition, layout-grid
  adherence, and uniform theming of a complete realistic screen and serves as the Sprint 3 starting
  pattern; and (b) a **component gallery/showcase** exhibiting each shared component in its states
  (default/hover/focus/active/disabled) across both themes (this gallery also satisfies the FR-015
  documentation requirement).
- **FR-011**: The visual design MUST follow the **minimal, restrained, flat** philosophy codified in
  front-end constitution §XV — content-first, low chrome, a mostly-monochrome palette with the single
  blue accent (FR-001), a limited type scale, flat 2D shapes (no skeuomorphism, bevels, gloss, or
  decorative shadows/gradients), and simple line icons.
- **FR-012**: The design token set MUST additionally define **editor-ready tokens** (per §XV.a) — a
  dark surface/elevation scale, a functional content palette for editor states (e.g.,
  tracks/clips/selection/status), and waveform/meter colors — so the later audio-editor sprint (S18+)
  reuses them rather than inventing a parallel system. (The editor screens themselves are out of
  scope this sprint.)
- **FR-013**: Shared components MUST render textual content correctly in **Vietnamese (with
  diacritics)** and with longer-than-typical labels — no corruption, clipping, or layout breakage —
  reusing the existing locale/text mechanism (carried forward from Sprint 0).
- **FR-014**: Theme changes and component transitions MUST respect a user's **reduced-motion**
  preference, avoiding unnecessary animation.
- **FR-015**: The design system and component library MUST be **documented** (each component's
  purpose, states, and intended usage) so later sprints can adopt them as the single source of truth
  and extend — rather than bypass — the system when a new need arises.
- **FR-016**: The foundation MUST be **responsive, desktop-first**: the primary target is **≥1024px**
  and the layout grid, spacing, and components MUST remain legible and usable **down to ~768px
  (tablet)**. Phones (<768px) are out of scope (handled by the separate Mobile stream M1–M5).
- **FR-017**: Sprint 2 MUST ship with at least one automated test and one documented manual test
  scenario covering the theme-toggle-applies-uniformly path and the sample-screen-from-shared-
  components path (per constitution Principle I), written test-first (Principle VIII). Verification
  MUST include **automated accessibility/contrast checks** (an axe-style audit run across both
  themes) and an automated **theme-toggle assertion** (no element retains the previous theme), run in
  CI as part of Done. **Pixel/visual-regression snapshot testing is out of scope** for Sprint 2 and
  deferred to a later hardening sprint.

### Key Entities *(include if feature involves data)*

- **Design Token**: A single named design decision (a color, type size, spacing step, radius,
  elevation level, etc.) that resolves to a concrete value per active theme; the atomic unit of the
  design system that components consume instead of hard-coded values.
- **Theme**: A coherent, named set of token values (light or dark) that, when active, governs the
  appearance of the entire UI. Includes the single blue accent, the four semantic status colors
  (success/warning/error/info), and the editor-ready token values for later reuse.
- **Theme Preference**: The user's remembered theme choice (**light or dark**), persisted across
  sessions. Before any explicit choice the effective theme follows the OS preference; once the user
  toggles, the recorded light/dark choice takes precedence over the OS. There is no persisted
  "follow system" mode.
- **Shared Component**: A reusable UI building block (button, input/form field, panel, list, dialog,
  notification, icon, …) built from design tokens, theme-aware, accessible, and consistent across all
  usages — the unit of UI reuse for every later screen.
- **Reference Screen**: An app-shell demonstration screen (header, side navigation, content)
  composed solely from shared components and tokens, serving as proof of the foundation and the
  starting pattern for later feature screens.
- **Component Gallery**: A showcase artifact exhibiting every shared component in its states across
  both themes; doubles as the library's living documentation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Toggling the theme updates **100% of on-screen components and regions** to the active
  theme — zero elements retain the previous theme — verified by an automated theme-toggle assertion
  across the full component set and the reference screen.
- **SC-002**: A chosen theme is **restored on reload and in later sessions 100% of the time**, and
  the correct theme is shown on first paint with **no visible flash** of the wrong theme.
- **SC-003**: On a first visit with no saved preference, the interface matches the operating-system
  light/dark setting; when an explicit choice exists, it overrides the OS setting — both behaviors
  hold in 100% of tested cases.
- **SC-004**: Every text and interactive element meets **WCAG 2.1 AA contrast (≥4.5:1 for normal
  text, ≥3:1 for large text and UI components)** in **both** light and dark themes — 100% of elements
  pass an **automated (axe-style) contrast audit** run across both themes in CI.
- **SC-005**: **100% of interactive components** are fully operable by keyboard alone and show a
  visible focus indicator.
- **SC-006**: The shared component library provides a documented component for **every named
  category** — buttons, inputs/form fields, panels/cards, lists, dialogs/modals, notifications/toasts,
  icons, **plus the app-shell/navigation primitives** (app shell/header, side navigation, tabs,
  dropdown menu, tooltip) — 100% category coverage.
- **SC-007**: Both demonstration artifacts (the app-shell reference screen and the component gallery)
  are composed of **100% shared components and design tokens** with **zero** one-off styled elements
  (verified by inspection/review).
- **SC-008**: A new basic screen can be assembled using **only** existing shared components and tokens
  without authoring any new component styling — demonstrated by the reference screen and confirmed
  when the Sprint 3 folder-tree screen reuses the library without adding bespoke styles.
- **SC-009**: The same shared component used on two different screens is **visually and behaviorally
  identical** (sizing, spacing, states, theming) — 0 inconsistencies in the audited set.
- **SC-010**: The design token set includes the **editor-ready tokens** (dark surface/elevation
  scale, functional content palette, waveform/meter colors) required by §XV.a, available for reuse by
  S18 — presence verified.
- **SC-011**: The color-token set defines **exactly one chromatic accent (blue)** and the **four
  semantic status tokens** (success, warning, error/destructive, info), each with a light- and
  dark-theme value meeting AA contrast against its pairings — presence and contrast verified.

## Assumptions

- **Sprint identity**: "Sprint 2" is the master roadmap (`plan.md`) sprint "UI foundation & Theme
  (item 13 — dark/light)". Its deliverable is "Component library + dark/light theme + 1 sample
  screen built from components"; its independent test is "Toggle dark/light applies uniformly across
  all components; build a sample screen using only shared components." Depends on Sprint 0.
- **Existing foundation reused, not rebuilt**: Sprint 0 already scaffolded the Web client with a
  component-and-token toolchain (shadcn/ui + Tailwind v4 design tokens, a `[data-theme]` dark-mode
  strategy with light/dark token sets, the Geist type family, lucide icons, and an en/vi locale
  setup). Sprint 2 **builds on and completes** that foundation — defining the full token system,
  growing the shared component library, and wiring the user-facing theme switch with persistence —
  rather than introducing a new stack. The spec stays technology-agnostic about implementation
  details; specifics are a `/speckit-plan` decision.
- **Two themes only**: Exactly two themes (light, dark) are in scope (item 13). Additional themes,
  high-contrast modes, or per-user custom palettes are out of scope.
- **Palette**: A neutral/monochrome surface palette with **one chromatic accent (blue)** for primary
  actions/focus and a **four-status semantic set** (success, warning, error/destructive, info). The
  Sprint 0 scaffold's fully-monochrome palette gains this single accent; no multi-color brand palette
  is introduced. The specific blue/status hue values are a `/speckit-plan` design decision within
  these constraints.
- **Verification scope**: Done includes automated accessibility/contrast checks (axe-style, both
  themes) and an automated theme-toggle assertion in CI; **pixel/visual-regression snapshot testing
  is deferred** to a later hardening sprint.
- **No product feature screens this sprint**: Only the foundation plus the two demonstration
  artifacts (an app-shell reference screen and a component gallery) ship. The Web folder-tree UI is
  **Sprint 3** (depends on S1 + S2); file display modes are **Sprint 12**; panel/toolbar
  customization is **S13**; the audio editor is **S18+**. Sprint 2 only ensures those have a ready
  kit — including the app-shell/navigation primitives (header, side nav, tabs, menu, tooltip) so
  Sprint 3 composes the folder tree without backfilling components.
- **Editor tokens defined, editor screens deferred**: Per §XV.a the token set includes editor-ready
  values (dark surfaces/elevation, functional content palette, waveform/meter colors) so S18 reuses
  them; no editor UI, waveform rendering, or audio behavior is built this sprint.
- **Minimal/flat is binding**: The minimal, restrained, flat visual philosophy (front-end
  constitution §XV) governs all visual decisions, but **never** overrides accessibility (§VI/§XV) or
  the shared design system (§I/§VIII).
- **Internationalization**: Components must render Vietnamese text correctly and reuse the existing
  locale mechanism; building a user-facing language switcher or adding new translation scope is not a
  Sprint 2 deliverable.
- **Authentication/scope**: The single hardcoded credential from Sprint 0 carries forward; no auth,
  data-model, or back-end work is in scope. This is a Web-client-only sprint.
- **Supported viewports**: Desktop-first — primary target **≥1024px**, remaining usable down to
  **~768px (tablet)**. Phones (<768px) are out of scope and handled by the separate Mobile stream
  (M1–M5).
- **Dependencies**: Sprint 2 depends on Sprint 0 (the Web app skeleton, toolchain, locale mechanism,
  feature-flag mechanism, and CI gate are already in place). It does **not** depend on Sprint 1.
