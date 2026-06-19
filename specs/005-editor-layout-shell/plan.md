# Implementation Plan: Editor Layout Shell (Sprint 3A)

**Branch**: `005-editor-layout-shell` | **Date**: 2026-06-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-editor-layout-shell/spec.md`

## Summary

Sprint 3A stands up the **audio-editor layout early, as a front-end-only shell in a mock/empty
state**, behind a runtime feature flag, so the editor surface and its interaction model are validated
months before the engine (S18+) is built. Two app shells now coexist: the existing **Management app
shell** (S2/S3 — folders/search side nav) is **unchanged**, and a **new Editor app shell** is built —
a **full-screen / immersive** surface that becomes the **default post-login home when the `Editor`
flag is on** (and falls back to the folder view when off, so users are never stranded on a hidden
editor).

The Editor app shell wraps the complete editor layout — an **editor header** (left: a desktop-style
**menu bar** with placeholder action menus like File ▸ *Import file…*; right: **language** + **theme**
controls and a **user/account icon** whose menu carries functional **Sign out** and **Folder
management**), a **toolbar/transport bar** (play/stop/record as inert placeholders), a **timeline
ruler**, a **track-lane area** with a few **static mock tracks** (track headers + sample **clip
blocks**), a **waveform-canvas region** in a "no audio loaded" placeholder state, and **level meters
at rest**. Everything is purely visual: no decode, playback, recording, or EDL.

**Scope reality (decisive for this plan):** this is **front-end only**. There is **no new back-end,
API, audio, or data**. The *only* back-end touch permitted (FR-011) is **registering an `Editor`
entry in the existing `FeatureManagement` config** so it surfaces through the already-built
`GET /api/features` endpoint (like the `Catalog` flag) — **no new endpoint, no `docs/api/` schema
change** (the features list response shape is unchanged; it simply enumerates one more flag).

Technical approach: **extend the Sprint 2 system, introduce no new stacks.**
- **Front-end** (`apps/web`, React 19 + TS strict + Tailwind v4 + shadcn/ui + TanStack Query +
  react-i18next + Zustand, per `constitution-frontend.md`):
  - A new **`features/editor`** module composing the Editor app shell and its regions, plus a small
    set of **reusable editor building blocks** added to the **shared** library
    (`components/editor/`) — track lane, track header, clip block, timeline ruler, waveform
    placeholder, level meter, and a `menubar` primitive (no shadcn equivalent exists) — so the editor
    is built from shared components/tokens, **not one-off styling** (FR-004), and later sprints drop
    real components into the same blocks (FR-012).
  - A **runtime flag** read through the existing `getFeatures()` client: a new `useFeatureFlag('Editor')`
    hook (server state in TanStack Query) drives a tiny **navigation store** (Zustand) that selects
    the active shell — **Editor (home)** when the flag is on, **Management (folder view)** when off or
    when the user navigates out via the account menu's **Folder management**.
  - All editor tokens it needs (dark surface/elevation scale, track/clip/state palette, waveform/meter
    colors) already exist in `index.css` (§XV.a, Sprint 2 deliverable) — this sprint **consumes** them.
- **Back-end** (`src/`): a **one-line config addition** — `"Editor": false` under `FeatureManagement`
  in `appsettings.json`. No code, no endpoint, no contract change.

Verification is **test-first** (Principle VIII): front-end **Vitest + RTL + MSW** for region presence
(all named regions render from shared components/tokens), flag gating (on → editor home; off → folder
view, zero editor markup), inert placeholders, theme uniformity, and keyboard reachability; a
**vitest-axe** audit in **both themes**; and a **Playwright** E2E for the flag-on/flag-off landing +
account-menu navigation to folders. See [research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), and [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: **TypeScript (strict) on React 19** (front-end, `apps/web`). The only back-end
touch is a JSON config edit (`appsettings.json`) — no C# code this sprint.

**Primary Dependencies** (all existing — **no new dependencies**):
- React 19, Vite, **Tailwind CSS v4** (CSS-first `@theme`; editor-ready tokens already defined in
  `apps/web/src/index.css`), **shadcn/ui** vendored under `@components/ui` (`button`, `dropdown-menu`,
  `tooltip`, `dialog`, `tabs`, `sidebar`, `list`, `card`, `sonner`), **lucide-react** icons,
  **TanStack Query** (server state — the `Editor` flag via `GET /features`), **Zustand** (the small
  navigation/active-shell store, mirroring the theme store), **react-i18next** (en/vi),
  `class-variance-authority`/`clsx`/`tailwind-merge`, **MSW** + **Vitest/RTL** + **vitest-axe**, and
  **Playwright** + **@axe-core/playwright** for E2E.
- New **shared editor building blocks** added in-repo (track lane, track header, clip block, ruler,
  waveform placeholder, level meter) and a `menubar` primitive — built from owned components/tokens
  because no shadcn/Radix primitive covers them (reason recorded per front-end §I).

**Storage**: **None.** No persistence, no browser storage of server data (front-end §III: the only
server state is the feature-flag query in TanStack Query; the only persisted UI preference remains the
theme, unchanged). No database, no migration this sprint.

**Testing**: Front-end **Vitest + React Testing Library + MSW** (jsdom) and **vitest-axe** for the
both-theme accessibility audit; **Playwright** + **@axe-core/playwright** for the E2E landing/flag/
navigation journey. Test-first (red → green → refactor, Principle VIII): every region/flag/theme/
keyboard test is written and seen failing before its component exists.

**Target Platform**: Modern evergreen desktop browsers (the Web editing client). Desktop-first —
primary ≥1024px, usable down to ~768px tablet (FR-009); the dense editor reflows/scrolls rather than
breaking at the narrow end.

**Project Type**: Web application (front-end only this sprint). Touches **front-end** (`apps/web`) and
a **single config line** in the back-end (`src/AudioMam.Api/appsettings.json`). No `docs/api/`,
`infrastructure/`, `tests/` (back-end), or `src/` code changes.

**Performance Goals**: The shell is a **static render** — no audio, no decode, no real-time path, so
Principle V's latency budgets do not apply this sprint. Target: the immersive editor mounts and is
interactive on the primary desktop target without perceptible jank; transitions respect
`prefers-reduced-motion`.

**Constraints**: **No audio/back-end/data behavior** (FR-002/FR-011) — interacting with any
placeholder produces no playback/record/edit/persistence and no errors (SC-003). **100% shared
components + tokens, zero one-off styling** (FR-004/SC-002); editor surfaces use the **Sprint 2
editor-ready tokens** (SC-008). **Uniform light/dark** with zero stale-theme elements, **dark by
default** for the editor (FR-006/FR-007/SC-005). **Keyboard-operable with visible focus + ARIA roles/
labels**, reduced-motion honored (FR-008/SC-006). **Vietnamese/UTF-8 + long labels** render intact
(FR-010). **Flag off ⇒ editor unreachable, folder view is the landing, zero editor markup leaks**
(FR-003/SC-004). Regions structured for **in-place population** by later sprints (FR-012). Out of
scope: dockable/float/tab panels (S13), multiple windows (S37), the engine (S18+), file import (S4).

**Scale/Scope**: A **single static editor window**. ~7 reusable editor building blocks + a `menubar`,
the Editor app shell + header (menu bar + account menu), the navigation store + `useFeatureFlag` hook,
and the refactor of the app root to select shells by flag/nav state. A few (e.g. 3–4) mock tracks with
sample clips; meters at rest; one waveform placeholder. No new endpoints, no DB, no engine.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | The increment is demoable end-to-end **as a front-end surface**: flag **on** ⇒ sign-in lands directly in the immersive editor with every named region present; flag **off** ⇒ lands on the folder view, editor unreachable. Ships ≥1 automated test (RTL region/flag/theme/keyboard + axe + Playwright journey) and a manual UI checklist (quickstart). It is the smallest viable slice — the editor layout existing — and is fully testable in isolation (no engine, no back-end) per the spec's explicit front-end-only scope. | PASS |
| II | Verified Against Standard Sample Media | **No audio this sprint** — the shell is mock/empty, no PCM/BWF/MPEG1L2 decode (FR-002/FR-011), so the sample-media gate is N/A. **Vietnamese Unicode** is still exercised: mock track/clip labels and menu items render in vi with diacritics intact (FR-010). | PASS (audio N/A) |
| III | Feature Flags & Zero Regression | The unfinished editor sits behind a **runtime `Editor` flag** (existing `GET /features`); off by default so it never reaches the shipping UI (FR-003/SC-004). Sprint 0/2/3 flows (sign-in, sample, theme, folder tree) and their tests stay green — the Management shell is untouched and the app root only *adds* a flag-gated branch. | PASS |
| IV | Non-Destructive Editing | No audio editing, no EDL, nothing destructive exists this sprint (FR-002/FR-011). | PASS (N/A) |
| V | Performance Budgets as Acceptance Gates | No real-time record/playback path — the shell is a static render (FR-002). Latency budgets attach to the engine (S18+), not this layout. Responsiveness across the desktop range (SC-007) is verified instead. | PASS (latency N/A) |
| VI | Repository Architecture & API-First | All work lives under `apps/web` (front-end) per the five-bucket layout; the lone back-end touch is a config value in `src/AudioMam.Api/appsettings.json`. **No new or changed HTTP API** ⇒ no `docs/api/` change required: `GET /features` already exists and its response shape is unchanged (it enumerates one more flag). | PASS |
| VII | Living Documentation & Constitution Upkeep | Doc-sync step updates `docs/architecture/overview.md` (the new Editor app shell + two-shell model + editor-flag landing) and records the editor building blocks added to the shared system; no API contract changes. Manual UI checklist in DoD (quickstart). | PASS |
| VIII | Test-First Development | Tasks ordered test-first: region-presence/flag/theme/keyboard RTL tests, the both-theme axe audit, and the Playwright landing/navigation journey are written and seen failing before the shell/regions are implemented. | PASS |

**Front-end constitution (`constitution-frontend.md`)**: **§I** — compose the existing shadcn
primitives (`button`, `dropdown-menu`, `tooltip`, `dialog`); add new **shared, reusable** editor
building blocks (track lane, header, clip, ruler, waveform placeholder, meter) + a `menubar` primitive
to the library because no shadcn/Radix primitive exists (reason recorded), **not** as one-off editor
styling — satisfying FR-004 and §XV.a "reuse the system". Organized under
`apps/web/src/features/editor/` + shared `apps/web/src/components/editor/`, using path aliases. **§II**
— strict TS, no `any`; region/props/hook types explicit. **§III** — the **only** server state is the
`Editor` flag via TanStack Query (`useFeatureFlag`); menu-open and active-shell state is local UI
state (a small Zustand nav store, mirroring `themeStore`); **no server data in any store**. **§VI** —
semantic landmarks + ARIA roles/labels per region, full keyboard operability with **visible focus**,
AA contrast (axe-gated in both themes), `prefers-reduced-motion` honored. **§VII** — all labels via
react-i18next (`editor.*`), en + vi, Vietnamese intact, no hardcoded strings. **§VIII** — Tailwind v4
**semantic tokens only**, including the **editor-ready tokens** (dark surface/elevation, track/clip/
state palette, waveform/meter); `cva` variants; no inline styles for token-expressible values. **§IX**
— RTL user-centric tests, MSW at the `GET /features` boundary, cover flag on/off + region presence +
inert placeholders; Playwright for the journey. **§XV / §XV.a** — the editor is a **dense,
dark-by-default, flat functional canvas** with **visible affordances**; chrome (header/menus) stays
calm/minimal; functional color on content from tokens; accessibility wins over density. **No
violations.**

**Result**: No constitution violations. The cross-cutting app-root refactor (selecting shells by flag)
and the new shared editor blocks are **required by the spec's scope** (two shells, FR-001/FR-004), not
added complexity — see Complexity Tracking.

> **Scope notes (recorded per Principle VII — not violations):**
>
> 1. The roadmap inserts Sprint **3A** ("Editor layout shell — front-end only") **before** the engine
>    (S18+), deliberately building layout-first. This plan honors that: a static, mock/empty shell with
>    **no** audio/engine/back-end, behind a flag, so later sprints fill real components/engine into an
>    existing layout (FR-012). Accepted trade-off (spec): until S18, the flag-on home is a mock editor.
> 2. The spec's entry-point answer evolved across clarifications (side-nav item → immersive view →
>    **default post-login home, flag-gated, with folder-view fallback**). This plan implements the
>    **final** clarified model (Editor is the home when the flag is on; account-menu **Folder
>    management** navigates out; flag off ⇒ folder view is the landing) and treats the earlier
>    superseded bullets as history.
> 3. The right-side header controls (language/theme) and **Sign out** reuse the Management shell's
>    existing behavior; **sign-out moves from a standalone button into the account menu** (a
>    user/account icon), per the final clarification. The Management shell itself is unchanged; the
>    account-menu pattern is introduced on the **Editor** header.

## Project Structure

### Documentation (this feature)

```text
specs/005-editor-layout-shell/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 — decisions (layout-first shell, runtime flag + nav, shared editor blocks, mock content, immersive shell, a11y/tokens)
├── data-model.md        # Phase 1 — front-end view models (regions, mock tracks/clips/meters, flag, nav state); no persistence
├── quickstart.md        # Phase 1 — validation/run guide + manual UI checklist (flag on → editor home; off → folder view)
├── contracts/
│   ├── features-flag.md          # the Editor flag surfaced via existing GET /features (no schema change; one added flag)
│   └── editor-shell-ui.md        # the front-end UI contract: regions, mock content, states, a11y, inert vs functional controls
├── checklists/
│   └── requirements.md  # spec quality checklist (if generated by /speckit-checklist)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

