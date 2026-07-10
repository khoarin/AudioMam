# AudioMam Architecture Overview (Sprint 0 Foundation)

This documents the foundation established in Sprint 0. It is extended (not reshaped) by later
modules per constitution Principle VI/VII.

## Repository layout (constitution Principle VI)

| Directory | Contents |
| --- | --- |
| `docs/` | Documentation; `docs/api/` holds the OpenAPI source of truth. |
| `src/` | .NET back-end solution (DDD onion layers). |
| `apps/` | Front-end code (`apps/web` = React + TypeScript). |
| `infrastructure/` | Docker, CI, and database migration scripts (`postgres/migration/` — Flyway; `V2` adds the Catalog schema in Sprint 3). |
| `tests/` | Back-end test projects (`AudioMam.Tests`). |

## Back-end — Domain-Driven Design (onion)

Dependencies point inward only: **Api → Infrastructure → Application → Domain**, with
`Infrastructure`/`Api` implementing the Domain's ports.

| Project | Role |
| --- | --- |
| `AudioMam.Domain` | Entities, value objects, aggregates, and ports. Bounded contexts: **Identity** (`AuthorizedUser`), **Sample** (`SampleOperationResult`); **SharedKernel** (`CorrelationId`). Depends on nothing. |
| `AudioMam.Application` | Use cases: `SignInUseCase`, `RunSampleOperationUseCase`. Depends on Domain only. |
| `AudioMam.Infrastructure` | Adapters implementing Domain ports: `InMemoryUserRepository`, `HardcodedAuthenticator` (stub identity persistence); the Catalog context uses **Dapper/PostgreSQL** (Sprint 3, see below). |
| `AudioMam.Api` | ASP.NET Core host / composition root: endpoints, cookie auth, Serilog logging, correlation + exception middleware, health checks, feature flags. |

## Cross-cutting

- **Auth**: single hardcoded credential (Sprint 0) behind the `IAuthenticator` port (SSO-ready);
  HTTP-only session cookie.
- **Logging**: Serilog JSON + per-request correlation id (`X-Correlation-Id`), enriched into all logs.
- **Errors**: global middleware returns a graceful RFC7807 `Problem` with a stable `code` (the web
  client localizes it); back-end does not translate strings.
- **i18n**: localization is front-end only (react-i18next, en/vi). The back-end is UTF-8-correct.
- **Health**: `/api/health/live` and `/api/health/ready` (readiness reflects dependency status).
- **Feature flags**: `Microsoft.FeatureManagement`; `/api/features` exposes state to the client.

## Deployment

Containerized with Docker (`infrastructure/docker/`); the same image runs on-prem and in cloud
(FR-011). Compose for dev/staging in Sprint 0; orchestration chosen per environment later.

## Front-end UI foundation (Sprint 2)

`apps/web` gained the shared **design-token system** (light + dark, single blue accent, four status
colors, editor-ready tokens per §XV.a) in `src/index.css`, a persisted **light/dark theme toggle**
(`src/features/theme/`, no flash via the inline script in `index.html`), and the **shared component
library** (`src/components/ui/`) plus a demonstration **reference screen + component gallery**
(`src/app/`, gated by `VITE_FEATURE_UI_SHOWCASE`). See
[ui-components.md](ui-components.md) and [theming.md](theming.md).

> **Constitution drift note (for a future PATCH, per Principle VII):** the main constitution's
> "Shared UI foundation first … built early **(S5)**" predates the master roadmap (`plan.md`), which
> places the UI foundation & theme at **S2**. The roadmap is authoritative for sprint numbering; the
> "(S5)" wording is stale and should be amended to "(S2)" in a PATCH. No behavior change.

## Catalog — folder tree (Sprint 3)

Sprint 3 delivers the first end-to-end **folder management** surface (UI → API → PostgreSQL) and, in
doing so, **completes the Catalog vertical slice** that Sprint 1 left at the Domain + Application
layers.

| Layer | Sprint 3 additions |
| --- | --- |
| `AudioMam.Domain/Catalog` | `IFolderRepository` extended with `GetRootsAsync` (tree top level) and `UpdateAsync` (rename). The `Folder` aggregate (with `Rename`, soft-delete, depth) is unchanged. |
| `AudioMam.Application/Catalog` | New use cases `RenameFolderHandler`, `ListRootFoldersHandler`; `BrowseFolderHandler` now lists files via the `IFolderContentReader` read port (CQRS read side). |
| `AudioMam.Infrastructure/Persistence` | **Dapper/Npgsql** adapter: `FolderRepository`, `FolderContentReader`, scoped `CatalogSession` (connection + lazy transaction) and `UnitOfWork`; registered via `AddCatalogPersistence`. Rows map through mutable POCOs (back-end constitution §VIII). |
| `infrastructure/postgres/migration` | `V2__catalog_folders.sql` — `catalog.folders` + `catalog.files` with soft-delete columns and uniqueness indexes (applied by Flyway). |
| `AudioMam.Api` | `CatalogEndpoints` (`/api/folders` create/list-roots/browse/rename/delete) behind the **`Catalog`** feature flag + `RequireAuthorization`; domain failures map to RFC 7807 codes (`catalog.folder.*`). |
| `apps/web/src/features/catalog` | The Web folder tree: a TanStack Query data layer (`api.ts`, `catalogKeys`), an accessible WAI-ARIA **`FolderTree`**, `FolderContents`, and create/rename/delete dialogs (RHF + Zod), composed in `FolderTreePanel` and shown after sign-in in `App.tsx`. |

The folder contract is merged into [api/audiomam-api.openapi.yaml](api/audiomam-api.openapi.yaml)
(adds rename + list-roots), the source of truth both ends build against.

> **Slice-completion reconciliation (Principle VII):** the roadmap framed Sprint 3 as a UI sprint
> "depending on S1/S2", implying S1 had shipped the folder *service*. In fact S1 stopped at
> Domain + Application (no persistence/API/contract). Sprint 3 therefore adds the persistence,
> endpoints, two use cases, and contract merge in addition to the Web tree — exactly the "add to the
> contract and service what the UI needs" the spec authorized (FR-016). No S1 domain behavior changed.

## Editor layout shell (Sprint 3A)

> **Superseded by the Workspace shell (Sprint 2 / `006`, below).** The two-shell model and the
> immersive `EditorApp`/`ManagementApp` routes described here were replaced by a single workspace
> shell that hosts the editor and folder views as panels; `/folders` is retired. The reusable
> `features/editor/*` + `components/editor/*` blocks remain and are now rendered inside the shell's
> center Editor panel. This section is kept for history.

Sprint 3A stands up the **audio-editor layout early as a front-end-only shell** in a mock/empty
state, behind a runtime flag, so the editor surface and interaction model are validated before the
engine (S18+). It is **front-end only**: no new back-end, audio, or data — the only back-end touch is
registering the `Editor` flag.

There are now **two app shells**, selected by the **React Router** route tree
(`apps/web/src/app/router.tsx`) — see front-end constitution §XVI:

| Shell | When | Composition |
| --- | --- | --- |
| **Management app shell** (S2/S3, unchanged) | `Editor` flag off, or navigated out via the account menu | `ManagementApp` — header (title + language/theme/sign-out) + the folder view (`FolderTreePanel`). |
| **Editor app shell** (new, immersive) | authenticated **and** `Editor` flag on — the default post-login home | `EditorApp` — full-screen, dark-by-default surface that takes over the viewport (Management header + folder side nav not shown). |

| Area | Sprint 3A additions (`apps/web/src`) |
| --- | --- |
| Feature flag | `features/featureFlags/useFeatureFlag.ts` — TanStack Query over the existing `GET /features`; `'Editor'` read at runtime (like `Catalog`). |
| Routing | `app/router.tsx` — React Router data router: `/` (post-login home → editor when the flag is on, else redirect to `/folders`), `/folders` (folder view), `/sign-in`, under an auth-guard `ProtectedLayout` + a `RootLayout` (scroll restoration + route error boundary) and a 404. The account menu's **Folder management** uses `useNavigate('/folders')`. |
| Editor shell | `features/editor/` — `EditorApp` (immersive), `EditorHeader` (menu bar + language/theme + `AccountMenu`), `EditorMenuBar`, `AccountMenu`, `TransportBar`, `EditorTimeline`, `WaveformPlaceholder`, `MeterBridge`, and typed `mockEditorContent.ts` (purely visual). |
| Shared editor blocks | `components/editor/` — `TrackLane`, `TrackHeader`, `ClipBlock`, `TimelineRuler`, `WaveformCanvas`, `LevelMeter`, `InertControl`; plus the `components/ui/menubar.tsx` primitive — added to the shared library (no shadcn equivalent) so later sprints populate them in place. |
| Tokens | Consumes the Sprint 2 **editor-ready tokens** (`--editor-surface-*`, `--track`, `--clip[-selected]`, `--state-*`, `--waveform`, `--meter-*`) — no new ad-hoc colors. |
| Back-end | `src/AudioMam.Api/appsettings.json` — one line: `FeatureManagement.Editor = false` (off by default; toggled on staging/demo). **No** endpoint or `docs/api/` change — `GET /features` simply enumerates one more flag. |

