# Implementation Plan: Float & Auto-hide Panels (Sprint 5)

**Branch**: `009-panel-float-autohide` | **Date**: 2026-06-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-panel-float-autohide/spec.md`

## Summary

Sprint 5 (re-prioritized roadmap `plan.md` v2, "Layout-first") adds the **third layer of panel
interactivity** on top of the now-merged Sprint 4 tabs/drag-dock shell (`008-panel-tabs-drag-dock`): the
user can **float a single docked panel into a movable, resizable window** that overlays the dock, **move /
resize / re-dock** it, and **auto-hide** a docked left/right/bottom panel so it collapses to a thin edge
strip that **peeks** on hover/click and **pins** back. Floating is precisely the Dockview capability S4
adopted-but-disabled (`disableFloatingGroups`, S4 FR-015); S5 **enables and bounds** it. Auto-hide has
**no native Dockview support** — it is the sprint's **build-the-gap-on-top-of-Dockview** layer (the S5
analogue of S4's `DockTabs` a11y layer). Layout changes stay **session-only** (a full reload returns to
the S4 default); the **center Editor stays pinned and always-visible** (cannot float or auto-hide). This
is **front-end only** — no back-end, API, audio, or data change, and **no new dependency**.

**Decisive scope facts (from the clarified spec — five recorded decisions across three `/speckit-clarify`
sessions):**
- **Float is viewport-bounded** (Q1). A floated panel is a movable + resizable window **clipped to the
  shell's main area** (Dockview floating groups, bounded to the container); true OS-window-level /
  beyond-viewport floating and multiple detached browser windows are **out of scope** (deferred; the
  multiple-editor-windows story is S43) — FR-002/FR-016.
- **Auto-hide is in scope, P3, and acts on a single panel** (Q2 + Q4). Auto-hide pulls **one panel** out
  of its S4 tab group into its **own labelled edge strip** (vertical for left/right, horizontal for
  bottom); the former group **keeps its remaining tabs and stays docked**; each auto-hidden panel has its
  own strip; the **last** panel auto-hidden out of a region collapses that region (FR-009/FR-003). The
  center Editor is excluded (FR-012).
- **Float is invoked by an explicit tab-header affordance only** (Q3). Float comes from an explicit,
  keyboard-reachable command on the panel's tab actions menu; **dragging a tab out of the dock to float is
  NOT wired** (deferred, FR-016) — keeping the surface minimal, accessible, and free of extra drag-cancel
  edge cases.
- **No-drag re-dock returns to the S3/S4 default region/group** (Q3-redock); a **drag** re-dock lands
  wherever the user drops it via the S4 drop preview (FR-005/FR-006).
- **Peek is hover-transient / click-sticky** (Q5). A hover-revealed peek slides back on pointer-leave; a
  click-revealed peek is **sticky** until click-outside / Escape / re-trigger, and never closes merely on
  pointer-leave (FR-010).

**Technical approach — extend the merged S4 Dockview host; zero new dependencies.** `dockview-react@^6.6.1`
is already installed (S3) and the host (`WorkspaceDock`) is fully wired with `DockTabs`, `PanelMoveMenu`,
`dockDrag` guards, and the token-mapped `dockview-theme.css`. Work lives in `apps/web` (React 19 + TS
strict + Tailwind v4 + shadcn/ui + TanStack Query + react-i18next + Zustand, per `constitution-frontend.md`):

- **Enable floating, keep it bounded (FR-001/002/008).** Today the host passes **`disableFloatingGroups`**
  (floating fully off). S5 **removes it** so the floating-group API is available, then bounds the surface:
  **float a single panel** via `api.addFloatingGroup(panel, { position, width, height })` (per-panel float,
  FR-001); floats are **clipped to the dock container** (Dockview's default floating bounds — verified by a
  spike, FR-002); **only the explicit command creates a float** — any native drag-to-float overlay zone is
  suppressed through the existing `onWillShowOverlay` guard so drag-out-to-float stays unwired (FR-016).
  Multiple floats are independent Dockview floating groups with engine-managed stacking, most-recent on top
  (FR-008).
- **Float lifecycle (FR-004/005/006/007).** Move (drag the float header) and resize (drag its edges) are
  **native** Dockview floating-group behavior, clamped to the container (FR-002/FR-004). **Re-dock by drag**
  reuses the **S4 drop preview + `dockDrag` guards** (dock beside / join as tab; FR-005). **Re-dock by
  command** (no drag) returns the panel to its **S3/S4 default region/group** via a new `floatPanel.ts`
  helper that reuses the registry default placement (FR-006). A re-dock drag released off-zone / on Esc
  leaves the panel floating (native overlay cancel; FR-007).
- **Auto-hide — the build-the-gap layer (FR-009/010/011).** Dockview has **no auto-hide**, so S5 builds it
  on top (the constitution explicitly blesses "build a layer on top if it falls short"). Auto-hiding a
  panel **removes it from its Dockview group** (the group keeps its other tabs; an emptied region collapses
  per S3/S4) and records it in a **new session-only `autoHideStore`** slice (panelId → edge, origin
  region/group, peek mode). A bespoke **`AutoHideRail`** renders the thin labelled strip(s) at the dock
  edge — vertical on the left/right, horizontal on the bottom — as **shell chrome outside the engine**
  (§I "confine the engine to the dock area"). A bespoke **`PeekOverlay`** renders the auto-hidden panel's
  **body** (reusing the same `dockPanels` body-by-id) as an overlay: **hover → transient** (closes on
  pointer-leave), **click → sticky** (closes on click-outside / Escape / re-trigger; FR-010). **Pin**
  removes the panel from `autoHideStore` and **re-adds it to its S3/S4 default group** in the dock (FR-011).
- **Pin the center (FR-012).** The Editor is already pinned by the S4 drag guards (`onWillDragPanel`
  rejects dragging the Editor out; `onWillShowOverlay` rejects tab-drops onto it). S5 additionally **omits
  the Float and Auto-hide commands for the Editor** (the tab actions menu is already not rendered for
  `editor`), so the Editor can never be floated or auto-hidden and the center is never without it.
- **Accessibility (FR-013/FR-018 — the headline risk, again).** Dockview's floating chrome and (by
  definition) the bespoke auto-hide layer need ARIA/keyboard work. S5 supplies: **keyboard-reachable Float
  / Re-dock / Auto-hide / Pin commands** on the existing tab actions menu (extending `PanelMoveMenu` →
  `PanelActionsMenu`); a **window/dialog role + labelled close/re-dock control** on each floating group
  (built on top of Dockview's floating header via the custom header-actions slot); a **keyboard-operable
  `AutoHideRail`** (focusable strip buttons, Enter = sticky peek) and **`PeekOverlay`** (focus moves in,
  Escape closes, focus returns); and **announcements** (floated / re-docked / auto-hidden / revealed /
  pinned) via the existing `announce()` live region. A **Playwright + axe spike is the first task** to
  confirm the floating-window role and the auto-hide keyboard path; gaps are **built on top of Dockview**,
  never deferred (FR-018).
- **Theming (FR-014).** Extend the S3/S4 `dockview-theme.css` token-mapping to the **floating-group**
  `--dv-*` variables (floating window border, header, resize handles, shadow) in both themes; the bespoke
  `AutoHideRail` and `PeekOverlay` are styled with **Tailwind v4 semantic tokens** like the rest of the
  bespoke chrome. No raw palette values (§VIII).
- **State (§III).** Dockview stays the **single source of truth** for docked + floating layout (groups,
  tab order, splits, float position/size) — **not** mirrored into Zustand. The **new `autoHideStore`** owns
  exactly the auto-hidden panels that have *left* the engine (single ownership, not duplication) plus their
  peek mode; **session-only, no `persist`**. The reused `panelLayoutStore` (visibility/collapse/size) is
  unchanged. On mount/reload the dock rebuilds the S4 default and `autoHideStore` resets (FR-015).
- **i18n.** Extend the `shell.*` namespace (en + vi) with float/re-dock/auto-hide/pin command labels, the
  floating-window accessible name, strip labels, and peek hints; Vietnamese diacritics intact.

Verification is **test-first** (Principle VIII): Vitest + RTL for the `PanelActionsMenu` commands, the
`autoHideStore` transitions, `AutoHideRail` keyboard, `PeekOverlay` hover-transient vs click-sticky, and
the `floatPanel` re-dock-to-default helper; **vitest-axe** in **both themes** (floating chrome + strip +
peek); and **Playwright** E2E for float → move → resize → re-dock (drag and command), multiple-float
stacking, re-dock cancel, auto-hide on left/right/bottom, hover-transient + click-sticky peek, pin,
last-tab region collapse, and **reload → reset-to-S4-default**. All S2/S3/S4 tests must keep passing
(FR-017). See [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), and
[quickstart.md](quickstart.md).

> **Dependency on Sprint 4 — host is merged & wired.** S5 builds on the merged S4 Dockview host:
> `WorkspaceShell.tsx` renders `<WorkspaceDock/>`; `WorkspaceDock.tsx`, `dockPanels.tsx`, `DockTabs.tsx`,
> `PanelMoveMenu.tsx`, `dockDrag.ts`, `panelRegistry.ts`, `panelLayoutStore.ts`, `announce.ts`, and
> `styles/dockview-theme.css` all exist and operate. In that host today, **floating is off**
> (`disableFloatingGroups`), the Editor is pinned via drag guards, co-located panels are one tab group per
> region, and single-panel drag-to-dock is enabled and bounded. S5 **extends this host** (remove
> `disableFloatingGroups`, add the float/auto-hide commands and the bespoke auto-hide layer) rather than
> re-deriving it. (Recorded per Principle VII so the sequencing is explicit; not a scope change.)

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end code**
this sprint.

**Primary Dependencies**: All existing — React 19, Vite, **Tailwind v4** (`@theme`, S1 semantic +
editor-ready tokens), **shadcn/ui** vendored under `@/components/ui` (incl. `dropdown-menu`, `button`,
`tooltip`), **lucide-react**, **TanStack Query** (the `Editor` flag), **Zustand**, **react-i18next**
en/vi, `cva`/`clsx`/`tailwind-merge`, **MSW** + **Vitest/RTL** + **vitest-axe** (jsdom), **Playwright** +
**@axe-core/playwright**, and **`dockview-react@^6.6.1` (MIT)** — already installed in S3, **no new
dependency in S5**. Reuses the S4 shell building blocks (`WorkspaceDock`, `dockPanels`, `DockTabs`,
`PanelMoveMenu`, `dockDrag`, `panelRegistry`, `panelLayoutStore`, `announce`, `dockview-theme.css`) and the
panel bodies (`EditorPanel`, `PanelPlaceholder`).

**Storage**: **None.** Docked + floating layout (groups, tab order, splits, float position/size) is
**Dockview-owned in-memory** runtime state; the new `autoHideStore` and the reused `panelLayoutStore` are
**session-only Zustand** (no `persist`). **No `toJSON` persistence, no browser storage, no DB** (FR-015).
The only persisted preference remains the theme (existing `themeStore`).

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme a11y audit; **Playwright** + **@axe-core/playwright** for float-move-resize-redock and
auto-hide/peek/pin journeys. Test-first. jsdom has no layout engine, so **pixel-accurate float
drag/resize, viewport clamping, and peek positioning are verified in Playwright**; RTL asserts command
behavior, `autoHideStore` transitions, the floating-window role/label, strip keyboard, and peek
transient/sticky logic — not computed pixel geometry.

**Target Platform**: Modern evergreen desktop browsers. **Desktop-first — primary ≥1024px**; below 1024px
the shell **scrolls** (carried from S2/S3/S4).

**Performance Goals**: Float drag/resize and peek reveal must feel smooth (~60fps, no perceptible jank)
and honor `prefers-reduced-motion` (peek slide). No audio/real-time path, so Principle V latency budgets
don't apply.

**Constraints**: **Two capabilities** — viewport-bounded single-panel **float** (move/resize/re-dock) +
single-panel **auto-hide** (collapse-to-edge / hover-transient & click-sticky peek / pin). **Bounded
surface** (no OS-window/beyond-viewport float, no multiple detached windows, no drag-out-to-float, no
toolbar customization, no persistence — FR-016). **Center Editor pinned** — cannot float or auto-hide
(FR-012). **No-drag re-dock → S3/S4 default**; **drag re-dock → drop target** (FR-005/006). **Dockview
floating chrome themed via token-mapping**, bespoke strip/peek via semantic tokens, uniform light/dark, no
raw values (FR-014). **Keyboard-operable float/re-dock/auto-hide/pin + floating-window role/label +
keyboard strip/peek** (FR-013/FR-018) — build the gap on top of Dockview. **Vietnamese/UTF-8 + long
labels** intact (FR-017/SC-010). **No S2/S3/S4 regression** (FR-017).

**Scale/Scope**: One dock area (the S4 Dockview grid), now with **floating enabled+bounded** and a
**bespoke auto-hide layer** (`AutoHideRail` strips on three edges, `PeekOverlay`, `autoHideStore`), the
**`PanelActionsMenu`** (extends `PanelMoveMenu`: + Float / Re-dock / Auto-hide / Pin), a `floatPanel.ts`
helper module, a floating-window a11y wrapper, the extended Dockview→token theme mapping (floating chrome),
and i18n additions. **8 existing panels** unchanged; no new endpoint, DB, or audio.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Demoable end-to-end: after sign-in the user floats a panel (e.g. Effects) via its tab command, moves/resizes the float (clamped to the shell), re-docks it by drag and by command, auto-hides a left/right/bottom panel, peeks it by hover (transient) and click (sticky), pins it back, and a reload resets to the S4 default. Ships RTL + axe + Playwright tests and a manual quickstart. Smallest viable slice on the merged S4 host; no back-end. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — interactivity on placeholder panels; PCM/BWF/MPEG1L2 gate N/A. **Vietnamese Unicode** still exercised: float command labels, floating-window names, strip labels, peek hints render in vi intact (FR-017/SC-010). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | Editor panel content stays behind the existing `Editor` flag (unchanged). S6–S7 engine capabilities + beyond-viewport float stay **disabled** (FR-016) so no unfinished interaction leaks. **No S2/S3/S4 regression** (FR-017): all prior shell tests stay green; resize, show/hide, collapse/expand, the View menu, tabs, drag-dock, and the always-on center keep working alongside float + auto-hide. | PASS |
| IV | Non-Destructive Editing | No audio editing/EDL this sprint. | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time audio path. Interaction smoothness (≈60fps float drag/resize + peek, reduced-motion honored) is the relevant target; latency budgets attach to the editor engine (S18+). | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work under `apps/web`. **No new/changed HTTP API** ⇒ no `docs/api/` change. | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (panels can float + auto-hide; center pinned; auto-hide is the build-on-top layer; session-only). Records the merged S4 host dependency and the bounded-float / build-the-gap decisions. No API contract change. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: the float/re-dock/auto-hide/pin command RTL, `autoHideStore` transitions, `AutoHideRail` keyboard, `PeekOverlay` transient/sticky, `floatPanel` re-dock helper, both-theme axe, and the Playwright float + auto-hide journeys are written and seen failing before implementation; the a11y spike is task 1. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I Reuse before build / Adopted layout engine (Dockview).** S5 reuses Dockview's **own** floating
  groups for float/move/resize/re-dock (reuse-before-build) — **no new dependency**. The constitution's
  Dockview rule explicitly anticipates "tabs / drag-dock / **float** / serialization … on the roadmap" and
  "**build a … layer on top if it falls short**" — exactly the auto-hide layer (Dockview has no auto-hide)
  and the floating-window a11y wrapper. The bespoke `AutoHideRail`/`PeekOverlay` are **shell chrome at the
  dock edges**, honoring "**confine the engine to the dock area**." Path aliases used (`@features`,
  `@components`, `@lib`, `@i18n`, `@/`).
- **§II** Strict TS, no `any`; float state, auto-hide edge/peek-mode, and re-dock target types are
  explicitly typed; discriminated unions for peek mode (`none | hover | sticky`) and float/dock placement.
- **§III** Server state unchanged (only the `Editor` flag via TanStack Query). **Dockview owns the docked +
  floating layout — NOT duplicated into Zustand.** The **new `autoHideStore`** holds only panels that have
  *left* the engine (single ownership) + peek mode, with selectors, immutable updates, **no `persist`**
  (session-only, FR-015). The reused `panelLayoutStore` is unchanged.
- **§VI / a11y (NON-NEGOTIABLE).** Float/re-dock/auto-hide/pin are keyboard-reachable commands; each
  floating group exposes a **window/dialog role + labelled close/re-dock control**; the `AutoHideRail` is
  keyboard-operable (focusable strip buttons, Enter = sticky peek) and `PeekOverlay` traps/returns focus
  with Escape-to-close; every state change is announced; visible focus; reduced-motion honored;
  **axe-gated in both themes** (floating chrome + strip + peek). Where Dockview falls short, the S5 layer
  supplies it (FR-018).
- **§VII** All strings via react-i18next (`shell.float.*`, `shell.redock.*`, `shell.autohide.*`,
  `shell.peek.*`), en + vi.
- **§VIII Styling (NON-NEGOTIABLE).** Tailwind v4 semantic tokens for the bespoke strip/peek/commands;
  Dockview floating chrome themed by **mapping `--dv-*` variables to semantic tokens** via the permitted
  CSS-variable pattern (extending S3/S4's `dockview-theme.css`). No raw palette/hex, no inline style for
  token-expressible values.
- **§IX** RTL user-centric tests; MSW at the `GET /features` boundary; cover the commands, store
  transitions, strip keyboard, peek transient/sticky, theme; Playwright for float drag/resize/clamp/redock
  and auto-hide/peek/pin/reload journeys. jsdom has no layout engine → geometry/float/peek-position in
  Playwright, state/ARIA in RTL (the constitution's explicit guidance).
- **§XV / §XV.a** Floating window chrome, auto-hide strips, peek overlays, and the new commands stay
  **calm, minimal, flat** and token-themed; the strip label, float header, and peek affordances remain
  **visibly discoverable** (hover/active/focus, adequate hit targets) per §XV.a — minimalism must not hide
  the float/peek affordances.
- **§XVI** Routing unchanged — the shell stays the index/layout route; **no route changes**, layout +
  float + auto-hide state is UI/engine state, not URL state. Per-route error boundary + 404 retained.

**Result**: No constitution violations. One item is **recorded, justified** rather than a violation: the
**auto-hide build-the-gap layer (`AutoHideRail` + `PeekOverlay` + `autoHideStore`) and the floating-window
a11y wrapper built on top of Dockview** (Dockview has no auto-hide and plain floating chrome; mandated by
FR-009–011/FR-013/FR-018 and explicitly blessed by the constitution's Dockview rule). No new dependency.
See Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. S5 **enables Dockview's native floating groups** (off in S4 via `disableFloatingGroups`) and
>    **bounds** them (single-panel float, viewport-clipped, command-only entry — no drag-out-to-float,
>    no beyond-viewport/OS windows) via configuration + the existing `onWillShowOverlay`/drag guards — not
>    by forking the engine.
> 2. **Auto-hide is built on top of Dockview** (the engine has none): a panel leaves the engine into a
>    bespoke edge strip + peek overlay, tracked in a new session-only store, re-added on pin. Single
>    ownership at any time (engine **or** `autoHideStore`), so §III's single-source-of-truth holds.
> 3. **The center stays always-visible** by keeping the S4 drag guards (Editor can't be dragged out / tab-
>    dropped onto) and **omitting Float/Auto-hide commands for the Editor** — configuration, not custom
>    geometry.
> 4. **Session-only**: float position/size are Dockview runtime; auto-hide state is the new store; neither
>    is serialized — both reset to the S4 default on reload (FR-015) — no `toJSON` persistence (that is
>    Workspaces, S7).

## Project Structure

### Documentation (this feature)

```text
specs/009-panel-float-autohide/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (enable+bound floating, float lifecycle/re-dock, auto-hide build-on-top, peek transient/sticky, command a11y + floating-window role, token theming of float chrome, no-persistence rebuild, testing)
├── data-model.md        # Phase 1 — front-end UI/engine state (FloatingPanel = Dockview-owned runtime; AutoHideEntry = new session store; PanelActionsMenu vocabulary; re-dock-to-default mapping); no persistence
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (float→move→resize→redock by drag & command; multi-float; cancel; auto-hide L/R/bottom; hover-transient & click-sticky peek; pin; last-tab collapse; reload reset; theme; vi; axe)
├── contracts/
│   └── panel-float-autohide-ui.md   # front-end UI contract: float lifecycle (bounded), re-dock, auto-hide+peek+pin, pinned-center, keyboard/ARIA + floating-window role, disabled caps, theming, no-regression, session/reset
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated)
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 5. Front-end only; no back-end touch.
Files marked *(S4)* are the merged Sprint 4 deliverables S5 depends on and extends.

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — panels float (bounded) + auto-hide (build-on-top); center pinned; session-only

