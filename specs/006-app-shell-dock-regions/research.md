# Phase 0 Research: App Shell & Dock Regions (Sprint 2)

All "NEEDS CLARIFICATION" from Technical Context are resolved here. This sprint introduces **no new
technology** — every decision reuses the existing `apps/web` stack and the S1 design system. The one
genuinely open question from the spec (shell-render performance target) is resolved under *Decision
7*.

## Decision 1 — A single workspace shell, not parallel surfaces

- **Decision**: Build one `WorkspaceShell` that is the only post–sign-in surface. The editor and the
  folder view become **panels inside it**, not separate routes/shells.
- **Rationale**: The clarified spec (FR-012) and the v2 "layout-first" roadmap require the app to
  *look and arrange like the mockup from the start*, with every feature as a docked panel. The prior
  `005` two-shell model (immersive Editor home vs. Management folder view, selected by flag/route)
  contradicts a single customizable shell.
- **Alternatives considered**:
  - *Keep the two-shell model and add a third "shell" view* — rejected: multiplies surfaces, the
    opposite of the consolidation the spec asks for.
  - *Gate the new shell behind its own flag* — rejected: the shell IS the product now; gating it would
    keep a dead parallel surface and defeat "single surface." (Panel **content** is flag-gated instead.)

## Decision 2 — Static panel registry as the single source of the region map

- **Decision**: A typed, **static** `panelRegistry.ts` lists every panel: `id`, `titleKey`,
  `region` (`left|center|right|bottom`), optional `flag`, and optional `group` (for the right-side tab
  strip). `DockRegion` renders the panels assigned to it; `WorkspaceShell` has **no per-panel layout
  code** (satisfies SC-007).
- **Rationale**: One source for "what panel lives where" makes the mockup arrangement declarative and
  lets later sprints fill a panel without touching the shell. Static config (not a store) because the
  layout is fixed this sprint (FR-009) — no resize/move/persist yet.
- **Alternatives considered**:
  - *Hard-code panels into each region's JSX* — rejected: scatters the region map, violates SC-007,
    and makes S3–S7 (resize/dock/float/workspace) harder to layer on.
  - *A Zustand layout store now* — rejected as premature: no mutation/persistence in scope (FR-009);
    introducing it now would be unused state. It arrives with S3/S7.

## Decision 3 — Panels render a shared `PanelPlaceholder`; the Editor panel is special

