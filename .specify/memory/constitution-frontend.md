# AudioMam Front-End Constitution (React + Tailwind CSS v4)

This document is the **authoritative standard for all front-end code** under `apps/`. It extends
and is subordinate to the main [constitution](constitution.md): where they overlap, the main
constitution's principles (e.g., I Independently Testable, VII Living Documentation, VIII
Test-First) still apply; this document adds front-end-specific, binding rules. Deviations are a
review blocker and MUST be justified per Governance.

**Scope**: React (TypeScript) web client and any future React surfaces. Styling is **Tailwind
CSS v4** (CSS-first). Localization is front-end only (English + Vietnamese), per the main
constitution.

## Core Principles

### I. Component Architecture & Composition (NON-NEGOTIABLE)

- Function components with Hooks only — **no class components**.
- **Reuse before build (UI components).** Prefer an actively-maintained, accessible,
  Tailwind-compatible component library or headless primitive set (e.g., shadcn/ui, Radix UI,
  Headless UI, React Aria) over hand-writing UI from scratch. Build a component yourself **only**
  when no suitable library exists, or when licensing/bundle-size/fit clearly rules the options out —
  and record that reason in the PR. Before adopting a library, vet it for active maintenance,
  accessibility, bundle size, TypeScript support, and license. Any custom component MUST still meet
  every standard here (a11y, types, Tailwind tokens, tests).
- **Adopted design system & icons.** The project's component library is **shadcn/ui** (Radix
  primitives + Tailwind, vendored under `@/components/ui` so the code is owned in-repo); the icon
  library is **lucide-react**. Use these by default; introduce an alternative only with recorded
  justification. Import icons individually (`import { Play } from 'lucide-react'`), size them with
  Tailwind utilities (`size-4`), and let them inherit color via `currentColor`/theme tokens.
- **Adopted layout engine (Dockview).** The workspace/panel system's docking, resizing, tabbing, and
  floating MUST be built on **Dockview** (`DockviewReact`) rather than hand-rolled — this is
  "reuse before build" for the docking engine; vet and record the dependency like any other. Prefer
  **`DockviewReact` with out-of-scope features disabled** over downgrading to `GridviewReact`/
  `PaneviewReact` when tabs / drag-dock / float / serialization are on the roadmap, so a later engine
  swap is avoided. **Confine the engine to the dock area** — app chrome (app bar, toolbar, status bar)
  stays bespoke shadcn. **Theme its `--dv-*` CSS variables by mapping them to semantic tokens** (the
  §VIII-permitted "`style` sets a CSS variable, utilities read it" pattern), never raw hex or forked
  CSS. Keep layout state in **Zustand** (no `persist` unless persistence is an intended Workspaces
  feature), never server data (§III). **Verify the engine's splitter keyboard/ARIA and build a keyboard/
  ARIA layer on top if it falls short** — accessibility is non-negotiable (§VI). Type panel `params`
  (§II) and dispose engine subscriptions on unmount (§IV). Because jsdom has no layout engine, **test
  geometry/drag in Playwright and state/ARIA in RTL** (§IX). Adopted in Sprint 3
  (`specs/007-panel-resize-show-hide`).
- Each component has a single responsibility and is small enough to read at a glance; extract a
  child component or a custom hook before a file becomes hard to follow.
- Prefer **composition over configuration**: build complex UI by composing small components and
  passing `children`, not by adding many boolean flags to one mega-component.
- Separate concerns: keep data-fetching/logic in hooks and container components; keep
  presentational components pure (props in, UI out) and side-effect-free where practical.
- Organize by **feature**: `apps/web/src/features/<feature>/` for feature code, `apps/web/src/lib/`
  for shared utilities, `apps/web/src/components/` for shared presentational components. Avoid
  cross-feature imports.
- **Use path aliases, not deep relative imports (`../../`).** Cross-directory imports MUST use a
  configured path alias; deep relative paths (`../../…`) are a review smell. The alias set:
  - `@/*` → `src/*` — the catch-all (and what **shadcn/ui** generates, so vendored
    `components/ui/*` keep `@/`).
  - Granular aliases preferred for first-party app code: **`@app`**, **`@components`**,
    **`@features`**, **`@lib`**, **`@i18n`** → the matching `src/` subfolder.
  - **Same-directory** imports stay relative (`./sibling`) — don't alias within a folder.
  - Aliases MUST be defined in **`vite.config.ts` (`resolve.alias`)** AND mirrored in
    **`tsconfig.json` / `tsconfig.app.json` (`compilerOptions.paths`)** so the bundler, the
    type-checker, and Vitest all resolve them; adding an alias to only one is a defect.

### II. Type Safety (NON-NEGOTIABLE)

