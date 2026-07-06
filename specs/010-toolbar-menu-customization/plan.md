# Implementation Plan: Toolbar & Menu Customization (Sprint 6)

**Branch**: `010-toolbar-menu-customization` | **Date**: 2026-06-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-toolbar-menu-customization/spec.md`

## Summary

Sprint 6 (re-prioritized roadmap `plan.md` v2, "Layout-first") turns the **two placeholder command
surfaces** the Sprint 2 shell (`006-app-shell-dock-regions`) put in the two-tier header into a working,
**customizable command surface** — without touching the dock/panel model that S3–S5 built. The app bar's
**inert menu labels** (`file` / `edit` / `effects`, today one "not available" item each) become a
**functional main menu bar** of grouped commands with the S3 **View** menu folded in; the **inert toolbar
row** (today five hardcoded `InertControl` icons) becomes a **customizable toolbar** the user can **add /
hide / reorder** and whose buttons' **icons can be replaced from the built-in icon set**. The customization
**persists across reloads** as a client-side preference — exactly the way the S1 theme preference already
persists. This is **front-end only** — no back-end, API, audio, data, or routing change, and **no new
dependency** (the surfaces, shadcn primitives, lucide icon set, and persistence pattern all already exist).

**Decisive scope facts (from the clarified spec — four recorded decisions, `/speckit-clarify` Session
2026-06-24):**
- **Icon source = the built-in icon set** (Q1). Replacing a toolbar button's icon means **picking a
  different icon from the shell's existing lucide-react library**; **uploading/providing a custom image
  file is out of scope** (no upload/validation/storage pipeline) — FR-006/FR-015.
- **Toolbar is customizable; the menu bar structure is shipped/fixed** (Q2). Add / hide / reorder /
  replace-icon applies to **toolbar buttons only**; the main menu bar is a fixed, functional command
  surface (hosting the S3 View menu + command placeholders) and is **not** itself user-reorderable —
  FR-008/FR-015.
- **Persistence is client-side, per browser** (Q3). Toolbar customization is a **single persisted user
  preference** (localStorage, like the S1 theme) that survives reload; **server-side / per-user /
  cross-device sync and multi-named capture are out of scope** (deferred to Workspaces, S7) — FR-007.
- **Placeholder commands render disabled** (Q4). Transport / tool commands with no real action yet render
  as **visibly disabled (dimmed), non-interactive** controls with an accessible "not yet available" state
  and **cannot be invoked**; they become enabled when their real behavior lands in the editor sprints
  (S22+) — FR-010/SC-005.

**Technical approach — extend the merged S2 header; reuse everything; zero new dependencies.** Work lives
in `apps/web` (React 19 + TS strict + Tailwind v4 + shadcn/ui + lucide-react + react-i18next + Zustand, per
`constitution-frontend.md`). The two surfaces already exist as inert placeholders: `AppBar.tsx`
(`ShellMenuBar` over shadcn **`Menubar`** with `file`/`edit`/`effects` + a separate functional `ViewMenu`)
and `Toolbar.tsx` (`role="toolbar"` with hardcoded `InertControl` lucide buttons). S6 makes them real:

- **Command catalog (FR-001/FR-002/FR-010).** A new **`commandRegistry.ts`** (mirroring the existing
  `panelRegistry` pattern) declares every command exposed in the menu bar and the toolbar catalog: `id`,
  i18n `labelKey`, a **default icon** (a lucide component from the built-in set), a **menu group**
  (file/edit/effects/view/tools), and a **kind** — `placeholder` (no action yet) or `action` (real
  handler, e.g. the View toggles). Placeholder commands reuse the existing **`InertControl`** primitive
  (already a disabled/dimmed, non-interactive control) so FR-010/Q4 is satisfied by reuse, not new code.
- **Customizable toolbar + persistence (FR-002/003/004/006/007).** A new **`toolbarStore.ts`** — a Zustand
  slice wrapped in the **`persist` middleware** with localStorage key `audiomam-toolbar`, the **exact
  pattern `themeStore.ts` uses** — owns the customization: the **ordered list of shown command ids** and a
  **per-button icon override** (an icon id from the built-in set). Actions: `addButton`, `hideButton`,
  `reorder(move up/down)`, `setIcon`, `resetToDefault`. The default config (shown set + order) is **seeded
  from `commandRegistry`**, so a fresh browser shows the shipped default and `resetToDefault` restores it
  (FR-007/FR-014). `Toolbar.tsx` is **rewritten** to render from the store (icon = override ?? default;
  placeholders via `InertControl`), and exposes an explicit, keyboard-reachable **"Customize toolbar"**
  affordance (FR-005).
- **Customize UI (FR-002/003/004/005/006).** A new **`CustomizeToolbar.tsx`** (shadcn **`dialog`**, already
  vendored) lists **shown** buttons (each with hide + move-up/move-down + change-icon controls) and
  **available** (hidden) commands (each with add). Reorder is driven by **keyboard-operable move
  up/down controls** (not a pointer-only drag), so the whole flow has a keyboard path (FR-005/FR-012). A
  new **`IconPicker.tsx`** presents the **built-in icon set** (a curated lucide subset declared in
  `iconRegistry.ts`) as a keyboard-navigable grid; selecting writes the icon override (FR-006). "Reset to
  default" confirms before discarding (edge case).
- **Functional main menu bar (FR-008/FR-009/FR-010).** `AppBar.tsx`'s `ShellMenuBar` is extended: each
  top-level `MenubarMenu` renders its **grouped commands** from `commandRegistry` (placeholders as disabled
  `MenubarItem`s), the **View menu is folded into the menu bar** as a `MenubarMenu` (reusing the existing
  `ViewMenu` checkbox-toggle logic driving `panelLayoutStore` — no show/hide regression, FR-009), and a
  **"Customize toolbar…"** command opens `CustomizeToolbar` (keyboard reachable). The menu bar **structure
  stays fixed** (Q2) — only its command contents are wired.
- **Theming (FR-011).** All new chrome uses the **shadcn primitives already themed by the S1 tokens**
  (`Menubar`, `DropdownMenu`, `Dialog`, `Button`, `Tooltip`) plus **Tailwind v4 semantic tokens** — no raw
  palette/hex, no inline style for token-expressible values (§VIII). Restyles uniformly on theme toggle.
- **Accessibility (FR-012).** Menubar/menu/menuitem roles come from shadcn `Menubar`; the toolbar already
  carries `role="toolbar"`. The customize dialog traps/returns focus, the move/add/hide controls and the
  icon-picker grid are keyboard-operable, and every change (command invoked, button added / hidden /
  reordered, icon changed) is **announced** via the existing **`announce()`** live region. Visible focus,
  adequate hit targets, **axe-gated in both themes**.
- **i18n (FR-016).** Extend the existing `shell.*` namespace (en + vi) with the grouped command labels, the
  customize-UI strings, the icon-picker labels, and the reset confirmation; Vietnamese diacritics intact.
- **Feature flag & zero regression (FR-013).** The functional menu bar + customizable toolbar are gated by
  a new flag in the existing **TanStack-Query `GET /features`** mechanism (the same one the `Editor` flag
  uses); with the flag **off** the header behaves exactly as the S2 inert placeholders (current behavior),
  so S2–S5 stay green.

Verification is **test-first** (Principle VIII): Vitest + RTL for the `toolbarStore` transitions **and
persistence rehydrate** (jsdom has localStorage), the `Toolbar` render (config + disabled placeholders +
customize affordance), the `CustomizeToolbar` add/hide/keyboard-reorder/reset flows, the `IconPicker`
selection, and the menu bar grouped-commands + View fold-in + customize command; **vitest-axe** in **both
themes** (menu bar, toolbar, customize dialog, icon picker); and **Playwright** E2E for customize → reload
→ persists, replace-icon → reload → persists, menu-bar open + View toggle, disabled placeholder, reset,
Vietnamese labels, theme uniformity. All S2/S3/S4/S5 tests must keep passing (FR-013). See
[research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), and
[quickstart.md](quickstart.md).

> **Dependency on Sprint 2 — header is merged & wired.** S6 builds on the merged S2 shell: `AppBar.tsx`
> (the `Menubar`-based `ShellMenuBar` + the functional `ViewMenu`), `Toolbar.tsx` (`role="toolbar"` inert
> icons), `InertControl` (disabled-control primitive), `panelRegistry.ts` / `panelLayoutStore.ts` (View
> show/hide), `announce.ts` (live region), the vendored shadcn primitives, the lucide icon set, and the
> `themeStore` persistence pattern all exist and operate. S6 **extends these surfaces** (wire the menu
> commands, rewrite the toolbar to be store-driven, add the customize UI + persisted store) rather than
> re-deriving them. (Recorded per Principle VII so the sequencing is explicit; not a scope change.)

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). **No back-end code** this
sprint.

**Primary Dependencies**: All existing — React 19, Vite, **Tailwind v4** (`@theme`, S1 semantic tokens),
**shadcn/ui** vendored under `@components/ui` (incl. `menubar`, `dropdown-menu`, `dialog`, `button`,
`tooltip`), **lucide-react** (the built-in icon set for FR-006), **TanStack Query** (the `GET /features`
flag mechanism), **Zustand** (+ `persist` middleware, as used by `themeStore`), **react-i18next** en/vi,
`cva`/`clsx`/`tailwind-merge`, **MSW** + **Vitest/RTL** + **vitest-axe** (jsdom), **Playwright** +
**@axe-core/playwright**. Reuses the S2 header building blocks (`AppBar`, `Toolbar`, `ViewMenu`,
`InertControl`, `panelRegistry`, `panelLayoutStore`, `announce`) and the `themeStore` persistence pattern.
**No new dependency in S6.**

**Storage**: **Client-side `localStorage` only** — the new `toolbarStore` is a **persisted** Zustand slice
(`persist` middleware, key `audiomam-toolbar`), mirroring `themeStore`. It holds **UI-preference state
only** (shown command ids + order + per-button icon override) — **no PII, no server, no DB, no HTTP API**.
The only other persisted preference remains the theme. Distinct from the S3–S5 session-only layout stores
(`panelLayoutStore`, `autoHideStore`), which stay unchanged.

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme a11y audit; **Playwright** + **@axe-core/playwright** for the customize / reload-persistence /
menu-bar journeys. Test-first. jsdom **has** `localStorage`, so the persist/rehydrate cycle is asserted in
RTL/Vitest; cross-**reload** persistence and real menu/dialog pointer interaction are verified in
Playwright.

**Target Platform**: Modern evergreen desktop browsers. **Desktop-first — primary ≥1024px**; below 1024px
the header follows the same scroll/overflow behavior carried from S2.

**Performance Goals**: Menu open, customize-dialog interactions, and toolbar re-render must feel instant
(no perceptible jank) and honor `prefers-reduced-motion`. No audio/real-time path, so Principle V latency
budgets don't apply.

**Constraints**: **Two capabilities** — a **functional main menu bar** (fixed structure, grouped commands,
View folded in) + a **customizable toolbar** (add / hide / reorder / replace-icon-from-built-in-set,
persisted). **Bounded surface** (no menu-item customization, no custom image upload, no Workspace
save/restore, no real transport/editor behavior — FR-015). **Icon replacement from the built-in set only**
(FR-006). **Placeholders render disabled** (FR-010). **Persistence is client-side per-browser** (FR-007).
**All new chrome themed via shadcn + semantic tokens**, uniform light/dark, no raw values (FR-011).
**Keyboard-operable menu + customize flow + announcements** (FR-012). **Vietnamese/UTF-8 + long labels**
intact (FR-016/SC-009). **No S2–S5 regression** (FR-013).

**Scale/Scope**: Two header surfaces (the S2 app-bar menu + toolbar row), a new `commandRegistry` (~one
catalog of transport/tool/view commands), a new `iconRegistry` (curated built-in icon subset), a new
**persisted `toolbarStore`**, the rewritten store-driven **`Toolbar`**, the new **`CustomizeToolbar`**
dialog + **`IconPicker`**, the extended **`ShellMenuBar`** (grouped commands + View fold-in + customize
command), and i18n additions. No new endpoint, DB, audio, or route. The dock/panel model (S3–S5) is
untouched.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Main constitution (`constitution.md`):**

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Demoable end-to-end: after sign-in the user opens the menu bar (commands grouped; View toggles a panel), opens "Customize toolbar", adds / hides / reorders buttons and replaces a button's icon from the built-in set, reloads and sees the customization restored, and resets to default. Ships RTL + axe + Playwright tests and a manual quickstart. Smallest viable slice on the merged S2 header; no back-end. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — customization of placeholder/command chrome; PCM/BWF/MPEG1L2 gate N/A. **Vietnamese Unicode** still exercised: menu labels, command labels, customize-UI strings, icon-picker labels render in vi intact (FR-016/SC-009). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | Functional menu bar + customizable toolbar sit behind a new `GET /features` flag (same mechanism as `Editor`); with the flag **off** the header is the S2 inert placeholder (current behavior). Real transport/editor behavior (placeholders), custom-image upload, menu-item customization, and Workspaces stay **disabled** (FR-015). **No S2–S5 regression** (FR-013): all prior shell tests stay green; dock resize, show/hide, tabs, drag-dock, float & auto-hide, the always-on center, and theme keep working. | PASS |
| IV | Non-Destructive Editing | No audio editing/EDL this sprint. | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time audio path. Smoothness (instant menu/customize/render, reduced-motion honored) is the relevant target; latency budgets attach to the editor engine (S18+). | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work under `apps/web`. Persistence is **client-side localStorage** — **no new/changed HTTP API** ⇒ no `docs/api/` change. | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync updates `docs/architecture/overview.md` (menu bar is functional; toolbar is customizable + persisted like theme; icon source = built-in set; menu fixed). Records the merged S2 header dependency and the four clarified decisions. No API contract change. | PASS |
| VIII | Test-First Development | Tasks ordered test-first: the `toolbarStore` transitions + persist/rehydrate, the `Toolbar` render, the `CustomizeToolbar` add/hide/keyboard-reorder/reset, the `IconPicker` select, the menu-bar grouped-commands + View fold-in + customize command, both-theme axe, and the Playwright customize/reload/menu journeys are written and seen failing before implementation. | PASS |

**Front-end constitution (`constitution-frontend.md`):**
- **§I Reuse before build.** S6 **reuses** the existing surfaces and primitives — shadcn `Menubar` /
  `DropdownMenu` / `Dialog` / `Button` / `Tooltip`, the `InertControl` disabled-control primitive (for
  FR-010 placeholders), the lucide icon set (the built-in set for FR-006), `panelRegistry` /
  `panelLayoutStore` (View fold-in), `announce` (live region), and the **`themeStore` `persist` pattern**
  (for FR-007). New code is only the catalogs (`commandRegistry`, `iconRegistry`), the persisted
  `toolbarStore`, and the customize UI (`CustomizeToolbar`, `IconPicker`) — no parallel re-implementation.
  Path aliases used (`@features`, `@components`, `@lib`, `@i18n`, `@/`).
- **§II** Strict TS, no `any`; `Command`/`CommandKind` (discriminated union `placeholder | action`),
  `ToolbarConfig`, `IconId`, and the store actions are explicitly typed.
- **§III** Server state unchanged (only the `GET /features` flag via TanStack Query). The new
  **`toolbarStore` is a persisted UI-preference slice** (localStorage, like `themeStore`) — **UI state, not
  server state**, single owner of the toolbar customization, with selectors and immutable updates. The
  session-only `panelLayoutStore` / `autoHideStore` are unchanged. (Persisting is the deliberate,
  clarified difference from S3–S5 layout state — see Complexity Tracking note.)
- **§VI / a11y (NON-NEGOTIABLE).** Menubar/menu/menuitem roles via shadcn `Menubar`; `role="toolbar"`
  retained; the customize `Dialog` traps/returns focus; add/hide/move and the icon-picker grid are
  keyboard-operable (no pointer-only drag, FR-005); every change is announced; visible focus; reduced-motion
  honored; **axe-gated in both themes** (menu bar + toolbar + dialog + icon picker).
- **§VII** All strings via react-i18next (extend `shell.*`: `shell.menu.*`, `shell.toolbar.*`,
  `shell.customize.*`, `shell.iconPicker.*`), en + vi.
- **§VIII Styling (NON-NEGOTIABLE).** Tailwind v4 semantic tokens + already-themed shadcn primitives for
  all new chrome. No raw palette/hex, no inline style for token-expressible values.
- **§IX** RTL user-centric tests; MSW at the `GET /features` boundary; cover store transitions +
  persistence, the customize flows (keyboard), icon picker, menu grouped-commands + View fold-in, theme;
  Playwright for reload-persistence and real menu/dialog interaction.
- **§XV / §XV.a** Menu bar, toolbar, and customize UI stay **calm, minimal, flat** and token-themed; the
  **"Customize toolbar" affordance and the per-button hide/move/change-icon controls remain visibly
  discoverable** (hover/active/focus, adequate hit targets) per §XV.a — minimalism must not hide the
  customization affordances.
- **§XVI** Routing unchanged — the shell stays the index/layout route; toolbar config is a persisted UI
  preference (localStorage), **not** URL state. No route changes.

**Result**: No constitution violations. One item is **recorded, justified** rather than a violation: the
new `toolbarStore` **persists** customization to `localStorage` (unlike the S3–S5 session-only layout
stores). This is mandated by the clarified spec (Q3 / FR-007: customization "persists") and follows the
**existing `themeStore` precedent** for persisted UI preferences — it is not new infrastructure and not a
§III violation (it is UI state, single-owned, not server state). See Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. S6 **wires** the S2 placeholder surfaces (menu labels → grouped commands; inert toolbar →
>    store-driven customizable toolbar) via configuration + existing primitives — not by adding a parallel
>    header.
> 2. **Persistence is a client-side UI preference** (localStorage, like the theme), **not** the multi-named
>    layout capture of Workspaces (S7); S7 will later snapshot toolbar config alongside panel layout.
> 3. **Placeholder commands reuse `InertControl`** (already disabled/dimmed) — Q4 satisfied by reuse.
> 4. **Icon replacement is from the built-in lucide set only** (Q1) — no upload/storage path.

## Project Structure

### Documentation (this feature)

```text
specs/010-toolbar-menu-customization/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (command catalog, persisted toolbarStore vs session stores, icon-from-built-in-set, disabled placeholders via InertControl, menu fixed + View fold-in, feature-flag gating, testing split)
├── data-model.md        # Phase 1 — front-end UI/preference state (Command/CommandKind, ToolbarConfig persisted in localStorage, IconId/iconRegistry, MenuBar structure); no back-end model
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (menu open + View toggle; add/hide/reorder; replace icon from set; reload persists; reset; disabled placeholder; vi; axe; no S2–S5 regression)
├── contracts/
│   └── toolbar-menu-ui.md           # front-end UI contract: menu bar (fixed, grouped, View fold-in), toolbar customization (add/hide/reorder/replace-icon), persistence (localStorage), disabled placeholders, keyboard/ARIA, theming, no-regression, flag gating
├── checklists/
│   └── requirements.md  # spec quality checklist (already generated; 16/16)
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 6. Front-end only; no back-end touch.
Files marked *(S2)* are the merged Sprint 2 deliverables S6 depends on and extends.

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — menu bar functional; toolbar customizable + persisted (localStorage, like theme); icon from built-in set; menu structure fixed

