# Implementation Plan: Panel Resize & Show/Hide (Sprint 3)

**Branch**: `007-panel-resize-show-hide` | **Date**: 2026-06-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-panel-resize-show-hide/spec.md`

## Summary

Sprint 3 (re-prioritized roadmap `plan.md` v2, "Layout-first") adds the **first layer of panel
interactivity** to the static Sprint 2 shell (`006-app-shell-dock-regions`): the user can **resize**
regions by dragging splitters (with min/max clamping), **show/hide** any panel from a **View menu** in
the app bar, and **collapse/expand** the left, right, and bottom regions — while the center Editor
region stays always-on. Layout changes are **session-only** (a full reload returns to the S2 default);
cross-session persistence is Workspaces (S7).

**Decisive scope facts (from the clarified spec):**
- **Three interactions only.** Resize (FR-001–003), show/hide via a View menu (FR-004–006),
  collapse/expand (FR-007). Tabs/drag-dock (S4), float/auto-hide (S5), toolbar customization (S6), and
  Workspace persistence (S7) are out of scope (FR-014).
- **Layout engine = Dockview, adopted now.** The team committed to Dockview as the engine for the whole
  panel system to de-risk S4–S7 early (FR-012/FR-014/FR-018, Assumptions). **Because the early-adoption
  payoff only materializes if S3 builds on the docking engine itself**, S3 uses **`DockviewReact`** for
  the main dock area with its **drag-to-dock, floating, popout, and tab-grouping affordances disabled**
  (FR-014) — *not* the lower-level Gridview/Paneview, which would force a swap to DockviewReact at S4 and
  defeat the purpose. S4 enables drag-dock + tabs; S5 enables float; S7 wires `toJSON`/`fromJSON`.
- **Geometry already matches.** The S2 `WorkspaceShell` already renders left|center|right as a columns
  row over a **full-width bottom** — exactly FR-017. S3 reproduces that as a Dockview grid and makes the
  boundaries draggable.
- **Sizing model FR-016.** Fixed side rails, fluid center: the center group carries the grow priority;
  left/right/bottom hold their set sizes on window resize; below 1024px the shell scrolls (carried over
  from S2, FR-015).
- **Collapse ≠ hide.** Hide removes a panel (View menu) and the region reflows; collapse shrinks a
  region to a header-only strip keeping its slot. **Expand restores the pre-collapse size; re-show
  resets to default** (FR-008).
- **Session-only.** No `toJSON` persistence this sprint; in-memory UI state resets on reload (FR-009).

**Technical approach — extend the existing stack; one new dependency (Dockview).** This is **front-end
only**; no back-end, API, audio, or data change. Work lives in `apps/web` (React 19 + TS strict +
Tailwind v4 + shadcn/ui + TanStack Query + react-i18next + Zustand, per `constitution-frontend.md`):

- Add **`dockview-react`** (vetted per §I; the one new dependency). Re-house the S2 `<main>` dock area
  inside a new **`WorkspaceDock`** (`DockviewReact` host) while the **app bar, toolbar row, and status
  bar stay bespoke** outside Dockview (FR-019). The existing panel bodies (`SideNav`, `EditorPanel`,
  `InspectorTabs`, mixer placeholder) are wrapped as Dockview panel components — **no panel-content
  rewrite**.
- **Region map → Dockview grid** reproducing FR-017: a top branch (left | center | right) over a
  full-width bottom branch. Co-located rail panels (folderTree/search/clipbin; effects/info/segment) are
  **separate stacked groups with splitters** (FR-003) — not tabs (tabs are S4). Center group is
  **locked**: no hide, no collapse (always-on, FR-004/FR-007).
- **Show/hide** is driven by a **View menu** (shadcn `Menubar`/`DropdownMenu`) that toggles panel
  visibility through the Dockview API (`addPanel`/`removePanel`), with default region/size/order read
  from the **extended `panelRegistry`**. A new **session-scoped Zustand store** (`panelLayoutStore`,
  **no `persist`**) tracks visibility, collapse state, and remembered pre-collapse sizes — UI state
  only, no server data (§III), no persistence (FR-009).
- **Collapse/expand** is built **on top of** Dockview (collapse a region to a header-only strip, restore
  pre-collapse size on expand) — part of the "build the gap" work the spec anticipates (FR-018).
- **Theming (FR-012):** import the Dockview stylesheet, then **map Dockview's `--dv-*` CSS variables to
  the S1 semantic tokens** in both themes — the constitution-blessed pattern (§VIII: "`style` sets a CSS
  variable, utilities read it"; theming a third-party widget by mapping its variables to our tokens). No
  raw palette values; no one-off styling.
- **Accessibility (FR-010/FR-018 — the headline risk):** Dockview's sash keyboard/ARIA behavior is
  **undocumented**, so a **spike is the first task**: verify, with keyboard + axe, that sashes are
  focusable, arrow-key resizable, and expose separator semantics. **If they fall short, build a custom
  keyboard/ARIA layer on top of Dockview** (focusable handle, arrow-key resize via the Dockview sizing
  API, `role="separator"` + `aria-valuenow`/`aria-orientation`) — **do not switch engines or defer**
  (clarified decision). Same for any chrome that won't token-map cleanly.
- **i18n:** extend the `shell.*` namespace (en + vi) with the View menu, visibility toggles, and
  collapse/expand control labels; Vietnamese intact.

Verification is **test-first** (Principle VIII): Vitest + RTL + MSW for the View menu (lists all panels
except center; toggles visibility), region reflow on hide, collapse/expand state, pre-collapse-size
restore vs default-on-reshow, and keyboard reachability; **vitest-axe** in **both themes** (including
Dockview chrome); and **Playwright** E2E for drag-resize with min/max clamping, keyboard splitter
resize, hide→reflow→reshow, collapse→expand, **reload→reset-to-S2-default**, and the ≥/<1024px behavior.
The S2 shell tests must continue to pass (FR-013). See [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), and [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end code**
this sprint.

**Primary Dependencies**: All existing (React 19, Vite, **Tailwind v4** CSS-first `@theme` with the S1
semantic + editor-ready tokens, **shadcn/ui** vendored under `@/components/ui` incl. `menubar`,
`dropdown-menu`, `button`, `tooltip`, `tabs`, `sidebar`, **lucide-react**, **TanStack Query** for the
`Editor` flag, **Zustand**, **react-i18next** en/vi, `cva`/`clsx`/`tailwind-merge`, **MSW** +
**Vitest/RTL** + **vitest-axe** (jsdom), **Playwright** + **@axe-core/playwright**) **plus one new
dependency: `dockview-react` (v6.x, MIT)** — the layout engine for the whole panel system, vetted per
§I (maintenance: active; license: MIT; TS: first-class; a11y: the open question the spike resolves;
bundle: zero-runtime-dependency core). Reuses the existing S2 shell building blocks and `005` editor
mock blocks for the panel bodies.

**Storage**: **None.** Layout state (region sizes, panel visibility, collapse state, pre-collapse
sizes) is **session-scoped in-memory** in a non-persisted Zustand store; no `persist`, no `toJSON`
persistence, no browser storage, no DB (FR-009). The only persisted preference remains the theme
(existing `themeStore`).

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme a11y audit; **Playwright** + **@axe-core/playwright** for drag/keyboard/reload journeys.
Test-first. Note: jsdom has no layout engine, so **pixel-accurate drag-resize is verified in
Playwright**; RTL asserts visibility/collapse **state**, View-menu behavior, ARIA roles/labels, and
reflow — not computed pixel sizes.

**Target Platform**: Modern evergreen desktop browsers. **Desktop-first — primary ≥1024px**; below
1024px the shell **scrolls** (FR-015, carried from S2).

**Project Type**: **Web application — front-end only.** Touches only `apps/web`. No `src/` (back-end),
no `docs/api/`, no `tests/` (back-end), no `infrastructure/`.

**Performance Goals**: Resize/drag and collapse/expand interactions must feel smooth (target ~60fps
during a splitter drag, no perceptible jank) and honor `prefers-reduced-motion`. No audio/real-time
path, so Principle V latency budgets don't apply; responsiveness across the ≥1024px range is verified
instead.

**Constraints**: **Three interactions only** — resize + show/hide + collapse/expand (FR-001–008);
**S4–S7 capabilities disabled** in the engine (no drag-dock, float, popout, tab grouping, or
persistence — FR-014). **Session-only** layout (reset on reload, FR-009). **Fixed rails, fluid center**
(FR-016) with **full-width-bottom geometry** (FR-017). **Center always-on** (no hide/collapse). **No S2
regression** (FR-013/FR-019). **Dockview chrome themed via token-mapping**, uniform light/dark, no raw
values (FR-012). **Keyboard-operable splitters + View menu + collapse controls with separator
semantics and announced state** (FR-010/FR-018) — build the gap on top of Dockview if needed.
**Vietnamese/UTF-8 + long labels** intact. **≥1024px no horizontal scroll for the frame; <1024px
scroll** (FR-015/SC-008).

**Scale/Scope**: One re-housed dock area: a Dockview grid reproducing the 4-region geometry, **8
existing panels** wrapped as Dockview panels (folderTree/search/clipbin, editor [locked], effects/
info/segment, mixer), a View menu (7 hideable panels, center excluded), collapse/expand on 3 regions, a
session `panelLayoutStore`, the Dockview→token theme mapping, and (contingent on the spike) a custom
keyboard/ARIA layer for splitters. No new endpoint, DB, or audio.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Demoable end-to-end: after sign-in the user resizes regions, hides/shows panels from the View menu, and collapses/expands regions; reload resets to the S2 default. Ships RTL + axe + Playwright tests and a manual quickstart. Smallest viable slice: resize + show/hide + collapse on the existing placeholders, no engine/back-end needed. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — interactivity on placeholder panels; PCM/BWF/MPEG1L2 gate N/A. **Vietnamese Unicode** still exercised: View-menu items, panel titles, collapse labels render in vi intact (FR-010). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | Editor panel content stays behind the existing `Editor` flag (unchanged). New S4–S7 capabilities are **disabled in the engine** (FR-014) so no hidden/unfinished interaction leaks. **No S2 regression** (FR-013/FR-019): all S2 shell tests stay green; the shell is re-housed inside Dockview without losing structure, header, status bar, or the ≥/<1024px behavior. | PASS |
| IV | Non-Destructive Editing | No audio editing/EDL this sprint. | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time audio path. Interaction smoothness (≈60fps drag, reduced-motion honored) is the relevant target; latency budgets attach to the engine (S18+). | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work under `apps/web`. **No new/changed HTTP API** ⇒ no `docs/api/` change. | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (panels now resize/show-hide/collapse; Dockview adopted as the layout engine; session-only state) and records Dockview in the shared system + the token-mapping pattern. Manual UI checklist in DoD (quickstart). No API contract change. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: View-menu/visibility/reflow/collapse/expand/keyboard RTL tests, both-theme axe, and the Playwright drag/keyboard/reload journeys are written and seen failing before implementation. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I Reuse before build.** Adopting **Dockview** is "reuse before build" for the docking engine
  (rather than hand-rolling tabs/drag/float/resize). It is a **new dependency** → vetted and recorded
  (active maintenance, MIT, first-class TS, zero runtime deps; **a11y is the open item the spike
  resolves**). Custom code is limited to composition + the contingent keyboard/ARIA gap layer, each
  meeting every standard here. Path aliases used (`@features`, `@components`, `@lib`, `@i18n`, `@/`).
- **§II** Strict TS, no `any`; the extended panel registry, the `panelLayoutStore` state/actions, and
  Dockview panel-params are explicitly typed; discriminated unions for region/collapse state.
- **§III** Server state unchanged (only the `Editor` flag via TanStack Query). New **client/UI** state
  (visibility, collapse, remembered sizes) lives in a **focused Zustand store with selectors**,
  **immutable updates**, **no server data**, and **no `persist`** (session-only, FR-009).
- **§VI / a11y (NON-NEGOTIABLE).** Splitters keyboard-operable with `role="separator"` +
  `aria-valuenow`/`aria-orientation`; View menu and collapse controls keyboard-reachable with announced
  state; visible focus; reduced-motion honored; **axe-gated in both themes**. Where Dockview falls
  short, the gap layer supplies it (FR-018).
- **§VII** All strings via react-i18next (`shell.view.*`, collapse/expand labels), en + vi.
- **§VIII Styling (NON-NEGOTIABLE).** Tailwind v4 semantic tokens only for our controls; Dockview's
  chrome themed by **mapping `--dv-*` variables to semantic tokens via the permitted `style`-sets-a-CSS-
  variable pattern** — explicitly allowed by §VIII for third-party widgets. No raw palette/hex, no
  inline style for token-expressible values.
- **§IX** RTL user-centric tests; MSW at the `GET /features` boundary; cover show/hide/reflow,
  collapse/expand, keyboard, theme; Playwright for drag/keyboard/reload journeys.
- **§XV / §XV.a** New controls (splitters, View menu, collapse affordances) stay **calm, minimal, flat**
  and token-themed; affordances remain **visibly discoverable** (handles, hover/active/focus) per
  §XV.a — minimalism must not hide the resize/collapse handles.
- **§XVI** Routing unchanged — the shell remains the index/layout route; **no route changes**, no new
  navigational state (layout state is UI state, not URL state). Per-route error boundary + 404 retained.

**Result**: No constitution violations. Two items are **recorded, justified** rather than violations:
(1) the **new `dockview-react` dependency** (mandated by the clarified engine decision; vetted per §I,
with a11y resolved by the spike) and (2) the **Dockview chrome token-mapping** (explicitly permitted by
§VIII). See Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. S3 uses **`DockviewReact` with S4/S5 features disabled**, not Gridview/Paneview — because the
>    reason to adopt Dockview now (avoid an S4 re-architecture, serve S7 serialization) only pays off if
>    S3 builds on the docking engine itself.
> 2. **Collapse-to-strip, show/hide bookkeeping, and (if needed) splitter keyboard a11y are built on top
>    of Dockview** — the "build the gap" work the clarified spec mandates (FR-018), not a fallback to a
>    different engine.
> 3. Layout state is **session-only** (FR-009): no `toJSON` persistence; reload returns to the S2
>    default. Persistence is S7 (Workspaces).

## Project Structure

### Documentation (this feature)

```text
specs/007-panel-resize-show-hide/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (engine=DockviewReact-now/features-disabled, region→grid mapping, show/hide via API + session store, sizing model, token theming, a11y spike + build-the-gap, collapse/expand, no-persistence, testing)
├── data-model.md        # Phase 1 — front-end UI state models (PanelLayoutState: visibility/collapse/remembered sizes; extended PanelDefinition with size/collapsible/hideable; Dockview grid mapping); no persistence
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (resize incl. keyboard; hide/show; collapse/expand; reload reset; theme; vi; 1024px; axe)
├── contracts/
│   └── panel-layout-ui.md      # front-end UI contract: resize/show-hide/collapse behaviors, View menu, sizing model (FR-016), geometry (FR-017), ARIA/keyboard, persistence=none
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 3. Front-end only; no back-end touch.

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — panels resize/show-hide/collapse; Dockview adopted as layout engine; session-only layout state

