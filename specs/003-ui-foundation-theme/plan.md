# Implementation Plan: UI Foundation & Theme (Sprint 2)

**Branch**: `003-ui-foundation-theme` | **Date**: 2026-06-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-ui-foundation-theme/spec.md`

## Summary

Sprint 2 builds the **Web client's visual and interaction foundation** so every later UI sprint
(folder tree S3, file views S12–S14, search S15–S17, the audio editor S18+) composes from one shared
design system and one component library instead of re-styling. It delivers (1) a complete **design
token system** (color, typography, spacing, layout grid, radius, elevation) expressed CSS-first as
semantic Tailwind v4 tokens with coherent **light + dark** values — including a single **blue accent**,
a **four-status semantic palette** (success/warning/error/info), and **editor-ready tokens** (dark
surface/elevation scale, functional track/clip/state palette, waveform/meter colors per front-end
constitution §XV.a); (2) a **shared component library** — the named minimum (buttons, inputs/forms,
panels/cards, lists, dialogs, notifications/toasts, icons) **plus app-shell/navigation primitives**
(app shell/header, side nav, tabs, dropdown menu, tooltip), all theme-aware and accessible; (3) a
**light/dark theme toggle** that applies uniformly and persists, with **no flash of the wrong theme**
on first paint; and (4) two demonstration artifacts — an **app-shell reference screen** and a
**component gallery** — assembled only from shared components/tokens.

Technical approach: **extend** the Sprint 0 Web scaffold (`apps/web` — React 19 + TypeScript strict,
Vite, Tailwind CSS v4 CSS-first, shadcn/ui vendored under `@/components/ui`, lucide-react, Geist
Variable, react-i18next en/vi, TanStack Query) rather than introduce a new stack. The theme switch is
realized with the **Zustand persisted store + apply-hook** blueprint already documented in
[docs/architecture/theming.md](../../docs/architecture/theming.md) — **adapted** to a two-state
light/dark toggle (no selectable "follow system" control; `system` remains only the first-visit
default) — plus a small **inline pre-paint script** in `index.html` to set `data-theme` before React
mounts (eliminating the flash FR-005 forbids). Verification adds **automated accessibility/contrast
audits** (axe, both themes) and a **theme-toggle assertion**; pixel/visual-regression is deferred.

No back-end, no HTTP API, no data model, no audio. This is a **Web-client-only** sprint depending on
Sprint 0 (not Sprint 1). See [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript (strict) on React 19; front-end only (`apps/web`). No back-end work.

**Primary Dependencies** (existing, reused): **React 19**, **Vite 8**, **Tailwind CSS v4**
(`@tailwindcss/vite`, CSS-first `@theme`), **shadcn/ui** (radix-nova style, Radix primitives vendored
under `@/components/ui`), **lucide-react** (icons), **@fontsource-variable/geist** (type), **TanStack
Query** (server state — untouched this sprint), **react-i18next** (en/vi), **react-hook-form + zod**
(form components), **class-variance-authority + clsx + tailwind-merge** (variants). **New
dependencies**: **`zustand`** (persisted theme-preference store, mandated by front-end constitution
§III — not yet installed); shadcn-added components (card, tabs, dropdown-menu, tooltip, dialog, toast/
sonner, sidebar/navigation as needed); test-time **axe** tooling (`vitest-axe`/`jest-axe` for
component contrast + `@axe-core/playwright` for E2E both-theme audits).

**Storage**: Browser **localStorage** for the single persisted UI preference (`audiomam-theme`) via
Zustand `persist`. No server/database storage (constitution §III: persist only UI preference, never
server data).

**Testing**: **Vitest + React Testing Library** (jsdom) with **MSW** for any network boundary
(existing setup), **Playwright** for the critical-journey E2E (existing). Test-first
(red→green→refactor, Principle VIII). Adds automated **axe** contrast/a11y assertions run across both
themes and an automated **theme-toggle uniformity** assertion. **Visual-regression snapshot testing
is out of scope** (deferred to a hardening sprint, per spec).

**Target Platform**: Modern evergreen desktop browsers (the Web editing client). Desktop-first.

**Project Type**: Web application — multi-module monorepo; this sprint touches the front-end
(`apps/web`) and front-end docs (`docs/architecture/`) only.

**Performance Goals**: Theme toggle applies in a **single repaint with no flash** (correct
`data-theme` set pre-paint on load; FR-005/SC-002). Interaction stays responsive; no measured
heavy-compute path this sprint.

**Constraints**: WCAG 2.1 AA contrast in **both** themes (FR-008/SC-004, axe-verified); uniform
theming with zero stale-theme elements (SC-001, toggle-assertion-verified); semantic tokens only — no
raw palette values in components (front-end §VIII); **minimal/flat** visual language (§XV) that never
overrides accessibility (§VI); **desktop-first responsive** ≥1024px primary, usable down to ~768px
(FR-016); reduced-motion respected (FR-014); Vietnamese text renders intact (FR-013); reuse shadcn —
don't hand-build (§I).

**Scale/Scope**: One design-token system (light + dark, plus editor token group); ~12–14 shared
components/primitives; 2 demonstration artifacts (reference screen + gallery); 2 themes only.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Theme-toggle-applies-uniformly and sample-screen-from-shared-components are demoable end-to-end on staging; ships ≥1 automated test + a manual UI checklist (quickstart) | PASS |
| II | Verified Against Standard Sample Media | No audio this sprint → no PCM/BWF/MPEG1L2 fixtures; **Vietnamese Unicode** text **is** exercised in component rendering (FR-013) | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | New foundation does not break Sprint 0 sign-in/sample flow; existing test suite (regression) stays green; in-progress demonstration screens gated by a simple FE flag/route until ready | PASS |
| IV | Non-Destructive Editing | No audio editing this sprint | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No-flash, single-repaint theme application is an acceptance behavior (FR-005/SC-002) | PASS |
| VI | Repository Architecture & API-First | Work confined to `apps/web` (front-end bucket); **no HTTP API → no `docs/api/` change**; the "contract" is a UI/design-token contract documented in `contracts/` + `docs/architecture/` | PASS |
| VII | Living Documentation & Constitution Upkeep | Updates `docs/architecture/theming.md` (toggle decision, accent/status/editor tokens), adds component docs (the gallery), reconciles two drifts (below); doc-sync in DoD | PASS |
| VIII | Test-First Development | Tasks ordered test-first; RTL/axe tests precede component implementation; theme-toggle assertion precedes the switch wiring | PASS |

**Front-end constitution (constitution-frontend.md)**: This sprint is squarely the §I/§VIII/§XV
domain. Compliance plan: **§I** — reuse **shadcn/ui** primitives (vendored), build custom only where
no primitive fits (recorded); organize under `apps/web/src/components/ui` (library) and
`apps/web/src/features/theme` (theme feature). **§II** — strict TS, no `any`, discriminated unions for
component variants (cva). **§III** — theme preference in a **persisted Zustand store** (UI state only);
TanStack Query untouched; no server data in the store. **§VI** — semantic HTML, keyboard operable,
visible focus, `prefers-reduced-motion`, WCAG AA (axe-gated). **§VII** — i18n keys for all labels
(theme.*, component labels); no hardcoded strings. **§VIII** — Tailwind v4 **CSS-first `@theme`**
tokens; **cva** variants; semantic tokens only; `prettier-plugin-tailwindcss` ordering. **§IX** — RTL
user-centric tests, MSW at the boundary, cover loading/empty/error/success; Playwright for the toggle
journey. **§XV / §XV.a** — minimal/flat language; **define editor-ready tokens now** (consumed at S18).
**No violations.**

**Result**: No violations. Complexity Tracking not required.

> **Drift reconciliations (recorded per Principle VII — not violations):**
>
> 1. The main constitution's "Shared UI foundation first … built early **(S5)**" predates the master
>    roadmap (`plan.md`), which places the UI foundation & theme at **S2** ("Depends on: S0"). The
>    roadmap is authoritative for sprint numbering; the "(S5)" wording is stale. Recommend a future
>    **PATCH** to the constitution to read "(S2)". Code/plan align with the roadmap; no behavior change.
> 2. [docs/architecture/theming.md](../../docs/architecture/theming.md) blueprints a switcher with a
>    selectable `system` option (and an example `sepia` theme). The spec (clarified) mandates a
>    **two-state light/dark toggle with no selectable "follow system"**; `system` is the first-visit
>    default only. This sprint **adapts** the blueprint (keeps the persisted store + apply-hook,
>    changes the control) and **updates theming.md** in the doc-sync step to match, also recording the
>    new accent/status/editor tokens and the pre-paint anti-flash script.
> 3. The constitution Sync Impact Report (v1.6.2) warned "apps/web (feature 001) uses plain Vite CSS,
>    NOT Tailwind v4." That drift was **already resolved** by commit `42866b9` (Tailwind v4 +
>    shadcn/ui adopted); the warning is stale and is noted resolved here.

## Project Structure

### Documentation (this feature)

```text
specs/003-ui-foundation-theme/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 output — decisions (anti-flash, toggle, accent, axe, deps)
├── data-model.md        # Phase 1 output — token taxonomy + component inventory ("entities")
├── quickstart.md        # Phase 1 output — validation/run guide + manual UI checklist
├── contracts/
│   ├── design-tokens.md         # the design-token contract (names, themes, status/editor groups)
│   └── component-library.md     # the shared-component API contract (inventory, props, states)
├── checklists/
│   └── requirements.md  # spec quality checklist (already created/validated)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the Sprint 0 `apps/web` layout; **bold** = new in Sprint 2.