Placeholders (transport, menu-bar actions, clips, track-state chips) are **visibly non-functional**
(`InertControl`: focusable for keyboard a11y, inert on activation); only language, theme, and the
account menu (**Sign out**, **Folder management**) are functional. The editor defaults to the dark
surface set and switches uniformly via a single `data-theme` scope wrapping the whole surface.

## Workspace shell & dock regions (Sprint 2 / `006`)

Sprint 2 (re-prioritized "layout-first" roadmap) makes a **single workspace shell** the only
post–sign-in surface, arranged like `docs/mockup/edit-page.html`: a **two-tier header** (app bar +
toolbar), a main area of **four named dock regions** (left/center/right/bottom), and a **status bar**.
Every product panel is registered and rendered as a **placeholder**; later sprints fill each in place.
Front-end only — no back-end/API/data change (the `Editor` flag already exists).

| Area | Sprint 2 additions (`apps/web/src`) |
| --- | --- |
| Shell | `features/shell/` — `WorkspaceShell` (the single home), `AppBar` (brand + inert menu labels + static `DocumentTitle` + inert `WorkspaceSelector`/notifications + `ThemeToggle` + `AccountMenu`), `Toolbar` (inert), `StatusBar`, `DockRegion`, `EditorPanel`, `InspectorTabs`. |
| Panel registry | `features/shell/panelRegistry.ts` — the single source of the region map (panel id → region/flag/group) and the static status-bar slots (SC-007). File browser is **not** a panel (folds into the left nav, FR-014). |
| Shared placeholder | `components/shell/PanelPlaceholder.tsx` — the labeled "not yet available" body reused by every panel. |
| Editor panel | Reuses the `005` blocks (`EditorTimeline`/`MeterBridge`/`WaveformPlaceholder`/`TransportBar`) behind `useFeatureFlag('Editor')`; off ⇒ plain placeholder (FR-015). |
| Routing | `app/router.tsx` — index → `WorkspaceShell`; `/folders` **retired** → redirects to `/` (FR-012); `EditorHome`/`ManagementApp` removed. Auth guard + `RootLayout` + 404 unchanged. |
| Theme/i18n | Inherits the global `<html data-theme>` (no local override) so light/dark switches uniformly; new `shell.*` i18n namespace (en + vi). |

The layout is **static** this sprint (no resize/dock/tab/float/customization/persistence — those are
S3–S7). **Recorded trade-off (FR-013):** retiring `/folders` temporarily removes folder-tree CRUD;
the `features/catalog/*` components are **retained** (unrouted) and return when the Folder panel is
filled in a later sprint.

## Panel resize, show/hide & collapse (Sprint 3 / `007`)

Sprint 3 adds the first layer of **panel interactivity** to the static S2 shell. The main dock area is
re-housed inside the **Dockview** layout engine (`DockviewReact`) — adopted now for the whole panel
system to de-risk S4 tabs/drag-dock, S5 float, and S7 serialization. The engine is **confined to the
dock area**; the app bar, toolbar and status bar stay bespoke shadcn **outside** it (FR-019). Front-end
only — no back-end/API/data change.

| Area | Sprint 3 additions (`apps/web/src`) |
| --- | --- |
| Dock host | `features/shell/WorkspaceDock.tsx` — `DockviewReact` host; `buildLayout` constructs the four-region geometry (left \| center \| right over a full-width bottom, FR-017) from the panel registry, anchored on the always-on center editor. `dockPanels.tsx` wraps the existing panel bodies (no content rewrite). Drag-to-dock and floating/popout are **disabled** (`disableDnd`/`disableFloatingGroups`, FR-014). |
| Resize | Per-region `setConstraints` min/max (FR-002) with a **fluid, un-starvable center** and fixed-ish rails (FR-016); drag results persist to the session store via each region's `onDidDimensionsChange` (loop-guarded). |
| Show / hide | A functional **View menu** in the app bar (`ViewMenu`, FR-004) toggles per-panel visibility; the dock rebuilds the visible set (FR-005), and an all-hidden region reflows away (FR-006). The center editor is always-on (locked group, never in the menu). |
| Collapse / expand | `RegionCollapseControl` in each region's group header (Dockview header actions) collapses left/right/bottom to a header-only strip and restores the **pre-collapse** size on expand (FR-007/FR-008); the center has no control. |
| Layout state | `features/shell/panelLayoutStore.ts` — a session-only Zustand store (visibility, collapse, remembered sizes), **no `persist`**: a full reload returns to the default arrangement (FR-009). Cross-session persistence is Workspaces (S7). |
| Theming | `styles/dockview-theme.css` maps Dockview's `--dv-*` variables to the S1 semantic tokens (the §VIII-permitted pattern), applied via `dockview-theme-light dockview-theme-audiomam` so the engine chrome follows light/dark uniformly (FR-012). |

Layout state is **session-only** and the engine is the single source of truth for the live tree
(not mirrored into Zustand, §III). Because jsdom has no layout engine, the dock is **mocked in
component tests** (`tests/mocks/dockview-react.tsx`) — RTL covers visibility/collapse **state**, menu
behaviour and ARIA; **geometry, drag-resize, collapse-to-strip and reload-reset are verified in
Playwright** (`e2e/panel-*.spec.ts`). The splitter **keyboard/ARIA gap layer** (FR-018) — verifying
Dockview's sashes are focusable/arrow-resizable and building the layer where they fall short — is the
remaining S3 accessibility work (US4), exercised against the real engine in Playwright.

## Panel tabs & drag-to-dock (Sprint 4 / `008`)

Sprint 4 adds the **second layer** of panel interactivity on the merged S3 Dockview host: co-located
panels become a **tabbed group** the user can switch between, and a panel can be **dragged by its tab
header to re-dock** into another region with a live drop preview. These are the two Dockview capabilities
S3 adopted-but-disabled; S4 **enables and bounds** them. Float (S5), toolbar customization (S6), and
Workspace persistence (S7) stay off. Front-end only — no back-end/API/data change.

| Area | Sprint 4 additions (`apps/web/src`) |
| --- | --- |
| Default = tab groups | `buildLayout` now adds a region's 2nd+ panels **`within`** its first group (was `direction:'below'`), so each region is **one tab group** with the first registry panel active (FR-001/Q3); `panelRegistry.defaultGroupsByRegion()` derives this. A reload resets to this default (FR-014). |
| Bounded drag | The host **removes `disableDnd`** (drag on) but keeps `disableFloatingGroups`; `dockDrag.ts` is the pure, unit-tested guard logic wired through `onWillShowOverlay` (reject tab-drops on the locked Editor; one-level bound) and `onWillDragGroup` (reject whole-group drag). Edge-drop orientation follows the edge (left/right → side-by-side, top/bottom → stacked, FR-005). |
| Pinned center | The Editor group stays `locked`, so a panel dropped on the centre docks **beside** the Editor (split), never as a tab — the Editor is never hidden (FR-010). Its tab is non-draggable/non-closable. |
| Tab a11y layer | `DockTabs.tsx` — a custom Dockview tab component supplying the keyboard/ARIA layer Dockview lacks: `role="tab"`/`tablist`/roving `tabindex`, Arrow/Home/End/Enter, announced `aria-selected`; always shows the tab (incl. single-panel groups, Q4). Built on top of the engine (FR-012/FR-018). |
| Keyboard relocation | `PanelMoveMenu.tsx` — a keyboard-reachable "Move panel to ▸ region" command on each non-Editor tab (the accessible mirror of drag), relocating via the Dockview API and announcing the result through a polite live region (`announce.ts`). |
| Theming | `styles/dockview-theme.css` already maps the tab-header + drop-overlay `--dv-*` variables to S1 tokens in both themes (FR-013). |

