# UI Component Library (Sprint 2)

The shared, theme-aware, accessible building blocks every later Web screen composes from. Built on
**shadcn/ui** (Radix primitives, vendored under `apps/web/src/components/ui/`) + **lucide-react**,
styled only with the semantic design tokens (see [theming.md](theming.md)). Governing rules:
[constitution-frontend.md](../../.specify/memory/constitution-frontend.md) (§I, §VI, §VIII, §XV).

## Living documentation: the component gallery

The authoritative, always-current reference is the **component gallery**
(`apps/web/src/app/ComponentGallery.tsx`) — it renders every component in its states across **both**
themes. Run it locally:

```bash
cd apps/web
VITE_FEATURE_UI_SHOWCASE=true pnpm dev   # then open the "Component gallery" tab
```

The **reference screen** tab (`ReferenceScreen.tsx`) shows a realistic app-shell layout assembled
only from these components — the starting pattern for the Sprint 3 folder UI.

## Inventory

| Category | Component(s) | Source | File |
| --- | --- | --- | --- |
| Buttons | `Button` | shadcn | `components/ui/button.tsx` |
| Inputs / forms | `Input`, `Label`, `Field` (label + help + status-token error) | shadcn / app | `components/ui/input.tsx`, `label.tsx`, `components/Field.tsx` |
| Panels / cards | `Card` (+ Header/Title/Content/Footer) | shadcn | `components/ui/card.tsx` |
| Lists | `List`, `ListItem`, `ListEmpty` | custom (§I, recorded) | `components/ui/list.tsx` |
| Dialogs / modals | `Dialog` (+ parts) | shadcn | `components/ui/dialog.tsx` |
| Notifications | `Toaster` / `toast` (status variants) | shadcn (sonner) | `components/ui/sonner.tsx` |
| Icons | lucide-react | lucide | — |
| App shell / header | `AppShell` | custom compose | `app/AppShell.tsx` |
| Side navigation | `Sidebar`, `SidebarItem` | custom (§I, recorded) | `components/ui/sidebar.tsx` |
| Tabs | `Tabs` (+ parts) | shadcn | `components/ui/tabs.tsx` |
| Dropdown menu | `DropdownMenu` (+ parts) | shadcn | `components/ui/dropdown-menu.tsx` |
| Tooltip | `Tooltip` (+ `TooltipProvider`) | shadcn | `components/ui/tooltip.tsx` |
| Theme toggle | `ThemeToggle` | app | `features/theme/ThemeToggle.tsx` |

## Guarantees (every component)

Token-driven & theme-aware (both themes, no per-use restyling); accessible (keyboard-operable,
visible focus on the blue `ring` token, roles/states exposed, `prefers-reduced-motion`); consistent
across usages; i18n via react-i18next with Vietnamese/long text intact; state conveyed via the four
status tokens, never ad-hoc colors. Verified by the Vitest+axe component suite (`apps/web/tests/`)
and the Playwright `@axe-core` audit in both themes (`apps/web/e2e/`).

## Extending

When a later sprint needs a component this library lacks, **add it here** (prefer a shadcn primitive;
build custom only when fit/bundle-size rules it out, recorded per §I) — never one-off styling on a
screen. The full design-time contract: `specs/003-ui-foundation-theme/contracts/component-library.md`.
