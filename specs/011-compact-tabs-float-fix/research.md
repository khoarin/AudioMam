# Phase 0 Research: Compact Tabs & Floating-Panel Actions Fix

All spec ambiguities were resolved in `/speckit-clarify` (Session 2026-06-25). This records the technical
decisions; every choice **edits an existing S4/S5 shell file** — no new dependency, store, flag, or API.

---

## D1 — Root-cause spike for the floating `...` menu (first task, verify-not-assume)

- **Decision**: Begin with a **Playwright spike** that floats a panel, clicks the `...` actions trigger on
  the floating window's header, and inspects: (a) whether `DropdownMenuContent` mounts at all; (b) its
  computed stacking vs Dockview's floating container (`.dv-resize-container`); (c) whether a `pointerdown` on
  the trigger starts a Dockview header drag instead of opening the menu. The spike fixes which of the two
  remedies (or both) is needed before touching code.
- **Rationale**: The trigger **is** rendered on floating headers (`WorkspaceDock` wires `PanelActionsMenu`
  via `rightHeaderActionsComponent`, which Dockview renders on every group header incl. floating), and the
  user sees the icon but no menu — so the failure is at open/visibility, not at render. The two known causes
  for "click `...`, nothing shows" over a Dockview floating group are (1) the Radix content (portaled to
  `body`, `z-50`) painting **under** the floating container's higher stacking context, and (2) the floating
  header capturing `pointerdown` for its move-drag before Radix opens. Confirming avoids a speculative fix
  (Principle VIII / "spike before ambiguity").
- **Alternatives considered**: Assuming z-index only and bumping it blindly — rejected: if the cause is
  pointer-capture, the menu still won't open. Assuming pointer-capture only — rejected symmetrically.

## D2 — Fix: trigger keeps the gesture + content stacks above the floating window

