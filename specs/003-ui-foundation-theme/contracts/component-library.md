# Contract: Shared Component Library (Sprint 2)

The **UI contract** later sprints build against: the committed inventory of shared components, the
behavioral guarantees every component upholds, and the theme-toggle component's interface. Component
**props** follow the vendored shadcn/Radix APIs (owned in-repo under `@/components/ui`); the committed
surface here is **which components exist** and **what guarantees they meet**.

## Universal guarantees (every shared component)

1. **Token-driven & theme-aware** — styled only via semantic tokens; renders correctly in light and
   dark with no per-use restyling (FR-006).
2. **Accessible (§VI / FR-007)** — semantic HTML; fully keyboard-operable; visible `focus-visible`
   ring (the blue `ring` token); roles/states exposed to assistive tech; adequate hit targets;
   respects `prefers-reduced-motion` (FR-014). Verified by axe in both themes (SC-004/SC-005).
3. **Consistent (FR-009 / SC-009)** — identical sizing/spacing/states
   (default/hover/focus/active/disabled) wherever reused.
4. **i18n & Unicode (§VII / FR-013)** — all labels via react-i18next (en/vi); renders Vietnamese
   diacritics and longer-than-typical labels without corruption, clipping, or layout breakage.
5. **State via status tokens** — components conveying state (toasts, form errors) use
   `success/warning/destructive/info`, never ad-hoc colors.

## Committed inventory

| Category | Component | Source | Key states / notes |
| --- | --- | --- | --- |
| Buttons | `Button` | shadcn (exists) | variants (default/outline/secondary/ghost/destructive/link), sizes; primary = blue accent |
| Inputs / forms | `Input`, `Label`, `Field` | existing | label + help + **error** (status token) via `aria-invalid`/`aria-describedby` |
| Panels / cards | `Card` | shadcn | flat surface (no decorative shadow); header/content/footer slots |
| Lists | list pattern | compose | item rows, selected state, **empty state** |
| Dialogs / modals | `Dialog` | shadcn | focus trap, ESC/overlay dismiss, labelled title |
| Notifications | `Toast`/`Sonner` | shadcn | success/warning/error/info variants (status tokens); auto-dismiss; reduced-motion aware |
| Icons | lucide-react | lucide | line/flat, `currentColor`, `size-4` default |
| App shell / header | `AppShell` | compose | header + side nav + content regions on the layout grid |
| Side navigation | `Sidebar`/nav | shadcn | collapsible; keyboard navigable; active item state |
| Tabs | `Tabs` | shadcn | roving focus; selected indicator |
| Dropdown menu | `DropdownMenu` | shadcn | keyboard menu nav; focus return on close |
| Tooltip | `Tooltip` | shadcn | hover/focus trigger; non-essential info only (not keyboard-trap) |

> Custom (non-shadcn) components — only `AppShell` composition — are recorded per §I (no suitable
> single primitive). Each still meets every universal guarantee above.

## `ThemeToggle` component contract

- A **two-state** control toggling between `light` and `dark` (no "follow system" option).
- Reads/writes the persisted preference via the theme store; toggling re-resolves all tokens
  immediately (SC-001) with no flash.
- Accessible: a labelled control (i18n `theme.toggle`/`theme.light`/`theme.dark`), keyboard-operable,
  with state exposed (e.g., `aria-pressed`), and a clear focus ring.

## Demonstration-artifact contract

- **Reference Screen** (`ReferenceScreen`) — composed **only** of the inventory above; demonstrates a
  realistic header + side-nav + content layout on the grid; uniform theming on toggle; usable ≥768px
  to wide desktop.
- **Component Gallery** (`ComponentGallery`) — renders every inventory component in its relevant
  states across **both** themes; serves as the library's living documentation (FR-015).

## Change rules

- Adding a component/variant is backward-compatible. Removing or renaming a committed component is a
  breaking change requiring consumer updates + doc-sync (Principle VII). When a later sprint needs a
  component not listed, it is **added to this library** (extending the system), never one-off styled
  (FR-006 edge case).