apps/web/
├── package.json                          # UNCHANGED — dockview-react already present (added S3)
├── src/
│   ├── features/
│   │   └── shell/
│   │       ├── WorkspaceDock.tsx         # UPDATED (S4) — remove `disableFloatingGroups`; suppress native drag-to-float overlay; extend DockPanelActions (rightHeaderActionsComponent) to render PanelActionsMenu (docked + floating headers); render <AutoHideRail/> per edge + <PeekOverlay/>; wire float/redock/autohide/pin; floating header a11y slot; editor stays pinned (no float/autohide command)
│   │       ├── PanelActionsMenu.tsx       # RENAMED/EXTENDS PanelMoveMenu — adds Float / Re-dock (when floating) / Auto-hide / Pin commands alongside Move-to-region; keyboard reachable; not shown for Editor (FR-012)
│   │       ├── floatPanel.ts              # NEW — pure helpers: float options (addFloatingGroup position/size), re-dock-to-S3/S4-default mapping, command guards (single-panel, editor excluded) — unit-testable
│   │       ├── autoHideStore.ts           # NEW — session-only Zustand slice: auto-hidden panels (edge, origin region/group, peek mode); autoHide/peek(hover|click)/unpeek/pin/reset; NO persist (FR-015)
│   │       ├── AutoHideRail.tsx           # NEW — bespoke edge strip(s): vertical (left/right) + horizontal (bottom) labelled buttons for auto-hidden panels; keyboard-operable; triggers peek; token-styled chrome (FR-009/FR-013)
│   │       ├── PeekOverlay.tsx            # NEW — bespoke transient/sticky overlay rendering the auto-hidden panel body by id (reuses dockPanels body); hover→transient, click→sticky; Esc/click-outside dismiss; focus trap+return (FR-010/FR-013)
│   │       ├── DockTabs.tsx               # REUSED (S4) — tab rendering + tablist a11y unchanged; the actions menu lives in DockPanelActions (rightHeaderActionsComponent), not the tab component
│   │       ├── dockPanels.tsx             # UPDATED (S4) — export a body-by-id renderer the PeekOverlay reuses; floating-group title/i18n
│   │       ├── dockDrag.ts                # UPDATED (S4) — extend the overlay guard to suppress a native drag-to-float zone (FR-016); re-dock-by-drag reuses existing bounded rules
│   │       ├── panelRegistry.ts           # UPDATED (S4) — expose defaultPlacementOf(panelId) for re-dock/pin target (region + group); region/order already present
│   │       ├── panelLayoutStore.ts        # REUSED (S4) — visibility/collapse/size only; auto-hide tracked in the new autoHideStore (§III)
│   │       ├── announce.ts                # REUSED (S4) — live-region announcements for floated/re-docked/auto-hidden/revealed/pinned
│   │       ├── types.ts                   # UPDATED — AutoHideEdge, PeekMode (none|hover|sticky), FloatState, PanelAction; AutoHideEntry interface; FloatingPanel documented as Dockview-owned (derived)
│   │       ├── WorkspaceShell.tsx         # REUSED (S4) — already renders <WorkspaceDock/>; header/toolbar/status unchanged (FR-017)
│   │       ├── ViewMenu.tsx               # REUSED (S4) — show/hide still works; hiding a floating/auto-hidden panel removes it, re-show returns to default region/group (S3 FR-005)
│   │       ├── PanelMoveMenu.tsx          # SUPERSEDED by PanelActionsMenu (move-to-region logic retained inside it)
│   │       ├── RegionCollapseControl.tsx  # REUSED (S4)
│   │       ├── AppBar.tsx / Toolbar.tsx / StatusBar.tsx / DocumentTitle.tsx / WorkspaceSelector.tsx  # REUSED — bespoke chrome outside the engine (FR-017)
│   │       └── EditorPanel.tsx / SideNav.tsx / InspectorTabs.tsx / DockRegion.tsx  # REUSED — panel bodies unchanged
│   ├── components/
│   │   └── shell/
│   │       └── PanelPlaceholder.tsx      # REUSED — placeholder body, also rendered inside the PeekOverlay
│   ├── styles/
│   │   └── dockview-theme.css            # UPDATED (S4) — add floating-group --dv-* → token mappings (window border/header/resize/shadow), both themes (FR-014)
│   └── i18n/locales/
│       ├── en.json                       # + shell.float.*, shell.redock.*, shell.autohide.*, shell.peek.* (labels, window name, hints)
│       └── vi.json                       # + Vietnamese equivalents
├── tests/
│   ├── shell/
│   │   ├── panelActionsMenu.test.tsx     # NEW — Float / Re-dock / Auto-hide / Pin commands present, invoke the right action, announce; Editor shows none (FR-012)
│   │   ├── autoHideStore.test.ts         # NEW — autoHide → entry with edge+origin; peek(hover|click) sets mode; unpeek; pin removes; reset; no persist
│   │   ├── AutoHideRail.test.tsx         # NEW — strips render auto-hidden panels per edge; keyboard focus + Enter peeks (sticky); labels i18n
│   │   ├── PeekOverlay.test.tsx          # NEW — hover→transient (closes on leave), click→sticky (stays; Esc/click-outside close); renders panel body; focus return
│   │   └── floatPanel.test.ts            # NEW — float options; re-dock-to-default mapping (region+group); editor excluded; single-panel only (pure unit)
│   └── a11y/
│       └── shell.a11y.test.tsx           # UPDATED — axe audit incl. floating window chrome + auto-hide strip + peek overlay, BOTH themes
└── e2e/
    ├── panel-float.spec.ts                # NEW — float via command; move + resize clamped to shell; re-dock by drag (S4 preview) + by command (→ default); multiple floats stack; re-dock cancel keeps floating; Editor cannot float
    ├── panel-autohide.spec.ts             # NEW — auto-hide left/right/bottom → strip; hover peek transient; click peek sticky (Esc/outside closes); pin restores; last-panel region collapse; reload → S4 default
    └── theme-and-shell.spec.ts            # UPDATED (S4) — theme uniformity incl. floating + strip + peek chrome; S2/S3/S4 behavior preserved