- **Decision**: In `PanelActionsMenu.tsx`, (a) add **`onPointerDown={(e) => e.stopPropagation()}`** to the
  trigger button (today only `onClick` is stopped) so Dockview's floating-header drag never steals the
  open gesture; (b) ensure the menu **content renders above the floating window** — raise the content's
  stacking above `.dv-resize-container` via a token/utility layer (and/or render it through a portal anchored
  to the dock root so it escapes the floating container's stacking context), per the D1 finding.
- **Rationale**: These are the minimal, reuse-first remedies that keep the existing shadcn `DropdownMenu`
  (keyboard semantics, focus, Escape, dismiss) intact. Stopping `pointerdown` is the standard fix for a
  draggable header hosting an interactive control.
- **Alternatives considered**: Replacing the dropdown with a custom popover — rejected (§I reuse; loses
  proven a11y). Disabling float-header drag — rejected: drag-to-move the float is desired S5 behavior.

## D3 — Auto-hide from a floating panel = re-dock then collapse (clarified Q1/C)

- **Decision**: Add **Auto-hide** to the menu's **floating** branch (alongside Re-dock + Move). `doAutoHide`
  detects a floating panel and **first re-docks it** (reusing `redockTarget(panelId)` + `moveTo` as the
  Re-dock command does) **then calls `autoHide(panelId)`** so the panel lands on its edge strip. For a docked
  panel the behavior is unchanged (direct `autoHide`).
- **Rationale**: `autoHideStore.autoHide()` operates on a **docked** panel (it removes it from its dock group
  into a strip); a floating panel must return to the dock first. The clarification (C) puts the full action
  set — incl. Auto-hide — on the floating menu, and "re-dock then collapse" is the only coherent semantics.
  Reuses existing helpers; no new store state.
- **Alternatives considered**: Auto-hiding directly from the float (skipping re-dock) — rejected: the strip
  belongs to a dock region, so the panel must be docked first; also keeps a single ownership model
  (engine **or** `autoHideStore`, §III). Omitting Auto-hide on floats (the pre-clarification minimal set) —
  rejected by the clarification.

## D4 — Compact tabs: ~12px text + tighter padding + underline active indicator

- **Decision**: In `DockTabs.tsx`, replace `px-3 py-1.5 text-sm` with the mockup's compact metrics
  (≈`text-xs`/12px, ≈`px-2 py-1`) and express the active state as an **underline**: `border-b-2
  border-transparent`, **active** → an accent token (`border-info` + `text-foreground`, retaining
  `font-medium`), **inactive** → `text-muted-foreground`. Keep `truncate`, the focus-visible ring, the roving
  tabindex, and all keyboard handlers unchanged.
- **Rationale**: Matches `docs/mockup/edit-page.html` (`.tab{font-size:12px;padding:5px 6px;color:tertiary}`
  / `.tab.on{color:primary;border-bottom-color:info}`) using existing semantic tokens (§VIII). The underline
  is a calm, flat indicator (§XV) and stays clearly discoverable (§XV.a).
- **Alternatives considered**: Keeping the filled-card active state at a smaller size — rejected: the user
  asked for the mockup look (underline). A new bespoke tab strip — rejected (§I; the S4 a11y layer already
  exists and must be preserved).

## D5 — Reconcile Dockview's active-tab background with the underline

- **Decision**: If Dockview's theme still paints a **filled card** on the active tab that competes with the
  underline, **soften the active/inactive tab background** in `styles/dockview-theme.css` (the existing
  `--dv-*`→semantic-token mapping) so the **underline is the active indicator**, in both themes. Confirmed
  visually in the D1/Playwright pass.
- **Rationale**: The S4 doc comment notes the active tab is distinguished partly by "Dockview's active(card)/
  inactive(muted) tab background"; to get the mockup's underline-only look, that background must be neutralized
  via the permitted CSS-variable mapping (no raw values), not by fighting it in component classes.
- **Alternatives considered**: Leaving the card background and adding an underline on top — rejected: reads as
  two competing indicators, not the mockup's clean underline.

## D6 — Testing split (test-first): RTL + Playwright

- **Decision**: **RTL** asserts the `PanelActionsMenu` floating branch (Re-dock + **Auto-hide** + Move
  present; the `float` branch hidden), that **Auto-hide-from-float re-docks then auto-hides** (assert the
  `autoHideStore` entry + that the panel left the float), and that the trigger **stops `pointerdown`**.
  **DockTabs** RTL asserts the active tab carries the underline-active indicator and inactive is subdued,
  with role/roving-tabindex/truncate intact. **Playwright** proves the **real defect is gone** (float → click
  `...` → the menu is *visible* above the window) and the float→re-dock/auto-hide journeys, plus the
  compact-tab appearance and a clean **both-theme** axe audit. Tests precede the fix (Principle VIII).
- **Rationale**: jsdom renders no Dockview floating DOM and computes no layout/stacking, so menu **visibility
  above the float** and tab **pixel metrics** are only honest in Playwright; ARIA/handler/store logic is
  deterministic in RTL — the project's established split (S3–S6).
- **Alternatives considered**: Asserting stacking/visibility in jsdom — rejected (no layout engine).

---

### Resolved unknowns

| Item | Resolution |
|---|---|
| Why the floating `...` menu shows nothing | Spike-confirmed (D1): content under the floating stacking context and/or header-drag eating `pointerdown` → fix both (D2) |
| Floating menu action set | Full docked set incl. **Auto-hide** (D3, clarified C); auto-hide-from-float = re-dock then collapse |
| Compact tab metrics / active style | ~12px + tighter padding + **underline** accent indicator (D4); soften Dockview active-card bg if needed (D5) |
| Scope of "tabs" | **All** dock tab strips uniformly (the single `DockTabs` component) |
| New dependency / store / flag | **None** — in-place edits to S4/S5 files |

No open `NEEDS CLARIFICATION` items remain. Ready for Phase 1.
