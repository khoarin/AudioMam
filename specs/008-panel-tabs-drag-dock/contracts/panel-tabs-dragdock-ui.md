# UI Contract: Panel Tabs & Drag-to-Dock (Sprint 4)

**Feature**: `008-panel-tabs-drag-dock` | **Date**: 2026-06-23 | **Plan**: [plan.md](../plan.md)

This sprint exposes **no HTTP API** and changes **no server contract** — the only server interaction
remains the existing `GET /api/features` `Editor` flag (unchanged; `006/contracts/features-flag.md`). The
contract that matters here is the **front-end interaction/behavior contract** of the dock area's tab and
drag-dock surface: what the user can do, what each control exposes to assistive technology, and what must
hold true. It is the source for the RTL/axe/Playwright tests and the quickstart checklist.

## C1 — Tab grouping & switching (FR-001, FR-002, FR-003)

- Co-located panels in a region are presented as **one tabbed group**, one active panel filling the group
  with a **clickable tab header per panel**. The **default arrangement** is **one group per region** with
  the first registry panel active (left→Folders, right→Effects, bottom→Mixer, center→Editor). This
  supersedes the current S3 build (each co-located panel in its own stacked group).
- The tab header is rendered for **every group, including a single-panel group** (it is the drag handle
  and grouping target — Q4).
- Activating a tab brings its panel forward and hides the others behind their tabs **without changing the
  region size**. Dropping one panel onto another group's center adds it as a tab there (active).

**Accessibility (NON-NEGOTIABLE, FR-012/FR-018):** the tab strip is a **`role="tablist"`** with
`role="tab"` headers and `role="tabpanel"` bodies; **roving `tabindex`**; **Left/Right/Home/End** move
focus, **Enter/Space** activate; the active tab is announced via **`aria-selected`**. Verified against
Dockview and supplied by the `DockTabs` layer (registered as `defaultTabComponent`) where the engine falls
short.

## C2 — Drag-to-dock, bounded (FR-004, FR-005, FR-006, FR-007)

- The user **drags a single panel by its tab header**; a **drop preview/highlight** shows the exact
  landing zone before release. (Enabled by removing the host's `disableDnd` prop; `disableFloatingGroups`
  stays on.)
- All four regions — **left, right, bottom, center** — are drop targets. Dropping on a group **center**
  adds a **tab**; dropping on a region **edge** docks **beside**, splitting the region into **two groups,
  one level only**, with the **split orientation following the drop edge** (left/right → vertical divider /
  side-by-side; top/bottom → horizontal divider / stacked).
- Completing a drag **moves** the panel, **reflows the source** region (no empty gap/broken boundary), and
  **reflows the target**. A drag is **cancellable**: release outside any valid zone, press the cancel key,
  or drop on its own group → **no change**.
- **Out of bounds (must stay off):** whole-group drag, arbitrarily-deep nested splitting, floating/popout,
  and persistence (FR-015) — see C6.

## C3 — Pinned center: drop **beside** the Editor (FR-010)

- The **center Editor is always-on and always-visible**: the Editor panel cannot be dragged out, closed,
  hidden, or placed behind a tab.
- A panel dropped onto the center **docks beside** the Editor (a one-level split, orientation following the
  drop edge), **never** as a tab in the Editor's group; the panel can be dragged back out, restoring the
  center to Editor-only. (Mechanism: the editor group is already `locked` from S3.)

## C4 — Reorder tabs & edge-split (FR-008, FR-009, FR-011)

- Within a group, **dragging a tab among its siblings reorders** it; the new order holds and the active
  tab is preserved.
- A region split by edge-drop yields two groups separated by an **S3-style resizable splitter** (min/max
  clamp, no zero-size, no neighbor starvation). When the **last tab leaves a group**, the empty group is
  removed; when the **last panel leaves a left/right/bottom region**, the region collapses to the **S3
  minimal state**.

## C5 — Keyboard relocation & accessibility (FR-012, FR-018)

- Because pointer drag is not keyboard-operable, each tab exposes a keyboard-reachable **"Move panel to ▸
  Left / Right / Bottom / Center"** command (`PanelMoveMenu`) that relocates the panel (mirroring drag) and
  **announces** the result.
- Tab navigation/activation and the move command are fully **keyboard operable** with visible focus;
  **`prefers-reduced-motion`** honored. The whole surface is **axe-gated in both themes** (incl. tab
  headers and drop chrome).

## C6 — Disabled capabilities (FR-014, FR-015)

The engine's S5–S7 features and the out-of-bounds drag behaviors MUST be **off / not wired**:

| Capability | State in S4 | Arrives |
|---|---|---|
| Tab grouping / switching | **enabled** | S4 (this sprint) |
| Single-panel drag-to-dock (4 regions, one-level split) | **enabled** | S4 (this sprint) |
| Whole-group drag (move all tabs at once) | disabled | — (not planned) |
| Arbitrarily-deep nested splitting | disabled (one level only) | — (not planned) |
| Floating / popout / auto-hide windows | disabled (`disableFloatingGroups`) | S5 |
| Toolbar / menu customization | disabled | S6 |
| Layout persistence (`toJSON`) | not wired | S7 |

## C7 — Theming & visual (FR-013, §VIII, §XV)

- Tab headers (active/inactive) and the **drop-target/preview overlay** are themed by **mapping Dockview's
  `--dv-*` variables to the S1 semantic tokens** (extending the S3 `dockview-theme.css` mapping); visually
  consistent with native components and **restyling uniformly** on theme toggle (both themes; SC-009). No
  raw palette values.
- New controls are **calm, minimal, flat** (§XV) but keep the active tab, drag handle, and drop preview
  **visibly discoverable** with hover/active/focus states and adequate hit targets (§XV.a).

## C8 — Localization (FR-017, SC-009)

- All tab labels, the move-to-region command items, and any drop-hint text are **i18n keys**
  (`shell.panel.*`, `shell.tab.*`, `shell.move.*`), provided in **en + vi**; Vietnamese diacritics and
  longer labels render intact at every permitted size and **under tab overflow** (FR-017).

## C9 — No regression (FR-016)

- The **Sprint 2 + Sprint 3** baselines hold: both header tiers, all four regions, the status bar,
  placeholder content, `Editor`-flag gating, the ≥1024px/<1024px behavior, **resize, show/hide via the
  View menu, and collapse/expand** all keep working alongside tabs + drag-dock (SC-007).
- The app bar, toolbar, and status bar stay **bespoke and outside** the engine (FR-016).

## C10 — Session scope & reset (FR-014)

- All tab grouping, tab order, and drag-dock placement is **session-only** and **Dockview-owned**. A
  **full reload returns the shell exactly to the S4 default** (one tab group per region — SC-006): no
  partial or stale layout, no persistence, no `toJSON`.

## Acceptance mapping (contract → spec)

| Contract | Requirements | Success Criteria |
|---|---|---|
| C1 tab grouping/switching | FR-001, FR-002, FR-003, FR-012 | SC-001, SC-004 |
| C2 drag-to-dock (bounded) | FR-004, FR-005, FR-006, FR-007 | SC-002, SC-008 |
| C3 pinned center | FR-010 | SC-005 |
| C4 reorder & edge-split | FR-008, FR-009, FR-011 | SC-003 |
| C5 keyboard/a11y | FR-012, FR-018 | SC-004 |
| C6 disabled caps | FR-014, FR-015 | — |
| C7 theming | FR-013 | SC-009 |
| C8 i18n | FR-017 | SC-009 |
| C9 no regression | FR-016 | SC-007 |
| C10 session/reset | FR-014 | SC-006 |
