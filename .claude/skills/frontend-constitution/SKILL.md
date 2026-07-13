---
name: "frontend-constitution"
description: "Apply and enforce the AudioMam front-end engineering standards when writing, reviewing, or refactoring any front-end code under apps/ (React + TypeScript, Tailwind CSS v4, TanStack Query, Zustand, React Hook Form + Zod, shadcn/ui + lucide-react, accessibility, testing, async, clean code, refactoring). Use proactively before producing or changing front-end code."
argument-hint: "Optional: a file/area to apply the standard to or review"
metadata:
  author: "AudioMam"
  source: ".specify/memory/constitution-frontend.md"
user-invocable: true
disable-model-invocation: false
---

# Front-End Constitution

You are about to write, review, or refactor front-end code under `apps/`. Apply the project's
front-end engineering standards directly (no Spec Kit workflow required).

## Steps

1. **Read the authoritative standard**: `.specify/memory/constitution-frontend.md`. Also honor the
   core principles in `.specify/memory/constitution.md` (they take precedence on conflict —
   especially VIII Test-First and VII Living Documentation).
2. **Apply it to the task**:
   - If **implementing/refactoring**: write code that satisfies every applicable principle below.
     Follow Test-First (write the failing test first), then implement.
   - If **reviewing**: check the change against each principle and report violations by section
     (e.g., "§III: server data mirrored into useState"), with the fix.
3. **Reconcile drift** (Principle VII): if the code and this standard diverge, fix the code or
   propose a constitution amendment via `/speckit-constitution` — never leave it silently inconsistent.

## Quick rules (summary — the file is authoritative)

- **§I Components**: function components only; reuse before build; **shadcn/ui** is the design
  system (vendored under `@/components/ui`), **lucide-react** for icons; feature-based folders.
- **§II Types**: TypeScript strict, no `any`; discriminated unions; infer types from Zod/OpenAPI.
- **§III State**: local → `useState`; **server state → TanStack Query only** (single source of truth,
  never mirror into Zustand/Context/state); global client state → **Zustand** (selectors, no server
  data); static cross-cutting → Context.
- **§IV Hooks/Effects**: Rules of Hooks; effects for synchronization not derivation; cleanup.
- **§V Performance**: measured memoization; stable keys; route code-splitting.
- **§VI Accessibility**: semantic HTML, keyboard, labels; `eslint-plugin-jsx-a11y` clean. **Every
  button shows a hover/focus tooltip with its action label — and its keyboard shortcut when it has one**
  (platform-aware ⌘/Ctrl, matching the real handler). Use the shared shadcn `Tooltip` (+ app-level
  `TooltipProvider`) via a reusable wrapper like `TooltipButton`; never the native `title` attribute.
- **§VII i18n**: no hardcoded strings — react-i18next (en + vi), UTF-8.
- **§VIII Tailwind v4**: CSS-first `@theme` semantic tokens (`bg-background`, `text-foreground`,
  `bg-primary`, `text-destructive`…), `[data-theme]` dark mode; variants via `cva` + `cn`
  (clsx + tailwind-merge); complete static class names; no inline styles.
- **§IX Testing**: test-first; React Testing Library (user-centric queries); MSW at the boundary;
  cover loading/empty/error/success.
- **§X Quality/Security**: ESLint + Prettier clean; no secrets in the client.
- **§XIII Async**: server async via TanStack Query; no floating promises (`void` for fire-and-forget);
  never pass `async` to `useEffect`; `Promise.all` for independent awaits.
- **§XIV Forms**: React Hook Form + Zod (`@hookform/resolvers`); messages are i18n keys; accessible
  errors (`aria-invalid`/`aria-describedby`).
- **§XI Refactoring + §XII Clean Code**: behavior-preserving refactors with green tests, separate
  from behavior changes; intention-revealing names; small components; declarative JSX; few props
  (a wide prop API only for reusable components).