Layout state remains **session-only** and Dockview-owned (not mirrored into Zustand, §III). As in S3,
the dock is **mocked** for jsdom component tests — RTL covers tab **state/ARIA/keyboard** (`DockTabs`,
`PanelMoveMenu`) and the default grouping data (`defaultGroupsByRegion`), the bounded-drag **rules** are
pure-unit-tested (`dockDrag`), and **live drag/drop, edge-orientation, drop-beside-Editor, and
reload-reset are verified in Playwright** (`e2e/panel-tabs.spec.ts`, `e2e/panel-drag-dock.spec.ts`).

## Panel float & auto-hide (Sprint 5 / `009`)

Sprint 5 adds the **third layer** of panel interactivity on the merged S4 host: a panel can be **floated**
into a movable, resizable window over the dock, and a left/right/bottom panel can be **auto-hidden** to a
thin edge strip that **peeks** on hover/click and **pins** back. Float is the Dockview capability S4
adopted-but-disabled; S5 **enables and bounds** it. **Auto-hide has no native Dockview support** — it is
the sprint's *build-the-gap-on-top* layer. Toolbar customization (S6) and persistence (S7) stay off.

| Area | Sprint 5 additions (`apps/web/src`) |
| --- | --- |
| Float (bounded) | The host **removes `disableFloatingGroups`**; the **Float** command (`PanelActionsMenu`, the renamed/extended `PanelMoveMenu`) calls `api.addFloatingGroup(panel, …)` (`floatPanel.ts` = the pure float/re-dock logic). Floats are **single-panel**, **viewport-clipped** (Dockview default), and **command-only** — no drag-out-to-float (FR-001/002/008/016). |
| Re-dock | **By drag** reuses the S4 drop preview; **by command** (`Re-dock`, shown when floating via `floatPanel.isFloating`) returns the panel to its registry-default region/group (`panelRegistry.defaultPlacementOf`, FR-006). |
| Auto-hide layer | `autoHideStore.ts` (session-only Zustand, no `persist`) owns panels that have **left the engine**; `AutoHideRail.tsx` renders the bespoke edge strips (vertical rails / horizontal bottom) **outside** the engine (§I); `WorkspaceDock` excludes auto-hidden panels from `buildLayout` and rebuilds on auto-hide/pin (FR-009/011). |
| Peek | `PeekOverlay.tsx` reveals the auto-hidden panel's body (reused via `dockPanels.PanelBodyById`): **hover → transient**, **click/Enter → sticky** (Esc / click-outside / re-trigger close; focus returns to the strip), single active peek (FR-010). |
| Pinned center | The Editor is excluded from Float/Auto-hide (no actions menu, FR-012), continuing the S4 drag guards. |
| a11y / announce | `floatingA11y.decorateFloatingGroups` tags each Dockview floating container with `role="dialog"` + the active-panel name (FR-013/018); all lifecycle changes announce via `announce.ts` (floated / re-docked / auto-hidden / revealed / pinned). |
| Theming | `styles/dockview-theme.css` maps the floating-group `--dv-*` variables to S1 tokens; the strip/peek use semantic tokens (FR-014). |

State stays **session-only**: floats are Dockview runtime, `autoHideStore` is a session slice, neither is
serialized — a reload rebuilds the S4 default and clears auto-hide (FR-015). RTL covers the commands,
store, strip, peek, and floating-window decoration; **live float move/resize/clamp and peek positioning
are verified in Playwright** (`e2e/panel-float.spec.ts`, `e2e/panel-autohide.spec.ts`).

## Toolbar & menu customization (Sprint 6 / `010`)

Sprint 6 turns the two **placeholder command surfaces** the S2 header shipped (the app-bar menu labels and
the toolbar row) into a working, customizable command surface — without touching the dock/panel model. It
is gated by the `ToolbarCustomization` feature flag (off ⇒ the S2 inert header, zero regression). The menu
bar and the toolbar catalog both draw from one `commandRegistry`; the **toolbar customization is the one
persisted UI state** this far in the shell — it uses the `persist` middleware (the `themeStore` pattern),
distinct from the session-only `panelLayoutStore` / `autoHideStore`.

| Area | Sprint 6 additions (`apps/web/src`) |
| --- | --- |
| Command catalog | `features/shell/commandRegistry.ts` — every menu/toolbar command (id, labelKey, default icon, menu group, `placeholder`/`action` kind); seeds the default toolbar and the available-to-add catalog (FR-001/002/008/010). |
| Built-in icon set | `features/shell/iconRegistry.ts` — the curated lucide subset a button's icon can be replaced with (no custom upload, FR-006/Q1); overrides store a serializable `IconId`. |
| Persisted config | `features/shell/toolbarStore.ts` — Zustand + **`persist`** (localStorage `audiomam-toolbar`): shown ids + order + per-button icon override; `add`/`hide`/`reorder`/`setIcon`/`resetToDefault`; stale ids/overrides dropped on rehydrate (FR-002–004/006/007/014). |
| Customizable toolbar | `Toolbar.tsx` is store-driven when the flag is on — buttons in order, effective icon (override ?? default), `placeholder` commands **disabled** via `InertControl` (FR-010/Q4), plus a keyboard-reachable "Customize toolbar" affordance. |
| Customize UI | `CustomizeToolbar.tsx` (shadcn `Dialog`, shared open-state in `customizeStore.ts`): shown list (hide / keyboard move up-down / change-icon) + available list (add) + confirmed reset; `IconPicker.tsx` is the built-in-set grid. Reorder is keyboard-operable — no pointer-only drag (FR-005/012). |
| Functional menu bar | `AppBar.tsx` renders grouped commands per fixed top-level menu (placeholders disabled), **folds the View menu in** as `MenubarCheckboxItem`s driving `panelLayoutStore` (no S3 regression, FR-009), and adds the Tools ▸ Customize action. Menu **structure is fixed** — only the toolbar is customizable (FR-015/Q2). |
| a11y / announce | menubar/menu/menuitem + toolbar roles; focus-trapped dialog; every change announces via `announce.ts`; both-theme axe (FR-011/012). |

Customization **persists** across reloads as a client-side, per-browser preference (FR-007/Q3); server-side
/ per-user / multi-named capture is deferred to Workspaces (S7). RTL covers the store (incl. persist→
rehydrate), the toolbar, menu bar, customize dialog, and icon picker; **live reload-persistence and real
menu/dialog interaction are verified in Playwright** (`e2e/toolbar-customize.spec.ts`, `e2e/menu-bar.spec.ts`).

## Shell refinements: compact tabs & floating-panel actions fix (`011`)

Two in-place refinements on the S4 tabs / S5 float layers — no new module, store, dependency, or flag.