- **Decision**: Every registered panel renders a shared `PanelPlaceholder` (title + neutral "not yet
  available" body, no working controls). The **Editor** panel (`EditorPanel.tsx`) renders the
  placeholder by default and, when `useFeatureFlag('Editor')` is **on**, renders the existing `005`
  mock content (`EditorTimeline`, `MeterBridge`, `WaveformPlaceholder`, `TransportBar`, mock data) —
  strictly visual.
- **Rationale**: FR-005 keeps placeholders uniform; FR-015 reuses already-built mock content so the
  populated editor is previewable without re-implementation, while default-off keeps the shell uniform.
- **Alternatives considered**:
  - *Editor always shows mock content* — rejected: inconsistent with FR-005 and leaks unfinished
    editor visuals into the default view.
  - *Rebuild editor mock content for the shell* — rejected: wasteful; the `005` blocks already exist
    and are reused in place.

## Decision 4 — Retire `/folders`; keep folder components; add a redirect

- **Decision**: Remove the `/folders` route and the `EditorHome` flag-routing; the `ProtectedLayout`
  index route becomes `WorkspaceShell`. Add a `/folders → /` redirect for old bookmarks. **Retain**
  the folder-tree components (unrouted) for reuse when the Folder panel is filled later.
- **Rationale**: FR-012/FR-013 — single surface; the folder view becomes the left Folder placeholder.
  The regression of folder CRUD is explicit and accepted; retaining components avoids re-implementation
  and a redirect avoids broken links.
- **Alternatives considered**:
  - *Delete folder components* — rejected: they are reused next folder sprint; deletion is churn.
  - *Leave `/folders` reachable* — rejected by the spec (no parallel surfaces).

## Decision 5 — Reuse the data router; the shell is a layout/index route

- **Decision**: Keep React Router data router (§XVI). The shell is the index route under
  `ProtectedLayout` (auth guard unchanged); `RootLayout` keeps `Suspense`, `ScrollRestoration`, and the
  error boundary; the 404 catch-all stays. Sign-out moves into the app-bar **account menu** (reuse the
  existing `AccountMenu`).
- **Rationale**: §XVI mandates a centralized data router with layout routes for shared chrome; the
  shell is exactly that chrome. No navigational state is duplicated into stores (the shell is static).
- **Alternatives considered**:
  - *A Zustand nav store to switch surfaces* (the interim `005` approach) — rejected: already retired
    per §XVI; there is only one surface now, so there is nothing to switch.

## Decision 6 — Reuse S1 tokens and shadcn primitives; zero new styling/deps

- **Decision**: Chrome (app bar, toolbar, status bar, placeholders, regions) uses **base semantic
  tokens**; the Editor panel (flag on) uses the **editor-ready tokens** already defined in `index.css`.
  Compose shadcn `menubar` (top menu labels), `dropdown-menu` (account menu), `button`, `tabs` (right
  tab strip), `tooltip`, plus the existing `InertControl` for inert toolbar/header controls. No new
  dependency, no new token.
- **Rationale**: FR-007 + §VIII/§XV — build from the shared system, semantic tokens only, no one-off
  styling; the S1 token set was designed to be reused here.
- **Alternatives considered**:
  - *New shell-specific CSS/tokens* — rejected: violates FR-007 and the token-first rule.
  - *A docking/layout npm library* — rejected: this sprint is static (FR-009); a framework is premature.

## Decision 7 — Performance target for the static shell (resolves the deferred spec item)

- **Decision**: No latency budget applies (Principle V) — the shell is a static render with no audio,
  decode, or real-time path. Acceptance is **functional/perceptual**: the shell route chunk lazy-loads
  behind the existing `Suspense` fallback and mounts to interactive on the primary desktop target
  (≥1024px) without perceptible jank; animations respect `prefers-reduced-motion`. No numeric p95 gate.
- **Rationale**: The clarify sessions correctly deferred this to planning; like `005`, a placeholder
  shell has no data path to bound. Inventing a latency SLA here would be untestable theater.
- **Alternatives considered**:
  - *Set a numeric render p95* — rejected: no meaningful data path; would be arbitrary.

## Decision 8 — Responsive behavior: ≥1024px fits, below scrolls

- **Decision**: At **≥1024px** all four regions + both header tiers are visible without scrolling;
  **below 1024px the shell scrolls** (min-width container) rather than reflowing or re-docking.
- **Rationale**: FR-011/SC-008. Responsive docking is explicitly out of scope (S3+); a min-width +
  scroll is the simplest coherent behavior and matches the broadcast-workstation target.
- **Alternatives considered**:
  - *Reflow/stack regions below 1024px* — rejected: that is responsive docking (out of scope) and
    would diverge from the mockup arrangement.

## Decision 9 — Accessibility & i18n approach

- **Decision**: Semantic landmarks — `<header>` (app bar + toolbar), `<main>` with labeled regions
  (`aria-label` per region/panel), `<footer>` status bar; all interactive header/toolbar controls
  keyboard-reachable with visible focus; inert placeholders use the existing `InertControl` (focusable,
  announced, no-op). All strings via react-i18next under a new `shell.*` namespace (en + vi), including
  the sample document title and the "not yet available" text. Axe audit runs in **both** themes.
- **Rationale**: §VI/§VII are NON-NEGOTIABLE; the mockup’s Vietnamese labels must render intact.
- **Alternatives considered**:
  - *Generic `<div>` regions* — rejected: fails landmark/keyboard requirements (FR-010/SC-006).

## Summary of resolved unknowns

| Unknown (Technical Context) | Resolution |
|---|---|
| Shell render performance target | No latency gate; functional/perceptual acceptance (Decision 7) |
| Region map source of truth | Static typed `panelRegistry.ts` (Decision 2) |
| Editor panel content in S2 | Placeholder default; `005` mock behind `Editor` flag (Decision 3) |
| Folder CRUD / `/folders` | Retired with redirect; components retained (Decision 4) |
| New deps / tokens / styling | None — reuse stack + S1 tokens (Decision 6) |
| Below-1024px behavior | Scroll, no reflow/redock (Decision 8) |
