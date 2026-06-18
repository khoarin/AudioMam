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
- **§VI Accessibility**: semantic HTML, keyboard, labels; `eslint-plugin-jsx-a11y` clean.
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

## Verify

After changes, the standard expects: `pnpm -C apps/web build`, `pnpm -C apps/web lint`, and
`pnpm -C apps/web test` to pass.
