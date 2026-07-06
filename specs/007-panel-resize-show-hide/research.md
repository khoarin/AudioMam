# Phase 0 Research: Panel Resize & Show/Hide (Sprint 3)

**Feature**: `007-panel-resize-show-hide` | **Date**: 2026-06-22 | **Plan**: [plan.md](plan.md)

All Technical-Context unknowns are resolved below. Format per decision: **Decision / Rationale /
Alternatives considered**. The clarified spec already fixed the engine (Dockview), the geometry
(FR-017), the sizing model (FR-016), and the spike-failure policy (build the gap, FR-018); this phase
turns those into concrete integration decisions.

## D1 — Which Dockview surface for S3: DockviewReact (features disabled), not Gridview/Paneview

**Decision**: Use **`DockviewReact`** as the host for the main dock area now, with its **drag-to-dock,
floating, popout, and tab-grouping affordances disabled** (`disableDnd`/locked groups, no floating API
calls, no add-tab affordance). Do **not** use the lower-level `GridviewReact`/`PaneviewReact` for S3.

**Rationale**: The clarified spec adopts Dockview specifically to **de-risk S4 (tabs/drag-dock), S5
(float), and S7 (serialize) and avoid a later re-architecture**. Those are all `DockviewReact`
features. `GridviewReact`/`PaneviewReact` provide resize/collapse but **no tabs, drag-dock, or float**,
so choosing them for S3 would force swapping the whole dock area to `DockviewReact` at S4 — negating the
entire early-adoption payoff. Building on `DockviewReact` from S3 means S4/S5/S7 are mostly
*enabling* already-present capabilities. All Dockview view components share `toJSON`/`fromJSON`/
`onDidLayoutChange`, so the S7 persistence path is identical regardless.

**Alternatives considered**:
- *`react-resizable-panels` (resize-only) for S3* — clean a11y/tokens and exact S3 scope, but the
  clarified decision rejected it: it covers S3 yet still requires adopting a docking engine later.
- *`GridviewReact` + `PaneviewReact` for S3, `DockviewReact` at S4* — natural fit for resize+collapse,
  but reintroduces the re-architecture the early adoption was meant to avoid. Rejected.
- *`DockviewReact` with all features on* — ships S4/S5 behavior under an S3 label, breaking
  independent-testability and FR-014. Rejected; features are explicitly disabled.

## D2 — Region → Dockview grid mapping (reproducing FR-017 geometry)

**Decision**: Build the Dockview layout programmatically (`onReady` → `api.addPanel(...)` with explicit
positions, or `api.fromJSON(initialLayout)`), reproducing the S2 geometry exactly:

- A **top branch** containing **left | center | right** (horizontal split), over a **full-width bottom
  branch** (vertical split of the whole dock area) — matching FR-017 and the existing
  `WorkspaceShell` structure.
- **Co-located rail panels** (`folderTree`/`search`/`clipbin` on left; `effects`/`info`/`segment` on
  right) are **separate groups stacked vertically** within their rail, giving a splitter between each
  (FR-003 "stacked with splitters"), **not** tabs in one group (tabs = S4).
- The **center** holds the single `editor` group, marked **locked** (no hide/no collapse; FR-004/FR-007).

**Rationale**: Programmatic construction keeps the **panel registry the single source of the region
map** (continuing the S2 SC-007 principle) and reproduces the agreed geometry without depending on a
serialized blob. Separate stacked groups deliver FR-003 within `DockviewReact` without enabling tabs.

**Alternatives considered**: Hand-authored static `fromJSON` snapshot only — rejected as the single
source of truth (the registry stays canonical; a snapshot can be derived from it). One group per rail
with multiple tabs — rejected (that is the S4 tab presentation, FR-014).

## D3 — Show/hide mechanism (View menu + Dockview API + session store)

