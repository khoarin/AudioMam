# Implementation Plan: Panel Tabs & Drag-to-Dock (Sprint 4)

**Branch**: `008-panel-tabs-drag-dock` | **Date**: 2026-06-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-panel-tabs-drag-dock/spec.md`

## Summary

Sprint 4 (re-prioritized roadmap `plan.md` v2, "Layout-first") adds the **second layer of panel
interactivity** on top of the now-merged Sprint 3 resize/show-hide shell (`007-panel-resize-show-hide`):
the user can **group co-located panels into a tabbed container and switch tabs**, and **drag a single
panel by its tab header to re-dock it** into another region with a live **drop preview**. These are
precisely the two Dockview capabilities S3 adopted-but-disabled (S3 FR-014); S4 **enables and wires**
them, leaving float (S5), toolbar (S6), and Workspace persistence (S7) still off. Layout changes stay
**session-only** (a full reload returns to the S4 default); the **center Editor is pinned and
always-visible**.

**Decisive scope facts (from the clarified spec — six recorded decisions):**
- **Two interactions, bounded.** Tab grouping + switching (FR-001–003) and **single-panel** drag-to-dock
  (FR-004–006). Whole-group drag, arbitrarily-deep nested splitting, float/auto-hide, and persistence stay
  **disabled** (FR-015) so the S4 surface is exactly tabs + bounded drag-dock on the S3 base.
- **Default = one tab group per region** (Q3). On load each multi-panel region presents its panels as a
  single tabbed group — left = folderTree/search/clipbin (folderTree active), right = effects/info/segment
  (effects active), bottom = mixer, center = editor — realizing the S2 "tab strip" for real. **Reload
  resets to *this* default** (FR-001/FR-014), not the S3 stacked layout.
- **Center Editor pinned & always-visible** (Q1). A panel dropped on the center **docks beside the Editor
  (a one-level split, orientation following the drop edge)**, **never** as a tab in the Editor's group, so
  the Editor is never hidden behind a tab (FR-010/SC-005). Mechanism: the Dockview editor group is already
  `locked` (set in S3) — a locked group rejects tab-drops but still accepts an adjacent edge-drop.
- **Edge-drop orientation follows the drop edge** (Q5). Left/right edge → vertical divider (side-by-side);
  top/bottom edge → horizontal divider (stacked); **one level only**, shown by the drop preview (FR-005).
- **Single tab at a time** (Q6). A drag moves exactly one panel grabbed by its tab header (FR-004);
  whole-group drag is not wired (FR-015).
- **Always-show tab header** (Q4). Every group renders a tab header, including single-panel groups — it is
  the drag handle and grouping/drop target (FR-001), a functional affordance §XV does not strip.
- **Session-only.** No `toJSON` persistence; live placement/tab state is Dockview-owned and resets on
  reload (FR-014).

**Technical approach — extend the merged S3 Dockview host; zero new dependencies.** This is **front-end
only**; no back-end, API, audio, or data change. `dockview-react@^6.6.1` is already installed (added in
S3) and the host is already wired (`WorkspaceShell` renders `<WorkspaceDock/>`). Work lives in `apps/web`
(React 19 + TS strict + Tailwind v4 + shadcn/ui + TanStack Query + react-i18next + Zustand, per
`constitution-frontend.md`):

- **Build the default as tab groups, not stacked groups.** Today `WorkspaceDock.buildLayout` adds each
  co-located rail panel as its **own** group (`direction: 'below'` for the 2nd+ panel of a region — S3
  FR-003). S4 changes that one position so a region's 2nd+ panels are added **`within`** the region's
  first group (`addPanel({ position: { referenceGroup, direction: 'within' } })`), producing one tabbed
  group per region with the first registry panel active. The full-width-bottom geometry (FR-017) and
  fixed-rails/fluid-center sizing/constraints (FR-016) carry over unchanged from S3.
- **Enable drag, keep it bounded.** Today the host passes **`disableDnd`** to `DockviewReact` (drag fully
  off). S4 **removes `disableDnd`** to turn on tab dragging while **keeping `disableFloatingGroups`**, then
  constrains the surface: **single-panel tab drag only** (group-header drag suppressed), **float/popout
  off** (no `addFloatingGroup`/`addPopoutGroup`), **one-level split** (guard via `onWillDrop`/`onWillDrag`
  so a drop cannot create a deeper nested branch than region→two-groups), and **edge-drop orientation =
  native Dockview behavior** (left/right/top/bottom drop zones already map to vertical/horizontal splits).
  The drop preview is Dockview's overlay, **token-themed** (below).
- **Pin the center.** The editor group is already `editorPanel.group.locked = true` in S3 (blocks
  hide/collapse). In S4 `locked` additionally makes the center **reject tab-drops** so a panel dropped
  there docks beside the Editor (split) instead of tab-grouping with it (FR-010). The Editor tab is
  rendered non-draggable/non-closable.
- **Accessibility (FR-012/FR-018 — the headline risk).** Dockview's default tab headers are plain `div`s
  with no tablist semantics and pointer-only reorder/drag. So S4 supplies, via Dockview's **custom tab
  component** slot (`tabComponents` + `defaultTabComponent` on `DockviewReact`, alongside the existing
  `prefixHeaderActionsComponent`), a **`DockTabs` ARIA/keyboard layer**: `role="tablist"`/`tab`/`tabpanel`,
  roving `tabindex`, Left/Right/Home/End to move between tabs, Enter/Space to activate, `aria-selected`
  announced. Because pointer drag is not keyboard-operable, add a **`PanelMoveMenu`** — a
  keyboard-reachable "Move panel to ▸ Left/Right/Bottom/Center" command on each tab — that relocates the
  panel through the Dockview API, the accessible mirror of drag (FR-012). Verified-not-assumed: a
  Playwright + axe spike confirms the tablist semantics and that drag has a keyboard equivalent; gaps are
  **built on top of Dockview**, never deferred (FR-018).
- **Theming (FR-013).** Extend the S3 `dockview-theme.css` token-mapping (the host already carries
  `dockview-theme-light dockview-theme-audiomam`) to the **tab header** variables (active/inactive tab
  background, foreground, border — `--dv-*`) and the **drop-target/preview overlay** variables, in both
  themes — the §VIII-permitted "map a third-party widget's CSS variables to our semantic tokens" pattern.
  No raw palette values; tab headers and drop previews are visually indistinguishable from native chrome.
- **State (§III).** Dockview remains the **single source of truth** for the live layout tree (groups, tab
  order, active tab, splits) — it is **not** mirrored into Zustand (no second copy, §III). The S3
  `panelLayoutStore` (visibility, collapse, remembered sizes) is reused largely unchanged; the **default
  grouping** (one group per region, first active) is derived from the existing `panelRegistry` order. On
  mount/reload the dock rebuilds this default (FR-014). Reorder/move = Dockview API calls, not stored.
- **i18n.** Extend the `shell.*` namespace (en + vi) with tab a11y labels, the "Move to region" command
  labels, and drop-hint text; Vietnamese diacritics + tab overflow intact.

Verification is **test-first** (Principle VIII): Vitest + RTL for tab switching + `DockTabs` tablist
ARIA/keyboard, the `PanelMoveMenu` relocation, and the default one-group-per-region build; **vitest-axe**
in **both themes** (including tab + drop chrome); and **Playwright** E2E for drag-to-dock between regions,
edge-drop orientation (left/right→side-by-side, top/bottom→stacked), drop-beside-the-pinned-Editor,
tab reorder, drag-cancel returns-to-origin, and **reload→reset-to-S4-default**. All S2 **and S3** tests
must keep passing (FR-016). See [research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), and [quickstart.md](quickstart.md).

> **Dependency on Sprint 3 — host is merged & wired.** S4 builds on the merged S3 Dockview host:
> `WorkspaceShell.tsx` renders `<WorkspaceDock/>`; `WorkspaceDock.tsx`, `dockPanels.tsx`,
> `panelRegistry.ts`, `panelLayoutStore.ts`, `ViewMenu.tsx`, `RegionCollapseControl.tsx`, and
> `styles/dockview-theme.css` all exist and operate. In that host today, drag is off (`disableDnd`),
> floating is off (`disableFloatingGroups`), the editor group is `locked`, and co-located rail panels are
> built as **separate stacked groups**. S4 **extends this host** (enable + bound tabs/drag, switch the
> rail build to `within`) rather than re-deriving it. (Recorded per Principle VII so the sequencing is
> explicit; not a scope change.)

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end code**
this sprint.

**Primary Dependencies**: All existing — React 19, Vite, **Tailwind v4** (`@theme`, S1 semantic +
editor-ready tokens), **shadcn/ui** vendored under `@/components/ui` (incl. `dropdown-menu`, `button`,
`tooltip`), **lucide-react**, **TanStack Query** (the `Editor` flag), **Zustand**, **react-i18next**
en/vi, `cva`/`clsx`/`tailwind-merge`, **MSW** + **Vitest/RTL** + **vitest-axe** (jsdom), **Playwright** +
**@axe-core/playwright**, and **`dockview-react@^6.6.1` (MIT)** — already installed in S3, **no new
dependency in S4**. Reuses the S3 shell building blocks (`WorkspaceDock`, `dockPanels`, `panelRegistry`,
`panelLayoutStore`, `ViewMenu`, `RegionCollapseControl`, `dockview-theme.css`) and the panel bodies
(`EditorPanel`, `PanelPlaceholder`).

**Storage**: **None.** Live layout (groups, tab order, active tab, splits) is **Dockview-owned in-memory**
runtime state; the session `panelLayoutStore` holds only visibility/collapse/size (no `persist`). **No
`toJSON` persistence, no browser storage, no DB** (FR-014). The only persisted preference remains the
theme (existing `themeStore`).

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme a11y audit; **Playwright** + **@axe-core/playwright** for drag/keyboard/reload journeys.
Test-first. jsdom has no layout engine, so **pixel-accurate drag-to-dock and edge-orientation are verified
in Playwright**; RTL asserts tab **state**, tablist ARIA/keyboard, the move-menu relocation, and the
default grouping — not computed pixel geometry.

**Target Platform**: Modern evergreen desktop browsers. **Desktop-first — primary ≥1024px**; below 1024px
the shell **scrolls** (carried from S2/S3).

**Project Type**: **Web application — front-end only.** Touches only `apps/web`. No `src/` (back-end), no
`docs/api/`, no back-end `tests/`.

**Performance Goals**: Tab switching is instant; drag-to-dock and the drop preview must feel smooth
(~60fps during a drag, no perceptible jank) and honor `prefers-reduced-motion`. No audio/real-time path,
so Principle V latency budgets don't apply.

**Constraints**: **Two interactions only** — tab grouping/switching + single-panel drag-to-dock; **bounded
surface** (no whole-group drag, no deep nesting, no float/popout, no persistence — FR-015). **Default =
one tab group per region**; **reload resets to that S4 default** (FR-001/FR-014). **Center always-visible**
— drop-beside-Editor via the already-`locked` group, never a tab (FR-010). **Edge-drop orientation follows
the edge** (FR-005). **Dockview tab + drop chrome themed via token-mapping**, uniform light/dark, no raw
values (FR-013). **Keyboard-operable tabs (tablist semantics) + a keyboard move-to-region command**
(FR-012/FR-018) — build the gap on top of Dockview. **Vietnamese/UTF-8 + long labels + tab overflow**
intact (FR-017/SC-009). **No S2/S3 regression** (FR-016).

**Scale/Scope**: One dock area (the S3 Dockview grid), now with **tab grouping enabled** (one group/region
default), **single-panel drag-to-dock** across the 4 regions with edge-orientation splits, a **`DockTabs`**
ARIA/keyboard tab layer, a **`PanelMoveMenu`** keyboard relocation command, the extended Dockview→token
theme mapping (tabs + drop overlay), and i18n additions. **8 existing panels** unchanged; no new endpoint,
DB, or audio.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Demoable end-to-end: after sign-in the user switches tabs in a region, drags a panel from one region to another (with a drop preview), drops a panel beside the pinned Editor, reorders tabs, and a reload resets to the S4 default. Ships RTL + axe + Playwright tests and a manual quickstart. Smallest viable slice on the merged S3 host; no back-end. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — interactivity on placeholder panels; PCM/BWF/MPEG1L2 gate N/A. **Vietnamese Unicode** still exercised: tab labels, move-menu items, drop hints render in vi intact, including under tab overflow (FR-017/SC-009). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | Editor panel content stays behind the existing `Editor` flag (unchanged). S5–S7 engine capabilities stay **disabled** (FR-015) so no hidden/unfinished interaction leaks. **No S2/S3 regression** (FR-016): all S2 + S3 shell tests stay green; resize, show/hide, collapse/expand, the View menu, and the always-on center keep working alongside tabs + drag-dock. | PASS |
| IV | Non-Destructive Editing | No audio editing/EDL this sprint. | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time audio path. Interaction smoothness (≈60fps drag, reduced-motion honored) is the relevant target; latency budgets attach to the editor engine (S18+). | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work under `apps/web`. **No new/changed HTTP API** ⇒ no `docs/api/` change. | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (panels now group into tabs and re-dock by drag; center pinned; session-only). Records the now-merged S3 host dependency and the bounded-surface decision. No API contract change. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: tab-switching/tablist-ARIA/keyboard RTL, move-menu RTL, default-grouping RTL, both-theme axe, and the Playwright drag/edge-orientation/cancel/reload journeys are written and seen failing before implementation. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I Reuse before build / Adopted layout engine (Dockview).** S4 uses Dockview's **own** tab-grouping
  and drag-to-dock (reuse before build) — **no new dependency**. Custom code is limited to composition,
  the `DockTabs` ARIA/keyboard tab layer, the `PanelMoveMenu`, and the bounded-drag guards — each meeting
  every standard here. The constitution's Dockview rule explicitly anticipates "tabs / drag-dock … on the
  roadmap" and "build a keyboard/ARIA layer on top if it falls short" — exactly this sprint. Path aliases
  used (`@features`, `@components`, `@lib`, `@i18n`, `@/`).
- **§II** Strict TS, no `any`; tab/placement/drop-intent types, the `PanelMoveMenu` target enum, and
  Dockview panel/tab-component params are explicitly typed; discriminated unions for drop direction.
- **§III** Server state unchanged (only the `Editor` flag via TanStack Query). **Dockview owns the live
  layout tree — it is NOT duplicated into Zustand** (single-source-of-truth). The reused
  `panelLayoutStore` keeps client/UI state (visibility, collapse, sizes) with selectors, immutable
  updates, **no `persist`** (session-only, FR-014).
- **§VI / a11y (NON-NEGOTIABLE).** Tabs expose `role="tablist"/tab/tabpanel` with roving tabindex,
  arrow/Home/End navigation, and announced `aria-selected`; a **keyboard move-to-region command** mirrors
  pointer drag; visible focus; reduced-motion honored; **axe-gated in both themes** (incl. tab + drop
  chrome). Where Dockview falls short, the `DockTabs` gap layer supplies it (FR-018).
- **§VII** All strings via react-i18next (`shell.tab.*`, `shell.move.*`, drop hints), en + vi.
- **§VIII Styling (NON-NEGOTIABLE).** Tailwind v4 semantic tokens for our controls; Dockview tab +
  drop-overlay chrome themed by **mapping `--dv-*` variables to semantic tokens** via the permitted
  CSS-variable pattern (extending S3's `dockview-theme.css`). No raw palette/hex, no inline
  style for token-expressible values.
- **§IX** RTL user-centric tests; MSW at the `GET /features` boundary; cover tab switch, default grouping,
  move-menu, keyboard, theme; Playwright for drag/edge-orientation/cancel/reload journeys. jsdom has no
  layout engine → geometry/drag in Playwright, state/ARIA in RTL (the constitution's explicit guidance).
- **§XV / §XV.a** Tab headers, drop previews, and the move command stay **calm, minimal, flat** and
  token-themed; the active tab and drag/drop affordances remain **visibly discoverable** (hover/active/
  focus, adequate hit targets) per §XV.a — minimalism must not hide the tab or drag affordances.
- **§XVI** Routing unchanged — the shell stays the index/layout route; **no route changes**, layout state
  is UI/engine state, not URL state. Per-route error boundary + 404 retained.

**Result**: No constitution violations. One item is **recorded, justified** rather than a violation: the
**`DockTabs` ARIA/keyboard + bounded-drag layer built on top of Dockview** (mandated by FR-012/FR-018 and
explicitly blessed by the constitution's Dockview rule). No new dependency. See Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. S4 **enables Dockview's native tab-grouping and drag-to-dock** (off in S3 via `disableDnd`) and
>    **bounds** them (single-panel, one-level split, no float/popout/whole-group-drag/persistence) via
>    configuration + `onWillDrop`/`onWillDrag` guards — not by forking the engine.
> 2. The **center stays always-visible** by keeping the editor group `locked` so it rejects tab-drops but
>    accepts an adjacent split (drop-beside-Editor) — a configuration mechanism (already set in S3), not
>    custom geometry.
> 3. **Dockview owns the live layout**; Zustand holds only visibility/collapse/size. Reorder/move/active-
>    tab are engine state, rebuilt to the S4 default on reload (FR-014) — no `toJSON` persistence (that is
>    Workspaces, S7).

## Project Structure

### Documentation (this feature)

```text
specs/008-panel-tabs-drag-dock/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (default tab-grouping build, bounded drag-enable, locked-center split-beside, tab a11y gap layer, keyboard move command, token theming of tabs+drop, no-persistence rebuild, testing)
├── data-model.md        # Phase 1 — front-end UI/engine state (TabGroup & PanelPlacement = Dockview-owned runtime; DragIntent transient; default grouping from registry; reused panelLayoutStore unchanged); no persistence
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (tab switch; drag region→region; edge-orientation; drop beside Editor; reorder; cancel; reload reset; theme; vi + overflow; axe)
├── contracts/
│   └── panel-tabs-dragdock-ui.md   # front-end UI contract: tab grouping/switching, bounded drag-dock, pinned-center split, edge-orientation, keyboard/ARIA, disabled caps, theming, no-regression
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated)
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 4. Front-end only; no back-end touch.
Files marked *(S3)* are the merged Sprint 3 deliverables S4 depends on and extends.

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — panels group into tabs + re-dock by drag; center pinned; bounded surface; session-only

