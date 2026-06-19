# Contract: Design Tokens (Sprint 2)

This is the **design-token contract** — the stable interface later UI sprints (S3+) and the editor
(S18+) build against. There is **no HTTP API** this sprint, so the "contract" is the set of semantic
token names, their per-theme guarantees, and the application mechanism. Token **values** may be tuned;
token **names and guarantees** below are the committed surface.

## Application mechanism (committed)

- Themes are CSS-variable sets switched by the **`data-theme` attribute on `<html>`** (attribute
  strategy; `@custom-variant dark (&:where([data-theme='dark'], …))`).
- Tokens are exposed to Tailwind via the **CSS-first `@theme inline`** block; components consume them
  as **semantic utilities** (`bg-background`, `text-foreground`, `bg-primary`, `text-success`, …).
- **Guarantee**: a component using semantic utilities renders correctly under any theme with **no
  per-component change** when a theme is switched or added.

## Token surface (semantic names — committed)

> Every name below is defined for **both** `light` (`:root`) and `dark` (`[data-theme="dark"]`).

### Neutral surface & text

`background`, `foreground`, `card`, `card-foreground`, `popover`, `popover-foreground`, `muted`,
`muted-foreground`, `secondary`, `secondary-foreground`, `accent`, `accent-foreground`, `border`,
`input`.

### Single chromatic accent (blue)

`primary`, `primary-foreground`, `ring` — the **one** chromatic accent, used for the primary action
and focus ring. **Guarantee**: `primary`/`primary-foreground` meet WCAG AA; `ring` is visibly
distinct in both themes.

### Status palette (four) — added this sprint

| Semantic | Meaning | Utilities |
| --- | --- | --- |
| `destructive` / `destructive-foreground` | error / destructive | `bg-destructive`, `text-destructive`, … |
| `success` / `success-foreground` | success | `bg-success`, `text-success`, … |
| `warning` / `warning-foreground` | warning | `bg-warning`, `text-warning`, … |
| `info` / `info-foreground` | informational | `bg-info`, `text-info`, … |

**Guarantee**: each status pair meets WCAG AA in both themes; notifications/toasts and form
error/help states use these — never ad-hoc colors.

### Shape, typography, spacing

`radius` (+ `radius-sm/-md/-lg/-xl/-2xl/-3xl/-4xl`); font family `Geist Variable` (`font-sans`);
type-scale steps and weights; spacing scale; layout grid + container widths (desktop-first: ≥1024px
primary, usable ≥768px).

### Editor-ready group (§XV.a) — defined, unused this sprint

Namespaced tokens reserved for the audio editor (S18+), defined now so the editor reuses them:

- **Surfaces/elevation**: `editor-surface-1`, `editor-surface-2`, `editor-surface-3` (dark tonal
  layering scale).
- **Functional content**: `track`, `clip`, `clip-selected`, `marker`, `automation`,
  `state-arm`, `state-solo`, `state-mute`, `state-record`.
- **Waveform/meter**: `waveform`, `meter-low`, `meter-mid`, `meter-high`, `playhead`.

**Guarantee**: present in both themes (dark-optimized per §XV.a); **not consumed** by any Sprint 2
component (presence verified — SC-010).

## Theme-switch contract

- A persisted preference of `light` or `dark` (`localStorage` key `audiomam-theme`) determines the
  active theme; **before any explicit toggle** the effective theme follows the OS
  (`prefers-color-scheme`), updating live until the first toggle.
- The correct `data-theme` is set **before first paint** (no flash — FR-005).
- Switching the theme re-resolves **100%** of on-screen tokens with zero stale-theme elements
  (SC-001).

## Versioning / change rules

- Adding a token or a new theme is **backward-compatible** (consumers unaffected).
- **Renaming or removing** a committed semantic token is a **breaking change** to this contract and
  requires updating all consumers + `docs/architecture/theming.md` in the same change (Principle VII).
