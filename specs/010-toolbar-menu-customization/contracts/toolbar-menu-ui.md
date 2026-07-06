# UI Contract: Toolbar & Menu Customization (Sprint 6)

This is the **front-end UI contract** for S6 (there is **no HTTP/RPC API** — persistence is client-side
`localStorage`, so no `docs/api/` OpenAPI change, per Principle VI). It defines the observable behavior the
implementation and tests must satisfy. Requirement ids reference [spec.md](../spec.md); decisions reference
[research.md](research.md).

---

## 1. Main menu bar (fixed structure, functional) — FR-008, FR-009, FR-010

- The app bar exposes a **menu bar** (`role="menubar"` via shadcn `Menubar`) whose top-level menus are a
  **shipped/fixed** set; activating a top-level label opens a dropdown of that menu's **grouped commands**
  (from `commandRegistry`).
- Standard menu-bar semantics: open/close, move between adjacent menus, close on click-away / Escape, full
  keyboard navigation (menubar/menu/menuitem roles).
- The **View** menu is folded into the menu bar and **toggles panel visibility exactly as in Sprint 3**
  (drives `panelLayoutStore`; `menuitemcheckbox` + `aria-checked`); no show/hide regression.
- The menu bar **structure is not user-customizable** in S6 (no menu-item add/hide/reorder).
- A **"Customize toolbar…"** command (an `action`) is present in the menu bar and opens the customize UI;
  it is keyboard-reachable.

## 2. Customizable toolbar — FR-001, FR-002, FR-003, FR-004, FR-005

- The toolbar (`role="toolbar"`) renders the **shown** commands from `toolbarStore` in order, each as a
  button with its **effective icon** (`override ?? defaultIcon`) and an accessible label.
- **Add**: an available (not-shown) command can be added; it appears as a button (no duplicate).
- **Hide**: a shown button can be removed; it returns to the available catalog.
- **Reorder**: shown buttons can be reordered; the toolbar reflects the new order immediately.
- All three are reachable via an **explicit, keyboard-reachable "Customize toolbar" affordance** (a menu
  command and/or a toolbar control); reorder has a **keyboard path** (move up/down), not pointer-only drag.

## 3. Replace a button's icon — FR-006 (clarified: built-in set only)

- A shown button's icon can be **replaced by selecting a different icon from the built-in icon set**
  (`iconRegistry`, a curated lucide subset); the new icon displays **immediately**.
- The override is stored as a serializable `IconId`; **no custom image upload** is offered or accepted.
- Resetting a button's icon (or resetting the toolbar) restores the command's `defaultIcon`.
- An icon picker dismissed without selecting leaves the current icon unchanged (no blank/broken icon).

## 4. Persistence — FR-007 (clarified: client-side, per browser)

- Every add / hide / reorder / icon change is **persisted to `localStorage`** (key `audiomam-toolbar`) and
  **restored on reload** — a single per-browser configuration (the `themeStore` pattern).
- **Reset to default** restores the shipped default shown set, order, and icons.
- Persistence is **not** server-side, per-user, cross-device, or a Workspace snapshot (those are S7).
- On rehydrate, ids/overrides no longer present in the registries are dropped gracefully (no crash, no
  broken icon).

## 5. Placeholder commands render disabled — FR-010 (clarified: disabled)

- Commands with no real action yet (transport / tool placeholders) render as **visibly disabled (dimmed),
  non-interactive** controls (via `InertControl` / disabled `MenubarItem`) with an accessible "not yet
  available" state; they **cannot be invoked** (no click/keyboard activation).
- Commands with a real action (View toggles, Customize, theme, account) perform it.
- Placeholders become enabled when their real behavior lands in the editor sprints (S22+).

## 6. Empty / reset edge states — FR-014

- Hiding **all** buttons leaves the toolbar **row present and usable** (the customize affordance still
  reachable; no collapse to a broken/zero-height gap).
- Reset confirms before discarding customization, then restores the shipped default.
- Adding an already-shown command is a no-op / not offered (no duplicate).

## 7. Keyboard & assistive technology — FR-012

- Menu bar: menubar/menu/menuitem roles; full keyboard navigation.
- Toolbar: `role="toolbar"`; buttons focusable/labelled.
- Customize UI: focus trapped on open and returned on close; add / hide / move up-down / change-icon and the
  icon-picker grid are all keyboard-operable.
- Each change (command invoked, button added / hidden / reordered, icon changed) is **announced** to
  assistive technology via the live region (`announce()`).

## 8. Theming — FR-011

- All new chrome (menu bar, dropdowns, toolbar, customize dialog, icon picker) is built from
  S1-token-themed shadcn primitives + Tailwind v4 semantic tokens; it **restyles uniformly on theme
  toggle**. No raw palette/hex; no inline style for token-expressible values.

## 9. Localization — FR-016, SC-009

- Menu labels, command labels, customize-UI strings, and icon-picker labels come from `react-i18next`
  (`shell.*`, en + vi). Vietnamese diacritics and longer strings render at every permitted size without
  layout breakage or meaning-losing truncation.

## 10. Feature flag & no regression — FR-013, FR-015

- The functional menu bar + customizable toolbar are gated by a `GET /features` flag; with the flag **off**
  the header renders the S2 inert placeholders (current behavior).
- S6 introduces **no** menu-item customization, **no** custom-image upload, **no** Workspace save/restore,
  and **no** real transport/editor behavior — those stay disabled/unwired.
- The dock/panel model (S3–S5: resize, show/hide, collapse, tabs, drag-dock, float, auto-hide, the always-on
  center Editor) and theme toggle are **unchanged**; all prior shell tests stay green.

---

## Acceptance mapping (contract → spec)

| Contract section | Spec |
|---|---|
| 1 Menu bar | FR-008, FR-009, FR-010; US2; SC-004 |
| 2 Toolbar customization | FR-001–FR-005; US1; SC-001 |
| 3 Replace icon | FR-006; US3; SC-003 |
| 4 Persistence | FR-007; SC-002 |
| 5 Disabled placeholders | FR-010; SC-005 |
| 6 Empty / reset | FR-014; SC-007 |
| 7 Keyboard / AT | FR-012; US4; SC-006 |
| 8 Theming | FR-011; SC-009 |
| 9 Localization | FR-016; SC-009 |
| 10 Flag / no regression | FR-013, FR-015; SC-008 |
