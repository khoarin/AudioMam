# UI Contract: Compact Tabs & Floating-Panel Actions Fix

Front-end UI contract for this feature (there is **no HTTP/RPC API** — no `docs/api/` change, Principle VI).
It defines the observable behavior the implementation and tests must satisfy. Requirement ids reference
[spec.md](../spec.md); decisions reference [research.md](research.md).

---

## 1. Floating-panel actions menu opens — FR-001, FR-003

- On a **floating** panel's header, activating the **`...` panel-options** affordance (pointer click or
  keyboard) MUST **open the panel actions menu**.
- The menu MUST render **above the floating window** — fully visible, not clipped, off-screen, or behind the
  floating container or any other chrome.
- The menu MUST be **dismissable** (click-away / Escape) leaving the floating window in place, and
  **keyboard-operable**: focus moves into the menu, items are reachable, each action is announced to
  assistive technology (the carried Sprint 5 a11y posture).
- The floating window keeps its `role="dialog"` + accessible name (unchanged `floatingA11y` decoration).

## 2. Floating menu action set — FR-002 (clarified: full set incl. Auto-hide)

- The floating-panel menu MUST offer the **full docked action set**: **Re-dock**, **Move-to-region**, and
  **Auto-hide** (the **Float** command is omitted while already floating).
- **Re-dock** returns the panel to its default region/group and closes the floating window (Sprint 5).
- **Auto-hide** MUST **re-dock the panel and then collapse it to its edge strip** (auto-hide acts on a
  docked panel); afterward the panel is reachable from its strip (Sprint 5 peek/pin).
- **Move-to-region** docks the panel into the chosen region (Sprint 5).

## 3. Trigger is not swallowed by the float drag — FR-001

- Initiating the `...` trigger MUST open the menu rather than start a floating-window move-drag (the trigger
  consumes its own pointer gesture); dragging the rest of the header still moves the window.

## 4. Compact tabs — FR-004, FR-005

- Panel tabs MUST render **compact** — small (~12px) label text and reduced padding/height — matching the
  mockup (`docs/mockup/edit-page.html`).
- The **active** tab MUST be marked by the mockup's **accent underline** (with emphasized text); **inactive**
  tabs MUST be subdued. There MUST NOT be a competing filled-card active background (softened in the theme if
  present) — the underline is the active indicator.

## 5. No tab-behavior regression — FR-006

- Tab **selection**, **keyboard** navigation (Left/Right/Home/End, Enter/Space), **drag-to-dock**, **tab
  overflow**, and the `role="tab"`/`role="tablist"` semantics MUST work exactly as Sprint 4.
- Long / Vietnamese tab labels MUST **truncate gracefully** within the compact tab without breaking the strip.
- The active tab text MUST keep **AA contrast** at the smaller size, in both themes.

## 6. Theming — FR-007

- The compact tabs (and any theme-CSS active-tab change) and the floating menu MUST be styled from the design
  tokens and **restyle uniformly on theme toggle**; no raw palette values.

## 7. No regression — FR-008

- No Sprint 2–6 shell behavior regresses: dock regions, resize / show-hide / collapse, tabs / drag-dock,
  float / auto-hide / re-dock, the always-on center Editor, the menu bar / customizable toolbar, and theme
  toggle all continue to work.

---

## Acceptance mapping (contract → spec)

| Contract section | Spec |
|---|---|
| 1 Menu opens above the window | FR-001, FR-003; US1; SC-001 |
| 2 Full action set incl. Auto-hide | FR-002; US1; SC-002 |
| 3 Trigger vs float-drag | FR-001; US1 |
| 4 Compact / underline tabs | FR-004, FR-005; US2; SC-003/SC-004 |
| 5 No tab regression | FR-006; US2; SC-005/SC-006 |
| 6 Theming | FR-007; SC-004 |
| 7 No regression | FR-008; SC-005 |
