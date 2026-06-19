# Phase 0 Research: Editor Layout Shell (Sprint 3A)

All Technical Context unknowns are resolved below. Each decision records what was chosen, why, and
the alternatives rejected. There are **no open NEEDS CLARIFICATION** items — the spec's clarification
session (2026-06-19) already settled mock content, entry point, flag mechanism, immersive chrome,
default home, and the two-shell model.

## 1. Layout-first shell (build the editor layout before the engine)

- **Decision**: Build the complete editor **layout** now as a static, front-end-only skeleton in a
  mock/empty state — no audio, no engine, no back-end — so the surface and interaction model are
  validated early and later editor sprints (S18+) fill real components into an existing layout.
- **Rationale**: The roadmap inserts Sprint 3A explicitly for this (layout-first). It de-risks the
  editor by surfacing structure/interaction questions months before the costly engine work, and gives
  every later editor sprint a place to drop its component (FR-012).
- **Alternatives rejected**: Building layout + engine together at S18 (the thing 3A exists to avoid —
  invents layout and engine at once, no early validation). An all-empty skeleton (rejected in the spec
  clarification: shows too little of the *populated* editor; representative mock content was chosen).

## 2. Runtime feature flag via existing `GET /features` (not a build-time flag)

- **Decision**: Gate the editor with a **runtime** `Editor` flag registered in the existing
  `FeatureManagement` config (`appsettings.json`), surfaced through the already-built
  `GET /api/features` endpoint — exactly like the `Catalog` flag. The front-end reads it with a new
  `useFeatureFlag('Editor')` TanStack Query hook over the existing `getFeatures()` client.
- **Rationale**: The spec mandates a runtime flag toggleable without a rebuild (like Catalog). The
  endpoint, the `getFeatures()` client, and the `FeatureFlag` type already exist — reuse them; the
  only back-end touch is one config value (FR-011), and the `GET /features` response shape is unchanged
  (it just enumerates one more flag → no `docs/api/` change, Principle VI).
- **Alternatives rejected**: The existing **build-time** Vite flag pattern (`isShowcaseEnabled`,
  `import.meta.env`) — rejected because the spec requires a *runtime* toggle without a rebuild. A
  **new** back-end endpoint or feature-flag service — rejected: explicitly out of scope (FR-011), the
  existing endpoint suffices.
- **Default state**: `"Editor": false` in committed config — the unfinished editor stays out of the
  shipping UI (Principle III, SC-004); demos/staging flip it on to validate the home.

## 3. Default-home selection + navigation between the two shells

- **Decision**: A tiny **Zustand navigation store** (`navStore`, `'editor' | 'management'`) holds the
  active shell; the app root chooses the initial shell from the flag — **editor when on**, **management
  (folder view) when off** — and the account menu's **Folder management** switches to management;
  there is no path back into the editor from management this sprint beyond reload (the editor remains
  the flag-on home). No URL router is added.
- **Rationale**: Switching between the immersive editor and the folder view is in-app view state with
  no deep-linking requirement this sprint. Zustand already powers `themeStore`, so this adds **no new
  dependency** and mirrors an established pattern. Server state (the flag) stays in TanStack Query;
  view state stays in the store (front-end §III).
- **Alternatives rejected**: **react-router** — a new dependency and routing architecture for a single
  binary view switch with no URL/deep-link need in scope (introduce later when real multi-route
  navigation exists). Conditional rendering inline in `App.tsx` only — rejected as less testable and
  harder to extend than a small named store + `AppRoot`.

## 4. Editor surface composed from shared components + new shared building blocks

- **Decision**: Compose existing shadcn primitives (`button`, `dropdown-menu`, `tooltip`, `dialog`)
  for chrome, and **add new reusable, token-driven building blocks to the shared library**
  (`components/editor/`: `TrackLane`, `TrackHeader`, `ClipBlock`, `TimelineRuler`, `WaveformCanvas`,
  `LevelMeter`) plus a `menubar` primitive (`components/ui/menubar.tsx`) for the desktop menu bar.
- **Rationale**: FR-004 + §XV.a require the editor to be built from shared components/tokens with
  **zero one-off styling**; missing blocks are **added to the shared library**, not styled ad hoc. No
  shadcn/Radix primitive covers tracks, clips, rulers, meters, or a desktop menu bar, so these are
  owned components (reason recorded per front-end §I) that later sprints populate in place (FR-012).
