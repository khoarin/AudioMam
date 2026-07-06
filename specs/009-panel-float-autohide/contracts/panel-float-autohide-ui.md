# UI Contract: Float & Auto-hide Panels (Sprint 5)

**Feature**: `009-panel-float-autohide` | **Date**: 2026-06-24 | **Plan**: [plan.md](../plan.md)

This sprint exposes **no HTTP API** and changes **no server contract** — the only server interaction
remains the existing `GET /api/features` `Editor` flag (unchanged; `006/contracts/features-flag.md`). The
contract that matters here is the **front-end interaction/behavior contract** of the dock area's float and
auto-hide surface: what the user can do, what each control exposes to assistive technology, and what must
hold true. It is the source for the RTL/axe/Playwright tests and the quickstart checklist.

## C1 — Float a panel (FR-001, FR-002, FR-008)

- A docked panel can be **floated into a movable, resizable window** that overlays the dock and shows the
  panel's content; floating is invoked by an **explicit, keyboard-reachable command** on the panel's tab
  actions menu (`PanelActionsMenu` → **Float**). **Dragging a tab out of the dock to float is NOT
  provided** (FR-016).
- A floating window is **clipped to the shell's main area (viewport-bounded)**: it renders **above** the
  docked regions and cannot be moved/resized so its header leaves the viewport. (Enabled by removing the
  host's `disableFloatingGroups`.)
- When a panel floats out, its **former group keeps its remaining tabs** and the layout reflows; an emptied
  left/right/bottom region collapses to the S3/S4 minimal state.
- **Multiple panels** may be floated at once — each an independent window; the most-recently-interacted
  window is **brought to the front**.

## C2 — Move, resize, re-dock (FR-004, FR-005, FR-006, FR-007)

- The user **drags the floating header to move** and **drags an edge/corner to resize**, within min/max
  and clamped to the shell.
- **Re-dock by drag** reuses the **S4 drop preview**: dragging the float over a region docks it **beside**
  (one-level split, orientation following the drop edge) or **as a tab**, exactly as S4 — releasing
  re-docks and removes the floating window.
- **Re-dock by command** (`PanelActionsMenu` → **Re-dock**, no drag) returns the panel to its **S3/S4
  default region/group**, regardless of where it was floated from.
- A re-dock drag is **cancellable**: release outside any valid zone or press Escape → the panel **stays
  floating** where it was.
- **Out of bounds (must stay off):** beyond-viewport / OS-window float, multiple detached browser windows,
  and drag-out-to-float (FR-016) — see C6.

## C3 — Auto-hide, peek, pin (FR-009, FR-010, FR-011)

- A docked **left, right, or bottom** panel can be **auto-hidden** (`PanelActionsMenu` → **Auto-hide**):
  the **single panel leaves its tab group** and collapses to a thin **labelled edge strip** — a
  **vertical** strip for the left/right rails, a **horizontal** strip for the bottom — while its former
  group **keeps its remaining tabs and stays docked**. Multiple auto-hidden panels each get their own
  strip; auto-hiding the **last** panel of a region collapses that region.
- **Peek**: **hovering** the strip reveals the panel as a **transient** overlay that **slides back when the
  pointer leaves**; **clicking** (or Enter) reveals it as a **sticky** overlay that stays until
  **click-outside / Escape / re-trigger** and does **not** close on pointer-leave. The overlay floats above
  the docked content without permanently reflowing the layout.
- **Pin** (`PanelActionsMenu` → **Pin**) restores the panel as a normal docked panel **back into its S3/S4
  default group**.
- The **center Editor is excluded** — it cannot be auto-hidden (no actions menu; FR-012).

## C4 — Pinned center (FR-012)

- The **center Editor is always-on and always-visible**: it cannot be **floated, auto-hidden**, closed,
  hidden, or placed behind a tab. The **Float and Auto-hide commands are not offered** for the Editor, and
  the S4 drag guards keep it un-draggable / un-tab-droppable, so the center is never without the Editor.

## C5 — Keyboard & accessibility (FR-013, FR-018)

- **Float / Re-dock / Auto-hide / Pin** are keyboard-reachable commands on the tab actions menu
  (`PanelActionsMenu`, a shadcn `DropdownMenu`), each **announcing** its result (*floated*, *re-docked to
  {region}*, *auto-hidden*, *pinned*).
- A **floating window** exposes a **window/dialog role** with an accessible name (the panel title) and a
  **labelled, focusable close/re-dock control**.
- The **auto-hide strip** is keyboard-operable (focusable labelled buttons, visible focus; **Enter** opens
  a **sticky** peek); the **peek overlay** moves focus in, closes on **Escape** returning focus to the
  strip, and on click-outside.
- `prefers-reduced-motion` is honored (peek slide / float transitions). The whole surface is **axe-gated in
  both themes** (floating chrome + strip + peek). Where Dockview falls short it is **verified and the gap
  built on top** — never deferred (FR-018).

## C6 — Disabled capabilities (FR-015, FR-016)

The engine's S6–S7 features and the out-of-bounds float behaviors MUST be **off / not wired**:

| Capability | State in S5 | Arrives |
|---|---|---|
| Single-panel float (move/resize/re-dock), viewport-bounded | **enabled** | S5 (this sprint) |
| Single-panel auto-hide (collapse-to-edge / peek / pin) | **enabled** | S5 (this sprint) |
| Drag-a-tab-out-of-the-dock to float | disabled (command-only) | — (not planned) |
| Beyond-viewport / OS-window float, multiple detached browser windows | disabled | S43 |
| Whole-group float / whole-group auto-hide | disabled (single panel only) | — (not planned) |
| Toolbar / menu customization | disabled | S6 |
| Layout persistence (`toJSON`, float/auto-hide state across reload) | not wired | S7 |

## C7 — Theming & visual (FR-014, §VIII, §XV)

- The Dockview **floating-group chrome** (window border, header, resize handles, shadow) is themed by
  **mapping `--dv-*` variables to the S1 semantic tokens** (extending the S3/S4 `dockview-theme.css`); the
  bespoke **auto-hide strip** and **peek overlay** use **Tailwind v4 semantic tokens**. All restyle
  **uniformly** on theme toggle (both themes; SC-010). No raw palette values.
- New chrome is **calm, minimal, flat** (§XV) but keeps the float header, strip label, and peek affordance
  **visibly discoverable** with hover/active/focus states and adequate hit targets (§XV.a).

## C8 — Localization (SC-010)

- All command labels, the floating-window accessible name, strip labels, and peek hints are **i18n keys**
  (`shell.float.*`, `shell.redock.*`, `shell.autohide.*`, `shell.peek.*`), provided in **en + vi**;
  Vietnamese diacritics and longer labels render intact at every permitted size.

## C9 — No regression (FR-017)

- The **Sprint 2 + 3 + 4** baselines hold: both header tiers, all four regions, the status bar, placeholder
  content, `Editor`-flag gating, the ≥1024px/<1024px behavior, **resize, show/hide, collapse/expand, tabs,
  drag-dock, and the always-on center** all keep working alongside float + auto-hide (SC-009).
- The app bar, toolbar, and status bar stay **bespoke and outside** the engine (FR-017).

## C10 — Session scope & reset (FR-015)

- All float position/size and auto-hide state is **session-only** — Dockview-owned floats + the session
  `autoHideStore`. A **full reload returns the shell exactly to the S4 default** (one tab group per region —
  SC-008): no stale floating windows, float positions, or auto-hidden states; no persistence, no `toJSON`.

## Acceptance mapping (contract → spec)

| Contract | Requirements | Success Criteria |
|---|---|---|
| C1 float a panel | FR-001, FR-002, FR-003, FR-008 | SC-001 |
| C2 move/resize/re-dock | FR-004, FR-005, FR-006, FR-007 | SC-002, SC-003, SC-007 |
| C3 auto-hide/peek/pin | FR-009, FR-010, FR-011 | SC-004 |
| C4 pinned center | FR-012 | SC-005 |
| C5 keyboard/a11y | FR-013, FR-018 | SC-006 |
| C6 disabled caps | FR-015, FR-016 | — |
| C7 theming | FR-014 | SC-010 |
| C8 i18n | — (no FR; edge case) | SC-010 |
| C9 no regression | FR-017 | SC-009 |
| C10 session/reset | FR-015 | SC-008 |