apps/web/
├── package.json                          # UPDATED — add dependency: dockview-react
├── src/
│   ├── features/
│   │   └── shell/
│   │       ├── WorkspaceShell.tsx        # UPDATED — <main> dock area delegated to <WorkspaceDock/>; header/toolbar/status unchanged (FR-019)
│   │       ├── WorkspaceDock.tsx         # NEW — DockviewReact host: builds the 4-region grid (FR-017), wires sizing (FR-016), disables drag/float/popout/tabs (FR-014)
│   │       ├── dockPanels.tsx            # NEW — maps panel ids → Dockview panel components wrapping existing SideNav/EditorPanel/InspectorTabs/mixer placeholder bodies
│   │       ├── ViewMenu.tsx              # NEW — app-bar "View" menu (shadcn menubar/dropdown): per-panel visibility toggles (center excluded) — FR-004
│   │       ├── RegionCollapseControl.tsx # NEW — collapse/expand affordance for left/right/bottom regions (FR-007)
│   │       ├── SplitterA11y.tsx          # NEW (contingent on spike) — keyboard/ARIA layer for sashes if Dockview's are insufficient (FR-010/FR-018)
│   │       ├── panelLayoutStore.ts       # NEW — session Zustand store: visibility, collapse state, remembered pre-collapse sizes (NO persist — FR-009)
│   │       ├── panelRegistry.ts          # UPDATED — add defaultSize, minSize/maxSize, collapsible, hideable, growPriority (center) per FR-016/FR-017
│   │       ├── types.ts                  # UPDATED — PanelLayout/region-collapse types; sizing fields
│   │       ├── AppBar.tsx                # UPDATED — mount the View menu among the existing menu labels
│   │       ├── SideNav.tsx               # REUSED — left rail panel bodies (now hosted as Dockview panels)
│   │       ├── InspectorTabs.tsx         # REUSED — right rail panel bodies (now stacked groups, FR-003)
│   │       ├── EditorPanel.tsx           # REUSED — center (locked, always-on)
│   │       └── StatusBar.tsx             # REUSED — bespoke footer (outside Dockview, FR-019)
│   ├── components/
│   │   └── shell/
│   │       └── PanelPlaceholder.tsx      # REUSED — placeholder body inside each panel
│   ├── styles/
│   │   └── dockview-theme.css            # NEW — map Dockview --dv-* variables → S1 semantic tokens (both themes); imported after dockview base CSS (FR-012)
│   ├── index.css                         # UPDATED — import dockview base CSS + the token-mapping layer
│   └── i18n/locales/
│       ├── en.json                       # + shell.view.* (View menu), shell.region.collapse/expand labels
│       └── vi.json                       # + Vietnamese equivalents
├── tests/
│   ├── shell/
│   │   ├── ViewMenu.test.tsx             # NEW — lists all panels except center; toggle hides/shows; reflect state
│   │   ├── panelVisibility.test.tsx      # NEW — hide removes panel + region reflows; reshow returns to default
│   │   ├── regionCollapse.test.tsx       # NEW — collapse→strip (slot kept); expand→restore pre-collapse size; center has no control
│   │   ├── panelLayoutStore.test.ts      # NEW — store: visibility/collapse/remembered-size transitions, immutable, no persist
│   │   └── keyboardSplitter.test.tsx     # NEW — splitter focus + arrow-key resize semantics (against the a11y layer)
│   └── a11y/
│       └── shell.a11y.test.tsx           # UPDATED — axe audit incl. Dockview chrome, BOTH themes
└── e2e/
    ├── panel-resize.spec.ts              # NEW — drag each splitter, clamp at min/max; keyboard resize; fixed-rails/fluid-center (FR-016)
    ├── panel-show-hide.spec.ts           # NEW — View menu hide→reflow→reshow for each panel; center not listed
    ├── panel-collapse.spec.ts            # NEW — collapse/expand each region; pre-collapse-size restore; reload resets (FR-009)
    └── theme-and-shell.spec.ts           # UPDATED — theme uniformity incl. Dockview chrome; ≥/<1024px behavior preserved