```

**Structure Decision**: Stay within the constitution's five-bucket layout; all feature code under
`apps/web`, in `features/shell/` alongside the merged S4 host. **S5 extends the S4 `WorkspaceDock`**
(remove `disableFloatingGroups`, wire the float/auto-hide commands, render the bespoke auto-hide layer)
rather than adding a parallel host; **panel bodies are reused unchanged** (and re-rendered by the
`PeekOverlay`). The new `PanelActionsMenu` (extends `PanelMoveMenu`), `floatPanel` (float/re-dock helpers),
`autoHideStore` (session slice), `AutoHideRail` + `PeekOverlay` (the bespoke auto-hide layer), and the
floating-window a11y wrapper are the "build the gap" + bounding code the spec mandates. **Dockview owns the
docked + floating layout**; the new `autoHideStore` and reused `panelLayoutStore` stay session-only (no
persist, §III). Floating chrome is themed by **extending the token-mapping CSS** (§VIII-permitted); the
strip/peek use semantic tokens. The app bar, toolbar, and status bar remain bespoke and outside Dockview
(FR-017). Router and back-end are untouched.

## Complexity Tracking

> No constitution **violations**. One **recorded, justified** item (mandated by the clarified spec); the
> Dockview dependency itself was already recorded in S3 and is reused here with no addition.

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| **Auto-hide build-the-gap layer (`AutoHideRail` + `PeekOverlay` + `autoHideStore`) + floating-window a11y wrapper on Dockview** | Dockview has **no auto-hide** at all and renders plain floating chrome with no window role/label (FR-009–011/FR-013/FR-018 risk). The decision is to **build the auto-hide layer + floating a11y wrapper on top of Dockview** (the constitution's "build a layer on top if it falls short"), not switch engines or defer the requirement. The panel leaves the engine into a bespoke strip/peek tracked in a new session store (single ownership), and floating gets a window role + labelled re-dock control. | Forcing auto-hide through Dockview's floating groups was rejected: a float is a user-movable window, not an edge-anchored hover/sticky reveal — wrong affordance and worse a11y. Trusting Dockview's raw floating chrome was rejected: no dialog/window role or labelled re-dock control → violates §VI (NON-NEGOTIABLE). Deferring auto-hide was rejected: the clarified spec puts it in scope (Q2, P3). Mirroring Dockview's float tree into Zustand was rejected: §III single-source-of-truth (the store holds only panels that have *left* the engine). |
