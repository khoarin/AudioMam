# Implementation Plan: Native Dockview Shell (Remove Custom Dock Layer)

**Branch**: `012-dockview-native-shell` | **Date**: 2026-06-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-dockview-native-shell/spec.md`

## Summary

The workspace dock area is built on a large bespoke layer that overrides Dockview (forced four-region geometry via min/max constraints, drag/drop guards, a custom auto-hide rail + peek overlay, custom collapse controls, custom move menus, custom tab components, custom floating-group a11y decoration). This layer is the source of the dock's UI issues. This feature **deletes that layer** and rebuilds the dock on Dockview's documented built-ins: native panels/groups, native drag-and-drop docking, native floating groups, default tabs with native header controls, and a built-in theme remapped to the app's semantic tokens. The only customization retained is a **minimal keyboard/ARIA layer** (sanctioned by constitution §VI and §I) and a **view-menu add/remove** path that recovers closed panels. Layout is in-memory only (persistence deferred). The Editor becomes an ordinary native panel (no pinning).

## Technical Context

**Language/Version**: TypeScript 5.x, React 19.2

**Primary Dependencies**: `dockview-react ^6.6.1` (docking engine), Zustand 5 (view-menu panel visibility — session only), react-i18next (panel titles), Tailwind CSS v4 + shadcn/ui (chrome + theme tokens)

**Storage**: N/A — layout is in-memory (owned by Dockview at runtime); no persistence this feature (FR-007)

**Testing**: Vitest + React Testing Library (state, ARIA, view-menu, theme token mapping); Playwright (drag-dock geometry, float, splitter resize) — per constitution §IX (jsdom has no layout engine)

**Target Platform**: Modern evergreen browsers (web client under `apps/web`)

**Project Type**: Web (single React frontend)

**Performance Goals**: Dock interactions stay smooth (native engine handles geometry); dock themed on first paint (no flash of unthemed dock — SC-004)

**Constraints**: WCAG 2.1 AA keyboard/ARIA (§VI, non-negotiable); minimal/flat visual design (§XV); theme only via `--dv-*` → semantic tokens, no raw hex / forked CSS (§VIII); no cross-reload persistence (constitution §I, FR-007)

**Scale/Scope**: 8 product panels (folderTree, search, clipbin, editor, effects, info, segment, mixer) across the dock; ~15 dock-internal modules to delete/simplify; chrome (app bar, toolbar, status bar, side nav) untouched

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Status |
|-----------|------|--------|
| §I Component Architecture — Dockview adopted, **engine confined to dock area**, "reuse before build" | Rebuild dock on native Dockview; delete bespoke overrides; chrome stays bespoke shadcn (FR-010) | ✅ PASS — this feature *increases* compliance by removing hand-rolled docking behavior |
| §I State — layout owned by engine (single source of truth), Zustand session-only, **no `persist`** | Dockview owns the live layout; Zustand holds only view-menu visibility; no persistence (FR-007) | ✅ PASS |
| §II Type Safety | Panel `params` typed (`DockPanelParams`); no `any` leaks | ✅ PASS |
| §VI Accessibility (NON-NEGOTIABLE) | Retain a minimal keyboard/ARIA layer (FR-012): keyboard move/float/close + floating-window role/name; verify native splitter ARIA, supplement if short | ✅ PASS — sanctioned exception, explicitly required |
| §VIII Styling (NON-NEGOTIABLE) | Theme via `--dv-*` → semantic tokens (keep `dockview-theme.css` mapping), no raw hex/forks; respect `prefers-reduced-motion` | ✅ PASS |
| §VII i18n | Panel titles via `shell.panel.*` i18n keys | ✅ PASS |
| §IX Testing (test-first) | RTL for state/ARIA/view-menu, Playwright for drag/float/resize; write red first | ✅ PASS |
| §XV Minimal Visual Design | Built-in theme remapped to neutral tokens; flat, low-chrome dock | ✅ PASS |

**Result**: No violations. The retained keyboard/ARIA layer is not a complexity violation — it is mandated by §VI and explicitly sanctioned by §I ("build a keyboard/ARIA layer on top if [the engine] falls short"). Complexity Tracking table not required.

## Project Structure

### Documentation (this feature)

```text
specs/012-dockview-native-shell/
├── plan.md              # This file
├── research.md          # Phase 0 — native-Dockview decisions
├── data-model.md        # Phase 1 — runtime entities (Panel, Group, Default Arrangement, visibility)
├── quickstart.md        # Phase 1 — validation/run guide
├── contracts/
│   └── dock-shell.contract.md   # UI/behavioral contract for the native dock
└── checklists/
    └── requirements.md  # Spec quality checklist (already complete)