apps/web/
├── package.json                          # UNCHANGED — dockview-react already present (added S3)
├── src/
│   ├── features/
│   │   └── shell/
│   │       ├── WorkspaceDock.tsx         # UPDATED (S3) — build one tab group per region (rail 2nd+ panel → 'within'); remove `disableDnd` to enable drag; keep `disableFloatingGroups`; route onWillDrop/onWillDrag through dockDrag; register DockTabs as defaultTabComponent; editor group stays locked → split-beside
│   │       ├── dockPanels.tsx            # UPDATED (S3) — export the DockTabs tab component map; Vietnamese/i18n tab titles; non-draggable Editor tab
│   │       ├── DockTabs.tsx              # NEW — custom Dockview tab component: tablist/tab ARIA, roving tabindex, arrow/Home/End/Enter, token-themed (FR-001/FR-012/FR-018)
│   │       ├── PanelMoveMenu.tsx         # NEW — keyboard-reachable "Move panel to ▸ region" command on each tab; relocates via Dockview API (the accessible mirror of drag — FR-012)
│   │       ├── dockDrag.ts               # NEW — bounded-drag guards (onWillDrop/onWillDrag): single-panel only, one-level split, reject deeper nesting; map region/MoveTarget → Dockview position
│   │       ├── panelRegistry.ts          # UPDATED — derive default grouping (one group/region, first active); helper defaultGroupsByRegion() (region + order already in registry; `group` field exists)
│   │       ├── panelLayoutStore.ts       # REUSED (S3) — visibility/collapse/size only; NOT mirroring Dockview placement (§III)
│   │       ├── types.ts                  # UPDATED — SplitDirection, DropZone, MoveTarget, DragIntent; TabGroup/PanelPlacement documented as Dockview-owned (derived)
│   │       ├── WorkspaceShell.tsx        # REUSED (S3) — already renders <WorkspaceDock/>; header/toolbar/status unchanged (FR-016)
│   │       ├── ViewMenu.tsx              # REUSED (S3) — show/hide still works against tab groups (hide a tab → group keeps others)
│   │       ├── RegionCollapseControl.tsx # REUSED (S3) — collapse/expand still works on tab-grouped regions (rendered via prefixHeaderActionsComponent)
│   │       ├── AppBar.tsx / Toolbar.tsx / StatusBar.tsx / DocumentTitle.tsx / WorkspaceSelector.tsx  # REUSED — bespoke chrome outside the engine (FR-016)
│   │       └── EditorPanel.tsx / SideNav.tsx / InspectorTabs.tsx / DockRegion.tsx  # REUSED — panel bodies unchanged
│   ├── components/
│   │   └── shell/
│   │       └── PanelPlaceholder.tsx      # REUSED — placeholder body inside each panel
│   ├── styles/
│   │   └── dockview-theme.css            # UPDATED (S3) — add tab-header (active/inactive) + drop-target/preview overlay --dv-* → token mappings, both themes (FR-013)
│   └── i18n/locales/
│       ├── en.json                       # + shell.tab.* (a11y labels, overflow), shell.move.* (move-to-region), drop hints
│       └── vi.json                       # + Vietnamese equivalents
├── tests/
│   ├── shell/
│   │   ├── DockTabs.test.tsx             # NEW — tablist/tab/tabpanel ARIA; roving tabindex; arrow/Home/End/Enter switches active tab; always-show single tab
│   │   ├── tabGrouping.test.tsx          # NEW — default = one group per region, first panel active; hide a tab keeps the group (ViewMenu interplay)
│   │   ├── panelMoveMenu.test.tsx        # NEW — move-to-region command lists 4 targets, relocates the panel, announces result; keyboard reachable
│   │   └── dockDrag.test.ts             # NEW — bounded-drag guards: single-panel only, reject deep nesting, region→position mapping (pure-logic unit)
│   └── a11y/
│       └── shell.a11y.test.tsx           # UPDATED — axe audit incl. tab headers + drop chrome, BOTH themes
└── e2e/
    ├── panel-tabs.spec.ts                # NEW — switch tabs; group two panels; reorder tabs; always-show single tab; tab overflow usable
    ├── panel-drag-dock.spec.ts           # NEW — drag region→region with drop preview; edge-orientation (L/R→side-by-side, T/B→stacked); drop beside Editor (split, not tab); cancel returns to origin; reload→S4 default
    └── theme-and-shell.spec.ts           # UPDATED (S3) — theme uniformity incl. tab + drop chrome; S2/S3 behavior preserved