apps/web/
├── package.json                          # UNCHANGED — no new dependency
├── src/
│   ├── features/
│   │   └── shell/
│   │       ├── AppBar.tsx                # UPDATED (S2) — ShellMenuBar renders grouped commands from commandRegistry (placeholders disabled); fold the View menu in as a MenubarMenu (reusing ViewMenu toggle logic); add a "Customize toolbar…" command opening CustomizeToolbar; structure stays fixed (FR-008/FR-009)
│   │       ├── Toolbar.tsx               # REWRITTEN (S2) — store-driven customizable toolbar: render shown buttons from toolbarStore in order (icon = override ?? default), placeholders via InertControl; expose explicit keyboard-reachable "Customize toolbar" affordance (FR-001–006)
│   │       ├── commandRegistry.ts        # NEW — catalog of menu/toolbar commands: id, labelKey, defaultIcon (lucide), menu group, kind (placeholder|action), optional invoke; the fixed source set buttons/menus are drawn from
│   │       ├── iconRegistry.ts           # NEW — the built-in icon set available for icon replacement (curated lucide subset): IconId → component map + labels (FR-006)
│   │       ├── toolbarStore.ts           # NEW — PERSISTED Zustand slice (persist middleware, key `audiomam-toolbar`): shown command ids + order + per-button icon override; addButton/hideButton/reorder/setIcon/resetToDefault; default seeded from commandRegistry (FR-002–004/006/007/014)
│   │       ├── CustomizeToolbar.tsx       # NEW — shadcn Dialog: shown list (hide + move up/down + change-icon) and available list (add); keyboard-operable reorder (no pointer-only drag); reset-to-default with confirm (FR-002–006/FR-012)
│   │       ├── IconPicker.tsx             # NEW — keyboard-navigable grid of the built-in icon set; select writes the icon override (FR-006/FR-012)
│   │       ├── ViewMenu.tsx               # REUSED (S2) — checkbox-toggle logic over panelLayoutStore reused when folding View into the menu bar; show/hide unchanged (FR-009)
│   │       ├── panelRegistry.ts           # REUSED (S2) — hideablePanels() for the View fold-in
│   │       ├── panelLayoutStore.ts        # REUSED (S2) — View show/hide; UNCHANGED (session-only)
│   │       ├── announce.ts                # REUSED (S2/S5) — live-region announcements for command invoked / button added / hidden / reordered / icon changed
│   │       ├── types.ts                   # UPDATED — Command, CommandKind (placeholder|action), MenuGroup, ToolbarConfig, ToolbarButton, IconId
│   │       ├── WorkspaceShell.tsx         # REUSED (S2) — renders AppBar + Toolbar; structure unchanged (FR-013)
│   │       └── …(WorkspaceDock, DockTabs, PanelActionsMenu, AutoHideRail, PeekOverlay, floatPanel, autoHideStore, etc.)  # REUSED (S3–S5) — dock/panel model UNCHANGED (FR-013)
│   ├── components/
│   │   ├── ui/
│   │   │   ├── menubar.tsx / dropdown-menu.tsx / dialog.tsx / button.tsx / tooltip.tsx  # REUSED — vendored shadcn primitives (all present)
│   │   └── editor/
│   │       └── InertControl.tsx          # REUSED — disabled/dimmed control primitive for placeholder commands (FR-010/Q4)
│   ├── features/theme/
│   │   └── themeStore.ts                 # REUSED (reference) — the persist-middleware pattern toolbarStore follows
│   └── i18n/locales/
│       ├── en.json                       # + shell.menu.* (grouped command labels), shell.toolbar.* (catalog), shell.customize.*, shell.iconPicker.*
│       └── vi.json                       # + Vietnamese equivalents
├── tests/
│   ├── shell/
│   │   ├── toolbarStore.test.ts          # NEW — add/hide/reorder/setIcon/resetToDefault transitions; default seeded from registry; persist → rehydrate from localStorage restores config
│   │   ├── Toolbar.test.tsx              # NEW — renders shown buttons in order with override icons; placeholders are disabled (InertControl); customize affordance present + keyboard reachable
│   │   ├── CustomizeToolbar.test.tsx     # NEW — add moves command from available→shown; hide reverses; keyboard move up/down reorders; reset restores default (with confirm); announces
│   │   ├── IconPicker.test.tsx           # NEW — lists built-in icon set; keyboard navigation; selecting sets the override
│   │   └── MenuBar.test.tsx              # NEW — top-level menus render grouped commands; placeholders disabled; View fold-in toggles a panel (no S3 regression); Customize command opens dialog
│   └── a11y/
│       └── shell.a11y.test.tsx          # UPDATED — axe audit incl. menu bar + customizable toolbar + customize dialog + icon picker, BOTH themes
└── e2e/
    ├── toolbar-customize.spec.ts         # NEW — add/hide/reorder a button; replace a button's icon from the set; reload → customization persists; reset → default; all-hidden keeps the toolbar usable
    ├── menu-bar.spec.ts                  # NEW — open each menu; grouped commands present; placeholder disabled/not-invocable; View toggles a panel; Customize command opens the dialog
    └── theme-and-shell.spec.ts           # UPDATED (S5) — theme uniformity incl. menu bar + toolbar + customize dialog + icon picker; S2–S5 behavior preserved