```

### Source Code (repository root)

```text
apps/web/src/features/shell/
├── WorkspaceDock.tsx        # REWRITE — native dock: register components, build default arrangement, theme host
├── dockPanels.tsx           # KEEP — component map + typed params (drop PanelBodyById peek helper)
├── panelRegistry.ts         # SIMPLIFY — panel list + default arrangement; drop REGION_DEFAULTS, float/auto-hide helpers
├── panelLayoutStore.ts      # SIMPLIFY — view-menu visibility only; drop region collapse/size state
├── ViewMenu.tsx             # KEEP — drives native add/remove of panels (FR-009)
├── DockPanelActions.tsx     # NEW (small) — rightHeaderActions a11y menu: keyboard move/float/close (FR-012)
├── floatingA11y.ts          # SLIM — floating-group role/name decoration only (FR-012)
├── types.ts                 # PRUNE — remove region-collapse/drag/auto-hide/float vocab; keep PanelId/PanelDefinition + chrome types
├── WorkspaceShell.tsx       # KEEP — unchanged (chrome + <WorkspaceDock/>)
├── AppBar/Toolbar/StatusBar/SideNav/Customize* /commandRegistry/toolbarStore/icon*  # KEEP (chrome, FR-010)
└── (DELETE) dockDrag.ts, DockTabs.tsx, PanelActionsMenu.tsx, PanelMoveMenu.tsx,
             RegionCollapseControl.tsx, AutoHideRail.tsx, PeekOverlay.tsx, autoHideStore.ts,
             floatPanel.ts, DockRegion.tsx

apps/web/src/styles/
└── dockview-theme.css       # KEEP — `--dv-*` → semantic-token mapping (the §VIII pattern)

apps/web/tests/shell/ , apps/web/tests/a11y/ , apps/web/e2e/
└── DELETE specs covering removed behavior (auto-hide, region collapse, drag-guard, custom tabs, move menu);
   ADD/REWRITE: native drag-dock, native float, view-menu add/remove, reset-to-default, keyboard a11y, theme tokens
```

**Structure Decision**: Single React frontend (`apps/web`). All changes are inside `features/shell/` (dock area) plus its tests and the theme CSS. App chrome and routing are untouched (FR-010). The dock-internal modules listed under DELETE implement the bespoke layer FR-003 removes; the KEEP/SIMPLIFY set is the minimum that maps directly to documented Dockview APIs plus the §VI-mandated a11y layer.

## Default Arrangement (resolves the deferred planning detail)

Built natively with plain `api.addPanel(...)` calls (no `setConstraints`, no `locked`, no guards), preserving today's familiar layout from `panelRegistry`:

| Group | Panels (tabs, first active) | How it's added |
|-------|------------------------------|----------------|
| Center | `editor` | first panel (anchor) |
| Left | `folderTree`, `search`, `clipbin` | `addPanel({ position: { referencePanel: 'editor', direction: 'left' } })`, rest `within` |
| Right | `effects`, `info`, `segment` | `direction: 'right'` off editor, rest `within` |
| Bottom | `mixer` | `direction: 'below'` |

Reset-to-default (FR-008) = `api.clear()` then re-run this build. Same routine runs on first load (FR-007). View-menu toggles call `api.addPanel`/`panel.api.close()` to honor FR-009.

## Complexity Tracking

No constitution violations — table intentionally omitted.
