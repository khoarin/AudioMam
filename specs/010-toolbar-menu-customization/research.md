# Phase 0 Research: Toolbar & Menu Customization (Sprint 6)

All `NEEDS CLARIFICATION` items from the spec were resolved in `/speckit-clarify` (Session 2026-06-24) and
are reflected below. This document records the **technical decisions** for S6 — every choice is **reuse of
an existing AudioMam primitive**; there is **no new dependency** and **no back-end**.

---

## D1 — Command catalog as a registry (mirror `panelRegistry`)

- **Decision**: Declare all menu/toolbar commands in a new **`commandRegistry.ts`** — each command has
  `id`, i18n `labelKey`, a **default icon** (lucide component), a **menu group** (`file | edit | effects |
  view | tools`), and a **kind**: `placeholder` (no action yet) or `action` (real handler). The toolbar's
  default shown set/order and the menu bar's grouped contents are both **derived from this single
  registry**.
- **Rationale**: The shell already uses this exact pattern for panels (`panelRegistry.ts` →
  `hideablePanels()`); reusing it keeps the menu bar and the toolbar catalog in sync from one source of
  truth and makes the "available commands" list (FR-002) trivially derivable (catalog minus shown).
- **Alternatives considered**: Hardcoding commands in `Toolbar.tsx`/`AppBar.tsx` (today's S2 state) —
  rejected: can't drive add/hide/reorder or a shared menu/toolbar source. Two separate lists for menu vs
  toolbar — rejected: duplication and drift.

## D2 — Toolbar customization persists via a **persisted Zustand store** (`themeStore` pattern)

- **Decision**: New **`toolbarStore.ts`** = Zustand slice wrapped in the **`persist` middleware** with
  localStorage key **`audiomam-toolbar`** (the exact shape `themeStore.ts` uses with key `audiomam-theme`).
  It owns: the **ordered list of shown command ids** and a **per-button icon override** (`commandId →
  IconId`). Actions: `addButton`, `hideButton`, `reorder` (move up/down), `setIcon`, `resetToDefault`. The
  default config (shown ids + order) is **seeded from `commandRegistry`**.
- **Rationale**: FR-007 / Q3 require customization to **persist across reloads** as a client-side
  preference. `themeStore` already establishes the persisted-UI-preference pattern (§III blesses persisting
  *UI* state); reusing it means no new infrastructure and a known-good rehydrate path. localStorage works
  in jsdom, so persistence is unit-testable (D8).
- **Alternatives considered**: Session-only store (`panelLayoutStore` style) — rejected: fails the explicit
  "persists" requirement/test. Server-side per-user store — rejected: no layout back-end in shell sprints;
  deferred to Workspaces (S7). `sessionStorage` — rejected: doesn't survive a new tab/window the way the
  theme preference does; "persists" means across reloads/sessions on the browser.

## D3 — Icon replacement from the **built-in icon set** (lucide), no upload

- **Decision** *(clarified Q1)*: Replacing a toolbar button's icon means **picking a different icon from a
  curated subset of the shell's existing lucide-react library**, declared in a new **`iconRegistry.ts`**
  (`IconId → { component, labelKey }`). The store records an **`IconId` override** per button; the toolbar
  renders `override ?? command.defaultIcon`. **Custom image upload is out of scope** (FR-006/FR-015).
- **Rationale**: lucide-react is already the project's icon library (used throughout the shell). A curated
  `IconId` set keeps the override **serializable** (just a string id in localStorage), avoids any image
  upload/validation/storage pipeline, and satisfies "replace an icon → shows new image" while staying
  aligned with the §XV minimal philosophy.
- **Alternatives considered**: Custom upload (data URL in localStorage) — rejected (Q1): adds
  validation/size/broken-image handling and storage weight for little S6 value; deferrable. Free-text
  lucide name — rejected: not validated/serializable-safe and exposes the entire icon set unfiltered.

## D4 — Placeholder commands render **disabled** by reusing `InertControl`

- **Decision** *(clarified Q4)*: Commands of kind `placeholder` render as **visibly disabled (dimmed),
  non-interactive** controls with an accessible "not yet available" state, **reusing the existing
  `InertControl`** primitive (already used by the S2 `Toolbar` for exactly this). They cannot be invoked
  and become enabled when their real action lands in the editor sprints (S22+). In the menu bar,
  placeholder `MenubarItem`s are rendered disabled.
- **Rationale**: `InertControl` already encodes the dimmed/aria-disabled, non-interactive behavior, so Q4
  is satisfied by reuse. Disabled is unambiguous, impossible to mistake for broken, and trivially testable
  (assert `aria-disabled` / not-invocable) — matching SC-005.
- **Alternatives considered**: Clickable "coming soon" toast — rejected (Q4): more code, can read as a
  half-working command. Hiding placeholders — rejected: the roadmap wants transport/tool placeholders
  *present* as the customization surface.

## D5 — Menu bar is **fixed/functional**; only the toolbar is customizable; View folds in

- **Decision** *(clarified Q2)*: The main menu bar's **structure is shipped/fixed** — `AppBar.tsx`'s
  `ShellMenuBar` keeps its top-level `MenubarMenu`s and is wired to render **grouped commands** from
  `commandRegistry` (placeholders disabled). The **S3 View menu is folded into the menu bar** as a
  `MenubarMenu`, **reusing `ViewMenu`'s checkbox-toggle logic** over `panelLayoutStore` (no show/hide
  regression, FR-009). A **"Customize toolbar…"** command in the menu bar opens the customize UI.
  **Add/hide/reorder applies to toolbar buttons only** — there is no menu-item customization in S6.
