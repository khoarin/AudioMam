# Feature Specification: Editor Layout Shell (Sprint 3A)

**Feature Branch**: `005-editor-layout-shell`

**Created**: 2026-06-19

**Status**: Draft

**Input**: User description: "do the Sprint 3A editor-shell feature now" — master roadmap (`plan.md`)
Sprint 3A "Editor layout shell (Web, front-end only)": stand up the audio-editor **layout** early,
before the engine, as a **front-end-only shell with mock/empty state**, behind a feature flag,
reusing the Sprint 2 editor-ready design tokens — so the editor surface and its interaction design
are validated early and later editor sprints (S18+) fill real components and the engine into an
existing layout.

## Clarifications

### Session 2026-06-19

- Q: What should the editor shell render in its mock/empty state? → A: **Representative mock content**
  — a few **static mock tracks** with sample **clip blocks**, **track headers**, **meters at rest**,
  and a **placeholder waveform** (all visual, no audio) so the *populated* editor layout is
  previewable and the track/clip/meter palette is exercised. Transport controls and the waveform
  remain visibly **non-functional** placeholders.
- Q: How is the editor surface reached when the flag is on? → A: A **separate flagged route/view**
  opened from an **"Editor" item in the Sprint 3 side navigation**; the folder view stays intact (not
  an in-place replacement of the main content, and not a per-file "open in editor" action).
- Q: Which feature-flag mechanism gates the unfinished editor? → A: A **runtime flag** read via the
  existing server feature endpoint (`GET /features`), like the **Catalog** flag — toggleable without a
  rebuild. It reuses the existing feature-flag mechanism (a flag config entry + the existing endpoint),
  not a build-time flag and not new back-end logic.
- Q: When the "Editor" view opens, how does it relate to the standard app chrome (header + folder side
  nav)? → A: **Full-screen / immersive** — opening the editor (from the "Editor" nav item) **takes over
  the viewport** with its own dense, dark, full-bleed surface (its own toolbar/transport); the app
  header and folder side navigation are **hidden while editing**, and a **back/close** control returns
  to the previous app view with the folder view and its state intact. (Refines the entry-point answer
  above: the nav item is the entry, but the editor opens immersive rather than inside the content area.)
- Q: What is the default page after login? → A: **The editor is the application home — the default
  post-login view, always** (not the folder view). After sign-in the user lands **directly in the
  full-screen/immersive editor**; the **folder view and the rest of the app are reached from a
  navigation control within the editor chrome** (the user navigates *out* to folders, rather than
  opening the editor from a side-nav item). The editor stays behind its runtime flag while unfinished,
  so if the flag is **off** the app **falls back to the folder view** as the landing (users are never
  stranded on a hidden editor). **Supersedes the entry-point in the two bullets above.** Accepted
  trade-off: until the engine lands (S18+), the home is a **mock/empty** editor.
- Q: Does the editor reuse the existing app shell or have its own? → A: **Two app shells.** The
  existing **Management app shell** (S2/S3 — header with app title + language/theme/sign-out, and the
  side navigation hosting folders/search/etc.) is unchanged. This sprint also builds a **new Editor
  app shell**. The Editor app-shell **header** carries, on the **right**, the **same change-language,
  change-theme, and sign-out** controls as the management shell; on the **left**, a **desktop-app-style
  menu bar** whose menus open to reveal representative **editor actions** (e.g., a File menu with
  **Import file…** and similar) shown as **non-functional placeholders** this sprint. The editor
  header is distinct from the editor's **toolbar/transport bar** (play/stop/record), which sits below
  it. A control in the editor shell also navigates to the Management app shell (folder view).
- Q: How is sign-out / navigation to management presented in the header? → A: Replace the standalone
  sign-out button with a **user/account icon**; clicking it opens an **account menu** containing
  **Sign out**, **Folder management** (navigates to the Management app shell / folder view), and room
  for further account/navigation actions later. This **account menu is where "navigate to Management"
  lives** (superseding the separate navigate control). **Change-language** and **change-theme** remain
  separate header controls beside the user icon. (Functional this sprint: the account-menu items and
  the language/theme controls; the left-side menu-bar actions like Import file… stay placeholders.)

