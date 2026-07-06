# Implementation Plan: Compact Tabs & Floating-Panel Actions Fix

**Branch**: `011-compact-tabs-float-fix` | **Date**: 2026-06-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/011-compact-tabs-float-fix/spec.md`

## Summary

Two **front-end-only** shell refinements on top of the delivered tabs (`008`) and float/auto-hide (`009`)
layers — **no back-end, data, routing, or new dependency**:

1. **Fix the floating-panel actions menu (US1, P1 — a defect).** The per-panel **`...` (panel options)**
   affordance (`PanelActionsMenu`, rendered on every group header via Dockview's
   `rightHeaderActionsComponent`) **renders on a floating window's header but its menu does not appear** when
   clicked. The dropdown opens **behind** Dockview's high-stacking floating container
   (`.dv-resize-container`) and/or the floating header's drag captures the pointer before the trigger opens.
   The fix makes the menu **open and render above the floating window**, and — per the clarification — the
   floating menu offers the **full docked action set**: Re-dock, Move-to-region, **and Auto-hide** (which
   re-docks the panel then collapses it to its edge strip).
2. **Compact tabs matching the mockup (US2, P2 — polish).** `DockTabs` currently render `px-3 py-1.5
   text-sm` with Dockview's filled-card active state; the mockup (`docs/mockup/edit-page.html`,
   `.tab{font-size:12px;padding:5px 6px}` + `.tab.on{border-bottom-color:info}`) is **smaller** with an
   **underline** active indicator. Tabs become compact (~12px text, tighter padding) with a subdued inactive
   / accent-underlined active treatment, **preserving all S4 tab behavior and a11y**.

**Decisive scope facts (clarified spec, `/speckit-clarify` Session 2026-06-25):**
- The floating `...` menu offers the **full docked action set incl. Auto-hide** (Q1/C). Auto-hide from a
  float **re-docks then collapses to the edge strip** (auto-hide acts on a docked panel) — FR-002.

**Technical approach.** Work lives in `apps/web` (React 19 + TS strict + Tailwind v4 + Dockview +
shadcn/ui, per `constitution-frontend.md`); both items extend existing S4/S5 shell files. The first task is a
**spike to confirm the floating-menu root cause** (stacking vs pointer-capture), because the fix differs:

- **Floating menu fix (FR-001/002/003).** In `PanelActionsMenu.tsx`: (a) stop the trigger from being
  swallowed by Dockview's floating-header drag — add `onPointerDown={stopPropagation}` (today only `onClick`
  is stopped); (b) ensure the dropdown content **stacks above the floating window** — Dockview's
  `.dv-resize-container` sits above the shadcn content's `z-50`, so raise the floating-context menu content
  above it (a stacking-layer class/token, or portal the content into the dock root so it is not trapped under
  the floating container's stacking context) — exact mechanism fixed by the spike. (c) **Add Auto-hide to the
  floating branch**: extend the menu so a floating panel shows Re-dock + Auto-hide + Move-to-region; the
  `doAutoHide` handler **re-docks first when the panel is floating, then calls `autoHide(panelId)`** (the
  store acts on a docked panel) — using the existing `redockTarget`/`floatPanel` + `autoHideStore` helpers,
  no new state. Keyboard/ARIA and `announce()` are unchanged (reuse).
- **Compact tabs (FR-004/005/006).** In `DockTabs.tsx`: swap `px-3 py-1.5 text-sm` for the compact
  mockup metrics (~`text-xs`/12px, ~`px-2 py-1`) and add the **underline active indicator**
  (`border-b-2 border-transparent`, active → an accent token e.g. `border-info` + `text-foreground`,
  inactive → `text-muted-foreground`), keeping the focus ring, roving tabindex, `truncate`, and all keyboard
  behavior. If Dockview's theme still paints a filled active-tab card that fights the underline, soften the
  active/inactive tab background in `styles/dockview-theme.css` (the existing `--dv-*`→token mapping) so the
  **underline is the active indicator** — uniform in both themes, no raw values (§VIII). Contrast for the
  smaller text is re-checked (§VI).

Verification is **test-first** (Principle VIII): **RTL** asserts the `PanelActionsMenu` floating branch now
offers Re-dock + Auto-hide + Move and that Auto-hide-from-float re-docks then auto-hides (via the stores),
and that the trigger stops pointer-down propagation; **Playwright** proves the real defect is gone (float →
click `...` → menu **visible** above the window → Re-dock / Auto-hide work) and the compact-tab appearance +
behavior + both-theme axe. jsdom has no Dockview floating DOM or layout, so the **stacking/visibility and
pixel metrics are Playwright-verified**, ARIA/handler logic is RTL-verified (the project's split). All
S2–S6 tests stay green (FR-008). See [research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), and [quickstart.md](quickstart.md).

> **Dependency on Sprint 4/5 — host is merged & wired.** This builds on `DockTabs.tsx` (S4 tab a11y layer),
> `PanelActionsMenu.tsx` + `floatPanel.ts` + `autoHideStore.ts` + `floatingA11y.ts` (S5 float/auto-hide), and
> `styles/dockview-theme.css` (the `--dv-*`→token mapping). It **edits** these in place — no new module,
> store, dependency, or flag. (Recorded per Principle VII.)

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end code.**

**Primary Dependencies**: All existing — React 19, Vite, **Tailwind v4**, **`dockview-react@^6.6.1`**,
**shadcn/ui** (`dropdown-menu`, `button`), **lucide-react**, **Zustand** (`autoHideStore`), **react-i18next**
en/vi, **Vitest/RTL** + **vitest-axe**, **Playwright** + **@axe-core/playwright**. **No new dependency.**

**Storage**: **None.** No persistence, no store-shape change — the fix reuses the session-only `autoHideStore`
and Dockview runtime layout; the tab change is pure presentation.

**Testing**: **Vitest + RTL + vitest-axe** (jsdom) for the actions-menu logic/ARIA and tab structure;
**Playwright + @axe-core/playwright** for the real floating-window menu visibility, the float→re-dock/
auto-hide journeys, and the compact-tab appearance in both themes. Test-first.

**Target Platform**: Modern evergreen desktop browsers; desktop-first ≥1024px (carried from S2).

**Performance Goals**: Menu open and tab render are instant; no audio/real-time path (Principle V N/A).

**Constraints**: **Two items** — (1) the floating `...` menu MUST **open above the floating window** with the
**full action set incl. Auto-hide** (auto-hide-from-float = re-dock then collapse), keyboard-operable and
dismissable; (2) **compact, underline-active tabs** matching the mockup, **no S4 tab-behavior regression**
(select/keyboard/drag-dock/overflow/truncation), AA contrast at the smaller size, themed via tokens. **No
S2–S6 regression** (FR-008). Viewport-bounded (no new beyond-viewport behavior).

**Scale/Scope**: Edits to ~3 shell files (`PanelActionsMenu.tsx`, `DockTabs.tsx`, possibly
`styles/dockview-theme.css`) + tests + doc-sync. No new endpoint, DB, audio, route, store, or dependency.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Each item is demoable: (US1) float a panel → click `...` → the menu appears and Re-dock/Auto-hide work; (US2) tabs visibly match the mockup's compact/underline style. Ships RTL + axe + Playwright tests + a manual quickstart. | PASS |
| II | Verified Against Standard Sample Media | **No audio** — UI polish/defect-fix; PCM/BWF/MPEG1L2 N/A. **Vietnamese** still exercised: compact tabs render vi/long labels with truncation (FR-006/SC-006). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | These fix/polish **already-shipped, always-on** S4/S5 behavior, so no new flag is warranted (gating a bug-fix would hide the fix); safety is the **zero-regression** gate — all S2–S6 tests stay green (FR-008) and the S6 `ToolbarCustomization` surfaces are untouched. | PASS |
| IV | Non-Destructive Editing | No audio/EDL. | PASS (N/A) |
| V | Performance Budgets | No real-time path; instant menu/tab render. | PASS (N/A) |
| VI | Repository Architecture & API-First | All under `apps/web`; **no API change** ⇒ no `docs/api/`. | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (compact tabs; floating `...` menu opens with the full action set). Records the S4/S5 host dependency. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: the spike, then the `PanelActionsMenu` floating-branch + pointer-down RTL, the auto-hide-from-float store transition, the compact-tab structure, both-theme axe, and the Playwright defect-gone + appearance journeys — written failing before the fix. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I Reuse before build.** Reuses the existing `PanelActionsMenu` (shadcn `DropdownMenu`), `floatPanel`/
  `autoHideStore`/`redockTarget` helpers, the `DockTabs` a11y layer, and the `dockview-theme.css` token
  mapping — pure in-place edits, no new module/dependency.
- **§II** Strict TS; the added Auto-hide-from-float handler and any stacking helper are typed; no `any`.
- **§III** No server-state change; `autoHideStore` reused as-is (session-only). No new store.
- **§VI / a11y (NON-NEGOTIABLE).** The menu stays keyboard-operable with menu semantics; the fix must not
  regress focus/Escape/announce; the floating window keeps its `role="dialog"`+label (`floatingA11y`).
  Compact tabs keep `role="tab"`/roving-tabindex/focus-ring and **AA contrast at the smaller size** (re-checked,
  both-theme axe).
- **§VII** Any new strings via react-i18next (the Auto-hide label already exists: `shell.autohide.command`).
- **§VIII Styling (NON-NEGOTIABLE).** Tab metrics + underline use Tailwind v4 semantic tokens (`text-xs`,
  `border-info`/`text-muted-foreground`); the menu stacking fix uses a token/utility (no raw z-index magic
  beyond a documented layer); any Dockview active-tab background change stays in the `--dv-*`→token mapping.
  No raw palette/hex.
- **§IX** RTL for menu logic/ARIA and tab structure; Playwright for floating-window menu visibility, the
  float journeys, and pixel/appearance (jsdom has no Dockview floating DOM/layout).
- **§XV / §XV.a** Compact tabs stay **calm, minimal, flat**; the active tab must remain **clearly
  discoverable** (the accent underline + contrast) — minimalism must not make the active tab ambiguous.

**Result**: No constitution violations. The only judgment call — **not** putting the fix behind a feature
flag — is justified: this repairs/polishes already-accepted always-on behavior, so the zero-regression test
suite (not a flag) is the correct safety mechanism (Principle III). No new dependency, store, or API.

## Project Structure

### Documentation (this feature)

```text
specs/011-compact-tabs-float-fix/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — root-cause spike (stacking vs pointer-capture), auto-hide-from-float, compact-tab metrics/underline, theme-css interaction, testing split
├── data-model.md        # Phase 1 — no new entities; the affected presentation (tab visual states) + reused float/auto-hide state
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (float→…→menu visible→re-dock/auto-hide; compact/underline tabs; vi; both-theme; no regression)
├── contracts/
│   └── tabs-float-actions-ui.md   # front-end UI contract: floating actions menu (open above window, full action set, dismiss, keyboard) + compact tab presentation + no-regression
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated; 16/16)
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