Extends the existing layout; **bold** = new/changed in Sprint 3A. Front-end only (+ one config line).

```text
docs/
└── architecture/
    └── overview.md                       # UPDATED (doc-sync) — two app shells; Editor shell + flag-gated immersive home

src/                                       # back-end — ONE config line only (no code)
└── AudioMam.Api/
    └── appsettings.json                  # UPDATED — add "Editor": false under FeatureManagement (surfaces via GET /features)

apps/web/
├── src/
│   ├── lib/
│   │   └── apiClient.ts                  # (reuse getFeatures()/FeatureFlag — already present; no change expected)
│   ├── features/
│   │   ├── featureFlags/                 # NEW — feature-flag access
│   │   │   └── useFeatureFlag.ts         #   TanStack Query hook over getFeatures(); useFeatureFlag('Editor')
│   │   ├── navigation/                   # NEW — which app shell is active
│   │   │   └── navStore.ts               #   Zustand store: 'editor' | 'management' (mirrors themeStore pattern)
│   │   └── editor/                       # NEW — the Editor app shell + composition
│   │       ├── EditorApp.tsx             #   immersive full-screen root: header + toolbar + ruler + lanes + waveform + meters
│   │       ├── EditorHeader.tsx          #   left: EditorMenuBar; right: language + theme + AccountMenu
│   │       ├── EditorMenuBar.tsx         #   desktop-style menus (File ▸ Import file…) — non-functional placeholders
│   │       ├── AccountMenu.tsx           #   user/account icon → Sign out (functional) + Folder management (→ management shell)
│   │       ├── TransportBar.tsx          #   play/stop/record + related — inert placeholders (disabled/aria-disabled)
│   │       ├── EditorTimeline.tsx        #   ruler + track-lane area assembly (the populated mock layout)
│   │       ├── MeterBridge.tsx           #   level meters at rest
│   │       ├── WaveformPlaceholder.tsx   #   "no audio loaded" waveform-canvas region
│   │       └── mockEditorContent.ts      #   static mock tracks/clips/meter values (purely visual, typed)
│   ├── components/
│   │   ├── ui/
│   │   │   └── menubar.tsx               # NEW shared primitive — desktop menu bar (no shadcn equivalent; owned)
│   │   └── editor/                       # NEW shared, reusable editor building blocks (token-driven, no one-offs)
│   │       ├── TrackLane.tsx             #   one lane (track surface tone) — populated by real tracks later (FR-012)
│   │       ├── TrackHeader.tsx           #   track-header placeholder (name + arm/solo/mute/record state chips)
│   │       ├── ClipBlock.tsx             #   clip block (clip / clip-selected tokens)
│   │       ├── TimelineRuler.tsx         #   horizontal time ruler
│   │       ├── WaveformCanvas.tsx        #   waveform region shell (placeholder now; real waveform later)
│   │       └── LevelMeter.tsx            #   meter-low/mid/high token bars at rest
│   ├── app/
│   │   └── AppRoot.tsx                   # NEW/UPDATED — choose shell by flag + nav: Editor (home) vs Management (folder view)
│   ├── App.tsx                           # UPDATED — delegate to AppRoot (keeps existing Management view intact)
│   └── i18n/locales/
│       ├── en.json                       # + editor.* (menus, transport labels, account menu, region labels, placeholders)
│       └── vi.json                       # + editor.* (Vietnamese)
├── tests/                                # Vitest + RTL (co-located FE tests)
│   ├── editor/                            # region presence + tokens, flag on/off, inert placeholders, keyboard, account menu nav
│   └── a11y/
│       └── editor-shell.a11y.test.tsx    # vitest-axe audit of the editor surface in BOTH themes
└── e2e/
    └── editor-shell.spec.ts              # Playwright: flag on → editor home (regions present); account menu → folder view; flag off → folder view; transport inert
```