## User Scenarios & Testing *(mandatory)*

Sprint 3A builds the **visual and structural skeleton of the audio editor** before any audio
capability exists. It is a deliberate "layout-first" move (codified in `plan.md` §1): rather than
building the editor window and its engine together at S18, the **layout** is stood up now — a new
**Editor app shell** (its own header: a desktop-style **menu bar** on the left; **language/theme/
sign-out** on the right, mirroring the existing Management app shell) wrapping the editor window with
its toolbar/transport bar, timeline ruler, track lanes, waveform area, and level meters — entirely in
an **empty/mock state with no audio**. (The existing **Management app shell** — folders/search/etc. —
is unchanged.) This lets the team see and validate the
editor's layout and interaction model early, and lets every later editor sprint (real waveform/
decode in S4 → S18, playback/seek/zoom, tracks, cut/paste, effects, Clipbin) drop its component or
behavior into a layout that already exists, instead of inventing layout and engine at once.

The shell is assembled **only** from the Sprint 2 shared component library and the **editor-ready
design tokens** Sprint 2 delivered for exactly this purpose (a dark surface/elevation scale, a
functional track/clip/state palette, and waveform/meter colors). It follows the editor-surface
philosophy of the front-end constitution (§XV.a): a calm, flat, **dark-by-default**, dense-but-
scannable functional canvas with visible affordances — applied here to a static skeleton.

The primary actor is the engineering team (validating the editor layout and reuse) and, by
extension, the end user who will later edit audio in this surface. This sprint is **front-end only**:
no back-end, no audio decode/playback, no recording, and no edit-decision-list (EDL) model. It ships
**behind a feature flag** so the unfinished editor stays hidden from the working application until
later sprints populate it. It does **not** depend on file import (Sprint 4); real waveforms and
behavior arrive later. Dockable/float/tab panels (Sprint 13) and multiple editor windows (Sprint 37)
are explicitly out of scope — this is a single, static editor window layout.

### User Story 1 - See the complete editor layout in an empty state (Priority: P1)

After signing in, the user lands **directly in the editor** — it is the **application home** (default
post-login view) when the editor flag is enabled — rendered **full-screen / immersive** (the standard
app header and folder side navigation are not shown). A **navigation control within the editor chrome**
leads out to the **folder view** and the rest of the app. The user sees the **full editor layout**
rendered with **representative mock content**: a
top toolbar / transport bar (play, stop, record, and related controls shown as non-functional
placeholders), a horizontal timeline ruler, a track-lane area with **a few static mock tracks** (each
with a track-header placeholder and sample **clip blocks**), a large waveform-canvas region showing a
placeholder ("no audio loaded") state, and **level meters at rest**. Nothing plays or records and no
audio is loaded; the mock tracks/clips/meters are purely visual, so the whole editor *layout* is
present, coherent, and recognizable as a populated editor.

**Why this priority**: This is the entire deliverable of the sprint — the editor layout existing as
a navigable surface. Without it, there is nothing to validate and nothing for later editor sprints to
fill. It is the smallest viable slice that delivers value: the team can see and critique the editor's
structure and interaction model immediately, months before the engine is built.

**Independent Test**: With the editor feature flag enabled, sign in and confirm the user lands
**directly in the editor as the default home**, full-screen (app header + folder side nav not shown),
with every named region present and laid out coherently (toolbar/transport, timeline ruler, track
lanes with a few mock tracks/headers and sample clip blocks, waveform placeholder, level meters at
rest), with no audio behavior, and a navigation control that reaches the folder view; with the flag
disabled, confirm login lands on the folder view and the editor is not reachable.

**Acceptance Scenarios**:

1. **Given** the editor feature flag is enabled, **When** the user signs in, **Then** they land
   **directly in the editor as the default home**, rendered **full-screen/immersive** (the app header
   and folder side navigation are not shown), with the complete layout and all named regions present
   (toolbar/transport bar, timeline ruler, track-lane area with a few mock tracks/headers and sample
   clip blocks, waveform-canvas region, level meters).
2. **Given** the immersive editor is open (the home), **When** the user opens the **user/account icon**
   menu and selects **Folder management**, **Then** they reach the **folder view** (Management app
   shell) with its header + side navigation, and its state is intact.
3. **Given** the editor surface is open, **When** the user inspects the waveform region and transport
   controls, **Then** they are shown in a clear placeholder ("no audio loaded") state and no playback,
   recording, or editing occurs on interaction (the mock tracks/clips are purely visual).
4. **Given** the editor feature flag is disabled (runtime, via the feature endpoint), **When** the
   user signs in, **Then** they land on the **folder view** (fallback default), the editor is not
   reachable, and no editor placeholders leak into the shipping UI.
5. **Given** the editor surface is open, **When** mock track/clip placeholders are shown, **Then** the
   track lanes, clip blocks, and meters use the functional editor palette (tracks/clips/meter colors)
   rather than ad-hoc styling.
6. **Given** the Editor app-shell header, **When** the user opens a menu in the left-side menu bar,
   **Then** it reveals representative editor actions (e.g., **Import file…**) as **non-functional
   placeholders**; and **When** the user clicks the right-side **user/account icon**, **Then** an
   account menu opens with **Sign out** and **Folder management** (and the language/theme controls
   remain available) — Sign out and Folder management are functional (sign out; navigate to the
   Management app shell).

---

### User Story 2 - Editor surface composed only from the shared design system (Priority: P2)

The editor shell is built entirely from the existing shared component library and the editor-ready
design tokens — with **no bespoke, one-off styled elements** and **no new audio dependencies**. Every
region (toolbar/transport, ruler, track lanes, waveform placeholder, meters, clip blocks) draws from
the shared components and the editor token set (dark surfaces/elevation, track/clip/state palette,
waveform/meter colors), so the editor surface is consistent with the rest of the app and later
sprints extend the same system.

**Why this priority**: Reuse is the core reason to build the shell early — it proves the Sprint 2
editor-ready tokens are sufficient and gives later editor sprints a consistent foundation. It ranks
below P1 because the layout must exist first; but it is what makes the early shell worthwhile rather
than throwaway.

**Independent Test**: Inspect the editor surface and confirm 100% of its visible elements come from a
shared component or design token (no one-off styling), and that the dark surface/elevation scale,
track/clip palette, and waveform/meter colors are the Sprint 2 editor tokens — not new ad-hoc values.

**Acceptance Scenarios**:

1. **Given** the editor shell, **When** its composition is reviewed, **Then** 100% of its visible
   elements are shared components or design tokens, with zero bespoke one-off styled elements.
2. **Given** the editor shell, **When** the editor surfaces, track/clip placeholders, and meters are
   inspected, **Then** they resolve to the Sprint 2 **editor-ready tokens** (dark surface/elevation,
   functional content palette, waveform/meter colors), not new hard-coded colors.
3. **Given** a need the shared library does not yet cover, **When** a new building block is required,
   **Then** it is added to the shared library (extending the system) rather than styled as a one-off
   on the editor surface.

---

### User Story 3 - Accessible, theme-uniform, responsive editor shell (Priority: P3)

The editor shell is keyboard-navigable with visible focus, renders correctly in both light and dark
themes (defaulting to dark per the editor-surface philosophy), and remains legible and usable across
the supported desktop viewport range. Even as a static skeleton, its affordances (placeholder
controls, track headers, drag targets) are discoverable, so the eventual interaction model is sound.

**Why this priority**: Accessibility and theming are non-negotiable baselines (carried from Sprint 2),
but they depend on the layout (P1) and its shared-component composition (P2) existing first, so they
rank third. Getting them right now avoids retrofitting accessibility onto the editor later.