- **Rationale**: Keeps one customization model (toolbar), a predictable menu bar (standard desktop
  pattern), bounded scope, and independent testability. Folding View in gives a cohesive menu bar while
  preserving the working S3 behavior by reuse.
- **Alternatives considered**: Customizable menu too (Q2 option B) — rejected: doubles scope and
  customization models. Keeping View as a separate sibling dropdown — acceptable, but folding it into the
  `Menubar` reads as one coherent menu bar; the underlying toggle logic is reused either way.

## D6 — Customize UI: shadcn **`Dialog`** + keyboard-operable reorder + **`IconPicker`**

- **Decision**: A new **`CustomizeToolbar.tsx`** built on the vendored shadcn **`dialog`** lists **shown**
  buttons (hide + move-up / move-down + change-icon) and **available** (hidden) commands (add). Reorder is
  driven by **keyboard-operable move up/down controls** (not a pointer-only drag) so the entire flow has a
  keyboard path (FR-005/FR-012). A new **`IconPicker.tsx`** renders the `iconRegistry` set as a
  keyboard-navigable grid; selecting writes the icon override. "Reset to default" confirms before
  discarding (edge case).
- **Rationale**: `dialog` is already vendored and themed by S1 tokens; move up/down is the simplest fully
  keyboard-accessible reorder (drag-reorder, if added, must not be the only path — FR-005). Reusing
  `announce()` covers the change announcements (FR-012).
- **Alternatives considered**: shadcn `popover` for the customize surface — not vendored; `dialog` is and
  gives a clearer focus-trapped surface for a multi-control editor. Pointer-only drag reorder — rejected:
  violates the keyboard requirement (FR-005/FR-012); a keyboard path is mandatory.

## D7 — Feature-flag gating via the existing `GET /features` mechanism

- **Decision**: Gate the functional menu bar + customizable toolbar behind a **new flag in the existing
  TanStack-Query `GET /features`** mechanism (the same one the `Editor` flag uses). With the flag **off**,
  the header renders the **S2 inert placeholders** (today's behavior); with it **on**, the S6 surfaces
  activate.
- **Rationale**: Principle III requires unfinished/in-progress work behind a flag with zero regression;
  reusing the established flag mechanism keeps S2–S5 green and lets the increment merge safely.
- **Alternatives considered**: A `VITE_FEATURE_*` build-time env flag (as S2's UI-showcase used) —
  acceptable, but the runtime `GET /features` flag matches the shell's current `Editor`-flag approach and
  is MSW-testable at one boundary (§IX).

## D8 — Testing split (test-first): RTL/Vitest + vitest-axe + Playwright

- **Decision**: **RTL/Vitest** covers the `toolbarStore` transitions **and the persist→rehydrate cycle**
  (jsdom has `localStorage`), the `Toolbar` render (config + disabled placeholders + customize affordance),
  the `CustomizeToolbar` add/hide/keyboard-reorder/reset flows, the `IconPicker` selection, and the menu-bar
  grouped-commands + View fold-in + customize command. **vitest-axe** audits both themes (menu bar,
  toolbar, dialog, icon picker). **Playwright** covers the cross-**reload** persistence (customize → reload
  → still there; replace icon → reload → still there), real menu/dialog pointer interaction, the disabled
  placeholder, reset, Vietnamese labels, and theme uniformity. Tests precede implementation (Principle
  VIII).
- **Rationale**: jsdom can assert the store + localStorage rehydrate and ARIA/keyboard, but only a real
  browser proves persistence survives an actual page reload and that menus/dialogs behave under pointer +
  keyboard — the shell's established RTL-vs-Playwright split (carried from S3–S5).
- **Alternatives considered**: Asserting reload persistence in jsdom — rejected: jsdom doesn't reload;
  Playwright is the honest check. Skipping the both-theme axe pass — rejected: §VI a11y is non-negotiable.

## D9 — i18n additions (en + vi), Vietnamese intact

- **Decision**: Extend the existing `shell.*` namespace with `shell.menu.*` (grouped command labels),
  `shell.toolbar.*` (catalog command labels), `shell.customize.*` (dialog strings, add/hide/move/reset),
  and `shell.iconPicker.*` (picker labels), in both `en.json` and `vi.json`. All new UI strings go through
  `react-i18next`; Vietnamese diacritics and longer strings render without breaking the menu bar, toolbar,
  or dialog (FR-016/SC-009).
- **Rationale**: §VII mandates all strings via i18n; the shell already namespaces under `shell.*`.
- **Alternatives considered**: Inline English strings — rejected (§VII violation).

---

### Resolved unknowns

| Spec marker / ambiguity | Resolution |
|---|---|
| FR-006 icon source | **Built-in icon set (lucide subset)** — no upload (D3) |
| Menu vs toolbar customization | **Toolbar customizable; menu fixed/functional + View fold-in** (D5) |
| Persistence scope | **Client-side per-browser localStorage**, single config, `themeStore` pattern (D2) |
| Placeholder behavior | **Disabled/dimmed via `InertControl`**, not invocable (D4) |
| Default toolbar set / catalog | **Seeded from `commandRegistry`** (D1) — concrete set guided by the mockup, finalized in tasks |
| Gating | **New `GET /features` flag**, header falls back to S2 placeholders when off (D7) |

No open `NEEDS CLARIFICATION` items remain. Ready for Phase 1.
