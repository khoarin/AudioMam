# Implementation Plan: App Shell & Dock Regions (Sprint 2)

**Branch**: `006-app-shell-dock-regions` | **Date**: 2026-06-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-app-shell-dock-regions/spec.md`

## Summary

Sprint 2 (re-prioritized roadmap `plan.md` v2, "Layout-first") stands up the **single primary
post–sign-in workspace shell** from the mockup (`docs/mockup/edit-page.html`): a **two-tier header**
(app bar + toolbar row), a **main area with four named dock regions** (left / center / right /
bottom), and a **bottom status bar**. Every product panel — Folder tree, Search, Clipbin (left),
Editor/multitrack (center), Effects rack / Info(AM form) / Segment (right tab strip), Mixer (bottom) —
is registered and rendered as a **labeled empty placeholder** in its default region, so the app
*looks and arranges* like the final product from day one and later sprints just "fill a panel."

**Decisive scope facts (from the clarified spec):**
- **Static arrangement only.** No resize/show-hide (S3), tabs/drag-dock (S4), float (S5),
  toolbar/menu customization (S6), or Workspace save/restore (S7) — those are later sprints (FR-009).
- **One surface.** The shell becomes the **only** authenticated surface. It absorbs the standalone
  editor route (`005-editor-layout-shell`) as the **center Editor panel**, and the separate
  `/folders` management route (`004-folder-tree-web`) is **retired** in favor of the left Folder
  placeholder — a **knowing, spec-sanctioned temporary regression** of folder-tree CRUD until the
  Folder panel is filled later (FR-012/FR-013). The folder components stay in-repo (unrouted) for
  reuse; they are not deleted.
- **Editor panel = mock behind the flag.** The center Editor panel is a plain placeholder by default;
  when the existing runtime `Editor` flag is **on**, it renders the **already-built** static mock
  content from `005` (mock tracks/clips/meters/placeholder waveform) — visual-only (FR-015).
- **File browser** is not a separate placeholder; it folds into the left navigation later (FR-014).
- **Document title** shows a static sample title per the mockup (FR-016).
- **≥1024px** the four regions + both header tiers fit without scrolling; **below 1024px the shell
  scrolls** (no responsive docking) (FR-011/SC-008).

**Technical approach — extend the existing stack, add nothing new.** This is **front-end only**;
there is **no back-end, API, audio, or data change** (the `Editor` flag already exists in
`appsettings.json` and `GET /api/features`). Work lives in `apps/web` (React 19 + TS strict +
Tailwind v4 + shadcn/ui + TanStack Query + react-i18next + Zustand, per `constitution-frontend.md`):

- A new **`features/shell`** module composing the workspace shell (`WorkspaceShell`, `AppBar`,
  `Toolbar`, `DockRegion`, `StatusBar`) plus a **static panel registry** (typed config: id, title
  key, default region, optional flag) and a shared **`PanelPlaceholder`** building block.
- The **center Editor panel** reuses the existing `005` editor blocks (`EditorTimeline`,
  `MeterBridge`, `WaveformPlaceholder`, `TransportBar`, mock content) gated by the existing
  `useFeatureFlag('Editor')` hook (server state in TanStack Query) — no new flag infra.
- **Router refactor** (constitution §XVI, data router): the `ProtectedLayout` **index route** becomes
  the `WorkspaceShell` (the only home); `EditorHome` (flag-routing) is removed, the `/folders` route
  is **retired** (a redirect `/folders → /` keeps old bookmarks graceful), and `ManagementApp`/
  `EditorApp` full-surface roots are superseded. Sign-out moves into the app-bar **account menu**
  (reusing the existing `AccountMenu` pattern).
- **No new state**: the only server state remains the features query; theme stays in the existing
  `themeStore`. The panel registry is static config (not a store). **No persistence** (FR-009).
- **i18n**: a new `shell.*` namespace (menu labels, panel/region titles, status-bar slots, the
  "not yet available" placeholder text, workspace-selector label, sample document title), en + vi.
- **Tokens**: reuse existing S1 semantic + editor-ready tokens (`index.css @theme`); **no new
  tokens**, **no one-off styling** (FR-007).

Verification is **test-first** (Principle VIII): Vitest + RTL + MSW for shell structure (two header
tiers, four regions, status bar), the full placeholder set in correct regions, inert placeholders,
the Editor-panel flag (off → placeholder; on → mock content, zero leakage when off), theme
uniformity, keyboard reachability, Vietnamese labels, and the static document title; a **vitest-axe**
audit in **both themes**; and **Playwright** E2E for the post–sign-in landing on the shell, region
presence, `/folders` redirect, and the ≥/<1024px viewport behavior. Existing routing/editor/folder
tests are updated to the new single-surface model (see Complexity Tracking). See
[research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), and
[quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end
code** this sprint (the `Editor` flag already exists in `appsettings.json`/`GET /api/features`).

**Primary Dependencies** (all existing — **no new dependencies**): React 19, Vite, **Tailwind CSS
v4** (CSS-first `@theme`; S1 semantic + editor-ready tokens already in `apps/web/src/index.css`),
**shadcn/ui** vendored under `@/components/ui` (`button`, `dropdown-menu`, `tooltip`, `dialog`,
`tabs`, `sidebar`, `menubar`, `card`, `list`, `input`, `label`, `sonner`), **lucide-react** icons,
**TanStack Query** (the `Editor` flag via `GET /features`), **Zustand** (existing `themeStore` only),
**react-i18next** (en/vi), `class-variance-authority`/`clsx`/`tailwind-merge`, **MSW** +
**Vitest/RTL** + **vitest-axe** (jsdom), **Playwright** + **@axe-core/playwright** for E2E. Reuses
existing `005` editor building blocks (`components/editor/*`, `features/editor/*`) for the Editor
panel.

**Storage**: **None.** No persistence and no new browser storage. The only persisted UI preference
remains the theme (existing `themeStore`); **layout is not persisted** this sprint (FR-009). No
database, no migration.

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme a11y audit; **Playwright** + **@axe-core/playwright** for E2E. Test-first (red → green →
refactor): every structure/region/placeholder/flag/theme/keyboard/i18n test is written and seen
failing before its component exists.

**Target Platform**: Modern evergreen desktop browsers (the Web editing client). **Desktop-first —
primary ≥1024px**; below 1024px the shell **scrolls** rather than reflowing/re-docking (FR-011).

**Project Type**: **Web application — front-end only.** Touches only `apps/web`. **No** `src/`
(back-end) code, **no** `docs/api/` change, **no** `tests/` (back-end), **no** `infrastructure/`.

**Performance Goals**: The shell is a **static render** — no audio, no decode, no real-time path — so
Principle V latency budgets do not apply (resolves the spec's deferred perf item). Target: the shell
mounts and is interactive on the primary desktop target without perceptible jank; route chunk lazy-
loads behind the existing `Suspense` fallback; transitions respect `prefers-reduced-motion`.

**Constraints**: **100% shared components + design tokens, zero one-off styling** (FR-007). **Static
layout** — no resize/dock/tab/float/customization/persistence (FR-009). **Single surface** — shell is
the only post–sign-in landing; `/folders` retired with a graceful redirect (FR-012); folder CRUD
**knowingly regressed** (FR-013, recorded). **Editor panel** mock content **only** when the `Editor`
flag is on, zero leakage when off (FR-015). **Uniform light/dark**, no stale-theme elements (FR-007).
**Keyboard-operable with visible focus + landmark roles**, reduced-motion honored (FR-010). **Vietnamese/
UTF-8 + long labels** render intact (FR-010). **≥1024px no scroll; <1024px scroll** (FR-011/SC-008).
Regions/panels structured for **in-place population** by later sprints (SC-007).

**Scale/Scope**: One static shell: a two-tier header (app bar + toolbar row), four dock regions, a
status bar, **8 registered panel placeholders** (Folder tree, Search, Clipbin, Editor, Effects rack,
Info/AM form, Segment, Mixer), a static panel registry, and a shared `PanelPlaceholder`. The center
Editor panel reuses the existing `005` mock blocks behind the `Editor` flag. Router refactor to a
single home + `/folders` redirect; sign-out into the app-bar account menu. No new endpoints, no DB,
no engine, no new dependency.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Demoable end-to-end as a front-end surface: after sign-in the user lands on the shell with both header tiers, all four regions, the status bar, and every panel placeholder present; the Editor panel shows mock content when the `Editor` flag is on. Ships automated tests (RTL structure/region/placeholder/flag/theme/keyboard/i18n + axe + Playwright journey) + a manual quickstart checklist. Smallest viable slice: the shell existing, fully testable without engine/back-end. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — placeholder shell, no PCM/BWF/MPEG1L2 decode, so the sample-media gate is N/A. **Vietnamese Unicode** is still exercised: panel/menu/status labels and the sample document title render in vi with diacritics intact (FR-010). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | The unfinished **Editor panel content** sits behind the existing runtime `Editor` flag (off ⇒ plain placeholder, zero leakage; FR-015). **Deliberate, spec-sanctioned exception:** retiring `/folders` removes folder-tree CRUD from the product (FR-013) — this is an intentional roadmap re-prioritization, **not** an accidental regression: the folder component code is **retained** (unrouted) for reuse, a `/folders → /` redirect avoids broken links, and the change is recorded here and in the spec. Existing back-end/auth/theme flows stay green; only front-end route-level and folder/editor-route tests are updated to the new single-surface model. | PASS (recorded exception — see Complexity Tracking) |
| IV | Non-Destructive Editing | No audio editing/EDL/destructive operations exist this sprint. | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time record/playback path — static render. Latency budgets attach to the engine (S18+); responsiveness across the desktop range (≥1024px) is verified instead (SC-008). | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work under `apps/web` per the five-bucket layout. **No new/changed HTTP API** ⇒ no `docs/api/` change (`GET /features` unchanged; the `Editor` flag already exists). | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (single workspace shell replaces the two-shell model; `/folders` retired; panels-as-placeholders) and records the shell building blocks added to the shared system. Manual UI checklist in DoD (quickstart). No API contract changes. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: structure/region/placeholder/flag/theme/keyboard/i18n RTL tests, the both-theme axe audit, and the Playwright landing/redirect/viewport journey are written and seen failing before implementation. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I** Compose existing shadcn primitives (`menubar`, `dropdown-menu`, `button`, `tooltip`, `tabs`,
  `sidebar`); add **shared, reusable** shell blocks (`WorkspaceShell`, `AppBar`, `Toolbar`,
  `DockRegion`, `StatusBar`, `PanelPlaceholder`) under `features/shell/` + reuse `components/editor/*`
  for the Editor panel — no one-off styling (FR-007). Path aliases (`@features`, `@components`, `@app`,
  `@lib`, `@i18n`, `@/`).
- **§II** Strict TS, no `any`; the panel registry, region/panel props, and the `Region` union are
  explicitly typed (discriminated unions for region/panel kind).
- **§III** Only server state is the `Editor` flag via TanStack Query (`useFeatureFlag`); **no new
  store** and **no server data in any store**; the panel registry is static config. No layout
  persistence (FR-009).
- **§VI** Semantic landmarks (`<header>`, `<main>`, complementary regions, `<footer>` status bar) +
  ARIA labels per region; full keyboard operability with **visible focus**; AA contrast (axe-gated in
  both themes); `prefers-reduced-motion` honored.
- **§VII** All strings via react-i18next (`shell.*`), en + vi, Vietnamese intact, no hardcoded
  strings.
- **§VIII** Tailwind v4 **semantic tokens only** (chrome on base tokens; Editor panel reuses the
  editor-ready tokens); `cva` for variants; **no inline styles** for token-expressible values.
- **§IX** RTL user-centric tests, MSW at the `GET /features` boundary; cover flag on/off, region/
  placeholder presence, inert placeholders, theme, keyboard; Playwright for the journey.
- **§XV / §XV.a** Chrome (header/toolbar/status/placeholders) stays **calm, minimal, flat**; the
  Editor panel (flag on) is the **dense functional canvas** using editor tokens; accessibility wins.
- **§XVI** Data router retained; the shell is a **layout/index route** (the single home); `/folders`
  retired with a graceful redirect; flag-gating stays declarative; per-route error boundary + 404 kept;
  focus management + `<ScrollRestoration>` preserved. **No violations.**

**Result**: No constitution violations. The one **recorded exception** (intentional folder-CRUD
regression via `/folders` retirement) is mandated by the clarified spec (FR-012/FR-013), not added
complexity — see Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. The v2 roadmap re-prioritizes **layout-first**: build the whole shell with placeholders, then
>    fill panels. This plan honors that — a static shell, panels as placeholders, the Editor panel’s
>    mock content gated by the existing flag (FR-009/FR-015).
> 2. The earlier **two-shell** model (`005`: immersive Editor home vs. Management folder view, selected
>    by flag/route) is **superseded** by a **single** workspace shell that hosts both as panels. The
>    editor becomes the center panel; the folder view becomes the left Folder placeholder; `/folders`
>    is retired. Earlier superseded routing is treated as history.
> 3. **Folder-tree CRUD is knowingly regressed** (FR-013): components are retained but unrouted; a
>    `/folders → /` redirect keeps links working; the capability returns when the Folder panel is
>    filled in a later sprint.

## Project Structure

### Documentation (this feature)

```text
specs/006-app-shell-dock-regions/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (single shell, dock regions, panel registry, editor-panel-behind-flag, /folders retirement, static layout, a11y/tokens, perf)
├── data-model.md        # Phase 1 — front-end view models (Region, PanelDefinition registry, PlaceholderState, status-bar slots); no persistence
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (land on shell; regions/placeholders; flag on→editor mock; /folders redirect; 1024px)
├── contracts/
│   ├── shell-ui.md             # front-end UI contract: regions, panel registry, placeholder state, status bar, header, a11y, inert vs functional controls
│   └── features-flag.md        # the Editor flag surfaced via existing GET /features (no schema change)
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 2. Front-end only; no back-end touch.

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — single workspace shell; /folders retired; panels-as-placeholders

apps/web/
├── src/
│   ├── app/
│   │   ├── router.tsx                    # UPDATED — index route → WorkspaceShell (only home); retire /folders (+ redirect → /); remove EditorHome flag-routing
│   │   ├── ProtectedLayout.tsx           # (reuse — auth guard unchanged)
│   │   ├── RootLayout.tsx                # (reuse — Suspense + ScrollRestoration + error boundary)
│   │   ├── EditorHome.tsx                # REMOVED/RETIRED — superseded by WorkspaceShell as index
│   │   └── ManagementApp.tsx             # RETIRED as a route target — folder view becomes the left panel placeholder (component code preserved for later)
│   ├── features/
│   │   └── shell/                        # NEW — the workspace shell + composition
│   │       ├── WorkspaceShell.tsx        #   page root: AppBar + Toolbar + main(4 regions) + StatusBar
│   │       ├── AppBar.tsx                #   tier 1: brand, menu labels (menubar), DocumentTitle, WorkspaceSelector (inert), notifications (inert), ThemeToggle, AccountMenu
│   │       ├── Toolbar.tsx               #   tier 2: command surface — inert placeholder controls
│   │       ├── DockRegion.tsx            #   one named region (left|center|right|bottom) hosting its panels
│   │       ├── StatusBar.tsx             #   footer: labeled status slots (save state, selection, dock status, sample rate) — static
│   │       ├── DocumentTitle.tsx         #   static sample title (FR-016)
│   │       ├── WorkspaceSelector.tsx     #   inert workspace selector chip (real behavior = S7)
│   │       ├── panelRegistry.ts          #   static typed registry: id, titleKey, region, flag? (single source for region map)
│   │       └── EditorPanel.tsx           #   center panel: PanelPlaceholder by default; mock editor (reuse 005 blocks) when Editor flag on (FR-015)
│   │   └── editor/                        # REUSED — EditorTimeline, MeterBridge, WaveformPlaceholder, TransportBar, mockEditorContent (rendered inside EditorPanel)
│   │   └── featureFlags/                  # REUSED — useFeatureFlag('Editor')
│   │   └── theme/                         # REUSED — themeStore, useApplyTheme, ThemeToggle
│   │   └── auth/                          # REUSED — session/sign-out (sign-out surfaced via AccountMenu)
│   │   └── catalog/                       # PRESERVED but UNROUTED — folder tree components kept for later panel fill (FR-013)
│   ├── components/
│   │   ├── ui/                            # REUSE shadcn primitives (menubar, dropdown-menu, button, tabs, tooltip, sidebar, …)
│   │   ├── editor/                        # REUSED — track lane/header, clip, ruler, meter, waveform, InertControl (Editor panel + inert placeholders)
│   │   └── shell/                         # NEW (shared) — PanelPlaceholder.tsx (labeled "not yet available" region content)
│   └── i18n/locales/
│       ├── en.json                       # + shell.* (menu labels, panel/region titles, status slots, placeholder text, workspace selector, sample doc title)
│       └── vi.json                       # + shell.* (Vietnamese)
├── tests/
│   ├── shell/                            # NEW — structure(2 tiers,4 regions,status bar), panels-in-regions, placeholder inert, editor-panel flag on/off, theme-uniform, keyboard, i18n labels, doc title
│   ├── app/
│   │   └── routing.test.tsx             # UPDATED — index → shell; /folders → redirect to /; 404; (remove editor-home/flag-routing expectations)
│   └── a11y/
│       └── shell.a11y.test.tsx          # NEW — vitest-axe audit of the shell in BOTH themes
└── e2e/
    ├── shell.spec.ts                     # NEW — sign-in → land on shell; regions/status present; /folders redirects; editor flag on → mock content
    ├── editor-shell.spec.ts             # UPDATED/RETIRED — superseded by shell.spec.ts (editor as a panel)
    ├── editor-responsive.spec.ts        # UPDATED — assert ≥1024px no-scroll / <1024px scroll on the shell
    └── theme-and-shell.spec.ts          # UPDATED — theme uniformity across the new shell
```

**Structure Decision**: Stay within the constitution's five-bucket layout; **all** feature code lives
under `apps/web`. The **workspace shell and its composition** live under `features/shell/`; the
**reusable shared `PanelPlaceholder`** goes in `components/shell/`; the **Editor panel reuses** the
existing `features/editor/*` + `components/editor/*` blocks (no duplication, FR-015). Feature-flag
access (`useFeatureFlag`) and theme (`themeStore`) are reused as-is. The router is refactored to a
single home with a `/folders` redirect (§XVI). No back-end, no new dependency.

## Complexity Tracking

> No constitution **violations**. One **recorded exception** and supporting scope notes:

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| **Intentional folder-CRUD regression** — retire `/folders`, fold folder tree into a left placeholder | The clarified spec (FR-012/FR-013) mandates a **single** workspace shell with no parallel management surface; the folder view becomes the left Folder panel, filled in a later sprint | Keeping `/folders` alongside the shell was rejected by the spec decision (two parallel surfaces contradict the single-shell, layout-first goal). Mitigations: folder **components are retained** (not deleted) for reuse, and a `/folders → /` redirect prevents broken bookmarks |
| New shared shell blocks (`WorkspaceShell`, `AppBar`, `Toolbar`, `DockRegion`, `StatusBar`, `PanelPlaceholder`) + static `panelRegistry` | The mockup shell has no shadcn/Radix primitive for a dock-region workspace, a two-tier app header, a status bar, or a panel placeholder; FR-003/FR-004/FR-007 require **building from the shared system** and a single source for the region map | One-off styled `div`s were rejected (violate FR-007/§XV "reuse the system" and would be re-extracted later). Adopting a heavyweight dockable-layout library was rejected: this sprint is a **static** arrangement (FR-009); the docking framework is S3–S5 and would be premature/over-featured now |
| Router refactor to a single home + `/folders` redirect (removing `EditorHome` flag-routing and the two full-surface roots) | The spec makes the shell the **only** post–sign-in surface (FR-012); the prior flag-selected two-shell home no longer applies | Leaving `EditorHome`/`ManagementApp` as routable surfaces was rejected — they would be unreachable dead routes contradicting the single-surface requirement; their useful pieces are reused inside the shell instead |
