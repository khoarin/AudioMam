# Phase 0 Research: Float & Auto-hide Panels (Sprint 5)

**Feature**: `009-panel-float-autohide` | **Date**: 2026-06-24 | **Plan**: [plan.md](plan.md)

This sprint adds **no new dependency** (Dockview was adopted in S3) and **no NEEDS CLARIFICATION** remain
(five decisions resolved across three `/speckit-clarify` sessions, see spec `## Clarifications`). The
research below records the **design decisions** for enabling+bounding float and **building auto-hide on
top of** the **merged** S4 Dockview host, in the format Decision / Rationale / Alternatives.

> **Ground truth (current `apps/web` tree).** The S4 host is merged and wired: `WorkspaceShell` renders
> `<WorkspaceDock/>`; `WorkspaceDock.buildLayout` builds one tab group per region (rail 2nd+ panel
> `direction:'within'`), the Editor is added first with a `CENTER_MIN_WIDTH` constraint and pinned via
> **drag guards** (`onWillDragPanel` rejects dragging the Editor out; `onWillShowOverlay` + `isOverlayAllowed`
> reject tab-drops onto it), tab drag is on, and `DockviewReact` is passed **`disableFloatingGroups`**.
> `DockTabs` (tablist a11y), `PanelMoveMenu` (keyboard move-to-region via `panel.api.moveTo`), `dockDrag.ts`
> (`isOverlayAllowed`/`resolveMoveTarget`), `announce.ts`, and the token-mapped `dockview-theme.css` all
> exist. S5's deltas are scoped against exactly this code.

## R1 — Enable floating groups, bounded to the clarified surface

- **Decision**: **Remove the `disableFloatingGroups` prop** from `DockviewReact` so the floating-group API
  is available, and **bound** it:
  - **Single-panel float** — the Float command calls **`api.addFloatingGroup(panel, { position, width,
    height })`** with the panel being floated; the panel leaves its docked group (which keeps its other
    tabs) into a new floating group (FR-001).
  - **Viewport-bounded** — Dockview clips floating groups to the dock container by default; the host
    confirms a floating group cannot be dragged/resized so its header leaves the shell's main area
    (FR-002). The first spike asserts this clamp; if a bound option is needed it is set on the host (not a
    fork).
  - **Command-only entry** — float is created **only** by the explicit `PanelActionsMenu` command;
    **drag-out-to-float stays unwired** — any native float drop-zone Dockview would offer during a drag is
    suppressed in `onWillShowOverlay` (extending the S4 guard), so the S4 single-panel-tab-dock surface is
    unchanged (FR-016).
  - **Multiple floats** — each float is an independent Dockview floating group; the engine manages
    stacking with the most-recently-interacted on top (FR-008).
- **Rationale**: Reuses Dockview's native floating (reuse-before-build, §I) — move/resize/stacking come for
  free — while keeping the delivered surface exactly the clarified bounded set (single-panel,
  viewport-bounded, command-only) so S5 stays independently testable (FR-016). The constitution's Dockview
  rule names float as an anticipated roadmap capability.
- **Alternatives**: *Hand-build floating windows* — rejected (reinvents Dockview floating; more a11y/geometry
  risk). *Allow drag-out-to-float* — rejected (Q3: command-only; adds drag-cancel edge cases). *Beyond-
  viewport / OS windows* — rejected (Q1 bounded; that is S43).

## R2 — Float lifecycle: move, resize, re-dock (drag + command)