**Independent Test**: Navigate the editor shell using only the keyboard and confirm every interactive
placeholder is reachable with a visible focus indicator; toggle light/dark and confirm the whole
surface switches uniformly (defaulting to dark); view from the primary desktop width down to the
tablet lower bound and confirm the layout stays legible and usable.

**Acceptance Scenarios**:

1. **Given** the editor shell, **When** a user navigates with the keyboard only, **Then** every
   interactive placeholder control is reachable and shows a visible focus indicator.
2. **Given** the editor shell, **When** the theme is toggled, **Then** the entire editor surface
   updates to the active theme uniformly, with the editor defaulting to the dark surface set and no
   element left in the previous theme.
3. **Given** the editor shell, **When** it is viewed from the tablet lower bound up to a wide desktop
   window, **Then** the layout remains legible and usable (regions reflow/scroll sensibly rather than
   breaking).
4. **Given** the editor shell, **When** a user prefers reduced motion, **Then** any transitions in the
   shell respect that preference.

---

### Edge Cases

- What is shown given there is no audio (the only state this sprint)? → The surface shows
  **representative mock content** (a few static mock tracks, sample clip blocks, meters at rest) plus a
  **placeholder waveform** ("no audio loaded"); the mock content is purely visual. Any region with
  genuinely nothing to show uses a clear placeholder — never a blank, broken, or error-looking screen.
- What happens when a user clicks a transport control (play/stop/record) or a clip placeholder? →
  Nothing audio-related happens; controls are visibly non-functional placeholders (e.g., disabled or
  clearly inert), with no errors thrown.
- What happens when the editor feature flag (runtime, via `GET /features`) is off? → The editor is
  not the home and is entirely unreachable; **login falls back to the folder view** as the default,
  and no editor markup or placeholders appear in the shipping application.
- How does the user get from the editor (the home) to the rest of the app? → A **navigation control**
  in the editor chrome leads to the **folder view**; the app header + folder side navigation appear
  there, and the folder view's state is intact (moving between editor and folders loses nothing).
- What happens at the narrow (tablet) end of the supported range? → The dense editor layout remains
  legible and usable, reflowing or scrolling rather than overflowing or clipping.
- What happens in light theme (editor defaults to dark)? → The surface still renders correctly and
  legibly in light using the theme tokens; dark is the default, light is supported.
- What happens with long placeholder labels (e.g., a long mock track name) or Vietnamese text? → They
  render without corruption or layout breakage (truncate/wrap per the shared component rules).
- How does the shell behave for assistive technology? → Regions and interactive placeholders expose
  appropriate roles/labels so the structure is understandable, even though no audio behavior exists.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide a distinct **Editor app shell** (separate from the existing
  **Management app shell**, which is unchanged) that presents the complete audio-editor **layout** as a
  single static window, containing at least these named regions: an **editor app-shell header** (see
  FR-001a), a **toolbar / transport bar**, a **timeline ruler**, a **track-lane area** with one or more
  **track rows** (each with a track-header placeholder), a **waveform-canvas region**, **level
  meters**, and **clip-block** placeholders within the lanes.
- **FR-001a**: The **Editor app-shell header** MUST present, on the **right**, a **change-language**
  control, a **change-theme** control, and a **user/account icon** that opens an **account menu**;
  and on the **left**, a **desktop-app-style menu bar** whose menus **open to reveal representative
  editor actions** (e.g., a File menu containing **Import file…** and similar) shown as
  **non-functional placeholders** this sprint. The **account menu** MUST contain at least **Sign out**
  and **Folder management** (which navigates to the **Management app shell** / folder view), and is the
  control that navigates to Management (no separate navigate control needed). The right-side controls
  reuse the Management shell's shared components; this header is distinct from the toolbar/transport bar.