- TypeScript **strict** mode; the build MUST typecheck with zero errors.
- **No `any`** — use `unknown` plus narrowing, generics, or precise types. Avoid non-null
  assertions (`!`) except where provably safe and commented.
- All component props, hook returns, and module public APIs are explicitly typed; model mutually
  exclusive states with **discriminated unions**, not optional-flag soup.
- Derive types from a single source (e.g., infer from schemas/`zod` or the OpenAPI contract) rather
  than hand-duplicating server shapes.

### III. State Management Discipline

**State taxonomy (choose the right tool):**

- **Local state** → `useState`/`useReducer`. Keep state as local as possible; lift only when
  genuinely shared, and only to the nearest common ancestor.
- **Server state** (anything fetched from the API) → **TanStack Query (React Query)**.
- **Global client / UI state** (not from the server) → **Zustand**.
- **URL / navigational state** (current route, path params, query/filter params) → **React Router**;
  the URL is the source of truth — do not mirror it into Zustand/Context/component state (§XVI).
- **Static cross-cutting providers** (theme, auth context, i18n) → **React Context** — for stable
  values only, not as a general-purpose mutable store.

**Single source of truth (NON-NEGOTIABLE):** Server data lives **only** in TanStack Query. It MUST
NOT be copied into Zustand, Context, or component state. Stores hold client/UI state (IDs,
selections, view flags) and read server data through query hooks — never a duplicate cache.

**TanStack Query best practices:**

- One `QueryClientProvider` at the app root with sensible defaults (`staleTime`, retry policy).
- Reads use `useQuery`; writes use `useMutation` and **invalidate** (or set) the affected queries on
  success — do not hand-maintain parallel copies.
- **Query keys** are hierarchical and consistent (`['feature', 'entity', params]`), centralized as
  key factories rather than scattered string literals.
- The typed API client in `apps/web/src/lib` holds the fetch calls; thin `useX` query/mutation hooks
  wrap them per feature. No fetching inside `useEffect`.
- Render the real states (`isPending`/`isError`/data); derive view data with `select` instead of
  copying into local state; use optimistic updates only with a correct rollback path.

**Zustand best practices:**

- Small, focused stores (or sliced stores), each owning one cohesive area (e.g., editor, panels,
  workspace); colocate actions with the state they mutate.
- Components subscribe with **selectors** (`useStore(s => s.x)`) — never select the whole store — to
  minimize re-renders; use shallow equality for multi-field selects.
- Updates are **immutable** (spread or Immer middleware); no in-place mutation.
- **No server data and no derived state** in the store — compute derived values in selectors/at
  render. Persist only genuine UI preferences (e.g., theme, layout) via the `persist` middleware,
  never server data or secrets.
- Keep stores framework-light and testable: a store is plain state + actions, importable without
  React.

**General:** state updates are immutable everywhere; do not store derived state — compute it during
render or via a selector.

### IV. Hooks & Effects Correctness

- Follow the **Rules of Hooks**; `eslint-plugin-react-hooks` MUST be enabled and clean.
- `useEffect` is for **synchronizing with external systems**, not for deriving data or reacting to
  prop changes that could be handled during render or in event handlers.
- Every effect declares complete, honest dependencies and returns a **cleanup** when it subscribes,
  times, or allocates.
- Extract reusable stateful logic into **custom hooks** (`useX`); hooks contain no JSX.

### V. Performance (measured, not premature)

- Apply `React.memo`/`useMemo`/`useCallback` **only where a measured need exists**; default to the
  simplest code.
- Lists use **stable, unique keys** (never the array index for dynamic/reorderable lists).
- **Code-split** at route boundaries with `React.lazy`/dynamic import + `Suspense`; show meaningful
  fallbacks.
- Virtualize long lists; debounce/throttle high-frequency handlers; avoid creating new object/array
  literals in hot render paths when it causes re-renders.

### VI. Accessibility (a11y) (NON-NEGOTIABLE)

- Use **semantic HTML first**; reach for ARIA only to fill genuine gaps.
- All interactive elements are **keyboard operable** and have accessible names/labels; manage focus
  for dialogs/menus/route changes.
- Maintain visible focus (`focus-visible`); never remove focus outlines without an accessible
  replacement. Respect `prefers-reduced-motion`.