```

**Structure Decision**: Stay within the constitution's five-bucket layout; all feature code under
`apps/web`, in `features/shell/` alongside the merged S3 host. **S4 extends the S3 `WorkspaceDock`**
(switch rail build to `within`, remove `disableDnd`, bound the drag) rather than adding a parallel host;
**panel bodies are reused unchanged**. The new `DockTabs` (a11y tab layer), `PanelMoveMenu` (keyboard
move), and `dockDrag` (bounded-drag guards) are the "build the gap" + bounding code the spec mandates.
**Dockview owns the live layout**; the reused `panelLayoutStore` stays session-only (no persist, §III).
Tab + drop chrome is themed by **extending the S3 token-mapping CSS** (§VIII-permitted). The app bar,
toolbar, and status bar remain bespoke and outside Dockview (FR-016). Router and back-end are untouched.

## Complexity Tracking

> No constitution **violations**. One **recorded, justified** item (mandated by the clarified spec); the
> Dockview dependency itself was already recorded in S3 and is reused here with no addition.

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| **`DockTabs` a11y/keyboard layer + `dockDrag` bounding guards on Dockview** | Dockview tab headers are plain `div`s with no tablist semantics and pointer-only drag (FR-012/FR-018 risk), and the engine permits float/deep-nesting/whole-group drag the clarified spec excludes (FR-015). The decision is to **build the accessible tab layer + bound the drag on top of Dockview** (FR-012/FR-015/FR-018), not switch engines or defer a11y. | Using Dockview's raw tabs was rejected: no tablist ARIA, not keyboard-operable → violates §VI (NON-NEGOTIABLE). Leaving drag unbounded was rejected: it would expose float/deep-nesting/whole-group-drag that S4 explicitly defers (FR-015), breaking independent testability. Deferring the keyboard move command was rejected: drag is pointer-only, so without it relocation is inaccessible. |