**Decision**: A **"View" menu** in the app bar (shadcn `Menubar`/`DropdownMenu`, lucide check icon)
lists **every panel except the center Editor** with a checkmark toggle (FR-004). Toggling **off** calls
`panel.api.close()`/`removePanel`; toggling **on** re-adds the panel to its **default region/order/size
from the registry** (FR-005). A region whose panels are all hidden collapses to a minimal state (FR-006)
and reappears when one is shown. Visibility is tracked in the **`panelLayoutStore`** (Zustand, session)
as the source of truth the menu reflects; the store and Dockview are kept in sync via
`onDidLayoutChange`.

**Rationale**: Reuses the existing shadcn menu primitives (§I) and the S2 app-bar menu chrome (FR-004's
"among the existing top menu labels"). Re-show-to-default (not last size) is exactly FR-008; reading
defaults from the registry keeps placement deterministic and avoids drift across repeated hide/show
(spec Edge Case).

**Alternatives considered**: Per-panel inline close (×) buttons — rejected for S3 (the clarified spec
fixed the View menu as the mechanism; inline close blurs toward S4 tab affordances). Mirroring
visibility into the URL — rejected (§XVI: layout is UI state, not navigational state).

## D4 — Sizing model: fixed rails, fluid center (FR-016) + min/max (FR-002)

**Decision**: Give the **center** group the **grow priority** (Dockview "high"/grow priority) so it
absorbs window-resize slack, while **left/right/bottom** hold their pixel sizes. Apply per-region
`minimumWidth`/`maximumWidth` (rails) and `minimumHeight`/`maximumHeight` (bottom) so drags clamp
(FR-002) and the center cannot be starved below its minimum. Below 1024px the existing S2 min-width
scroll container takes over (FR-015) — unchanged.

**Rationale**: Directly encodes FR-016/FR-002 using Dockview's native constraints; reuses the S2
`min-w-5xl` scroll behavior so the <1024px contract is preserved without new logic.

**Alternatives considered**: Proportional/flex sizing for all regions — rejected (the clarified spec
chose fixed rails + fluid center). Fixed pixels everywhere — rejected (center must absorb slack).

## D5 — Theming Dockview chrome via token-mapping (FR-012, §VIII-permitted)

**Decision**: Import the Dockview base stylesheet (`dockview-react/dist/styles/dockview.css`), then add
a **`dockview-theme.css` layer that maps Dockview's `--dv-*` CSS variables to the S1 semantic tokens**
(e.g. `--dv-group-view-background-color: var(--background)`, separators → `var(--border)`, active/hover
→ token equivalents) for **both** light and dark, scoped under the theme attribute on `<html>`. No raw
palette/hex; no per-component inline styles for token-expressible values.

**Rationale**: §VIII **explicitly permits** "theming a third-party widget by mapping its internal
variables to our semantic tokens" via CSS variables — this is the sanctioned pattern, not an exception
to fight. Mapping at the variable layer means light/dark switches uniformly with the rest of the shell
(FR-012/SC-005) with zero component changes.

**Alternatives considered**: Forking/overriding Dockview's compiled CSS with hard-coded colors —
rejected (raw values violate §VIII; brittle across upgrades). A bespoke Dockview theme class with
literal colors — rejected for the same reason.

## D6 — Accessibility: verify Dockview sashes, build the gap if needed (FR-010/FR-018)

**Decision**: Make the **first task a spike** that verifies, with keyboard + `vitest-axe`/
`@axe-core/playwright`, whether Dockview's sashes are **focusable, arrow-key resizable, and expose
`role="separator"` + `aria-orientation`/`aria-valuenow`**, and whether the chrome passes axe in both
themes. **If any of these fail, build a thin keyboard/ARIA layer on top of Dockview** — a focusable
separator element per boundary that handles arrow keys by driving Dockview's sizing API and exposes the
correct role/value — **without switching engines or deferring** (clarified decision). The View menu and
collapse controls are native shadcn components (already accessible).

**Rationale**: Dockview's sash a11y is **undocumented** (confirmed against the docs/README), so it
cannot be assumed — FR-018 exists precisely for this. §VI a11y is NON-NEGOTIABLE; the clarified policy
is "stay on Dockview and build the gap."

