# Quickstart & Validation: App Shell & Dock Regions (Sprint 2)

A run/validation guide proving the workspace shell works end-to-end. Implementation detail lives in
[plan.md](plan.md), [data-model.md](data-model.md), and [contracts/](contracts/); task breakdown comes
from `/speckit-tasks`.

## Prerequisites

- Node + pnpm; dependencies installed (`pnpm install` in `apps/web`).
- No back-end needed for the front-end test suite (network is mocked by MSW). For the live app and
  E2E, the dev server runs at `http://localhost:5173` (Vite), proxying `/api` → `:5080`.
- The `Editor` flag already exists in `src/AudioMam.Api/appsettings.json` (`FeatureManagement.Editor`).

## Commands (from `apps/web`)

| Action | Command |
|---|---|
| Dev server | `pnpm dev` |
| Unit/integration (Vitest + RTL + MSW + axe) | `pnpm test` |
| E2E (Playwright) | `pnpm e2e` |
| Lint | `pnpm lint` |
| Type-check + build | `pnpm build` |

## Automated validation (test-first — write red, then implement)

Run `pnpm test`. The shell suite (`apps/web/tests/shell/`, `tests/a11y/shell.a11y.test.tsx`, updated
`tests/app/routing.test.tsx`) MUST cover:

1. **Structure (US1 / FR-001, FR-003)** — both header tiers, all four regions (left/center/right/
   bottom), and the status bar render and are landmark-labeled.
2. **Panels in regions (US2 / FR-004, FR-014)** — every `panelRegistry` panel appears as a titled
   placeholder in its mapped region; File browser is NOT a separate placeholder.
3. **Placeholders inert (FR-005)** — each placeholder shows title + "not yet available" and exposes no
   working data/controls.
4. **Editor panel flag (FR-015)** — with MSW `Editor: false` → plain placeholder, **zero** editor mock
   markup; with `Editor: true` → the `005` mock content renders (visual only).
5. **Header (US3 / FR-002, FR-016)** — brand, inert menu labels, **static sample** document title,
   inert workspace selector + notifications, functional theme toggle, account menu with functional
   Sign out.
6. **Status bar (US4 / FR-006)** — labeled static slots present; restyle with theme.
7. **Theme uniformity (SC-003)** — toggling theme restyles every shell part; no stale/unstyled areas.
8. **Keyboard & a11y (SC-006)** — keyboard reaches every interactive header/toolbar control; the
   **vitest-axe** audit passes in **both** light and dark themes.
9. **i18n / Vietnamese (FR-010, SC-005)** — labels resolve from `shell.*` in en + vi; the longest
   sample title renders without layout-breaking truncation.
10. **Routing (FR-012)** — index renders the shell; `/folders` redirects to `/`; unauthenticated `/`
    redirects to `/sign-in`; 404 catch-all intact.

Run `pnpm e2e`. `apps/web/e2e/shell.spec.ts` (+ updated `editor-responsive.spec.ts`,
`theme-and-shell.spec.ts`) MUST cover the journey: sign in → land on the shell → all regions + status
bar present → `/folders` redirects to `/` → with the `Editor` flag on the center shows mock content →
at ≥1024px no scroll, below 1024px the shell scrolls.

> **Regression note:** existing `tests/app/routing.test.tsx`, `e2e/editor-shell.spec.ts`, and the
> folder-route tests are **updated/retired** to the single-surface model (editor as a panel, `/folders`
> retired). Back-end/auth/theme suites stay green.

## Manual UI checklist (Definition of Done)

With `pnpm dev` and signed in (default `Editor` flag on in dev):

- [ ] After sign-in the landing page is the **workspace shell** (not a folder view or a separate
      editor surface).
- [ ] Two-tier header on top; left / center / right / bottom regions visibly bounded; status bar at
      the very bottom — arranged like `docs/mockup/edit-page.html`.
- [ ] Left shows Folder tree / Search / Clipbin placeholders; right shows Effects / Info / Segment as a
      tab strip; bottom shows the Mixer placeholder.
- [ ] Each placeholder shows its title + "not yet available"; nothing inside is operable.
- [ ] Center Editor: with the `Editor` flag **on**, mock tracks/clips/meters/waveform show (visual,
      inert); flip the flag **off** (mock `GET /features` or config) → plain placeholder, no editor
      markup.
- [ ] App bar: brand, inert menu labels, a **static sample document title**, inert workspace selector
      + notifications, working theme toggle, account menu → **Sign out** works.
- [ ] Toggle theme: the entire shell restyles uniformly (light ↔ dark), no stale areas.
- [ ] Switch language to Vietnamese: all labels translate; diacritics render; no broken layout.
- [ ] Keyboard-only: Tab reaches all interactive header/toolbar controls with a visible focus ring.
- [ ] Resize the window: at ≥1024px everything fits without scrolling; below 1024px the shell scrolls
      (regions stay identifiable, nothing overlaps illegibly).
- [ ] Visit `/folders` → redirected to `/` (the shell).