**Structure Decision**: Stay within the constitution's five-bucket layout. **All** feature code lives
under `apps/web` per the front-end convention; the lone back-end touch is a single value in
`appsettings.json` (no `src/` code, no `tests/`, no `infrastructure/`, no `docs/api/`). Within
`apps/web`, the **Editor app shell and its composition** live under `features/editor/`, while the
**reusable, token-driven editor building blocks** (track lane/header, clip, ruler, waveform, meter)
and the new `menubar` primitive go in the **shared** `components/` tree — so the editor is built by
*extending the shared system* (FR-004, §XV.a), and later editor sprints fill these same blocks in
place (FR-012). Feature-flag access (`useFeatureFlag`) and active-shell state (`navStore`) are small
modules mirroring the existing `useAuth`/`themeStore` patterns.

## Complexity Tracking

> No constitution **violations**. Scope notes recorded for transparency:

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| New shared editor building blocks (track lane/header, clip, ruler, waveform, meter) + `menubar` | The editor layout has no shadcn/Radix primitives for tracks, clips, rulers, meters, or a desktop menu bar; FR-004 + §XV.a require **extending the shared library**, not one-off editor styling, and FR-012 requires blocks later sprints can populate in place | One-off styled `div`s on the editor surface were rejected: they violate FR-004/SC-002 (zero bespoke styling) and §XV.a "reuse the system", and would have to be re-extracted into shared components when the engine lands. A third-party DAW/timeline library was rejected (bundle/maintenance/license risk; over-featured for a static skeleton) |
| App-root refactor to select shells by flag + nav state | The spec mandates **two app shells** with the Editor as the **flag-gated default home** and a folder-view fallback (FR-001/FR-003) — the root must branch on the runtime flag and the active-shell state | Hardcoding the editor as home was rejected (flag-off must fall back to the folder view, SC-004/SC-009); a side-nav "Editor" link was rejected as superseded by the final clarification (immersive default home) |
| Lightweight Zustand navigation store instead of a router | Switching between the immersive Editor and the Management folder view is in-app view state with no deep-linking/URL requirement this sprint; Zustand already powers the theme store, so it adds **no new dependency** | Adding **react-router** was rejected: a new dependency and routing architecture for a single binary view switch, with no URL/deep-link requirement in scope (can be introduced later when multiple real routes exist) |