- **Alternatives rejected**: One-off styled `div`s on the editor surface (violate FR-004/SC-002 and
  §XV.a; would need re-extraction at S18). A third-party DAW/timeline/waveform library (bundle,
  maintenance, and license risk; over-featured for a static skeleton — real waveform rendering is a
  later sprint's concern).
- **Menu bar primitive**: build a small `menubar` from the in-repo `radix-ui` package (already a
  dependency) / `dropdown-menu` composition, vendored under `components/ui/` to match the shadcn
  pattern; menus open to reveal placeholder actions (File ▸ *Import file…*).

## 5. Representative mock content (a few static tracks, clips, meters, placeholder waveform)

- **Decision**: Render a small set of **static mock tracks** (e.g. 3–4), each with a track-header
  placeholder (name + arm/solo/mute/record state chips) and sample **clip blocks**, **level meters at
  rest**, and a single **waveform placeholder** in a clear "no audio loaded" state. All values come
  from a typed `mockEditorContent.ts` — purely visual, no audio/data.
- **Rationale**: The spec clarification chose representative mock content over an empty skeleton so the
  *populated* editor layout is previewable and the track/clip/meter palette is exercised (FR-002).
  Centralizing the mock data keeps components real-shaped (they accept the same view models real data
  will provide later, FR-012) and easy to swap for live data at S18+.
- **Alternatives rejected**: An all-empty skeleton (rejected in clarification). Random/animated mock
  values (rejected — non-deterministic, harder to test; meters are *at rest*, transport is *inert*).

## 6. Immersive full-screen chrome + two app shells

- **Decision**: The Editor app shell is **full-screen/immersive** — it takes over the viewport with
  its **own** header (left: menu bar; right: language + theme + account icon) and its **own**
  toolbar/transport bar; the Management shell's header and folder side nav are **not rendered** while
  editing. The existing Management app shell is **unchanged**; sign-out moves into the account menu
  (a user/account icon) which also hosts **Folder management** (→ Management shell).
- **Rationale**: This is the final clarified model (immersive default home + account-menu navigation,
  superseding the earlier side-nav-item answers). Two distinct shells keep the editor's dense dark
  canvas separate from the calm management chrome (§XV vs §XV.a) without disturbing shipped flows.
- **Alternatives rejected**: Rendering the editor inside the Management content area (rejected by the
  immersive clarification). A per-file "open in editor" action (rejected — editor is the home, not a
  per-file action). Keeping a standalone sign-out button (superseded by the account-menu clarification).

## 7. Accessibility, theming, responsiveness for a dense dark surface

- **Decision**: Every region exposes appropriate **ARIA roles/labels** (landmarks for header/toolbar/
  timeline/meters; the menu bar and account menu use the dropdown/menubar a11y patterns); all
  interactive placeholders are **keyboard-reachable with visible focus**; the surface **defaults to
  dark** but switches **uniformly** to light via the existing theme tokens; transitions honor
  `prefers-reduced-motion`; layout stays legible from ~768px to wide desktop. Verified by **vitest-axe
  in both themes** and the existing theme applier.
- **Rationale**: FR-006–FR-009/SC-005–SC-007 and §VI/§XV.a (accessibility wins over density). Reusing
  the Sprint 2 theme mechanism (`data-theme` attribute, semantic tokens, `useApplyTheme`) guarantees
  uniform switching with zero stale-theme elements (the existing token test already guards token sets).
- **Alternatives rejected**: A dark-only editor with no light support (rejected — FR-006 requires
  legible light rendering via tokens). Hiding affordances for minimalism (rejected by §XV.a — editor
  affordances must stay visible). Custom focus styling per region (rejected — reuse the shared
  `outline-ring` focus token).

## 8. Testing strategy (test-first, front-end)

- **Decision**: Test-first across three layers — **RTL + MSW** unit/integration (region presence from
  shared components/tokens; `useFeatureFlag` on/off behavior; inert placeholders fire no audio/error;
  theme uniformity; keyboard reachability; account-menu → folder-view), **vitest-axe** in both themes,
  and a **Playwright** E2E (flag on → editor home with all regions; account menu → folder view; flag
  off → folder view, zero editor markup; transport inert).
- **Rationale**: Principle VIII (red → green → refactor) and front-end §IX. MSW at the `GET /features`
  boundary lets a single component drive both flag states deterministically; axe in both themes
  enforces SC-006; Playwright proves the SC-001/SC-004/SC-009 landing/fallback/navigation outcomes.
- **Alternatives rejected**: Visual-regression/pixel snapshots (deferred, consistent with Sprint 2 —
  the spec's verification scope defers them). Testing flag logic against a real back-end (unnecessary;
  MSW mocks the existing endpoint deterministically).

## 9. Waveform rendering library — DEFERRED (decision belongs to S4/S18+, not 3A)

- **Decision**: **Do not choose or add a waveform-rendering library this sprint.** Sprint 3A's
  waveform region is a **static "no audio loaded" placeholder** (FR-002/FR-011 — no decode/playback),
  so no audio-rendering dependency is introduced. The `WaveformCanvas`/`WaveformPlaceholder` blocks are
  token-styled placeholders that a later sprint fills in place (FR-012). The library choice is recorded
  here as **deferred** so it is not lost.
- **Rationale**: Picking a renderer now would add an unused dependency, and the right choice depends on
  decode/peak-data and EDL/zoom requirements that land later (real waveforms after **S4 decode**; the
  editor engine — playback/seek/zoom/tracks — at **S18+**). The project currently has **no** waveform
  library (verified against `apps/web/package.json`).
- **Options to weigh when the decision is live (S4/S18+)**:
  - **peaks.js** (BBC) — built for **long broadcast files** with **precomputed peak data**, overview +
    zoomable views, segment/point overlays. Best fit for a **non-destructive multitrack EDL editor**
    (§IV) over long media; heavier integration.
  - **wavesurfer.js** — batteries-included player (transport, zoom, regions, seek). Fast to adopt but
    opinionated DOM and more than a pure renderer; less tailored to precomputed-peak long-file flows.
  - **Own `<canvas>` + Web Audio** (decoded peaks / `AnalyserNode`) — most control, aligns with §XV.a
    "build from owned components/tokens", no bundle/license risk; most implementation effort.
  - **react-audio-visualize** — lightweight canvas **bar** visualizer: `<AudioVisualizer>` (static
    from a `Blob`) and `<LiveAudioVisualizer>` (real-time from a `MediaRecorder`). No zoom/seek/regions
    or precomputed-peaks/long-file story — **weakest fit for the EDL timeline**, but its
    `LiveAudioVisualizer` is a plausible candidate for the **record**-time visual/meter later.
- **Leaning (non-binding)**: **peaks.js or an own-canvas renderer** for the main timeline waveform
  (EDL + long-file + zoom alignment); revisit at the spike that precedes S4/S18.
- **Alternatives rejected (for 3A)**: Adding any of the above now — rejected as an unused dependency
  outside this sprint's front-end-only, no-audio scope.
