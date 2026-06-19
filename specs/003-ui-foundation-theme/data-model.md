# Phase 1 Data Model: UI Foundation & Theme (Sprint 2)

This sprint has **no business/domain data and no persistence beyond one UI preference**. The "data
model" here is the **design-token taxonomy**, the **theme/preference model**, and the **shared
component inventory** — the structures later sprints build against. (The normative contract form is in
[contracts/design-tokens.md](contracts/design-tokens.md) and
[contracts/component-library.md](contracts/component-library.md); this file is the conceptual model.)

## Entity: Design Token

A single named design decision that resolves to a concrete value **per active theme**. Components
consume tokens via Tailwind semantic utilities (`bg-background`, `text-foreground`, `bg-primary`),
never raw values (§VIII).

| Group | Tokens (semantic names) | Notes |
| --- | --- | --- |
| Surface / text | `background`, `foreground`, `card`, `card-foreground`, `popover`, `popover-foreground`, `muted`, `muted-foreground` | Neutral/monochrome; exist in scaffold |
| Accent (single) | `primary`, `primary-foreground`, `ring` | **Blue** — the one chromatic accent for primary action + focus (FR-001) |
| Secondary/util | `secondary`, `secondary-foreground`, `accent`, `accent-foreground`, `border`, `input` | Neutral; `accent` = muted hover surface (shadcn), not the brand accent |
| Status (four) | `destructive`(=error), `destructive-foreground`, **`success`**, **`success-foreground`**, **`warning`**, **`warning-foreground`**, **`info`**, **`info-foreground`** | success/warning/info **added** this sprint (FR-001) |
| Typography | font family (`Geist Variable`), type-scale steps, weights | Geist exists; scale formalized |
| Spacing / layout | spacing scale, layout grid, container widths | Desktop-first grid (≥1024 primary, ≥768 graceful) |
| Shape / depth | `radius` (+ `-sm/-md/-lg/-xl…`), elevation | Flat: elevation via surface tone + hairline, minimal shadow (§XV) |
| **Editor-ready (§XV.a)** | `editor-surface-1..3`/elevation, `track`, `clip`, `clip-selected`, `marker`, `automation`, `state-arm/-solo/-mute/-record`, `waveform`, `meter-low/-mid/-high`, `playhead` | **Defined now, unused this sprint**; reused by S18 (FR-012/SC-010) |

**Rules**:

- Every token has a **light** and a **dark** value (FR-002); values use `oklch` for perceptual
  consistency.
- Accent (`primary`/`ring`) and all status tokens MUST meet **WCAG AA** contrast against their
  paired foreground/background in both themes (SC-004/SC-011), verified by axe.
- Components reference tokens **only** by semantic name; adding a token never requires touching a
  consuming component.

## Entity: Theme

A coherent, named set of token values that, when active (`<html data-theme="…">`), governs the whole
UI's appearance.

- **Instances this sprint**: `light` (default `:root`), `dark` (`[data-theme="dark"]`). Exactly two
  (FR-002; no `sepia`/extra themes — the scaffold/theming.md example `sepia` is illustrative only).
- Each theme defines **all** token groups above, **including** the editor-ready group.
- Adding a future theme = one CSS block + (if it became selectable) one registry entry — no component
  changes (semantic-token design).

## Entity: Theme Preference (the only persisted state)

The user's remembered choice, persisted in `localStorage` (`audiomam-theme`) via Zustand `persist`.

| Field | Type | Notes |
| --- | --- | --- |
| `preference` | `'light' \| 'dark' \| undefined` | `undefined`/unset before any explicit toggle |

**State transitions**:

```text
unset (no stored preference)
  └─ effective theme = OS preference (prefers-color-scheme), updates live while unset
  └─ on first toggle ─────────────► 'light' or 'dark' (explicit; persisted)

'light'  ⇄ toggle ⇄  'dark'        (explicit; persisted; OS changes no longer apply)
```

- Persist **only** this UI preference — never server data or secrets (§III).
- Invalid/unreadable stored value → treat as unset (fall back OS → light), no error (edge case).

## Entity: Shared Component (library inventory)

Reusable building blocks, each built from tokens, theme-aware, accessible (keyboard + visible focus +
roles/states), and consistent across usages. Sourced from **shadcn** unless noted.

| Category (FR-006) | Component(s) | Source | Status |
| --- | --- | --- | --- |
| Buttons | `Button` (variants/sizes) | shadcn | exists |
| Inputs / forms | `Input`, `Label`, `Field`, form error/help states | shadcn / existing | exists; status-token error states |
| Panels / cards | `Card` | shadcn | **add** |
| Lists | list pattern (items, empty state) | shadcn/compose | **add** |
| Dialogs / modals | `Dialog` | shadcn | **add** |
| Notifications / toasts | `Toast`/`Sonner` | shadcn | **add** (uses status tokens) |
| Icons | lucide-react | lucide | exists |
| **App shell / header** | `AppShell`, header | compose | **add** |
| **Side navigation** | `Sidebar`/nav | shadcn | **add** |
| **Tabs** | `Tabs` | shadcn | **add** |
| **Dropdown menu** | `DropdownMenu` | shadcn | **add** |
| **Tooltip** | `Tooltip` | shadcn | **add** |

**Rules**: each component renders correctly in both themes with **no per-use restyling** (FR-006);
conveys state via **status tokens**, not ad-hoc colors (FR-006); is keyboard-operable with visible
focus (FR-007); renders Vietnamese/long text without breakage (FR-013); behaves identically across
screens (FR-009/SC-009).

## Entity: Demonstration Artifact

Built **only** from shared components + tokens (no one-off styling) — the proof and S3 starting
pattern.

| Artifact | What it is | Proves |
| --- | --- | --- |
| **Reference Screen** | App-shell screen: header + side nav + content region | A real screen composes from the library; uniform theming; grid adherence (US3a / FR-010 / SC-007) |
| **Component Gallery** | Showcase of every component in its states across both themes | Coverage + living documentation (US3b / FR-010 / FR-015 / SC-006) |

## Relationships

```text
Theme ──defines──> Design Token (per-theme values)        [light, dark each define all groups]
Theme Preference ──selects──> active Theme                 [unset→OS; else light|dark]
Shared Component ──consumes──> Design Token (semantic)     [never raw values]
Demonstration Artifact ──composed-of──> Shared Component + Design Token   [no one-off styling]
Editor-ready Token group ──(defined, unused)──> reused by S18 editor surfaces
```