**Bold** = changed in this feature. Front-end only; no back-end touch. *(S4/S5)* = the merged layers edited.

```text
docs/
└── architecture/
    └── overview.md                      # UPDATED (doc-sync) — compact/underline tabs; floating `...` menu opens with the full action set (Re-dock / Move / Auto-hide)

apps/web/
├── package.json                         # UNCHANGED — no new dependency
├── src/
│   ├── features/
│   │   └── shell/
│   │       ├── PanelActionsMenu.tsx     # UPDATED (S5) — trigger onPointerDown stopPropagation (don't let the floating-header drag eat the click); content stacks ABOVE the floating window (FR-001); floating branch adds Auto-hide (+ keeps Re-dock/Move); doAutoHide re-docks first when floating, then autoHide() (FR-002)
│   │       ├── DockTabs.tsx             # UPDATED (S4) — compact metrics (~12px text, tighter padding) + underline active indicator (accent token), subdued inactive; keep role/roving-tabindex/focus-ring/truncate (FR-004/005/006)
│   │       ├── floatPanel.ts            # REUSED (S5) — isFloating / redockTarget / canAutoHide helpers
│   │       ├── autoHideStore.ts         # REUSED (S5) — autoHide() (session-only); no shape change
│   │       ├── floatingA11y.ts          # REUSED (S5) — floating window role/label unchanged
│   │       └── WorkspaceDock.tsx        # REUSED (S5) — already wires PanelActionsMenu via rightHeaderActionsComponent on every header (incl. floating); unchanged
│   └── styles/
│       └── dockview-theme.css           # UPDATED (if needed) — soften the active-tab card background so the underline reads as the active indicator; both themes, token-mapped (FR-005/007)
├── tests/
│   └── shell/
│       ├── panelActionsMenu.test.tsx    # UPDATED (S5) — floating branch offers Re-dock + Auto-hide + Move; Auto-hide-from-float re-docks then auto-hides (store assertions); trigger stops pointer-down
│       └── DockTabs.test.tsx            # UPDATED (S4) — active tab carries the underline-active indicator; inactive subdued; compact size; role/keyboard/truncate unchanged
└── e2e/
    ├── panel-float.spec.ts              # UPDATED (S5) — float → click `...` → menu is VISIBLE above the window (defect gone) → Re-dock; Auto-hide-from-float → strip
    └── theme-and-shell.spec.ts          # UPDATED (S5) — compact/underline tabs render + audit clean in both themes; tab behavior preserved
```

**Structure Decision**: Stay within the five-bucket layout; all code under `apps/web/features/shell/` (and
the shared `apps/web/src/styles/dockview-theme.css`), **editing the merged S4/S5 files in place** rather than
adding modules. No new store/dependency/flag/API; the fix reuses the float/auto-hide helpers and the tab
a11y layer. Router and back-end untouched.

## Complexity Tracking

> No constitution violations and no added complexity beyond in-place edits to merged S4/S5 files. No table
> required.