- **Decision**:
  - **Move/resize** are **native** Dockview floating-group interactions (drag the floating header to move,
    drag edges/corner to resize), clamped to the container (R1) — no custom geometry (FR-004).
  - **Re-dock by drag** reuses the **S4 drop preview + `dockDrag` guards**: dragging a floating group's tab
    back over the dock shows the same overlay and lands the panel beside (split) or as a tab, bounded
    exactly as S4 (FR-005).
  - **Re-dock by command** (no drag) is a new `PanelActionsMenu` item that returns the panel to its **S3/S4
    default region/group** via a `floatPanel.ts` helper using `panelRegistry.defaultPlacementOf(panelId)` +
    `panel.api.moveTo({ group: anchorOfDefaultRegion, position })` — mirroring the `PanelMoveMenu` move
    mechanism but targeting the registry default, not a chosen region (FR-006).
  - **Cancel** a re-dock drag (release off-zone / Esc) leaves the panel floating where it was — native
    overlay cancel (FR-007).
- **Rationale**: The whole lifecycle except "re-dock to default" is native; the one new piece is a small,
  pure, unit-testable mapping. Reusing the S4 drop preview keeps drag re-dock visually and behaviorally
  identical to docking, so users learn one model.
- **Alternatives**: *Re-dock always to drop target even for the command* — rejected (Q3-redock: the no-drag
  command goes to the fixed default, the predictable "undo the float"). *Custom resize/move handlers* —
  rejected (Dockview provides them).

## R3 — Auto-hide: build the layer on top of Dockview (no native support)

- **Decision**: Dockview has **no auto-hide / collapse-to-edge** primitive, so S5 **builds it on top** (the
  S5 analogue of S4's `DockTabs`). Auto-hiding a panel:
  1. **Removes the single panel from its Dockview group** (the group keeps its remaining tabs; an emptied
     left/right/bottom region collapses to the S3/S4 minimal state — FR-009/FR-003).
  2. **Records it in a new session-only `autoHideStore`**: `{ panelId, edge: 'left'|'right'|'bottom',
     originRegion, originGroupHint, peek: 'none' }`. The edge follows the panel's region (left/right →
     vertical strip, bottom → horizontal strip).
  3. A bespoke **`AutoHideRail`** (one per edge) renders a thin labelled strip of buttons for the
     auto-hidden panels — **shell chrome outside the engine** ("confine the engine to the dock area", §I).
  4. **Pin** removes the entry and **re-adds the panel** to its S3/S4 **default group** in the dock
     (`panelRegistry.defaultPlacementOf` + add `within` that region's group — FR-011).
- **Rationale**: Auto-hide is a different affordance from a floating window (edge-anchored, hover/sticky
  reveal), so reusing floating groups for the resting state would be the wrong primitive. Removing the
  panel from the engine and tracking it in a tiny session store keeps **single ownership** at any time
  (engine **or** store), satisfying §III. The strip is plain bespoke chrome, consistent with the app bar/
  toolbar/status bar living outside Dockview.
- **Alternatives**: *Auto-hide via a Dockview floating group at the edge* — rejected (a float is movable,
  not an edge-anchored auto-reveal; wrong affordance + worse a11y). *Keep the panel in the engine and just
  resize its group to a strip* — rejected (that is S3 region-collapse, not per-panel auto-hide that frees
  the panel from its group; and the group is shared with other tabs). *Defer auto-hide* — rejected (Q2: in
  scope, P3).

## R4 — Peek: hover-transient vs click-sticky overlay

- **Decision**: A bespoke **`PeekOverlay`** renders the auto-hidden panel's **body by id** (reusing the
  same `dockPanels` body component the dock renders — the body is a plain React component keyed by
  `panelId`, with no Dockview-context dependency) as an overlay anchored to the panel's edge:
  - **Hover** a strip button → **transient** peek: shows while hovered, **slides back when the pointer
    leaves** the overlay/strip (`peek: 'hover'`).
  - **Click** a strip button (or Enter by keyboard) → **sticky** peek: stays open until the user **clicks
    outside it, presses Escape, or re-triggers the strip** (`peek: 'sticky'`); it does **not** close on
    pointer-leave (FR-010).
  - The overlay floats **above** the docked content without permanently reflowing the layout; `prefers-
    reduced-motion` disables the slide.