- `eslint-plugin-jsx-a11y` MUST be enabled; aim for WCAG 2.1 AA (color contrast, labels, roles).
- **Buttons get a hover/focus tooltip; show the shortcut when there is one.** Every button (icon-only
  buttons especially) MUST show a tooltip on hover **and** keyboard focus giving its action label; when
  the action has a keyboard shortcut, the shortcut MUST be shown in the tooltip too. Use the shared
  shadcn **`Tooltip`** (the app mounts one **`TooltipProvider`** in `AppProviders`, and the test harness
  mirrors it) — do **not** hand-roll tooltips or rely on the native `title` attribute (it is invisible to
  keyboard focus and unstyleable). Prefer a small reusable wrapper (e.g. `TooltipButton`) that renders
  the label + an optional `kbd` shortcut chip and sets the button's accessible name from the label, so
  icon-only buttons stay labeled. Shortcut hints MUST be **platform-aware** (⌘ on Apple, Ctrl elsewhere)
  and MUST match the actual key handler; the button SHOULD also set `aria-keyshortcuts`. Discoverability
  is not optional under §XV minimalism (see §XV.a: "handles/affordances must stay discoverable").

### VII. Internationalization

- **No hardcoded user-facing strings** — every label, message, and error goes through react-i18next.
- Supported languages: **English and Vietnamese**; UTF-8 end to end; Vietnamese diacritics MUST
  render and round-trip intact.
