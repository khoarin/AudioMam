# Quickstart: Native Dockview Shell

Validation/run guide proving the native dock works end-to-end. Implementation details live in `tasks.md` (after `/speckit-tasks`). Behavior clauses are in `contracts/dock-shell.contract.md`.

## Prerequisites

- Repo bootstrapped; from `apps/web`: `pnpm install`
- Node + pnpm per repo toolchain; `dockview-react@^6.6.1` already a dependency

## Run the app

```bash
cd apps/web
pnpm dev          # start Vite dev server, open the workspace (post sign-in)
```

Expected on first load:
- Editor center; folderTree/search/clipbin as left tabs; effects/info/segment as right tabs; mixer along the bottom (first tab active in each group).
- Dock colours match the active light/dark theme with no flash of an unthemed dock.

## Manual validation (maps to contract clauses)

1. **Native docking (C1)** — Drag a left tab into the right group → it docks as a tab (native overlay shows). Drag a tab to the editor's edge → grid splits. Drag tabs to reorder. *No drop is blocked.*
2. **Floating (C2)** — Use the group's float control → group floats; move/resize it; re-dock it.
3. **Default tabs/controls (C3)** — Confirm native tab look and native maximize/float/close in the header.
4. **Theme (C4)** — Toggle app theme → dock re-themes instantly to the new tokens.
5. **Recoverable layout (C5)** — Open the View menu; uncheck Editor → it closes; re-check → it returns. Run **Reset layout** → default arrangement returns. Close every panel → re-add any via View menu (never stuck empty). Reload page → default arrangement.
6. **Accessibility (C6)** — Tab to a group's header actions; with keyboard only, Move the panel to another group, Float it, and Close it. Confirm a floating window announces a role + name (screen reader / axe).

## Automated tests

```bash
cd apps/web
pnpm test         # Vitest + RTL: view-menu add/remove, reset, theme token mapping, a11y (axe), header-menu keyboard
pnpm test:e2e     # Playwright: native drag-dock, split, tab reorder, float/re-dock, keyboard move/float/close
```

Expected outcomes:
- New/rewritten specs for native drag-dock, float, view-menu, reset, and keyboard a11y pass.
- Deleted-behavior specs (auto-hide, region collapse, drag-guard, custom tabs, move menu) are removed — suite is green with the reduced surface.
- axe reports **no violations** on the dock and the header actions menu (SC-006).

## Done signals

- All `contracts/dock-shell.contract.md` clauses pass (C1–C7).
- Deleted modules (see `plan.md`) are gone; `WorkspaceDock.tsx` has no `setConstraints` / `onWill*` guard / `locked` usage (C7 / SC-002).
- Reported dock UI issues no longer reproduce (SC-005).