- **FR-002**: The editor surface MUST render with **representative mock content and no audio** — a few
  **static mock tracks** (each with a track-header placeholder and sample **clip blocks**), **level
  meters at rest**, and a **placeholder waveform** ("no audio loaded") — so the *populated* editor
  layout is previewable. The mock content is purely visual: **no decode, no playback, no recording, no
  edit-decision-list (EDL)**. Regions with nothing to show MUST present a clear placeholder rather than
  a blank or error-looking state.
- **FR-003**: When the editor flag is enabled, the editor MUST be the **default post-login view (the
  application home)** — the user lands directly in it after sign-in — rendered **full-screen /
  immersive**: it takes over the viewport with its own toolbar/transport, the app header and folder
  side navigation are **not shown**, and it MUST provide a **navigation control** that leads out to the
  **folder view** and the rest of the app (the folder view's state is preserved; reaching the editor is
  not a per-file action). The editor MUST be **gated by a runtime feature flag** read via the existing
  feature-flag endpoint (`GET /features`, like the Catalog flag); when the flag is **off**, the editor
  is unreachable and **login falls back to the folder view** as the default, with no editor
  placeholders leaking into the working UI.
- **FR-004**: The editor surface MUST be composed **only** from the Sprint 2 **shared component
  library and design tokens**, including the **editor-ready tokens** (dark surface/elevation scale,
  functional track/clip/state palette, waveform/meter colors) — with **no bespoke one-off styled
  elements**; a missing building block MUST be added to the shared library rather than styled ad hoc.
- **FR-005**: Interactive placeholders on the editor surface (transport controls, track headers, clip
  blocks, and the **left-side menu-bar action items** such as Import file…) MUST be **visibly
  non-functional** and MUST NOT trigger any audio, recording, editing, import, or error behavior when
  activated — except the **change-language** and **change-theme** controls and the **account menu**
  (whose **Sign out** and **Folder management** items ARE functional: sign out, and navigate to the
  Management app shell), which reuse the management shell's behavior.
- **FR-006**: The editor surface MUST follow the **editor-surface visual philosophy** (front-end
  constitution §XV.a): flat, calm, **dark-by-default**, a dense-but-scannable functional canvas with
  visible affordances; it MUST still render correctly and legibly in the **light** theme via the theme
  tokens.
- **FR-007**: The editor surface MUST switch **uniformly** between light and dark themes with no
  element left in the previous theme, defaulting to the dark editor surface set.
- **FR-008**: Every interactive element of the editor shell MUST be **accessible**: keyboard-operable
  with a visible focus indicator and roles/labels exposed to assistive technology, never overridden by
  the dense/flat editor style; transitions MUST respect a reduced-motion preference.
- **FR-009**: The editor shell MUST be **responsive, desktop-first** — legible and usable at the
  Sprint 2 viewport range (primary target ≥1024px, usable down to ~768px tablet) — with the dense
  layout reflowing or scrolling rather than breaking at the narrow end.
- **FR-010**: Textual placeholders MUST handle **Unicode/UTF-8** (including Vietnamese diacritics) and
  longer-than-typical labels without corruption, clipping, or layout breakage.
- **FR-011**: This sprint MUST NOT introduce any **new back-end, audio, or data** dependencies — no
  new API, no file import/decode, no persistence, no EDL — and MUST NOT depend on Sprint 4 (import).
  The only back-end touch permitted is **registering the editor flag in the existing feature-flag
  configuration** (consumed via the existing `GET /features` endpoint); no new back-end logic is
  added. Real waveforms/behavior are added by later sprints (S4 decode, S18+ engine).
- **FR-012**: The editor shell's layout regions MUST be structured so later editor sprints can
  **populate them in place** (e.g., a real waveform replacing the placeholder, real tracks filling the
  lane area) without re-architecting the layout.
- **FR-013**: Sprint 3A MUST ship with at least one **automated test** and one documented **manual
  test scenario** (per constitution Principle I), written **test-first** (Principle VIII), covering
  that all named regions render from shared components/tokens, the flag hides the surface when off,
  and the surface is theme-uniform and keyboard-accessible.

### Key Entities *(include if feature involves data)*