```text
docs/
└── architecture/
    └── theming.md                  # UPDATED — toggle decision, accent/status/editor tokens, anti-flash

apps/web/
├── index.html                      # + inline pre-paint theme script (sets data-theme before mount)
├── package.json                    # + zustand; + axe test deps; + shadcn-added components
├── src/
│   ├── index.css                   # design tokens: + blue accent, + 4 status tokens (light+dark),
│   │                               #   + editor-ready token group (surfaces/content/waveform/meter)
│   ├── main.tsx                    # wires useApplyTheme at root
│   ├── components/
│   │   └── ui/                      # shadcn primitives (vendored): button,input,label (exist) +
│   │                               #   card, list, dialog, toast/sonner, tabs, dropdown-menu,
│   │                               #   tooltip, sidebar/nav, app-shell/header
│   ├── features/
│   │   └── theme/                   # NEW theme feature
│   │       ├── themeStore.ts        # Zustand persisted store (light|dark preference)
│   │       ├── useApplyTheme.ts     # keeps <html data-theme> in sync (incl. live OS change pre-toggle)
│   │       └── ThemeToggle.tsx      # two-state light/dark toggle (accessible, i18n)
│   ├── app/
│   │   ├── AppShell.tsx             # NEW shared app-shell (header + side nav + content) from primitives
│   │   ├── ReferenceScreen.tsx      # NEW app-shell demonstration screen (US3a)
│   │   └── ComponentGallery.tsx     # NEW component showcase across both themes (US3b)
│   └── i18n/locales/
│       ├── en.json                  # + theme.* + component label keys
│       └── vi.json                  # + theme.* + component label keys (Vietnamese)
├── tests/                          # Vitest + RTL (co-located FE tests, per constitution §VI)
│   ├── theme/                       # themeStore, useApplyTheme, ThemeToggle (uniformity assertion)
│   ├── components/                  # per-component a11y + theme-aware render tests (axe)
│   └── a11y/                        # axe contrast audit across both themes
└── e2e/
    └── theme-and-shell.spec.ts      # Playwright: toggle journey + @axe-core/playwright both-theme audit
```

**Structure Decision**: Extend the existing constitution-mandated layout. All work lives under the
front-end bucket `apps/web` (Principle VI), with the only cross-cutting doc change in
`docs/architecture/theming.md`. The design tokens stay **CSS-first** in `index.css` (front-end §VIII);
the theme switch is a small **`features/theme`** module (Zustand store + apply-hook + toggle); shared
components are **vendored shadcn primitives** under `components/ui` (§I) and composed into an
`AppShell`, a `ReferenceScreen`, and a `ComponentGallery` under `app/`. No back-end, `src/`,
`infrastructure/`, `docs/api/`, or `tests/` (back-end) directories are touched.

## Complexity Tracking

> No constitution violations — this section is intentionally empty. Adding `zustand` is mandated by
> front-end constitution §III (it was simply not yet installed), and the editor-token group is a
> required §XV.a deliverable, not added complexity.