**Alternatives considered**: Assume Dockview is accessible and skip verification — rejected (unverified,
and §VI is non-negotiable). Fall back to another engine on failure — rejected by the clarified decision.

## D7 — Collapse/expand to a header strip; remember pre-collapse size (FR-007/FR-008)

**Decision**: Implement collapse/expand for the **left, right, and bottom** regions as a layer over
Dockview: a collapse control shrinks the region to a minimal header-only strip (keeping its slot) and
records the **pre-collapse size** in `panelLayoutStore`; expand restores that exact size. **Hide/show**
(D3) instead resets to the registry default. The center region exposes **no** collapse control.

**Rationale**: Dockview groups don't natively "collapse to a strip with remembered size," so this is
part of the anticipated build-the-gap work (FR-018). Keeping pre-collapse size in the store cleanly
separates collapse (restore in place) from hide (reset to default) per FR-008.

**Alternatives considered**: Treat collapse as hide-then-show — rejected (loses the slot and the
remembered size, contradicting FR-007/FR-008). Use `PaneviewReact`'s native collapse — rejected per D1
(would split the engine surface and not serve S4).

## D8 — No persistence this sprint (FR-009)

**Decision**: Do **not** call `toJSON`/persist and do **not** add `persist` middleware to
`panelLayoutStore`. All layout state is in-memory for the session; a full reload reconstructs the S2
default from the registry. `toJSON`/`fromJSON` wiring is **reserved for S7 (Workspaces)**.

**Rationale**: FR-009 is explicit and is reinforced by SC-006 (reload returns exactly to the S2
default). Avoiding persistence now prevents accidentally shipping a slice of S7.

**Alternatives considered**: Persist to `localStorage` "because Dockview makes it easy" — rejected
(that is S7 scope and would fail SC-006).

## D9 — Testing strategy across jsdom vs. real layout

**Decision**: Split coverage by capability:
- **RTL + MSW (jsdom)**: View menu lists/excludes center and toggles; hide removes a panel and the
  region reflows (assert presence/absence + ARIA, not pixels); collapse/expand **state** and
  pre-collapse-size-restore-vs-default-on-reshow (assert store/DOM state); keyboard reachability and
  ARIA roles of splitters/menu/collapse; `panelLayoutStore` unit transitions (immutable, no persist).
- **vitest-axe**: shell audit including Dockview chrome in **both** themes.
- **Playwright + axe**: pixel-level **drag-resize with min/max clamping**, **keyboard splitter resize**,
  fixed-rails/fluid-center on window resize, **reload → reset to S2 default**, and the ≥/<1024px
  behavior — the things jsdom cannot measure.
- **S2 regression**: existing `006` shell tests must stay green (FR-013); update only what the
  re-housing legitimately changes (structure assertions that now go through Dockview).

**Rationale**: jsdom has no layout engine, so size/drag math must be Playwright-tested; RTL remains the
right tool for behavior/state/ARIA. This honors §IX (user-centric) and Principle VIII (test-first).

**Alternatives considered**: jsdom-only — rejected (can't validate resize geometry). Playwright-only —
rejected (slower feedback; RTL covers state/ARIA faster and test-first).

## Resolved unknowns summary

| Unknown (Technical Context) | Resolution |
|---|---|
| Which Dockview component for S3 | **D1** — `DockviewReact`, S4/S5 features disabled |
| Region geometry in the engine | **D2** — programmatic grid, FR-017, stacked rail groups, locked center |
| Show/hide mechanism | **D3** — View menu + Dockview API + session store |
| Sizing model + min/max | **D4** — fixed rails / fluid center; native constraints |
| Theming the engine | **D5** — map `--dv-*` → semantic tokens (§VIII-permitted) |
| Splitter keyboard/ARIA | **D6** — spike to verify; build the gap if short (FR-018) |
| Collapse/expand + remembered size | **D7** — layer over Dockview; store remembers pre-collapse size |
| Persistence | **D8** — none this sprint (FR-009); `toJSON` reserved for S7 |
| Testing across jsdom/real layout | **D9** — RTL/axe for state+a11y; Playwright for geometry/reload |