- **Rationale**: Reusing the existing panel body avoids a second rendering path and keeps the peek visually
  identical to the docked panel. The transient/sticky split is the clarified VS-Code-style behavior (Q5)
  and makes the keyboard path robust (Enter = sticky, so focus can move into the panel).
- **Alternatives**: *Always-transient peek* — rejected (Q5; a deliberate click/keyboard reveal closing on
  pointer-leave is fragile and weakens keyboard use). *Re-mount the panel in a Dockview floating group for
  the peek* — rejected (movable window ≠ edge peek; heavier; loses the auto-slide semantics).

## R5 — Command & floating-window accessibility (verify-not-assume)

- **Decision**: a11y is NON-NEGOTIABLE (§VI), and both floating chrome and the bespoke auto-hide layer need
  a keyboard/ARIA layer built on top (FR-013/FR-018):
  - **Commands** — extend the S4 `PanelMoveMenu` into **`PanelActionsMenu`** (same shadcn `DropdownMenu`,
    fully keyboard-operable): **Float**, **Re-dock** (shown when floating), **Auto-hide**, **Pin** (shown
    when auto-hidden), plus the existing **Move to ▸ region**. Not rendered for the Editor (FR-012).
  - **Floating window** — each floating group exposes a **window/dialog role** with an accessible name (the
    panel title) and a **labelled, focusable close/re-dock control**, supplied via Dockview's floating
    header-actions slot / a wrapper around the floating group (built on top of the engine).
  - **Auto-hide strip** — `AutoHideRail` buttons are focusable with visible focus and labelled (panel
    title); **Enter** opens a **sticky** peek.
  - **Peek overlay** — focus moves into `PeekOverlay` on a sticky peek; **Escape** closes and **returns
    focus** to the strip button; click-outside closes.
  - **Announcements** — `announce()` (existing polite live region) reports *floated*, *re-docked to {region}*,
    *auto-hidden*, *revealed*, *pinned*.
  - The **first task is a Playwright + axe spike** confirming the floating-window role and the auto-hide
    keyboard path; any shortfall is **built on top of Dockview**, never deferred (FR-018).
- **Rationale**: Mirrors the S4 pattern (DockTabs/PanelMoveMenu) and the constitution's "verify the
  engine's keyboard/ARIA and build a layer on top if it falls short." Commands are deterministic in RTL;
  the window role and focus behavior are spike-verified then E2E-checked.
- **Alternatives**: *Trust Dockview's floating chrome a11y* — rejected (no dialog role/label; §VI blocker).
  *Keyboard-simulated float drag* — rejected (fragile; the explicit command is the robust accessible path).

## R6 — Theming the floating + auto-hide chrome

- **Decision**: **Extend the S3/S4 `dockview-theme.css`** to map the Dockview **floating-group** `--dv-*`
  variables (floating window border, header background/foreground, resize-handle, drop shadow) to the S1
  semantic tokens in **both** themes — the §VIII-permitted "set a CSS variable, utilities read it" pattern.
  The bespoke **`AutoHideRail`** and **`PeekOverlay`** are styled with **Tailwind v4 semantic tokens** like
  the rest of the bespoke chrome. No raw palette/hex; floating windows, strips, and peeks restyle uniformly
  on theme toggle (FR-014/SC-010).
- **Rationale**: Continues the exact mechanism S3/S4 established; the only new engine surface is the
  floating-group variables, and the strip/peek are ordinary bespoke components.
- **Alternatives**: *Fork Dockview CSS / raw hex* — rejected (§VIII blocker). *Inline styles* — rejected
  (not token-bound; review blocker).

## R7 — No persistence: rebuild the S4 default on reload

