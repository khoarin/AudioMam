# UI Contract: Panel Resize / Show-Hide / Collapse (Sprint 3)

**Feature**: `007-panel-resize-show-hide` | **Date**: 2026-06-22 | **Plan**: [plan.md](plan.md)

This sprint exposes **no HTTP API** and changes **no server contract** — the only server interaction
remains the existing `GET /api/features` `Editor` flag (unchanged; see `006/contracts/features-flag.md`).
The contract that matters here is the **front-end interaction/behavior contract** of the dock area:
what the user can do, what each control exposes to assistive technology, and what must hold true. It is
the source for the RTL/axe/Playwright tests and the quickstart checklist.

## C1 — Region resize (FR-001, FR-002, FR-016, FR-017)

- The boundaries **left↔center**, **center↔right**, and **columns-row↔bottom** (full width) present a
  draggable **splitter**; dragging resizes the adjacent regions continuously.
- Each region honors a **minimum** and (where set) **maximum** size; dragging past a limit **clamps**.
  A splitter MUST NOT reduce a region to zero or starve a neighbor.
- Co-located rail panels expose a **splitter between stacked panels** (FR-003) adjusting their relative
  split without changing the rail's overall size.
- **Sizing model**: left/right/bottom keep their sizes on window resize; the **center absorbs** slack
  (FR-016). Below 1024px the shell **scrolls** (FR-015); at/above, no horizontal scroll for the frame.

**Accessibility (NON-NEGOTIABLE, FR-010/FR-018):** each splitter is **focusable**, exposes
`role="separator"` with `aria-orientation` and `aria-valuenow` (and min/max), and is **resizable by
arrow keys** in discrete steps that clamp at min/max — verified against the engine and supplied by the
build-the-gap layer if the engine falls short.

## C2 — Show / hide via the View menu (FR-004, FR-005, FR-006, FR-008)

- A **"View" menu** in the app bar lists **every panel except the center Editor**, each with a
  **checkmark** reflecting shown/hidden state.
- Toggling **off** removes the panel; its region **reflows** to reclaim the space (no empty gap / broken
  boundary). Toggling **on** restores it to its **default region, order, and size** from the registry
  (not its last size — FR-008).
- A region whose panels are **all hidden** collapses to a minimal state without breaking the frame, and
  **reappears** when one of its panels is shown again (FR-006).
- The **center Editor** is always-on: it MUST NOT appear in the menu and cannot be hidden (FR-004).

**Accessibility:** the menu and its items are keyboard-reachable; each toggle's shown/hidden state is
**announced** (e.g., `aria-checked` / `role="menuitemcheckbox"`).

## C3 — Collapse / expand a region (FR-007, FR-008)

- The **left, right, and bottom** regions expose a **collapse control**; activating it shrinks the
  region to a **header-only strip** that **preserves the region's slot**; neighbors reflow.
- A single **expand** action restores the region to its **pre-collapse size** (within the session —
  FR-008), distinct from re-show (which resets to default).
- Collapse is **visually distinct** from hide: a collapsed region keeps a recognizable strip; a hidden
  panel is absent (spec Edge Case).
- The **center** region exposes **no** collapse control (FR-007).

**Accessibility:** the collapse/expand control is keyboard-operable and **announces** its
expanded/collapsed state (e.g., `aria-expanded`).

## C4 — Session scope & reset (FR-009)

- All resize/visibility/collapse state is **session-only**. A **full reload returns the shell exactly
  to the Sprint 2 default arrangement** (SC-006) — no partial or stale layout, no persistence.
- No layout state is written to storage and **no `toJSON` layout is persisted** this sprint (that is
  Workspaces, S7).

## C5 — Disabled capabilities (FR-014)

The layout engine's S4–S7 features MUST be **off / not wired** in the delivered S3 surface:

| Capability | State in S3 | Arrives |
|---|---|---|
| Tab grouping / switching | disabled (co-located panels stay stacked) | S4 |
| Drag-to-dock / reorder by drag | disabled | S4 |
| Floating / popout windows | disabled | S5 |
| Layout persistence (`toJSON`) | not wired | S7 |

## C6 — Theming & visual (FR-012, §VIII, §XV)

- The engine's chrome (splitters, group headers, drop visuals) is themed by **mapping its CSS variables
  to the S1 semantic tokens**; it MUST be visually consistent with native components and **restyle
  uniformly** on theme toggle (both themes; SC-005). No raw palette values.
- New controls are **calm, minimal, flat** (§XV) but keep **discoverable handles** and visible
  hover/active/focus states (§XV.a) — minimalism must not hide the resize/collapse affordances.

## C7 — Localization (FR-010)

- All View-menu items, panel titles, collapse/expand labels, and any control text are **i18n keys**
  (`shell.*`), provided in **en + vi**; Vietnamese diacritics and longer labels render intact at every
  permitted size (SC-008).

## C8 — No regression (FR-013, FR-019)

- The Sprint 2 baseline holds: both header tiers, all four regions, the status bar, placeholder
  content, `Editor`-flag gating, and the ≥1024px/<1024px behavior remain intact (SC-007).
- The shell is **re-housed inside the engine** with the **app bar, toolbar, and status bar staying
  bespoke** and outside the engine (FR-019).

## Acceptance mapping (contract → spec)

| Contract | Requirements | Success Criteria |
|---|---|---|
| C1 resize | FR-001, FR-002, FR-003, FR-010, FR-011, FR-015, FR-016, FR-017 | SC-001, SC-004, SC-008 |
| C2 show/hide | FR-004, FR-005, FR-006, FR-008 | SC-002, SC-004 |
| C3 collapse/expand | FR-007, FR-008 | SC-003, SC-004 |
| C4 session/reset | FR-009 | SC-006 |
| C5 disabled caps | FR-014 | — |
| C6 theming | FR-012 | SC-005 |
| C7 i18n | FR-010 | SC-008 |
| C8 no regression | FR-013, FR-019 | SC-007 |