## Layout engine — Dockview (`DockviewReact`)

Dockview is the **adopted layout engine** for the workspace/panel system (dockable, resizable,
tabbed, floating panels). Decided in Sprint 3 (`specs/007-panel-resize-show-hide/`); applies to all
shell/panel work. Best practices (consistent with §I/§III/§VI/§VIII):

- **Reuse, don't hand-roll (§I).** Use Dockview for docking/resize/tabs/float/serialization instead of
  building splitters/drag-dock/floating yourself. It is a vetted dependency (MIT, active, first-class
  TS, zero runtime deps). Build custom only for genuine gaps (see a11y below).
- **Pick `DockviewReact`, gate features — don't downgrade the component.** When the roadmap needs
  tabs/drag-dock/float/serialization, build on **`DockviewReact`** from the start and **disable**
  not-yet-in-scope features (`disableDnd`, `locked` groups, no floating/popout calls, no tab-add
  affordance). Do **not** start on `GridviewReact`/`PaneviewReact` for a resize-only slice if docking is
  coming — you'd have to swap engines later. Use Gridview/Splitview/Paneview only when full docking is
  genuinely never needed for that surface.
- **Confine the engine to the dock area.** App chrome (app bar, toolbar, status bar) stays **bespoke
  shadcn/Tailwind** outside Dockview; Dockview governs only the panel/dock region.
- **Theme via CSS-variable mapping, not forks (§VIII).** Import the Dockview stylesheet, then map its
  `--dv-*` variables to our **semantic tokens** (`--dv-group-view-background-color: var(--background)`,
  separators → `var(--border)`, …) for **both** themes, scoped under the `[data-theme]` attribute. This
  is the §VIII-permitted "`style`/CSS sets a variable, tokens supply the value" pattern. **Never** patch
  Dockview CSS with raw hex/palette values, and never let its chrome theme inconsistently from the rest
  of the shell.
- **Wrap, don't duplicate.** Register existing panel bodies as Dockview panel components; don't rewrite
  panel content to live inside the engine.
- **Registry is the single source of the region map.** Build the layout programmatically from a typed
  panel registry (id, region, default size, min/max, grow priority, hideable); reproduce geometry in
  code rather than hard-coding a serialized blob as the source of truth.
- **Layout state is UI state (§III).** Visibility / collapse / sizes go in a **focused Zustand store**
  (selectors, immutable updates, **no server data**). **Persist layout only when it is an intended
  feature** (Workspaces) via `toJSON`/`fromJSON`; otherwise **no `persist`** (session-only) so reload
  returns to the default.
- **Accessibility is non-negotiable (§VI) — verify the sashes.** Dockview's splitter keyboard/ARIA is
  **undocumented**; verify with keyboard + axe (both themes). If sashes aren't focusable, arrow-key
  resizable, and exposing `role="separator"` + `aria-orientation`/`aria-valuenow`, **build a thin
  keyboard/ARIA layer on top** of Dockview's sizing API — don't switch engines or skip a11y.
- **Types (§II).** Type panel `params`/component props and the registry; no `any` on Dockview APIs.
- **Effects cleanup (§IV/§XIII).** Dispose Dockview API subscriptions (`onDidLayoutChange`, etc.) on
  unmount; no floating promises.
- **Testing (§IX).** jsdom has **no layout engine** — test resize geometry/drag/min-max and reload
  behavior in **Playwright**; use **RTL** for visibility/collapse **state**, menu behavior, and ARIA;
  MSW at the network boundary. i18n all panel titles/menu labels (en + vi).
- **Visual (§XV/§XV.a).** Engine chrome stays calm/flat/token-themed, but resize/collapse **handles must
  stay discoverable** with visible hover/active/focus — minimalism must not hide affordances.

## Verify

After changes, the standard expects: `pnpm -C apps/web build`, `pnpm -C apps/web lint`, and
`pnpm -C apps/web test` to pass.