- **Decision**: **Dockview owns the docked + floating layout** (groups, tab order, splits, float
  position/size) as in-memory runtime state; it is **not** serialized (`toJSON`) and **not** mirrored into
  Zustand (§III). The **new `autoHideStore`** is **session-only (no `persist`)**. On mount/reload,
  `WorkspaceDock` **rebuilds the S4 default** from the registry (existing `handleReady` → `rebuild`) and
  `autoHideStore` resets — so floated windows, float positions/sizes, and auto-hidden states do **not**
  survive a reload (FR-015/SC-008).
- **Rationale**: Persistence is Workspaces (S7); serializing float/auto-hide now would pre-empt it and risk
  drift. Matches the S3/S4 session-only posture.
- **Alternatives**: *Persist float/auto-hide to storage* — rejected (that is S7). *Mirror the float tree into
  Zustand* — rejected (§III; two sources of truth).

## R8 — Testing strategy (test-first, split by capability)

- **Decision**:
  - **RTL (jsdom)** — `PanelActionsMenu` (Float/Re-dock/Auto-hide/Pin present, invoke the right action,
    announce; Editor shows none); `autoHideStore` transitions (autoHide → entry; peek hover/click; unpeek;
    pin removes; reset); `AutoHideRail` (renders per-edge, keyboard focus + Enter sticky-peek, i18n);
    `PeekOverlay` (hover→transient closes on leave, click→sticky stays, Esc/click-outside close, body
    renders, focus return); `floatPanel` re-dock-to-default mapping (pure unit).
  - **vitest-axe** — both-theme audit including floating window chrome, the auto-hide strip, and the peek
    overlay.
  - **Playwright** — float via command; **move + resize clamped** to the shell (header never leaves the
    viewport); re-dock by drag (S4 preview) and by command (→ default region/group); **multiple floats
    stack** (most-recent on top); **re-dock cancel keeps floating**; auto-hide left/right/bottom → strip;
    **hover peek transient** (closes on leave); **click peek sticky** (Esc/outside close); **pin** restores;
    **last panel auto-hidden → region collapses**; **reload → reset-to-S4-default**; ≥/<1024px preserved.
  - **Regression** — all S2 + S3 + S4 shell/e2e suites stay green (FR-017).
- **Rationale**: jsdom has no layout engine, so float geometry/clamp and peek positioning must be
  Playwright; command behavior, store transitions, ARIA, and the transient/sticky logic are deterministic
  in RTL — the constitution's explicit split for Dockview work (§IX).
- **Alternatives**: *Assert float pixel positions in jsdom* — rejected (unsupported, flaky). *E2E-only* —
  rejected (slower, weaker on state/ARIA assertions).

## Resolved unknowns

| Unknown (from Technical Context) | Resolution |
|---|---|
| How to float a single panel, viewport-bounded | R1 — remove `disableFloatingGroups`; `addFloatingGroup(panel,…)`; container-clipped; command-only (no drag-out-to-float) |
| Float move/resize/re-dock mechanics | R2 — native move/resize; re-dock by drag reuses S4 preview; re-dock command → S3/S4 default via `floatPanel` helper; native cancel |
| How to implement auto-hide (no native support) | R3 — build on top: remove panel from engine → `autoHideStore` + bespoke `AutoHideRail` strip; pin re-adds to default group |
| Peek behavior (hover vs click) | R4 — `PeekOverlay` renders the panel body by id; hover→transient, click→sticky (Esc/outside/re-trigger) |
| Floating-window + auto-hide keyboard/ARIA | R5 — `PanelActionsMenu` commands; floating window role+label+re-dock control; keyboard strip + peek; announcements; spike-verified, built on top (FR-018) |
| Theming float + strip/peek chrome | R6 — extend token-mapping CSS to floating `--dv-*`; strip/peek use semantic tokens |
| Persistence of float/auto-hide state | R7 — none; Dockview-owned floats + session `autoHideStore`, rebuilt to S4 default on reload (FR-015) |
| Test split for float vs auto-hide | R8 — RTL/axe for state+ARIA+transient/sticky, Playwright for float geometry/clamp/peek/reload |