- **Management App Shell**: The existing app shell (S2/S3) — header with app title + language/theme/
  sign-out, and the side navigation hosting folders/search/etc. Unchanged this sprint; the editor's
  navigation control returns here (folder view).
- **Editor App Shell**: The **new** app shell built this sprint — the **default post-login home** (when
  the flag is on), a **full-screen / immersive** surface that takes over the viewport (the Management
  shell's header + side nav are not shown). Its **header** has a left-side **menu bar** (desktop-style
  action menus) and, on the right, **language** + **theme** controls and a **user/account icon menu**
  (Sign out, Folder management → Management shell). Composes the editor regions with representative
  mock content; no audio, no data.
- **Editor Menu Bar**: The desktop-app-style menu bar on the left of the Editor app-shell header; its
  menus open to reveal representative editor actions (e.g., **Import file…**) as non-functional
  placeholders this sprint.
- **Account Menu**: The menu opened by the right-side **user/account icon** in the editor header —
  contains at least **Sign out** and **Folder management** (navigates to the Management app shell),
  with room for further account/navigation actions later. These items are functional this sprint.
- **Editor Region**: A named structural area of the editor shell — editor header (menu bar + shared
  controls), toolbar/transport bar, timeline ruler, track-lane area, track header, waveform-canvas
  region, level meter, clip block — each rendered from shared components and editor tokens, designed to
  be populated by a later sprint.
- **Mock Content / Placeholder State**: The purely-visual representative content shown this sprint —
  a few static mock tracks, sample clip blocks, meters at rest — plus placeholder states (e.g., the
  "no audio loaded" waveform) for regions with nothing real to show. Intentional and clear, never
  blank/broken; carries no audio or data.
- **Editor Feature Flag**: A **runtime** flag (read via the existing `GET /features` endpoint, like
  the Catalog flag). When on, the editor is the default post-login home; when off, login falls back to
  the folder view and the editor is unreachable — keeping the unfinished editor out of the shipping
  application until later sprints complete it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the editor flag enabled, **signing in lands the user directly in the editor (the
  default home)** rendered **full-screen/immersive** (app header + folder side nav not shown) with
  **100% of the named regions** (toolbar/transport, timeline ruler, track lanes with a few **mock
  tracks/headers** and **sample clip blocks**, waveform placeholder, **meters at rest**) laid out
  coherently — verified present in 100% of tested cases.
- **SC-002**: The editor surface is composed of **100% shared components and design tokens** with
  **zero** one-off styled elements (verified by inspection/review).
- **SC-003**: The editor surface contains **no audio, back-end, or data behavior** — interacting with
  any placeholder produces no playback/record/edit/persistence and no errors — in 100% of tested
  interactions.
- **SC-004**: With the editor flag **disabled** (runtime, via `GET /features`), the editor is **not
  the home and not reachable**, login lands on the folder view, and **zero** editor placeholders
  appear anywhere in the shipping application.
- **SC-005**: Toggling the theme updates the **entire editor surface uniformly** (zero elements retain
  the previous theme), defaulting to the dark editor surface set — verified across the full surface.
- **SC-006**: **100% of interactive placeholders** are keyboard-operable with a visible focus
  indicator and pass an automated accessibility (axe-style) check in both themes.
- **SC-007**: The editor surface remains legible and usable across the supported desktop range (≥1024px
  primary, down to ~768px tablet) — verified at both bounds.
- **SC-008**: The editor surface uses the Sprint 2 **editor-ready tokens** for its surfaces,
  track/clip palette, and waveform/meter colors (no new ad-hoc color values) — presence verified.