```

**Structure Decision**: Stay within the constitution's five-bucket layout; all feature code under
`apps/web`, in `features/shell/` alongside the merged S2 header. **S6 extends the existing `AppBar` and
rewrites the store-driven `Toolbar`** rather than adding parallel surfaces; the dock/panel model (S3–S5) is
untouched. The new `commandRegistry` + `iconRegistry` (catalogs), the **persisted `toolbarStore`** (the one
recorded difference from S3–S5 session stores, following the `themeStore` precedent), and the
`CustomizeToolbar` + `IconPicker` UI are the customization code the spec mandates. **Placeholders reuse
`InertControl`; icon replacement reuses the lucide set.** All new chrome is themed via shadcn primitives +
semantic tokens (§VIII). Router and back-end are untouched.

## Complexity Tracking

> No constitution **violations**. One **recorded, justified** item (mandated by the clarified spec and
> consistent with existing precedent).

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| **Persisted `toolbarStore` (localStorage), unlike the S3–S5 session-only layout stores** | The clarified spec (Q3 / FR-007) requires toolbar customization to **persist across reloads**; the roadmap demo test asserts "Hide an icon → persists; reorder → persists". The decision is a **client-side persisted UI-preference store** following the **existing `themeStore` `persist` pattern** (key `audiomam-toolbar`) — a single config restored on load. | Session-only (like `panelLayoutStore`) was rejected: it fails the explicit "persists" requirement/test. Server-side per-user persistence was rejected: there is no layout back-end in the shell sprints (would add an API + DB out of scope, deferred to S7 Workspaces). Capturing into a Workspace now was rejected: multi-named layout snapshots are S7 (FR-015). Treating it as URL state (§XVI) was rejected: it is a global UI preference, not navigational state. |