```

**Structure Decision**: Stay within the constitution's five-bucket layout; all feature code under
`apps/web`. The **Dockview host (`WorkspaceDock`) and panel mapping** live in `features/shell/`
alongside the S2 shell; **panel bodies are reused unchanged** (SideNav/EditorPanel/InspectorTabs/
placeholder). New **session UI state** is a focused Zustand store (no persist, §III). The **Dockview
chrome is themed** by a dedicated token-mapping CSS layer (§VIII-permitted). The **app bar, toolbar,
and status bar remain bespoke and outside Dockview** (FR-019). Router and back-end are untouched.

## Complexity Tracking

> No constitution **violations**. Two **recorded, justified** items (mandated by the clarified spec):

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| **New dependency `dockview-react`** (the layout engine) | The clarified spec commits to Dockview as the engine for the whole panel system to de-risk S4 (tabs/drag-dock), S5 (float), and S7 (serialize) early (Assumptions, FR-012/FR-014/FR-018). §I "reuse before build" favors a vetted library over hand-rolling docking/float/resize. | Hand-building tabs/drag/float/resize was rejected (reinvents Dockview, far higher cost/risk). **react-resizable-panels** (resize-only) was rejected per the clarified decision: it covers S3 but would force adopting a docking engine later anyway. **Gridview/Paneview-only for S3** was rejected: they lack tabs/drag/float, so S4 would still require swapping to DockviewReact — negating the early-adoption payoff. |
| **Build-the-gap layer on Dockview** (collapse-to-strip; show/hide bookkeeping; contingent splitter keyboard/ARIA) | Dockview's group model doesn't natively give a "collapse region to header strip" with remembered size, and its **sash keyboard/ARIA is undocumented** (FR-018 risk). The clarified decision is to **stay on Dockview and build the missing layer** (FR-010/FR-018), not switch engines. | Switching engines on a gap, or deferring a11y, was explicitly rejected by the clarified spec. Disabling the requirement would violate §VI (NON-NEGOTIABLE a11y). |