- Use the `Intl` APIs (locale-aware dates, numbers) rather than manual formatting.
- Back-end returns stable, locale-independent error **codes**; the client maps codes to localized
  messages (consistent with the main constitution's front-end-only localization).

### VIII. Styling — Tailwind CSS v4 (NON-NEGOTIABLE)

- Tailwind v4 is the **only** styling system. Install via the official Vite plugin
  (`@tailwindcss/vite`) with `@import "tailwindcss";`. No competing CSS frameworks; no sprawling
  hand-written global CSS beyond the Tailwind entry and theme.
- **CSS-first configuration**: define the design system with the v4 `@theme` block (color, spacing,
  typography, radii, shadows, breakpoints) — not a legacy JS `tailwind.config`.
- **Token-first, utility-first**: compose UI from utilities bound to theme tokens. Arbitrary values
  (`[...]`) are a last resort and MUST be justified.
- Prefer **extracting a React component** over duplicating long class lists; use `@apply` only for
  genuinely repeated semantic component classes.
- Compose conditional/variant classes with a helper — `clsx` + `tailwind-merge`, or
  **`class-variance-authority` (cva)** for component variants. Class names MUST be **complete static
  strings** (no dynamically concatenated fragments) so v4 content detection includes them.
- **Theming / multi-theme**: components MUST use **semantic tokens** (`bg-background`,
  `text-foreground`, `bg-primary`), never raw palette values. Themes are CSS-variable sets switched
  by a `[data-theme="…"]` attribute on `<html>` so new themes (beyond light/dark) are added without
  touching components. Follow the template in [docs/architecture/theming.md](../../docs/architecture/theming.md);
  the active theme is a persisted UI preference in a Zustand store (§III).
- **Mobile-first responsive** using breakpoint variants; do not hand-write media queries outside the
  theme. Use `sr-only` for assistive text.
- `prettier-plugin-tailwindcss` MUST order class lists. **The inline `style` prop is prohibited for
  anything a utility can express** (colors, spacing, layout, typography → use token-bound utilities).
  It is **permitted only** for what utilities genuinely cannot express:
  - **Setting CSS custom properties** (design-token variables) — e.g. theming a third-party widget by
    mapping its internal variables to our semantic tokens
    (`style={{ '--normal-bg': 'var(--popover)' }}`, as the sonner `Toaster` does), or handing a token
    value to a component that reads it. Prefer this "`style` sets a CSS variable, utilities read it"
    pattern over hard-coded inline values.
  - **Truly dynamic, runtime-computed values** that cannot be enumerated as static classes (e.g. a
    transform from drag coordinates, a height measured at runtime, a percentage derived from data —
    common on the editor canvas). Even then, prefer setting a CSS variable consumed by a utility.

  Any `style` use MUST reference **semantic tokens** (`var(--…)`), never raw palette/hex values, and a
  static-utility alternative MUST be chosen whenever one exists. Inline `style` for static colors,
  spacing, or sizing a token already defines is a review blocker.

### IX. Testing (test-first)

- Develop **test-first** per the main constitution (Principle VIII): write the failing test, see it
  red, then implement.
- Use **React Testing Library** with user-centric queries (role/label/text); do **not** assert on
  implementation details (internal state, class names, component instances).
- Mock the network at the boundary (e.g., MSW), not by stubbing internal modules.
- Cover the meaningful states: loading, empty, error, and success — not just the happy path.
- End-to-end (Playwright) covers the critical user journey; unit/component tests cover the rest.

### X. Code Quality, Tooling & Security

- **ESLint** (flat config) with `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y` MUST pass
  with zero errors; **Prettier** (with the Tailwind plugin) formats all code. Disabling a lint rule
  requires an inline justification comment.
- **No secrets in the client** — configuration via `import.meta.env` only; never embed credentials
  or tokens in front-end code or bundles.
- Avoid `dangerouslySetInnerHTML`; if unavoidable, sanitize input. Keep dependencies current and
  minimal; review new dependencies for size and maintenance.
- The CI gate (build + lint + test) blocks merges on failure, consistent with the main
  constitution's zero-regression rule.

### XI. Refactoring Discipline

- **Behavior-preserving + green tests.** Refactor only with the test suite green; a refactor changes
  structure, never observable behavior, and the tests stay green throughout (the "refactor" in the
  main constitution's red-green-refactor).
- **Separate refactor from behavior change.** Keep refactors in their own commits/PRs, distinct from
  feature or bug-fix changes, so review and revert stay clean.
- **Small, automated steps.** Prefer IDE/automated refactorings (rename, extract component/hook) and
  codemods for repo-wide changes; avoid big-bang rewrites without explicit justification.
- **Refactor toward these standards** — e.g., extract a component/hook when one grows or logic
  repeats; replace prop-drilling with composition or a Zustand store; replace ad-hoc `fetch`/effects
  with TanStack Query; replace string class concatenation with `cva`/`clsx`; replace raw colors with
  theme tokens; adopt a vetted component library in place of bespoke UI; delete dead code.
- **Tests should not need rewriting.** Because tests are user-centric (RTL), a behavior-preserving
  refactor should not require changing them; if it does, the tests were coupled to implementation —
  fix the tests, not the standard.
- **No premature abstraction.** Abstract on the third duplication (rule of three), not the first.
  Leave each touched file cleaner (boy-scout rule) without scope-creeping unrelated rewrites; update
  affected docs per main-constitution Principle VII.

### XII. Clean Code

- **Intention-revealing names.** Components, hooks, props, variables, and handlers say what they are
  and do; no cryptic abbreviations. Event handlers read as `handleX`/`onX`; booleans read as
  predicates (`isLoading`, `hasError`).
- **Small, single-purpose functions/components** at one level of abstraction. If a component does
  several things or a block needs a comment to explain it, extract a child component or a custom
  hook.
- **Keep JSX declarative.** Move non-trivial conditionals, computations, and data shaping out of JSX
  into named variables, functions, or hooks; JSX should read as a description of the UI.
- **Few props; a wide prop API only for reusable components.** A long prop list on a
  feature/screen component is a design smell — prefer **composition** (`children`/slot props),
  context for cross-cutting values, or **splitting the component** over growing the prop list, and
  group related values into one object. A broad, well-typed prop API is acceptable **only for
  genuinely reusable** (design-system/library-style) components, where configurability is the point.
  Avoid boolean flag props that change behavior — model variants explicitly (discriminated
  unions, §II).
- **Guard clauses over nesting.** Return early; keep nesting and complexity shallow.
- **No magic values.** Name numbers/strings as constants; never magic Tailwind class strings — use
  theme tokens (§VIII).
- **Comments explain _why_, not _what_.** Prefer self-documenting code; delete commented-out code and
  dead code (lint enforces no-unused).
- **DRY with judgment.** Remove genuine duplication (rule of three, §XI); favor high cohesion and low
  coupling between features. Consistent formatting is automated (Prettier + ESLint, §X).

### XIII. Asynchronous Programming

- **Server async goes through TanStack Query** (§III), not hand-rolled `fetch` in effects/handlers.
  Read async state from the hook (`isPending`/`isError`/`data`); don't mirror it into `useState`.
- **No floating promises.** Every promise is `await`ed (in `try/catch` or a mutation's
  `onError`), returned, or explicitly discarded with `void` for intentional fire-and-forget
  (e.g., `void i18n.changeLanguage('vi')`). Surface failures in the UI — never swallow them.
- **Never pass an `async` function directly to `useEffect`.** Define the async function inside the
  effect and call it; return a cleanup. Use an `AbortController`/`AbortSignal` to cancel in-flight
  work on unmount (TanStack Query handles this for queries).
- **`async` event handlers must handle their own errors** and avoid setting state after unmount.
  Don't mark a handler `async` unless it awaits.
- **Render is synchronous** — never `await` during render; use Suspense/query states for async data.
- **Parallelize independent awaits** with `Promise.all`; await sequentially only for dependent steps.

### XIV. Forms & Validation

- **React Hook Form (RHF) for all non-trivial forms.** Register inputs (uncontrolled by default) for
  minimal re-renders; do not duplicate form state in `useState` — RHF owns it.
- **Schema-based validation with Zod** via `@hookform/resolvers`. The Zod schema is the single
  source of validation, and the form value type is inferred from it (`z.infer`) — no hand-written
  duplicate types (§II).
- **`Controller` only for controlled / third-party inputs**; prefer `register` for native inputs.
- **Accessible errors.** Each field associates its message via `aria-invalid` + `aria-describedby`;
  validation messages are i18n keys resolved through react-i18next (§VII), never hardcoded strings.
- **Server/submit errors** are surfaced from the mutation's error state (§III) or via RHF
  `setError`, mapping back-end error codes to localized messages — distinct from client-side
  field validation.

### XV. Minimal, Restrained Visual Design

The UI follows a **minimal design** philosophy: clarity and content first, the least chrome that
does the job. Minimal means _restrained and intentional_, never _unfinished_ — accessibility (§VI)
and the shared design system (§I/§VIII) still bind.

- **Content first, low chrome.** Lead with the user's content and primary action; remove decorative
  elements, heavy borders, drop shadows, gradients, and ornamentation that don't aid comprehension.
  Use **whitespace and spacing** (not boxes/dividers) as the primary means of grouping.
- **Flat style (not skeuomorphic).** The visual language is **flat**: solid fills and clean 2D
  shapes; **no** skeuomorphism, bevels, embossing, glossy/3D effects, or faux-realistic textures.
  Avoid shadows and gradients as decoration — convey elevation/hierarchy through spacing, surface
  tone, and a hairline border only when genuinely needed. Iconography is simple **line/flat**
  (lucide), consistent stroke width — never detailed or photorealistic.
- **Restrained palette.** Default to a neutral, mostly monochrome surface with a **single accent**
  for primary actions/focus; color carries **meaning** (state, action), not decoration. Honor
  dark/light theming via semantic tokens (§VIII) — no ad-hoc colors.
- **Limited typographic scale.** A small, consistent set of sizes/weights from the design system;
  establish hierarchy through size/weight/spacing, not many fonts or colors.
- **One primary action per view.** Make the primary action obvious; demote secondary actions
  (ghost/text buttons); avoid competing calls-to-action.
- **Progressive disclosure.** Show the essential by default; reveal advanced/rarely-used options on
  demand (details/menus) rather than crowding the default view.
- **Reduce visual noise.** Prefer few elements, consistent alignment to the layout grid, and
  generous density only where data demands it; every element must justify its presence.
- **Reuse, don't restyle.** Build screens from the shared component library (§I) with default
  variants; one-off styling to "decorate" a screen is a review smell.
- **Minimal ≠ inaccessible.** Sufficient contrast, visible focus states, adequate hit targets, and
  clear labels are NON-NEGOTIABLE (§VI) and take precedence over visual reduction.

**Rationale**: A broadcast editing tool is used all day under time pressure; a calm, low-noise,
content-first interface reduces cognitive load and speeds routine tasks, and a restrained system is
cheaper to keep consistent as the many later UI sprints (S2 onward) build on shared components.

### XV.a Editor / Workspace Surfaces (applying §XV to the audio editor)

The audio editor and other dense workspace surfaces (multitrack timeline, waveform canvas, meters,
Clipbin) apply §XV **in spirit** — calm, low-noise, flat — but as a **dense, precise, functional
canvas**, not a whitespace-led layout. Literal minimalism (airy whitespace, low contrast, hidden
controls) harms a precision all-day tool. For editor surfaces this section governs; §XV governs all
other (chrome) surfaces. (Editor work is Sprint 18+; the tokens below are a Sprint 2 deliverable.)

- **Dark by default.** The editor defaults to the **dark** theme (eye strain over long sessions;
  waveform legibility), while still supporting light via the §VIII semantic theme tokens.
- **Functional color on content.** §XV's "single accent / mostly-monochrome" governs the **chrome**;
  on the **canvas** color is required _signal_ — tracks, clips, selection, markers, automation lanes,
  and arm/solo/mute/record states use a **systematized functional palette** (theme tokens), never
  ad-hoc colors.
- **Near-flat, not zero-depth.** Stay flat aesthetically, but use **subtle tonal layering** (per-lane
  surface tones, selected vs. unselected clips) and **hairline separators** so a dense multitrack
  view stays scannable. Level meters may use the conventional green→amber→red (a justified functional
  gradient exception).
- **Affordances stay visible.** Editable elements — clip edges, fade handles, automation points,
  playhead, drag targets — MUST have discoverable handles and clear hover/active/focus states with
  adequate hit targets. Minimalism MUST NOT hide editing affordances; accessibility (§VI) wins.
- **Intentional density.** Information density is appropriate here (§XV permits it "where data
  demands it"); prefer a tight, scannable layout over airy whitespace when editing many tracks.
- **Reuse the system.** Build editor surfaces from shared components/tokens (§I). The **Sprint 2
  design system MUST define editor-ready tokens** — a dark surface/elevation scale, the functional
  content-color palette (tracks/clips/states), and waveform/meter colors — so the editor (S18+)
  reuses them instead of introducing one-off styling.

**Rationale**: Professional audio editors (Dalet OneCut, Pro Tools, Audition, Hindenburg) are dense,
precision, all-day tools where literal minimalism backfires. Applying the minimal/flat language as
"calm chrome + dense functional canvas" keeps the editor consistent with the rest of the app while
serving real editing work; defining the tokens in S2 prevents editor styling drift at S18.

### XVI. Routing & Navigation (React Router)

Client-side routing is **React Router** (`react-router-dom`), configured as a **data router**
(`createBrowserRouter` + `RouterProvider`) with a centralized route tree — not hand-rolled
conditional rendering or bespoke `history` handling.

- **The URL is the source of truth for navigational state.** Route params and **search params**
  (`useSearchParams`) own "where am I / what is open, selected, or filtered"; do NOT duplicate that in
  Zustand, Context, or component state (this extends §III's single-source-of-truth rule to
  navigation). **Parse and validate** search params (e.g. with Zod) and keep them typed (§II) rather
  than trusting raw strings; use `location.state` only for ephemeral, non-bookmarkable hints — never
  server data.
- **Nested & layout routes for shared chrome.** Model shared app shells (header + side nav, the
  immersive editor surface) as **layout routes** that render `<Outlet/>`; child routes fill the
  content. Organize routes **by feature** with a central route module that composes each feature's
  routes (§I); no cross-feature route coupling.
- **Code-split at route boundaries.** Use route-level lazy loading (React Router's `lazy` route
  option, or `React.lazy` + `Suspense`) so each route/feature loads on demand with a meaningful
  fallback (ties to §V).
- **Server data stays in TanStack Query.** Prefer TanStack Query as the data layer (§III). If a route
  uses React Router **loaders/actions**, they MUST delegate to the query client
  (`queryClient.ensureQueryData`) so there is **one cache** — never a second copy of server data in
  route state. Keep loaders/actions thin (orchestration, not business logic).
- **Navigate the right way.** In-app navigation uses **`<Link>` / `<NavLink>`** (never a raw `<a>` for
  internal routes); programmatic navigation uses **`useNavigate`** in event handlers/effects — **never
  during render** (redirect via a `<Navigate>` element or a loader `redirect()` instead).
- **Protected & flag-gated routes are declarative.** Auth-guarded areas are a **layout route** that
  checks the session and redirects to sign-in — not ad-hoc `if (!authenticated)` scattered across
  screens. Routes for unfinished/flagged work are gated by the **runtime feature flag** (main
  constitution Principle III): when the flag is off the route is unregistered or redirects to the
  fallback, so no hidden work leaks (consistent with the Editor-flag pattern).
- **Errors & not-found.** Every route subtree has an **`errorElement` / `ErrorBoundary`** and there is
  a catch-all **404** route; route errors render a graceful, localized message (§VII), never a blank
  or raw screen.
- **Accessibility on navigation (NON-NEGOTIABLE, §VI).** On route change, **manage focus** (move focus
  to the main region/heading), announce the new view to assistive technology, and restore scroll with
  **`<ScrollRestoration>`**. Visible focus and full keyboard operability still bind.
- **Testing.** Exercise routing through user-centric navigation (RTL with a memory router; Playwright
  for journeys), asserting visible outcomes and the resulting URL — not router internals (§IX).

**Rationale**: A data router with the URL as the source of truth keeps navigational state shareable,
bookmarkable, and back/forward-correct; layout routes model the app's shells (Management vs. Editor)
cleanly; delegating loaders to TanStack Query preserves the single-cache rule; and declarative
guards/flag-gates keep auth and unfinished work consistent with the project's zero-regression,
feature-flag discipline.

> **Adoption note (Principle VII):** The app uses React Router per this section. A data router
> (`apps/web/src/app/router.tsx`) selects the shells via layout routes: `/` is the post-login home
> (the immersive editor when the `Editor` flag is on, else a redirect to `/folders`), `/folders` is the
> Management folder view, and `/sign-in` is the public route — all under an auth-guard `ProtectedLayout`.
> (Sprint 3A's original interim Zustand `navStore` shell switch has been retired.)

## Governance

- This front-end constitution is **authoritative for `apps/` code** and is subordinate to the main
  AudioMam [constitution](constitution.md); conflicts are resolved in favor of the main
  constitution's core principles, then this document.
- **Compliance**: front-end plans, PRs, and reviews MUST verify adherence. A change violating a
  NON-NEGOTIABLE principle MUST NOT be merged.
- **Amendments** follow the same procedure and semantic-versioning policy as the main constitution
  (MAJOR: incompatible removal/redefinition; MINOR: new principle/section or materially expanded
  guidance; PATCH: clarifications). Record amendments here and reconcile drift per main-constitution
  Principle VII.
- **Runtime guidance**: `docs/architecture/` and the current feature plan provide day-to-day detail;
  neither may contradict this document.

## Appendix — Reference Patterns (Examples)

Illustrative, canonical snippets. They demonstrate the principles above; adapt names per feature.

### Server state — TanStack Query (key factory + hooks) — §III

```ts
// apps/web/src/features/files/api.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listFiles, renameFile } from '@/lib/apiClient';

export const fileKeys = {
  all: ['files'] as const,
  list: (folderId: string) => [...fileKeys.all, 'list', folderId] as const,
};

export function useFiles(folderId: string) {
  return useQuery({ queryKey: fileKeys.list(folderId), queryFn: () => listFiles(folderId), staleTime: 30_000 });
}

export function useRenameFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: renameFile,
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: fileKeys.list(vars.folderId) }),
  });
}
```

### Global client/UI state — Zustand (selectors, persist, no server data) — §III

```ts
// apps/web/src/stores/uiStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({ sidebarOpen: true, toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })) }),
    { name: 'audiomam-ui' },
  ),
);

// Subscribe with a selector (minimal re-renders) — never select the whole store:
// const sidebarOpen = useUiStore((s) => s.sidebarOpen);
```

### Routing — React Router data router (layout + protected + flag-gated + lazy) — §XVI

```tsx
// apps/web/src/app/router.tsx
import { createBrowserRouter, redirect, Outlet } from 'react-router-dom';
import { queryClient } from '@lib/queryClient';
import { sessionQuery } from '@features/auth/api';

// Loader delegates to the query client — one cache, no server data in route state (§III).
const requireAuth = async () => {
  const authenticated = await queryClient.ensureQueryData(sessionQuery);
  return authenticated ? null : redirect('/sign-in');
};

export const router = createBrowserRouter([
  { path: '/sign-in', lazy: () => import('@features/auth/SignInRoute') },
  {
    element: <Outlet />, // ProtectedLayout renders shared chrome + <Outlet/>
    loader: requireAuth,
    children: [
      // The editor route gates itself on the runtime `Editor` flag, else redirects to /folders.
      { index: true, lazy: () => import('@features/editor/EditorRoute') },
      { path: 'folders/*', lazy: () => import('@features/catalog/FolderRoute') },
      { path: '*', lazy: () => import('@app/NotFoundRoute') },
    ],
  },
]);

// In-app navigation: <NavLink to="/folders">…</NavLink>; programmatic: useNavigate() in handlers.
```

### Variant component — cva + tailwind-merge + semantic tokens — §I, §VIII

```tsx
// apps/web/src/components/Button.tsx
import { cva, type VariantProps } from 'class-variance-authority';
import { twMerge } from 'tailwind-merge';

const button = cva(
  'inline-flex items-center justify-center rounded-[--radius] font-medium focus-visible:ring-2 focus-visible:outline-none',
  {
    variants: {
      variant: { primary: 'bg-primary text-primary-foreground hover:opacity-90', ghost: 'bg-transparent hover:bg-muted' },
      size: { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <button className={twMerge(button({ variant, size }), className)} {...props} />;
}
```

### Theming — extensible multi-theme

See the full, extensible template (CSS tokens, Zustand theme store, apply hook, switcher, and
"how to add a theme") in [docs/architecture/theming.md](../../docs/architecture/theming.md).

### Clean code & refactoring (before → after) — §XI, §XII

```tsx
// ❌ Before: vague names, boolean flag prop, logic + magic values in JSX, deep nesting,
//    raw hex color, non-semantic markup.
function List({ data, b }: { data?: Track[]; b: boolean }) {
  return (
    <div>
      {data && data.length > 0 ? (
        data.map((d) => (
          <div className="p-2 text-[#1a1a1a]" onClick={() => doThing(d, b)}>
            {d.t.length > 20 ? d.t.slice(0, 20) + '...' : d.t}
          </div>
        ))
      ) : (
        <div>empty</div>
      )}
    </div>
  );
}
```

```tsx
// ✅ After: intention-revealing names, typed props (no flag), guard clause, extracted helper +
//    named constant, theme token, declarative JSX, semantic + accessible markup.
const TITLE_MAX = 20;
const truncate = (text: string, max = TITLE_MAX) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

interface TrackListProps {
  tracks: Track[];
  onSelect: (track: Track) => void;
}

export function TrackList({ tracks, onSelect }: TrackListProps) {
  if (tracks.length === 0) return <EmptyState />;

  return (
    <ul className="flex flex-col gap-1">
      {tracks.map((track) => (
        <li key={track.id}>
          <button className="text-foreground p-2" onClick={() => onSelect(track)}>
            {truncate(track.title)}
          </button>
        </li>
      ))}
    </ul>
  );
}
```

**Version**: 1.15.0 | **Ratified**: 2026-06-18 | **Last Amended**: 2026-07-10

<!--
Amendment 1.14.0 (2026-06-22, MINOR — expanded guidance): §I gains an "Adopted layout engine
(Dockview)" rule — the workspace/panel system's docking/resize/tabs/float MUST be built on Dockview
(DockviewReact), not hand-rolled (reuse-before-build, vetted/recorded); prefer DockviewReact with
out-of-scope features disabled over downgrading to Gridview/Paneview when docking is on the roadmap;
confine the engine to the dock area (app chrome stays bespoke shadcn); theme its --dv-* variables by
mapping to semantic tokens (§VIII-permitted), never raw hex/forks; layout state in Zustand (no persist
unless an intended Workspaces feature, §III); verify and, if needed, supply splitter keyboard/ARIA
(§VI non-negotiable); type panel params (§II), dispose subscriptions on unmount (§IV); test
geometry/drag in Playwright and state/ARIA in RTL since jsdom has no layout engine (§IX). Reconciles
drift where this guidance lived only in the frontend-constitution skill; decided in Sprint 3
(specs/007-panel-resize-show-hide). No principle removed/redefined.

Amendment 1.13.0 (2026-06-19, MINOR — new principle): added §XVI "Routing & Navigation (React
Router)" — React Router as a centralized data router (`createBrowserRouter` + `RouterProvider`);
the URL (route + validated search params) is the source of truth for navigational state (extends §III,
no mirroring into Zustand/Context); nested/layout routes for shared app shells; route-level code
splitting (§V); loaders/actions delegate to TanStack Query so there is one cache (§III); `<Link>`/
`useNavigate` (no raw `<a>`, no navigation during render); declarative protected + runtime-flag-gated
routes (main constitution Principle III); per-route error boundaries + 404; focus management/scroll
restoration on navigation (§VI); user-centric routing tests (§IX). Adds a §III taxonomy entry for URL
state and an appendix data-router pattern. Records the Sprint 3A reconciliation (interim Zustand
`navStore` shell switch → migrate to layout routes when multi-route navigation lands). No principle
removed/redefined.

Amendment 1.12.1 (2026-06-19, PATCH — clarification): §I makes the path-alias rule explicit and
binding — cross-directory imports MUST use a configured alias (`@/` catch-all + granular `@app`,
`@components`, `@features`, `@lib`, `@i18n`), defined in BOTH `vite.config.ts` and the tsconfig
`paths`; same-directory imports stay relative; vendored shadcn `components/ui/*` keep `@/`. Reflects
the alias config added to apps/web. No principle removed/redefined.

Amendment 1.12.0 (2026-06-19, MINOR — expanded guidance): §VIII clarifies the inline `style` prop
rule — still prohibited for anything a utility can express, but explicitly PERMITTED for (a) setting
CSS custom properties (mapping a third-party widget's variables to our semantic tokens, e.g. the
sonner Toaster) and (b) truly dynamic, runtime-computed values utilities cannot enumerate (e.g. drag
transforms, measured sizes, data-derived percentages on the editor canvas). Any such `style` MUST
reference semantic tokens, never raw values, and prefer the "style sets a CSS variable, utilities
read it" pattern. Codifies a pattern adopted in Sprint 2. No principle removed/redefined.

Amendment 1.11.0 (2026-06-19, MINOR — new section): added §XV.a "Editor / Workspace Surfaces" —
applies the minimal/flat language to the audio editor as a dense, precise functional canvas
(dark-by-default, functional content color, near-flat tonal layering, visible affordances,
intentional density); requires Sprint 2 to define editor-ready design tokens. Governs editor
surfaces; §XV governs chrome. No principle removed/redefined.

Amendment 1.10.0 (2026-06-19, MINOR — expanded guidance): §XV gains a "Flat style (not
skeuomorphic)" rule — flat 2D visual language, solid fills, no bevels/3D/gloss/textures, shadows and
gradients avoided as decoration, simple line/flat (lucide) iconography. Reinforces the minimal
philosophy. No principle removed/redefined.

Amendment 1.9.0 (2026-06-19, MINOR — new principle): added §XV "Minimal, Restrained Visual Design"
— content-first, low chrome, restrained palette with a single accent, limited type scale, one
primary action per view, progressive disclosure, reuse over restyle; minimal never overrides
accessibility (§VI) or the shared design system (§I/§VIII). Rationale: a calm, low-noise UI suits an
all-day broadcast editing tool and stays consistent across the many later UI sprints. No principle
removed/redefined.
-->