- **SC-009**: With the flag enabled, login lands on the editor as the **full-screen home** (the
  Management shell's header + side navigation not shown); the editor's navigation control reaches the
  folder view with its state intact; and with the flag disabled, login lands on the folder view — all
  verified in 100% of tested enter/exit/fallback cases.
- **SC-010**: The **Editor app-shell header** presents the left-side **menu bar** (whose menus open to
  show representative actions like **Import file…** as non-functional placeholders) and, on the right,
  **language** + **theme** controls and a **user/account icon** whose menu contains functional **Sign
  out** and **Folder management** (navigates to the Management app shell) — all present and behaving as
  specified in 100% of tested cases.

## Assumptions

- **Sprint identity**: This is the master roadmap (`plan.md`) sprint **3A — "Editor layout shell (Web,
  front-end only)"**, inserted after the folder tree (S3) to build the editor *layout* early; the
  editor *engine* remains R2 (S18+), now filling this existing shell. Each sprint ≈ 1 week.
- **Front-end only**: No back-end, API, audio decode/playback, recording, persistence, or EDL is in
  scope. The shell is a static skeleton in an empty/mock state. Real waveforms come after **Sprint 4**
  (import/decode); playback/seek/zoom and the EDL model come from **Sprint 18+**. The shell does
  **not** depend on Sprint 4.
- **Reuses Sprint 2, does not rebuild it**: The shared component library, design tokens, **editor-
  ready tokens** (§XV.a), dark/light theming, accessibility baseline, and locale mechanism come from
  Sprint 2 and are reused. A missing building block is added to the shared library, not styled ad hoc.
- **Two app shells (clarified 2026-06-19)**: The existing **Management app shell** (S2/S3 — title +
  header controls and the folders/search side nav) is **unchanged**. This sprint adds a new **Editor
  app shell** with its own header: a left-side **desktop-style menu bar** (action menus such as Import
  file… shown as non-functional placeholders) and, on the right, **language** + **theme** controls and
  a **user/account icon**. The account icon opens a menu with **Sign out** and **Folder management**
  (navigates to the Management app shell), plus room for more actions later. Functional this sprint:
  language, theme, and the account-menu items; the left-side menu-bar actions are placeholders.
- **Scope boundaries**: A **single static editor window** only. **Dockable/float/tab panels are
  Sprint 13**; **multiple editor windows are Sprint 37**; the **engine** (waveform render, transport,
  zoom, tracks, cut/paste, record, effects, Clipbin) is **S18–S39**. None are in scope here.
- **Editor is the default home + runtime-flagged (clarified 2026-06-19)**: The editor ships behind a
  **runtime** feature flag read via the existing `GET /features` endpoint (like the Catalog flag),
  toggleable without a rebuild; the only back-end touch is registering the flag in the existing
  feature-flag config (no new back-end logic). When the flag is **on**, the editor is the **default
  post-login view (the application home)** — the user lands directly in a **full-screen / immersive**
  editor (app header + folder side nav not shown), and a **navigation control** in the editor chrome
  leads out to the **folder view** (its state preserved). When the flag is **off**, login **falls back
  to the folder view** as the default and the editor is unreachable. **Accepted trade-off**: until the
  engine lands (S18+), the home is a mock/empty editor (this is why it stays behind the flag).
- **Representative mock content (clarified 2026-06-19)**: To best validate the layout, the shell shows
  a few **static mock tracks** with sample clip blocks, track headers, and meters at rest, plus a
  placeholder waveform — all purely visual, no audio. (An all-empty skeleton was considered and
  rejected as showing too little of the populated editor.)
- **Editor-surface philosophy**: Per front-end constitution §XV.a the editor is a dense, precise,
  **dark-by-default** functional canvas (not a whitespace-led chrome layout); accessibility still wins
  over density/flatness.
- **Verification scope**: Done includes an automated region-presence/flag/theme/keyboard check and an
  automated accessibility (axe-style) check in both themes; pixel/visual-regression snapshots remain
  deferred (consistent with Sprint 2).
- **Dependencies**: Depends on **Sprint 2** (component library, tokens incl. editor-ready tokens,
  theming, locale, a11y baseline) and **Sprint 3** (the app shell/navigation the editor surface is
  reached from), and on the Sprint 0 skeleton (feature-flag mechanism, CI gate). It does **not**
  depend on Sprint 1 or Sprint 4.
</content>