| Area | Change (`apps/web/src/features/shell`) |
| --- | --- |
| Compact tabs | `DockTabs.tsx` adopts the mockup's compact metrics (~12px / tight padding) with an accent **underline** active indicator (`border-info` + `text-foreground`; inactive `text-muted-foreground`); `styles/dockview-theme.css` softens `--dv-activegroup-visiblepanel-tab-background-color` to `var(--muted)` so the underline (not a filled card) is the active indicator. S4 tab roles/keyboard/truncation unchanged. |
| Floating `...` menu fix | `PanelActionsMenu.tsx` — the trigger stops `pointerdown` (so the floating-window header drag can't swallow the open gesture) and the menu content stacks above Dockview's floating container (`.dv-resize-container`), so the menu **opens and is visible** on a floating window (it previously showed nothing). |
| Full action set on floats | the floating branch now offers **Re-dock + Auto-hide + Move-to-region**; **Auto-hide from a float re-docks then collapses to the edge strip** (auto-hide acts on a docked panel), reusing `redockTarget` + `autoHideStore`. |

RTL covers the menu branches, the auto-hide-from-float transition, the pointer-down suppression, and the
compact-tab structure; **the menu-visible-above-the-float proof and the tab appearance/contrast are verified
in Playwright** (`e2e/panel-float.spec.ts`, `e2e/theme-and-shell.spec.ts`).

## Native Dockview shell — remove the custom dock layer (`012`)

Sprints 3–5 and `011` built a large **bespoke layer on top of Dockview** (forced four-region geometry via
min/max `setConstraints`, drag-veto guards, a custom auto-hide rail + peek overlay, region collapse-to-strip
controls, custom tab components, custom move/actions menus, a pinned/locked Editor). That layer fought the
engine and was the source of the dock's UI issues. **`012` deletes it** and rebuilds the dock on Dockview's
documented built-ins — **this section supersedes the dock-internal mechanics described in S3–S5 and `011`.**
The chrome (app bar, toolbar, status bar, side nav) is unchanged (FR-010).

| Concern | Now (native) |
| --- | --- |
| Dock host | `features/shell/WorkspaceDock.tsx` — `DockviewReact` with built-in drag-and-drop, native default tabs, and native floating groups. `buildLayout` constructs the **default arrangement** from the registry with plain `addPanel` calls — **no `setConstraints`, no `locked`, no `onWill*` guards** (FR-001/002/003). |
| Default arrangement | Editor (centre) anchor; folderTree/search/clipbin (left tabs); effects/info/segment (right tabs); mixer (below). First tab active. Reset = `api.clear()` + rebuild (FR-007/008). |
| Editor | A **normal native panel** — closable/draggable/floatable, **no pinning** (FR-013). |
| Show / hide & reset | `ViewMenu` lists **all** panels (editor included) + **Reset layout**; toggles drive native add/remove via `panelLayoutStore` (visibility + reset nonce) — no custom visibility engine (FR-008/009). |
| Theming | `styles/dockview-theme.css` still maps `--dv-*` → semantic tokens (no raw hex/forks); host carries `dockview-theme-light dockview-theme-audiomam` so the dock follows light/dark (FR-006/§VIII). |
| Accessibility (the one kept customization) | `DockPanelActions.tsx` — a `rightHeaderActionsComponent` menu giving every drag action a keyboard equivalent (**Move to region / Float / Re-dock / Close** via `panel.api.moveTo`, `addFloatingGroup`, `group.api.location`, `panel.api.close`); `floatingA11y.ts` tags floating windows with a dialog role + name (FR-012, §VI). |
| Removed (out of scope) | Auto-hide rails + peek, region collapse-to-strip, forced region geometry, panel pinning, and the custom tab/move/guard modules — deleted, not re-created. Cross-reload persistence stays deferred to Workspaces. |

Layout state remains **Dockview-owned and session-only** (§III) — a reload returns to the default
arrangement. The dock is still **mocked for jsdom** (`tests/mocks/dockview-react.tsx`): RTL covers the
default arrangement, View-menu add/remove + reset, theme-token mapping, the keyboard/ARIA menu, and a
static guard that the bespoke modules stay deleted (`tests/shell/dock-native.test.ts`); **native
drag-dock, float/re-dock, theme/reload-reset, and keyboard operation are verified in Playwright**
(`e2e/dock-native-dnd.spec.ts`, `e2e/dock-native-float.spec.ts`, `e2e/dock-theme-recover.spec.ts`,
`e2e/dock-a11y-keyboard.spec.ts`).

## Workspaces — save & restore the whole layout (Sprint 7 / `013`)

Named, per-user snapshots of the shell arrangement (dock layout + toolbar customization), stored
server-side and applied on demand or at sign-in. This closes the two standing deferrals: the `012`
cross-reload layout persistence and the `010` server-side/per-user/multi-named toolbar capture.

| Concern | Implementation |
| --- | --- |
| Back end (new `Shell` bounded context) | `Domain/Shell` — `Workspace` aggregate (`WorkspaceName` 1–60 NFC chars, `WorkspaceSnapshot` opaque ≤ 256 KB JSON, ≤ 50/user), `WorkspaceUiState` (last-active pointer), `IWorkspaceRepository` port; `Application/Shell` — one handler per use case (create/list/get/update/delete/set-default/get-set-active); `Infrastructure/Persistence/WorkspaceRepository` (Dapper, `shell` schema, `V3__workspaces.sql`); `Api/Endpoints/WorkspaceEndpoints` — 8 operations under `/api/workspaces` behind the `Workspaces` flag, RFC 7807 codes (`workspaces.*`). |
| Snapshot envelope | Client-owned `{ version: 1, layout: SerializedDockview (api.toJSON()), toolbar }` — opaque to the server. Never contains popout groups (normalized to floating at capture) and never the theme (a standalone preference). `features/shell/workspaces/snapshot.ts` owns capture/apply/equality: apply validates, prunes panels unknown to the registry, clamps floating positions into the viewport, then `fromJSON`. |
| Built-in default workspace | A **client constant** (`'__builtin__'`, the 012 default arrangement + shipped toolbar) — never a DB row, so it cannot be renamed/deleted/overwritten by construction. |
| Sign-in chain | `useActiveWorkspace` bootstrap: last-active (server ui-state) → designated default → built-in. Deleting a workspace anywhere degrades the pointer via the FK's `ON DELETE SET NULL`; the same fallback chain applies after deleting the active workspace. |
| Unsaved changes | Session `workspaceStore` holds the active id + applied baseline; dirty = stable deep-equal of a fresh capture vs. the baseline. Switching while dirty raises a **Save / Discard / Cancel** guard (Save routes to Save-as while the built-in is active); reload and sign-out intentionally do not prompt. |
| **Panel-visibility ownership (supersedes the `012` row above)** | The dock engine is now the **single source of truth** for which panels are open: View-menu/AppBar toggles call the dock API directly (`panelVisibility.ts`), and `panelLayoutStore.visibility` is a **render-only mirror** fed by `onDidAddPanel`/`onDidRemovePanel` (`dockApi.ts` publishes the engine handle). This keeps menus correct after wholesale `fromJSON` applies and native tab closes alike. |
| **Toolbar persistence (supersedes the `010` row)** | The S6 per-browser `persist` is **retired** (recorded supersession): `toolbarStore` is session-only; toolbar customization persists exclusively inside workspace snapshots (`applyConfig` restores it, dropping unknown ids); the legacy `audiomam-toolbar` localStorage key is deleted on startup. |
| Recorded deviations (spec `013` Clarifications) | Theme is **excluded** from workspaces (roadmap item-14 listed it); sign-in restores the **last-active** workspace (the roadmap's "default at login" is the fallback path); S6 toolbar reload-persistence superseded. |

Tested by 26 Testcontainers contract tests (`tests/AudioMam.Tests/Shell`), domain/handler units,
RTL + MSW suites (`apps/web/tests/shell/workspaces`, `tests/shell/panelVisibility.test.tsx`,
`tests/a11y/workspaces.a11y.test.tsx`), and Playwright (`e2e/workspaces.spec.ts`) for real
geometry restore, reload/sign-in/cross-context behavior, and the manage flow.

## Data model completion — files, reference data & permissions (Sprint 8 / `014`)

Closes the Catalog data-model gaps left after `002`/`004`: real **file catalog entries**, the
**reference data** their metadata points at, and **group-based per-folder permissions** — all
service-level (the file browser UI is Sprint 9). Schema ships as
`V4__catalog_reference_permissions.sql` with deterministic seed UUIDs (documented in the script
header and mirrored by `Infrastructure/Persistence/SeedIds`).

| Concern | Implementation |
| --- | --- |
| File entries (create + read only) | `Domain/Catalog/FileEntry` aggregate (`FileName` unique per folder — case-insensitive/NFC partial unique index `ux_files_folder_namekey`, race loser → 409; optional `FileTitle`; owner/group/category/status by typed id); `CreateFileEntry` defaults omitted refs to the owner's primary group / `Uncategorized` / initial status and rejects unknown refs (422 `catalog.reference.unknown`); `GET /api/files/{id}`, `POST /api/folders/{id}/files`; folder soft-delete cascades (no restore endpoint until the trash sprint). |
| Reference data | `Category` aggregate — taxonomy tree distinct from storage folders (depth ≤ 10, sibling uniqueness like folders, protected system node `Uncategorized`; delete refused while it has children or live file refs, 409 `catalog.category.in_use`); `Status` — **fixed seeded set** `New`(initial)/`Ready`/`OnAir`/`Archived`, listable only; `Identity/Group` aggregate + membership (`/api/groups`, idempotent `PUT`/`DELETE` members; groups not deletable this sprint). |
| Permissions | `FolderAccessPolicy` (pure domain service): **owner ⇒ full rights**; else the *first* folder walking target→root with explicit grants decides (explicit grants **replace** inherited ones); union across the actor's groups; else deny. `FolderAccessEvaluator` (Application) feeds it from `IFolderAccessReader` (recursive-CTE grant chain) + `IGroupRepository`. Every catalog use case enforces browse/read/write/delete; invisible targets read as **not-found** (no existence leak), visible-but-forbidden actions → 403 `catalog.access.denied`. Grants are managed by the **folder owner only** via `PUT /api/folders/{id}/access` (atomic replace-set). |
| Folder rule changes | Max nesting depth tightened **10 → 3** (`Folder.MaxDepth` + replaced CHECK constraint in V4, FR-017); file names unique within a folder (supersedes the duplicates-allowed default). |
| Identity alignment | `identity.users`/`identity.groups`/`identity.group_members` tables; the Sprint-0 `admin` account is seeded with its deterministic id (`SeedIds.AdminUser`) and a primary group, so ownership FKs resolve while auth stays configuration-based. |

Tested by domain/handler units (policy matrix, defaults, taxonomy invariants), Testcontainers
contract suites (`tests/AudioMam.Tests/Catalog/File|ReferenceData|FolderAccessEndpointsTests` —
including the SC-004 allow/deny matrix probed via seeded foreign ownership), performance gates
(`CatalogPerformanceTests`: 100-item browse < 2 s @ ~10k files; 10 concurrent users), and
`CatalogFlagOffTests` (whole surface hidden when the `Catalog` flag is off).

## File browser, import, preview & format reading (Sprint 9 / `015`)

Makes content visible and gets real audio into the system: the **Browser panel** (three display
modes), **drag-drop import** with content-based format reading (PCM WAV / BWF / MPEG-1 Layer II),
**preview streaming/playback** of the stored originals, and **named empty files** (the S19
recording destinations). Schema ships as `V5__file_media.sql` (`catalog.file_media` + the
`catalog.vietnamese` ICU collation + `shell.workspace_ui_state.browser_display_mode`). New
`Media` feature flag gates the import/streaming surface and its UI affordances; read-only
browsing and empty-file creation ride the accepted `Catalog` flag.

| Concern | Implementation |
| --- | --- |
| Media model | `FileEntry` gains an immutable optional `MediaInfo` (`MediaFormat` closed set `pcm_wav`/`bwf`/`mpeg1_layer2`; duration/rate/channels; bit depth XOR bit rate by format; ≤ 2 GiB; source name verbatim), set only by `FileEntry.CreateImported`. `catalog.file_media` is 1:0..1 with `catalog.files` — no row = "empty" entry. |
| Media storage | `IMediaStore` port → `Infrastructure/Media/FileSystemMediaStore`: uploads stream to `{root}/tmp` with the byte limit enforced while copying, then an **atomic move** to `{root}/{2-hex}/{id}.bin`; original bytes only (no transcode/proxy — Principle IV); startup sweep clears staging older than 24 h; blob promotes **before** the DB commit with a compensating delete if the commit fails, so committed rows always have a blob. Root/limits from `Media:*` configuration (resolved at DI time so test/host overrides apply). |
| Format reading | `IAudioFormatReader` → hand-written `RiffWaveFormatReader` (fmt/data/bext walk; extensible-PCM accepted, other codecs unsupported; truncated data ⇒ corrupt; `bext` presence ⇒ BWF, its Description becomes the default title) and `Mpeg1Layer2FormatReader` (frame-sync scan + header tables + second-frame verification; CBR duration; MPEG family but wrong flavor ⇒ unsupported). Content decides — extensions are never consulted. |
| Import | `POST /api/folders/{id}/files/import` (multipart, ONE file per request, streamed via `MultipartReader` — no buffering; per-endpoint body limit 2 GiB + slack). `ImportFileHandler`: write-right check → stage → parse → Sprint 8 defaults + bext title → **auto-uniquified name** ("x (2)" — pre-check + retry on the unique index; savepoint-protected `AddAsync` keeps the transaction alive; bounded at 100) → file row + media row + blob, atomically. Errors: `catalog.media.unsupported_format` / `.corrupt_content` (400), `.too_large` (413), `.name_exhausted` (400); no partial state on any path. The ≤ 20-files-per-drop limit is client-enforced (the server sees one file per request). |
| Preview streaming | `GET /api/files/{id}/media` — Range-capable (`Results.Stream`, 200/206/416), `audio/wav` or `audio/mpeg`; read right required, denials answer **not-found** (no existence leak); empty entries → 404 `catalog.media.no_media`. |
| Browse ordering & media fields | Folder contents (and `GET /files/{id}`) LEFT JOIN `file_media` into a nullable `media` DTO; files order by `name COLLATE catalog.vietnamese, id` — one authoritative Vietnamese-aware order for every client (đ sorts after d, unlike en_US). |
| Web client | `features/catalog/browser/`: `BrowserPanel` (dockview panel `browser`, center) with a radiogroup mode switcher (detail/mosaic/snippet — text-and-icon only, no waveforms), explicit refresh, empty states; selection flows from the folder tree via `selectedFolderStore` (Zustand); display mode persists per user through the workspaces ui-state (`browserDisplayMode`, read-modify-write PUT). Import: `ImportDropZone` (sole drop target; folder items rejected per-item; picker fallback) + `uploadQueueStore` (≤20/drop, ≤2 GiB/file pre-checks, 3 parallel XHR uploads with progress, per-file outcomes incl. applied names, retry, survives navigation) + `UploadList`. Preview: `previewStore` (single active, play/pause/resume/stop + position, no seek) over `previewEngine` — native `<audio>` for WAV/BWF, `mpg123-decoder` (WASM) → Web Audio chunk scheduling for MP2. `CreateEmptyFileDialog` (RHF + Zod) reuses the Sprint 8 create endpoint (explicit names still reject duplicates). |
| Standard samples | Committed fixture set `tests/AudioMam.Tests/TestData/samples/` (deterministic generator script): PCM/BWF (Vietnamese bext) WAVs, a bitstream-legal silent MP2, corrupt/truncated/fake variants — the canonical inputs per constitution Principle II. Swap in the real broadcast MP2 for listening checks. |

Tested by domain/handler units (MediaInfo invariants, uniquify incl. race retry and bound,
compensation), parser + media-store suites over the standard samples, Testcontainers contract
suites (`ImportEndpointTests`, `MediaStreamingTests`, `BrowseMediaFieldsTests`,
`MediaPermissionMatrixTests`, `VietnameseMediaRoundTripTests` — SC-007 end to end), and
RTL/Vitest suites (`apps/web/tests/catalog/browser/*` — modes, mode persistence, upload queue,
preview state machine, empty-file dialog).

**Feature `016` addendum — Folder panel refinement.** The dockable Folder panel is tree-only
(`FolderTreeDockPanel`; the contents pane was removed from the dock — the File browser panel owns
content viewing) and, via the shared tree's `showFiles` option, expanded folders list their files
inline as display-only leaf treeitems (`FileTreeLeaf`: no actions, focus-only click, empty-file
badge) — sourced from the contents query the tree already runs, so the tree and browser share one
cache. The standalone Folders management page keeps the original tree + contents `FolderTreePanel`
(clarified scope). Folder listings (roots + children) now order with the same
`catalog.vietnamese` collation as files — one alphabet on every catalog surface (documented in
`docs/api/`). Tested by `FolderOrderingTests` (đ/d discriminator) and
`apps/web/tests/catalog/folderTreeDock.test.tsx` (tree-only dock, standalone guard, leaf
semantics, cache-driven freshness).

## File operations — rename, move, copy, link & trash (Sprint 10 / `017`)

Completes day-to-day file management on the Sprint 8/9 catalog. All endpoints and UI actions sit
behind the **`FileOps`** feature flag (404 while off, like the Sprint 9 `Media` flag). Schema adds
`V6__file_links.sql` (`catalog.file_links`: a hard row `(file_id, folder_id)` unique — a link
carries no data of its own and resolves the root at read time). No change to `catalog.files` —
trash rides the existing `is_deleted` / `deleted_at` columns.

| Area | Design |
| --- | --- |
| Domain | `FileEntry` gains `Rename` / `MoveTo` / `Restore` mutators and a `CopyFrom` factory (title/group/category carried, **initial** status, copier as owner, media per mode); new `FileLink` entity + `LinkId` value object. |
| Rights (clarified) | `IFolderAccessEvaluator` per operation: **rename** = write on the folder; **move** = write on source + write on destination; **copy** & **link-create** = read on source + write on destination; **remove-link** = write on the link's folder; **trash** & **restore** = delete on the original folder. Owner always allowed; denied *reads* answer not-found, denied *writes* on visible folders answer 403. |
| Name reservation | One uniqueness domain per folder over **live file names ∪ link shown-names** (`ExistsShownNameAsync`), enforced in each use case's transaction; the `ux_files_folder_namekey` index still backstops file↔file. Copy derives `name (n).ext` (first free n≥2). Move onto the file's **own** link auto-replaces it (`replacedLink: true`); a clash with a link to a *different* root is refused. |
| Trash | Soft-delete to a **Trash node** in the folder tree; `GET /api/trash` (delete-right visibility, owner bypass), `POST /files/{id}/restore` (refused if the original folder is deleted → `catalog.file.restore_folder_deleted`, or the name is retaken). Trashing a root with live links is refused (`catalog.file.linked`). No purge. |
| Links | `POST /files/{id}/links` / `DELETE /links/{id}`; browse response UNIONs a folder's live files with the link appearances it holds (root values + `linkId`), one Vietnamese-aware order. Folder delete is refused when subtree files are linked outside it (`catalog.folder.contains_linked_files`); links wholly inside a deleted subtree are removed in the same transaction. |
| Web client | `features/catalog/browser/`: `selectionStore` (multi-select), `FileActionsMenu` (rename/move/copy/link/delete on a root row; **Remove link only** on a link row), `RenameFileDialog`, `DestinationPickerDialog` (folders-only picker, reused for move/copy/link with a copy-mode radiogroup), `OutcomeReportDialog` (per-file results), `TrashView` (list + restore), `LinkBadge` (shared across modes and tree leaves). Multi-file move/delete are client-orchestrated sequential calls; both source and destination folder caches invalidate on success. |

Tested by domain/handler units, Testcontainers contract suites (`FileOperationsEndpointTests`,
`FileLinkRulesTests`, `TrashRestoreTests`, `CopyFidelityTests` — full copy of the PCM/BWF/MP2
samples streams back byte-identically, SC-002) extending `MediaPermissionMatrixTests`' pattern,
and RTL/Vitest suites (`fileActions`, `selection`, `trash` under `apps/web/tests/catalog/browser/`).

## AM form metadata, file status & history (Sprint 11 / `018`)

Makes the catalog record fully descriptive and auditable. All endpoints and UI sit behind the
**`Metadata`** feature flag. Schema adds `V7__file_metadata_history.sql`: AM columns on
`catalog.files` (description/author/editor/source/`language_id`/`air_at`),
`catalog.file_keywords` (discrete tags, per-file uniqueness on the normalized `keyword_key`),
`catalog.languages` (fixed seed vi/en — the statuses regime), `catalog.file_history`
(append-only, JSONB kind-specific `detail`), and `statuses.is_protected` (OnAir seeded true).

| Area | Design |
| --- | --- |
| AM form (US1) | `FileEntry` gains the optional AM fields (`MetadataText`/`Keyword`/`AirTime` value objects; air time stored UTC, rendered local) and `UpdateMetadata` — the whole-form save. `PATCH /api/files/{id}/metadata` (write right): the handler loads the row in-transaction, **diffs server-side**, persists fields + keyword set atomically, and appends ONE `metadataEdited` history entry with previous → new per changed field; identical saves are silent no-ops. Last write wins, both saves audited (no optimistic-lock token, clarified). `GET /api/languages` feeds the pick-list. The title finally becomes editable (deferred from 017); the *name* stays with Rename. |
| Status workflow (US2) | `POST /api/files/{id}/status` — free-form transitions over the fixed seeded set (clarified: audit over rules); same-status is a no-op; each effective change appends `statusChanged` (previous/new). **Protected status**: trashing a file whose status `is_protected` (OnAir) is refused (`catalog.file.status_protected`, 409) — the constraint 017 deferred. Statuses listing exposes `isProtected`. |
| History (US3) | `catalog.file_history` written **inside each mutating use case's transaction** (`IFileHistoryRepository.AppendAsync` — no change without its entry): metadata saves, status changes, and the retrofitted 017 operations (`renamed` prev/new, `moved` with **folder-name snapshots**, `trashed`, `restored`, `created` — copies record `copiedFromFileId` and inherit nothing). `GET /api/files/{id}/history` (read right; trashed files follow the delete-right trash-visibility rule) returns entries newest first with the actor's username resolved (`IFileHistoryReader` read model). History survives trash→restore; hard purges cascade it. |
| Trashed immutability | Metadata and status of a trashed file are refused (`catalog.file.trashed`, 409) until restore. |
| Web client | `features/catalog/info/`: `InfoDockPanel` fills the registered `info` placeholder (AM form for the selected file; link rows resolve the root naturally — a link row's `id` IS the root id), `AmForm` (RHF + Zod, read-only name/owner/technical block, keyword tag input with normalized duplicate refusal), `StatusSelect` (posts immediately — status is workflow, not form data). `features/catalog/browser/`: `ChangeStatusDialog` and `FileHistoryDialog` (kind-specific i18n lines, newest first, local-time stamps) from the actions menu. |
| Recorded deviations | Language references reject via the established `catalog.reference.unknown` (422), not a dedicated code; AM field validation surfaces as `catalog.file.invalid_metadata` (400) with the field named in the message. The AM field set + length bounds are the broadcast-standard interpretation of item 12 pending the requirements-document check (spec assumption / T040). Move-triggered status **migration is Sprint 12** (clarified) — a move never changes status. |

Tested by domain/handler units (`FileEntryMetadataTests`, `UpdateFileMetadataTests`,
`ChangeFileStatusTests`), persistence suites (`FileHistoryRepositoryTests`,
`FileMetadataPersistenceTests`), Testcontainers contract suites (`MetadataEndpointTests`,
`ProtectedStatusTrashTests`, `HistoryRecordingTests` — the full recording matrix incl. the
two-writer audit case), extended `MediaPermissionMatrixTests` rows and the Vietnamese AM/history
round-trip, and RTL/Vitest suites (`info/amForm`, `info/keywordsInput`, `browser/statusChange`,
`browser/historyDialog`).

## Multi-mode open, watch-folder export & MP3 download (Sprint 12 / `019`)

The "get files out" sprint completes phase **R2a**. Behind a new `Delivery` feature flag, three
capabilities land, all single-file (clarified) with **no database migration** (the new `exported`
history kind is a new value for the existing free-text `catalog.file_history.kind` column):

| Capability | Where |
| --- | --- |
| **Download** (US1) | `GET /api/files/{id}/download` → `DownloadFileHandler` reuses the Sprint 9 preview resolution (live + read right, `NoMedia` for empty) and streams the stored **original bytes unaltered** (no transcode) as a Range-capable attachment with an RFC 5987 filename — `audio/wav` (PCM/BWF) or `audio/mpeg` (MPEG-1 Layer II). **Not audited.** |
| **Watch-folder export** (US2) | `POST /api/files/{id}/export` → `ExportFileHandler` verifies the drop-folder is writable, transcodes to canonical BWF, builds a Dalet-style XML sidecar (`DaletSidecarWriter`, resolved display values), writes the pair atomically under a unique timestamped base name, and appends one `exported` history entry in the same transaction. **Status untouched.** |
| **Multi-mode open** (US3) | Front-end only — an "Open ▸" chooser routes metadata → the Info-panel AM form, preview → the Sprint 9 player, and production / on-air → labelled placeholders (`ProductionPlaceholder`, `OnAirPlaceholder`) until the editor (S15) / playout arrive. Status-neutral, non-exclusive; no backend surface. |

Transcoding and the drop-folder are the two outside-world touch points, so both sit behind Domain
ports (`IAudioTranscoder`, `IWatchFolderExportStore`) with adapters in Infrastructure:
`FfmpegAudioTranscoder` shells out to **FFmpeg** (bundled into `api.Dockerfile`), and
`FileSystemWatchFolderExportStore` stages `.part` files in a temp subdir then promotes with atomic
renames — **media first, XML last** — so a downstream watcher never sees a lone or truncated
artifact. New errors: `catalog.media.transcode_failed` (422), `catalog.export.sink_unavailable`
(503). Verified by `DownloadFileTests`, `ExportFileTests`, `DaletSidecarTests`,
`FileHistoryExportedTests`, the `FfmpegTranscoderTests` integration test (requires ffmpeg),
`DeliveryEndpointTests` (contract), extended `MediaPermissionMatrixTests`, and the RTL/Vitest
`browser/deliveryActions` + `browser/openModes` suites. Download serves the original bytes
unaltered (no transcode); the transcoder is used only by export (its MP3 target is retained and
tested for future use). Documented defaults to validate against the requirements document at
review: the Dalet XML schema and the canonical export format (BWF).

## File actions from the Folder tree (`020`)

A **front-end-only** convenience feature (no server, API, data model, migration, or new
dependency/flag): the Folder tree's inline file leaf (016) gains the File browser's per-file
**⋯ actions menu**, revealed on hover / row-focus / menu-open, so every file operation is reachable
from the tree. The reused `FileActionsMenu` was made surface-agnostic with three optional,
backward-compatible props — `singleFileOnly` (act on this one file, ignoring the browser
multi-select store; the tree is single-focus), `containerFolderId` (the folder whose listing shows
the row, for remove-link/refresh invalidation), and `triggerTabIndex` (mirrors the leaf's
roving-tabindex so the ⋯ is a tab stop only on the focused row). `FileTreeLeaf` reveals it via CSS
state and `stopPropagation`s the trigger so opening it never disturbs the 016 row-click semantics
(row-body click still only moves tree focus). Preview stays inside the menu (Open ▸ Preview) — no
standalone preview button (clarification). Operations, flags, rights, and link/empty handling stay
in lockstep with the browser by construction (one component). Verified by `fileTreeLeafActions`
(reveal, single-file, link/empty/flag parity, 016 preserved, roving-tabindex) and the updated
`folderTreeDock` + `folder-tree.a11y` suites.

## Full-text search — Vietnamese (Sprint 13 / `021`)

Phase **R3** begins: the folder panel gains a **search box** (styled to the mockup) that opens a
centered **modal popup** for **quick full-text search** over a file entry's descriptive metadata
(name/title/description/author/editor/source/keywords). Matching is **diacritic- and
case-insensitive** (`thu am` finds `Thu Âm`) and **substring** (anywhere within a word), ranked with
name/title above the other fields, capped at the **top 25** with a "more" hint, run **as-you-type**
(debounced ~300 ms) above a **3-character minimum**, and permission-scoped to what the actor may see.

**Engine — PostgreSQL now, Elasticsearch-swappable later.** Served by `pg_trgm` (trigram GIN) +
`unaccent`, not a separate engine — right for the ~10k-entry tier and, crucially, keeping permission
filtering and freshness consistent with the catalog in one store. Migration `V8` adds an IMMUTABLE
`catalog.f_unaccent` wrapper and **STORED generated normalized columns** (on `catalog.files` and
`catalog.file_keywords`) with GIN trigram indexes; because the columns recompute inside each write
transaction, search is current on commit — **near-real-time freshness with no async pipeline** (the
3-character minimum aligns with trigram indexing). The whole capability sits behind a
**technology-neutral `IFileSearchReader` port** (the swap seam) implemented by
`PostgresFileSearchReader`; a future `ElasticFileSearchReader` implements the same port (one DI line),
and an optional no-op `IFileSearchIndexer` preserves the freshness contract for a push-indexed
engine. An architecture test keeps Application/Domain free of the Postgres adapter. Permission scope
is composed in the `SearchFiles` query use case from the existing `IFolderAccessEvaluator` (the sole
visibility authority — search adds no new access): a file appears only in a **browsable** folder, and
detail fields (and the returned title) match only in a **readable** one. `GET /api/search` sits behind
a new `Search` feature flag; the obsolete `search` dock-panel placeholder was removed (the mockup has
no search panel). Verified by `SearchQueryTextTests`, `SearchPortIsolationTests`, `SearchFilesTests`,
and the RTL/Vitest `searchDialog`/`searchResults` suites; the DB-backed reader/contract/permission/
freshness and the Principle V Vietnamese-folding spike run against Testcontainers PostgreSQL.

## Advanced search — profiles, history & result customization (Sprint 14 / `022`)

Phase **R3** completes: the Sprint 13 search popup becomes a **capable search** along four lines,
all behind the existing `Search` flag. **(1) Boolean query** — `q` now accepts `AND`/`OR`/`NOT` and
"quoted phrases" on top of implicit-AND terms; a pure `SearchQuery` parser (Application) turns the
text into **disjunctive normal form** (OR of AND-groups of required/excluded literals + phrases),
flat grammar with precedence `NOT` > `AND` > `OR`, no parentheses, non-fatal repair. **(2) Filters** —
name/title substrings, a date range over a **user-selectable field** (import `file_media.imported_at`
or air `catalog.files.air_at`) and a duration range over `duration_ms`; read-level filters are
folder-read-gated so a hidden attribute can never narrow — and thereby reveal — a browse-only file.
**(3) Result customization** — the reader sorts server-side (pre-cap, NULLS LAST) and returns the full
permitted column set; the client shows/hides columns and the standing selection+sort persist per user.
**(4) Profiles & history** — private per-user saved searches and a rolling Today / Last 7 days /
Last 30 days history.

**Engine — same swap seam.** The `IFileSearchReader` port is **widened neutrally** (DNF query +
`SearchFilters` + `SearchSort`) so the Elasticsearch swap stays a single-adapter change;
`PostgresFileSearchReader` translates DNF → `(group) OR (group)` with folded `LIKE`/`NOT LIKE` over the
V8 trigram columns, applies filters, and orders by the sort or the Sprint 13 relevance bucket. The
`SearchPortIsolationTests` architecture test still guards Application/Domain from the adapter, and the
Sprint 13 matching semantics are **frozen** (folding, substring, weighting, top-25 cap, 3-char
minimum, freshness).

**New per-user state — a `Search` bounded context.** Modelled on Workspaces: an owner-scoped
`SearchProfile` aggregate (`ProfileName` value object, `name_key` uniqueness → save-upserts), a
`SearchHistoryEntry` log (SHA-256 `query_key` coalesces an identical consecutive search; 30-day prune
on write; buckets computed at read time from an injected clock), and a `ResultViewPreference` row —
all in a new `search` schema (migration `V9`, plus btree indexes on `air_at`/`imported_at`/
`duration_ms`). This persistence lives on PostgreSQL regardless of the search engine and is
deliberately **outside** the swap seam. Endpoints: the extended `GET /api/search` plus
`/api/search/{preferences,profiles,history}`, all behind the `Search` flag. Applying a profile is
**transient** over the standing view (FR-014) — it never writes the preference. Verified by
`SearchQueryTests`, `SearchFiltersTests`, `SaveProfileTests`, `SearchHistoryTests`, `ViewPreferenceTests`,
the DB `SearchBooleanMatchingTests`/`SearchFilterMatchingTests`/`SearchSortMatchingTests` and the
`SearchProfile`/`SearchHistory`/`SearchPreference` endpoint suites, and the RTL/Vitest
`searchFilters`/`searchColumns`/`searchProfiles`/`searchHistory` suites.

## Editor framework & EDL model (Sprint 15 / `023`)

Sprint 15 fills the **Editor panel** with the first working editing surface and establishes the
**non-destructive EDL/segment model** every later editor sprint builds on. Two clean seams.

**The engine is client-side (pure TypeScript).** `features/editor/engine/edlModel.ts` is the EDL:
`Edl → Track[] → Segment[]`, **sample-accurate** (positions and source in/out are integer sample
frames), single track this sprint but multitrack-ready. Every operation is a pure
`(edl, action) => edl` transition that owns the invariants — append-at-time-0 with snap-forward, no
same-track overlap, degenerate-segment rejection, `serialize`/`parse` round-trip — and is unit-tested
without a DOM (`edlModel.test.ts`). Waveforms are decoded and reduced to **min/max peak buckets** in
the browser, reusing the Sprint-9 path (native `decodeAudioData` for PCM WAV/BWF, `mpg123-decoder`
for MPEG-1 Layer II); the decode + peak compute run in a **Web Worker** (`waveformWorker.ts`, off the
main thread — SC-006) with a main-thread fallback (`waveformClient.ts`). `WaveformView` renders the
mockup look — a mirrored waveform driven by the `--color-waveform` token, DPR-aware, correct in dark
and light (FR-022). Bring-in **always appends** (from the folder tree / file browser / search "Open
in editor" action, and by **drag-and-drop** onto the panel); "New edit" is the only clear. Working
state lives in a small Zustand store; a fault is contained to the panel by `EditorErrorBoundary`
(FR-018). The dock `EditorPanel` was rewired to the live editor; the immersive `EditorApp` keeps its
Sprint-3A mock shell.

**Persistence is a new `Editor` bounded context** modelled on Workspaces (V3) / Search (V9): an
owner-scoped `Edit` aggregate whose EDL is a **client-owned, validated opaque JSON envelope**
(`EditDocument`, well-formed JSON within a 32 KB cap — the server never parses segments), an
`EditName` value object (`name_key` uniqueness → save-upserts, FR-012), a Domain `IEditRepository`
port with a Dapper adapter, and CRUD use cases. Migration `V10` adds the single `editor.edits` table
(no catalog columns — segments reference `catalog.files` ids inside the envelope). Endpoints
`/api/editor/edits(+/{id})` sit behind the `Editor` flag (404 off). **Source resolution is at open
time**: reopening resolves each segment's source through the permission-scoped `GET /api/files/{id}`,
so a deleted or withheld source is flagged unresolved while the rest of the edit loads (FR-015). The
`EditorPortIsolationTests` architecture test keeps the context behind its Domain port. Verified by the
`EditName`/`EditDocument`/`Edit` and `SaveEdit`/`ListGet`/`RenameDelete` unit suites, the
`EditorEndpointTests` Testcontainers contract suite, and the RTL/Vitest `edlModel`, `waveform`,
`waveformView`, `editTimeline`, `editorArrange`, `editorSaveReopen`, `editorBringIn` and
`editorFaultContainment` suites. Playback/transport (S16), undo/redo (S16), tracks (S17), segment
editing (S18) and auto-save (S24) are out of scope; per constitution **v1.7.0**, Principle IV's
undo/redo and auto-save clauses are capability-phased to those sprints.

## Editor transport & audition (Sprint 16 / `024`)

Sprint 16 makes the editor **audible and navigable** — and is **front-end-only** (no migration, no
new/changed endpoint, no Domain/back-end change; the EDL envelope gains one client-owned flag the
server keeps storing opaquely). The risky logic is isolated as **pure, unit-tested engine modules**;
one thin Web-Audio glue module is the only side-effecting piece (verified by the perf spike + manual
quickstart).

**Playback (US1).** `engine/playbackSchedule.ts` (pure) maps `(Edl, startFrames, rate) →
ScheduleEntry[]` — seek trims/drops segments, gaps become silence, `2×` scales timing, and an
unresolved segment marks a hard-stop (FR-025). `engine/playbackEngine.ts` (glue) decodes + caches an
`AudioBuffer` per source (reusing `decodeToChannels`), schedules `AudioBufferSourceNode`s, and drives
the **playhead** clock from `AudioContext.currentTime` via `requestAnimationFrame`. Runtime view state
(status, playhead, `playStartFrames`, rate, selection, `pxPerSecond`, expanded track) lives in a new
`transportStore` — **never** persisted and never on the undo stack (FR-013). `TransportBar` is now
live (Play/Pause/Stop, seek-to-start/end, a 1×/2× toggle, Space = play/pause; Record stays inert until
S19); **Stop returns the playhead to the play-start point** (clarification Q2); Play is disabled with a
localized message while a source is unresolved (FR-025).

**Zoom, undo, track focus, phase.** `engine/zoom.ts` (pure — in/out/fit-all + anchor preservation)
drives `pxPerSecond`, replacing the fixed `EDITOR_PX_PER_SECOND` across the timeline (US2). Undo/redo
is a pure `engine/history.ts` past/present/future stack wired into `editorStore` — unlimited within the
session, resets on New edit / load, restores exact prior EDL state (US3, satisfying Principle IV's
now-binding undo clause). `TrackFocusControls` expand/shrink/reset lane heights (view-only, US5). The
EDL is bumped to **envelope v2** (optional per-segment `polarityInverted`; `parse` upgrades v1
transparently, `serialize`/`parse` stays identity for v2); `engine/phaseAnalysis.ts` (pure) detects
stereo L/R inversion via channel correlation and the engine inverts one channel on playback for a
flagged segment (US5). Verified by the pure `playbackSchedule`, `zoom`, `history`, `phaseAnalysis`, and
`edlModelV2` suites plus the RTL `transport` suite (Web-Audio engine mocked); the Sprint-15 `edlModel`
suite stays green under the v2 bump. Audible scrub, the selection/play-around UI, and the phase-fix
affordance + detection pipeline build on these tested cores.

## Editor tracks & segment selection (Sprint 17 / `025`)

Sprint 17 turns the editor **multitrack** and adds direct segment manipulation — and is again
**front-end-only** (no migration, no new/changed endpoint, no Domain/back-end change; the EDL envelope
grows two client-owned per-track fields the server keeps storing opaquely). The `tracks` array was
multitrack-ready from Sprint 15 and `buildSchedule` already iterates every lane, so the work is mostly
additive over the Sprint-16 engine.

**Multitrack model (US1) & levels (US5).** `engine/edlModel.ts` bumps to **envelope v3**: each `Track`
gains optional `outputLevelDb`/`inputLevelDb` (dB, 0 = unity, clamped −60…+6; `dbToGain` / `clampDb`
helpers), and `parse` chains v1→v2→v3 upgrades (identity round-trip for v3). New pure ops: `addTrack`,
`removeTrack` (re-index remaining lanes; seed a fresh empty lane so the edit is never zero-track),
`setTrackOutputLevel`/`setTrackInputLevel`. Playback mixes lanes through one **`GainNode` per track**
from `trackOutputGains(edl)` (output level applies now; input level is a stored default for recording,
S19). `TrackControls` (delete + `TrackLevels` faders) and `AddTrackControl` render per lane; the
**active (focused) track** — target for keyboard add/delete and non-drag "Open in editor" bring-in
(FR-025) — is runtime `transportStore.activeTrackIndex`, set on lane/segment click.

**Selection, move & lasso (US2/US3).** Segment selection is runtime view state in a new
`selectionStore` (segments + in-progress lasso rect) — **never** persisted, never on the undo stack
(FR-009/FR-012), reset on New edit / load and pruned after edit mutations. `engine/selection.ts` (pure)
owns the set algebra (single / multi / select-all) and lasso hit-testing (`segmentsInLasso` — rect ∩
segment geometry across every spanned lane). Moves snap to the nearest legal position
(`nearestFreePosition`, `moveSegmentSnapped`, `moveSegmentToTrack`), and a multi-selection moves as a
**rigid group** (`moveSelection` — uniform delta, whole-group snap clamp). `SegmentBlock` shows the
selected color and drives selection on pointer-down; `LassoOverlay` draws the rubber-band; every
EDL-mutating op routes through `editorStore.commit()` → Sprint-16 history (undoable).

**Keyboard (US4).** `useEditorShortcuts` is an `onKeyDown` bound to the editor section, so shortcuts
fire only within the (flag-gated) editor: add track (Shift+T), delete active track (Shift+Delete),
select all (Ctrl/Cmd+A), clear (Escape), and nudge the selection (Arrow keys; fine ≈10 ms / coarse
≈1 s with Shift) — each identical to its pointer equivalent, sample-accurate, snapping, undoable.

Verified by the pure `edlModelV3` (tracks, snapping/cross-track/rigid moves, level clamp, dbToGain,
v2→v3 upgrade, round-trip) and `selection` (set algebra + lasso) suites plus the RTL `tracks`,
`segmentSelection`, `lasso`, `shortcuts`, and `trackLevels` suites (Web-Audio engine mocked). The
performance gate (SC-010) targets **≥8 populated tracks**; the quantitative latency threshold is set by
a spike before done (Principle V). Track reordering is deferred to a later sprint.

## Deferred (by design)

Move-triggered automatic status migration (Sprint 12 — clarified **out** of scope again; status
stays manual until a confirmed state machine exists), batch/multi-select download & export, a real
Dalet/Netia MAM connector (this sprint writes a local drop-folder + XML sidecar), a status transition
state machine (free-form transitions shipped by clarification; tightening is a later sprint),
history paging (tens of events/file at the supported tier), permanent deletion / emptying the
trash and a folder-level trash-restore UI (post-Sprint 10), recording into named empty files
(Sprint 19), waveform rendering in the browser (arrives with the Sprint 15 editor), preview
seeking/scrub (Sprint 16 transport), live cross-user folder updates (refresh is on re-selection
or the explicit action), tree-node drop targets and drag-out-of-app, codecs beyond
PCM/BWF/MPEG-1 Layer II and any transcoding (Sprint 12 owns MP3 download), group deletion and
administrator roles (multi-user/SSO work), availability/uptime targets and load testing
(Hardening H1), full metrics/distributed tracing, and the formal CI host choice.
