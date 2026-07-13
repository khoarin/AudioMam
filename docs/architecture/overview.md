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

## Editor segment editing — cut / copy / paste & advanced ops (Sprint 18 / `026`)

Sprint 18 adds the everyday **segment-editing operations** and is again **front-end-only**: **no
migration, no new/changed HTTP endpoint, no OpenAPI change, no Domain/back-end change, and the Sprint-16/17
playback engine is untouched** (the new attributes are non-audio and split/paste/delete only change the
segment set `buildSchedule` already iterates). The EDL envelope bumps to **v4**: each `Segment` gains
optional `name` (label ≤ 120), `color` (a fixed design-system palette-token id — never ad-hoc hex, §XV),
and `locked`; `parse` chains v1→v2→v3→v4 (identity round-trip for v4). The server keeps storing the
envelope opaquely (32 KB `EditDocument` cap), so `editor.edits` (V10) and `/api/editor/edits` are unchanged.

**Cut / copy / paste / delete (US1).** The clipboard is transient runtime state in a new
`clipboardStore` (pure `engine/clipboard.ts` `toClipboard` normalizes the selection: each item keeps its
original track index + a start relative to the earliest copy), **never** persisted, never on the undo stack.
`editorStore` wires `copySelection` (no undo entry), `cutSelection` (copy + `removeSegments`),
`deleteSelection` (`removeSegments` only — clipboard untouched), and `paste` (`pasteSegments` — fresh ids,
original lanes, earliest anchored at the playhead, whole-group snap, `name`/`color` carried, `locked` reset;
selects the pasted segments). Cut/delete/paste route through `commit()` → Sprint-16 history (undoable).

**Split, trim-silence, lock, rename/recolor (US2–US5).** Pure `edlModel` ops: `splitSegment` (divide
source offsets at the playhead; edge/outside no-op; locked-blocked), `applyTrimSilence` (offset-only, fed
by the pure `engine/silence.ts` `scanSilenceBounds` at a fixed **−60 dBFS** over the decoded buffer),
`setSegmentName` (single), `setSegmentColor` (batch), `setSegmentLocked` (batch). **Lock is enforced in the
model** — `move*`/`split`/`trim`/`removeSegments`/rename/recolor skip a `locked` segment (`isLocked` guard),
so "locked blocks edit" is unit-testable. Trim/lock/recolor act on the **selection** (batch, one undoable
op); rename is single-segment; split targets the segment under the playhead on the active track.
`SegmentBlock` renders the custom name, palette color, and a lock indicator; `SegmentActions` +
`SegmentColorPicker` + `SegmentRenameField` are the pointer surface; `useEditorShortcuts` adds cut/copy/
paste/delete (Ctrl/Cmd+X/C/V, Delete) and split (Ctrl/Cmd+K), flag- and focus-guarded.

Verified by the pure `edlModelV4` (v3→v4 upgrade + metadata validation, removeSegments/pasteSegments,
split, trim, lock guard, name/color) and `silence` suites plus the RTL/store `clipboard`, `split`,
`trimSilence`, `lock`, `renameRecolor`, and extended `shortcuts` suites — **no back-end test change**.
*(Follow-up: wiring trim-silence's live decoded-samples provider to the playback decode cache, and the
≥8-track performance + dark/light visual review, remain manual/integration steps.)*

## Editor recording — single-track, multitrack overdub & preview (Sprint 19 / `027`)

Sprint 19 makes the editor **record**: the transport **Record** control goes live. Unlike Sprints 16–18
this is a **two-sided** sprint — a runtime-heavy front end plus a **minimal, layered back-end delta** — but
**no database migration** (the `catalog.file_media` table already exists; attaching media inserts a row).

**Back end — attach recorded media to an empty file.** Recording into a **reserved** named empty file
(the Sprint-9 destination) must populate *that* entry, which was impossible (`FileEntry.Media` was
get-only, set only by `CreateImported`). `FileEntry.Media` becomes `{ get; private set; }` with one guarded
domain op **`AttachRecordedMedia(MediaInfo)`** (allowed only when the entry is empty + live — media is set
**exactly once, never overwritten**). The Application **`AttachRecordingHandler`** mirrors `ImportFileHandler`'s
staging discipline (stage → content format-read → `file_media` row + blob commit, atomically; compensation
on any failure), and a thin **`POST /api/files/{id}/media`** endpoint (multipart, streamed, `Media`-flag-gated)
maps it, adding `catalog.media.already_has_media` (409). **New-file** recording (US3) reuses the unchanged
import endpoint. OpenAPI updated in the same change set (Principle VI).

**EDL envelope v5.** Each `Segment` gains optional **segment-relative markers** (`{ frameInSource, name? }`,
stored in source frames so they travel with the audio); `parse` chains v1→…→v5. The server still stores the
envelope opaquely, so `editor.edits`/`/api/editor/edits` are unchanged. Marker geometry is pure `edlModel`:
`addRecordedSegment` (place + no-overlap snap), `addMarker`/`removeMarker`, `splitSegment` partitions markers
at the cut, `applyTrimSilence` drops out-of-range markers, move preserves them.

**Front-end capture pipeline.** `getUserMedia` (via `platform.requestInput`, with a classified
`InputAccessException` and an optional device list) → input `GainNode` (per-track Sprint-17 input level) →
capture node → pure **`engine/wavEncoder.ts`** (Float32 → 16-bit PCM WAV, mono/stereo per device) → a `Blob`.
Capture stops cleanly at the **2 GiB** limit (`exceedsTakeLimit`). The input is **never** routed to the
destination (no live monitor, via a zero-gain sink). Runtime state lives in a new **`recordingStore`** (armed
track — exactly one, per-track destination assignment, status, record-start frame, marker buffer, input
device) — never persisted, never on the undo stack. The **`useRecording`** hook orchestrates
record → stop → **keep/discard**: on keep it POSTs (attach for reserved / import for new), registers the file
as an EDL source, and `editorStore.keepRecording` places a segment (+markers) via `commit()` (Sprint-16 undo);
discard writes nothing. `RecordingControls` (in `TransportBar`) is the live Record/Stop + review; `TrackControls`
gains a per-lane **arm** toggle. Markers render as glyphs on `SegmentBlock` (click seeks the playhead);
`SegmentActions` adds drop-marker (`M`) and **head/tail preview** (pure `headTailRange` → Sprint-16 `playRange`).

Verified by the pure `wavEncoder`, `edlModelV5` (placement + marker geometry + v4→v5), `recorder`
(mergeChunks/size-limit/input-error), and `headTailRange` suites; the RTL/store `record` (arm→record→keep/
discard→undo, device-denied), `recordingKeep`, and `markers` suites; and the back-end `FileEntryRecording`,
`AttachRecording` (handler) and `AttachRecordingEndpoint` (Postcontainers contract) suites — existing import/
edits/architecture suites stay green (zero regression). *(Follow-up: the destination-picker UI for choosing a
reserved file / new-file folder, multitrack **overdub** playback-in-sync + the real-time latency spike
(Principle V gate), the AudioWorklet capture upgrade, and the ≥8-track performance + dark/light visual review
remain interactive/browser steps.)*

## Editor recording — two-step recorder & live capture waveform (spec `028`)

Spec 028 **reworks the Sprint-19 recording entry point** into a professional **two-step recorder** and fixes the
multitrack track-header height. **Front-end only** — no back-end delta, no migration, no new endpoint, no EDL
envelope change; persistence reuses 027's `POST /api/files/{id}/media` (attach) and the import endpoint
unchanged (EDL stays **v5**).

**Sole entry point (FR-018).** The transport **Record** button (and the `R` shortcut, via the
`recordingController` opener registry) mount **`RecordFlow`**, which orchestrates two vendored shadcn/Radix
**`Dialog`** steps (focus trap + inert background = blocking modals). The Sprint-19 **inline arm toggle,
per-track destination popover, the single `RecordDialog`, and `recordingStore`/`useRecording` are removed**;
`TrackControls` is back to levels + delete. `RecordFlow` is **mounted only while open** → **acquire the input on
mount (permission up front), dispose on unmount** — no reset-in-effect, one clean lifecycle.

**Capture engine.** A unified **`engine/recordingSession.ts`** over one acquired `getUserMedia` stream: a
`ChannelSplitter` → two `AnalyserNode`s give live **L/R levels**; a gated `ScriptProcessorNode` captures PCM with
**begin/pause/resume/stop**; an `AudioBufferSourceNode` **plays** the take; an **`onFrame` tap** feeds the
scrolling waveform through the pure `engine/liveMeter.ts` (`frameLevel` + rolling scrolling-peaks accumulator) and
the shared `drawWaveform`. Input keeps the browser's default processing (auto-gain), so the waveform reads at a
natural size (no display normalization).

**Step 1 — `RecordSetupDialog`** (FR-001–006/019): requests mic access up front (live **`InputLevelIndicator`**;
localized denied/no-device message), a **`DeviceSelect`** that re-enumerates on permission grant + `devicechange`,
and the **destination chosen in-popup** — an in-dialog **`RecordFolderPicker`** (folders-only tree) plus a typed
**file name** for a **new file** (empty-file/attach-to-existing is **not** supported). **Continue** opens step 2
(no capture yet).

**Step 2 — `RecordingDialog`** (FR-007–013): opens **idle**; a professional footer transport — **Record / Pause /
Resume / Play / Save / Discard** + a `DeviceSelect` (idle only) — with an **elapsed-time** readout, a full-width
**`LiveCaptureWaveform`** and a horizontal **`StereoVuMeter`** (L/R), all live (rAF-coalesced). **Save** records a
**new file** (import → new catalog file, capture-only — the timeline is untouched) and **invalidates the folder's
contents query** so it appears in the browser panel immediately; a failed save keeps the take for retry.
**Discard**/dismiss persists nothing. Starting a capture **stops any in-progress playback and does not auto-play**
the existing tracks — recording happens in silence (FR-021).

**Fixed track-header height (US4).** In `EditTimeline` each per-track header column is pinned to its lane row
height (`laneHeight`, via the §VIII-permitted runtime style) with `overflow-y-auto`, so headers never grow to
fit their controls or overrun the lane, and stay aligned across any track count (FR-014/015/016).

Verified by the pure `liveMeter`, `trackEndFrames` (in `edlModelV5`) and `formatElapsed` suites; the RTL
`recordingDialog` (footer transport + waveform + stereo VU) and `recordFlow` (two-step flow, session mocked)
suites; and rewired `recordingKeep` / `recordingController` / `keyboard` / `EditorApp.inert` / `trackHeaderHeight`
— the full editor suite stays green (zero regression); the back end is untouched. *(Remaining interactive steps:
the ≥8-track performance feel and the dark/light visual review of the dialogs + meter.)*

## Editor export — render the current edit to a deliverable file (spec `029`)

The inert File ▸ Export becomes real: the editor flattens the current EDL to one deliverable audio
file, reachable from a visible toolbar **Export** button and File ▸ Export. Format (MP3 / Broadcast
WAV) and destination (download / watch folder) are chosen **independently** (full matrix). The mixdown
is **audibly identical to playback** — same track mix, per-track levels, phase-fixes, leading/inter-
segment silence, and sum-and-hard-clip — spanning frame 0 → end of the last segment, at the project
sample rate, **stereo iff any source is stereo or any phase-fix else mono**, bounded by the 2 GiB media
cap.

| Concern | Where |
| --- | --- |
| Client render | `features/editor/engine/renderEdit.ts` — a pure/glue module that flattens the EDL via an `OfflineAudioContext`, **reusing the Sprint-16 `playbackSchedule` + the exact playback node recipe** (per-segment `AudioBufferSourceNode` → per-track `GainNode` → destination; right-channel phase-fix) so the master equals playback, then `wavEncoder.encodeWav`. Empty-edit / unresolved-source (FR-010) / 2 GiB refusals happen before rendering. Injectable `OfflineAudioContext`/decode ⇒ unit-tested without a device. |
| Orchestration + UI | `exportEdit.ts` (decode → render → upload → deliver, with staged progress + `AbortController` cancel), `ExportDialog.tsx` (format × destination, progress, Cancel), wired from `EditToolbar` (Export button, disabled on an empty edit) and `EditorMenuBar`. |
| Delivery (back end) | Two `Editor`-flag-gated endpoints under `/api/editor/exports/*` that **reuse the feature-019 `IAudioTranscoder` (FFmpeg) and `IWatchFolderExportStore` unchanged** — activating the previously-dormant MP3 branch. `download` → transcode + stream (not audited); `watch-folder` → fail-fast sink check → transcode → atomic unique-named media+XML pair → audit. `ExportEditDownloadHandler` / `ExportEditToWatchFolderHandler` in `Application/Editor/`; the master is a client-uploaded multipart stream, so there is no catalog entry and no server-side per-source rights re-check (rights are enforced at client decode). |
| Audit surface | The export's subject is the **edit**, so watch-folder exports are recorded on the saved edit's own history — a new append-only `editor.edit_history` (**migration V11**) with the `EditHistoryEntry` aggregate + Dapper `EditHistoryRepository`; best-effort (skipped) when the edit is unsaved or not owned. Downloads are not audited. |
| Contracts | `POST /api/editor/exports/download` + `/watch-folder` and the `EditExportResult` schema added to `docs/api/audiomam-api.openapi.yaml`. |

Test-first throughout: `renderEdit` (mix/layout/clip/silence/size-cap/refusals), `exportDialog` (format×destination matrix, download save, watch-folder toast, progress + cancel, empty/unresolved), `EditHistoryEntry` + handlers + the two endpoints (multipart 200/400/422/503 through Testcontainers, DB-verified audit via V11). The Principle-V render-feasibility spike (in-browser render within the ≤10 s budget, chunked-render fallback behind the same module boundary) remains the one interactive step.

## Editor punch in/out, sentence re-record & edit-while-recording (spec `030`)

Sprint 20 lets the editor **record over an existing region** and **stay interactive while it records
or plays**. "Overwrite" is a **non-destructive EDL re-splice** (Principle IV): a kept punch splits
the armed track at the in/out bounds, drops the covered span, and places a segment referencing the
**newly-captured take** — one whole-EDL history snapshot ⇒ one undo step; original source bytes are
never touched, and a discarded punch writes nothing. **Entirely front-end: zero new endpoints, zero
migrations, the EDL envelope stays v5** (`specs/030-editor-punch-live-editing/contracts/README.md`
records the no-API-delta determination).

| Concern | Where |
| --- | --- |
| Capture/playback bridge | `features/editor/engine/punchSession.ts` — the one new side-effecting module. Reference playback and capture run on **one shared `AudioContext`** (one clock — splice alignment is an offset measurement, not cross-clock drift): a private `createPlaybackEngine({createContext: () => sharedCtx})` plays the punch program while `createRecordingSession(deviceId, opts, sharedCtx)` captures (the session's 3rd param now accepts a context *instance*, not closed on dispose; its `onFrame` tap reports each block's `playbackTime`). State machine `idle → preroll → recording (at in) → postroll (auto punch-out at out) → review`; early Stop ⇒ review with span in→stop, no post-roll. The take is trimmed on the shared clock with an injectable `latencyOffsetSeconds` (default `baseLatency + outputLatency`; refined by the spike harness `specs/030-editor-punch-live-editing/spike-punch-harness.html`, `PUNCH_SPLICE_BUDGET_MS = 20` provisional). `PlayOptions` gained two additive members for this: `onStarted(t0)` (the sample-accurate schedule anchor) and `runToStopAt` (a punch over silence still spans its full window). |
| Punch program (pure) | `engine/punchSchedule.ts` — `punchProgram(edl, armedTrack, region)`: ±2 s rolls reusing `PLAY_AROUND_ROLL_SECONDS`, clamped at content edges, plus **mute-by-omission** playback surgery (armed-track segments trimmed/excluded inside `[in,out)` — a straddling segment plays up to the in-point and resumes after the out-point; other tracks untouched as the timing reference). `recordedSpan` maps auto-out/early-stop to the replaced span. |
| Re-splice (pure) | `edlModel.replaceRegionWithRecording` + `regionHasLockedSegment` (+ `LockedRegionError`): split at bounds (source-relative markers partition like `splitSegment`), drop the covered span, place the take at the in-point. Refuses on locked overlap (whole punch), a missing track (an armed lane undone during capture — re-validated at keep), or degenerate spans. Plain v5 segments out — no schema change. |
| Punch state | `transportStore` — `armedTrackIndex` (exactly-one), `punchInFrames`/`punchOutFrames` (set at the playhead; armed-only; cleared on disarm), `punchStatus` (`idle/armed/preroll/recording/postroll/review`), the `armPunch(edl)` gate, `captureNotice`. Runtime view state, off the undo stack; the only undoable artifact is `editorStore.keepPunch`. |
| Keep flow | `PunchControls.tsx` (non-modal, transport-adjacent; the 028 modal recorder coexists untouched): **import-then-commit** — `encodeWav` → `savePunchTake` into a client find-or-create root **"Recordings"** folder (`recordingApi.findOrCreateRecordingsFolder`; stable unlocalized name; existing folder + import endpoints; the server auto-uniquifies the date/time name) → `editorStore.keepPunch` (single commit) → folder-contents invalidation. A failed save reports and stays in review for retry — never a half-splice. |
| Sentence re-record | `punchRerecord.startPunchRerecord` — one gesture from `SegmentActions` (selected segment) or `SelectionControls` (range selection on the active track): auto-arm (disarming any other), set the region, arm, start via the punch controller registry (`Shift+R` shares the path; `I`/`O`/`P` set-in/set-out/arm in `useEditorShortcuts`). |
| Edit-while-recording | `engine/captureGuard.ts` (pure `captureBlocksTracks`) wired at the `editorStore` mutation entry points: while capturing, mutations/drops touching the **armed** lane are refused with a localized `captureNotice` (shown by the punch status line); copy anywhere, other-track edits, save (the in-flight take is never in the committed EDL), search, and undo/redo stay live. |
| Insert-while-playing | Paste now anchors **stably** while playing (`pasteAnchorFrames`: the selection start, else the play-start point — never the moving playhead); drag-in keeps its Sprint-15 anchor; EDL mutations never stop the transport (the playing schedule is a snapshot; no live reschedule). |

Test-first throughout: pure `punchSchedule` / `edlModelReplaceRegion` / `captureGuard` / `punchState`
suites; the `punchSession` state machine against injected fakes; `recordingSession` context-ownership
pins; RTL `punchFlow` (arm/points/ride/keep-discard/locked/save-failure/flag-off/containment),
`sentenceRerecord`, `editWhileRecording`, and `insertWhilePlaying` — the full editor suite stays
green (zero regression); the back end is untouched. *(Remaining interactive steps: the operator run
of the punch-alignment spike harness — trim offset + splice budget + no-drift on the ≥8-track load —
and the dark/light visual review of the arm/region/punch-state affordances.)*

**Live monitoring follow-ups (post-MVP review, spec 030 FR-024/025/026).** Three UX additions on the
same seams: (1) an **input-device picker** — the shared `DeviceSelect` shown on the punch surface once
a lane is armed, its `deviceId` flowing to `createPunchSession`, locked for the ride (realizes FR-016's
optional picker). (2) A **live punch waveform** — a module-level `punchMonitor` feed (peaksRef + levels);
`punchSession.onFrame` forwards only `recording`-phase blocks; `PunchControls` grows the rolling window
(`appendColumn`) and `PunchRegionOverlay` draws the live `WaveformView` inside the region; on keep,
`computePeaks(take.channels)` → `setSourcePeaks` so the spliced segment renders its waveform with no
decode round-trip. (3) A **live meter bridge** — lanes now sum into a metered master `GainNode` (unity)
plus stereo analysers in `playbackEngine`, exposed as `levels()`; `MeterBridge` reuses its own `LevelMeter`s
driven by the capture input (ride) / master output (playing, per-track levels included) / silence (rest),
rAF-polled with render-on-change (§V) — the placeholder readings are retired (a slice of Sprint-24
metering pulled forward; the full mixer stays Sprint 24). Incidental review fixes: the FFmpeg-backed
editor **export** dev path (`Ffmpeg:Path`), a double-close guard on the shared `AudioContext` in
`punchSession`, and a wider (`w-52`/120px-default) track-header column so the arm+levels+delete stack
fits without scrolling. All test-first (`punchLiveMonitor`, extended `punchSession`/`punchFlow`),
front-end suite green.

## Editor level & time processing — fade, gain, normalize, time-stretch & pan/volume (Sprint 21 / `031`)

Sprint 21 gives the editor its first **level & time processing**, all as **non-destructive
EDL/segment state** (Principle IV names "fade, gain, effects" explicitly): a per-segment **gain**
(`gainDb`), **pan**, **fade-in/out** lengths, and a pitch-preserving **time-stretch** ratio — five new
**optional** segment fields bumping the envelope **v5 → v6**. **Entirely front-end: zero new
endpoints, zero migrations** — the envelope is opaque client `jsonb` the server never parses
(`specs/031-editor-level-time-processing/contracts/edl-envelope-v6.md`); older edits reopen with
defaults and become v6 on next save.

| Seam | Where it lives |
| --- | --- |
| Segment-scoped gain | `edlModel` — `SEGMENT_GAIN_MIN/MAX_DB` (−60…+24) + `clampSegmentDb`/`segmentDbToGain`, deliberately **distinct from the track-scoped `clampDb`/`dbToGain` (−60…+6 trim)**: normalize must reach the 0 dBFS ceiling, so reusing the track conversion would silently cap at +6. One attribute backs **gain (US1), volume (US4), and normalize's result (US3)** — `setSegmentGain`/`adjustSegmentGain` (batch, locked-skipped), `applyGainToRange` (split at the range bounds via `splitSegment`, gain the middle span only). |
| Timeline/source length decoupling | The one invasive change: `segmentLength` now returns the **TIMELINE** length `round(sourceWindow × (stretch ?? 1))`; `sourceWindowLength` is the source window; `sourceFrameAtOffset` maps timeline offsets through the ratio (split/trim/punch/schedule all use it). With `stretch` absent/1 every value is byte-identical to pre-v6 (explicit identity regression test). |
| Fades | `setSegmentFade` (each ≤ timeline length, mutually clamped — the ramps meet at most at one point; linear this sprint, curves arrive with Sprint-22 crossfades) + `setTrackFade` (fade-in on the track's **earliest** segment, fade-out on its **latest** — no track-wide fade attribute). Split partitions fades (head keeps fade-in, tail keeps fade-out); trim re-clamps. |
| Normalize | Pure `audioAnalysis.peakDbOf` (sample peak in dBFS; `−Infinity` = silence ⇒ no-op) + `edlModel.normalizeGain` (`clamp(ceiling − peak, −60, +24)`); the store's `normalizeSelection` reads decoded samples via the shared `engine/sampleCache` (also feeding trim-silence) and writes the result through `setSegmentGain` — one undoable commit. |
| Time-stretch | `engine/timeStretch.ts` — **offline, cached WSOLA** (Hann/50 %-overlap, correlation-seeked analysis positions, channels correlated), keyed by `(sourceId,in,out,ratio)`; ratios clamp to **0.5…2**; an overlap-causing stretch is **refused** (no clamp-to-gap, no ripple). The store pre-computes off-task with a per-segment **pending indicator** (`stretchPendingIds`); the render thread only ever plays an ordinary pre-computed buffer (Principle V — nothing stretches on the audio path). |
| Playback graph | `playbackSchedule.ScheduleEntry` carries `gainDb`/`pan`/`fadeInSeconds`/`fadeOutSeconds`/`stretch` (mid-fade starts clamp the remaining ramp); `playbackEngine` inserts a per-segment `GainNode` (level via `segmentDbToGain` + linear fade ramps as `AudioParam` automation) → `StereoPannerNode` (equal-power — mono is placed, not silenced) → lane gain. All-default entries connect straight to the lane — the zero-regression path. |
| Export consistency | `renderEdit.ts` mirrors the same per-segment chain in its `OfflineAudioContext` and renders **stretched entries from the pre-stretched buffer at the timeline duration** — a delivered master matches what the transport plays (FR-011); a plain edit renders the exact pre-v6 graph. |
| UI | `ProcessingControls` (hosted by `SegmentActions`): gain dB field + `[`/`]` nudge shortcuts, Normalize, pan + volume sliders (volume writes the same `gainDb`), fade duration fields, stretch ratio field with localized overlap-refusal feedback. `SegmentBlock` scales its waveform by `segmentDbToGain` (clamped to the lane), draws fade-curve overlays, a processing badge (`+6 dB L50 ×1.5`), and the stretch-pending glyph; `TrackControls` gains track Fade in/out (2 s default). en+vi, keyboard-operable, theme tokens. |

Test-first throughout: `edlModelV6` (setters/clamps/locked/identity/upgrade), `playbackScheduleV6`,
`audioAnalysis`, `timeStretch` (length + pitch-preservation via zero-crossing on a sine + cache
identity), `renderEditV6` (incl. the plain-edit pre-v6-graph regression), store-level flows per story
(`gainFlow`/`fadeFlow`/`normalizeFlow`/`panVolumeFlow`/`timeStretchFlow`), `envelopeV6RoundTrip`
(v6 save/reopen + v1–v5 defaults), and extended `shortcuts`. *(Remaining manual gates: the
Principle-V time-stretch quality bar on the ≥8-track load target, and the dark/light visual review
of the fade/gain/pan/stretch affordances.)*

## Editor crossfade & merge, save file & virtual EDL (Sprint 22 / `032`)

Sprint 22 gives the editor its **joining and committing** layer, front-end engine + a moderate,
additive back-end delta:

- **Envelope v7** (client-owned, opaque; stored verbatim in `editor.edits.document` AND
  `catalog.file_edl.document`): four optional per-segment fields — `crossfadeCurve`,
  `fadeInCurve`, `fadeOutCurve` (`linear | logarithmic | sinusoidal`) and
  `sourceKind: 'file' | 'asset'`. **One invariant change**: two consecutive same-track segments may
  overlap IFF the later carries `crossfadeCurve`; the crossfade's **duration IS the overlap** (no
  stored length). A no-crossfade document validates byte-identically to v6.
- **Crossfades compile to complementary curved fades** in the pure `buildSchedule`
  (`ScheduleEntry.fadeInCurve/fadeOutCurve`); both the transport (`playbackEngine`) and the offline
  renderer (`renderEdit`) apply non-linear ramps via `AudioParam.setValueCurveAtTime` with the
  cached tables in `engine/curves.ts` (sinusoidal = equal-power cos/sin) — **no new DSP**, the
  linear path is untouched.
- **Merge (US2)** bounces the member-filtered span offline (`renderRange` with a segment filter) and
  uploads it as an **edit asset** — owner-scoped, editor-internal, NEVER a catalog file:
  `editor.edit_assets` (migration **V12**) + the `IMediaStore` blob keyed by the asset id;
  `POST /api/editor/assets` / `GET /api/editor/assets/{id}/media`. The merged segment references it
  via `sourceKind: 'asset'`; the runtime `engine/assetSources.ts` registry routes every
  media/decode path (`sourceMediaUrl`). One `applyMerge` commit = one undo step; a failed
  render/upload never commits. *Assets are owner-scoped — another user opening a shared virtual EDL
  sees asset-backed segments as missing sources. GC of unreferenced assets is deferred (an orphan
  sweep mirroring `SweepOrphansAsync` can land later).*
- **Save-into-catalog (US3)** — the mirror image of Export (029): the client renders the scope
  (whole edit / `renderRange` all-tracks mixdown of the transport range / `renderSegment` solo) and
  `POST /api/folders/{id}/files/from-edit` follows the import discipline (stage → optional
  `BroadcastWav` transcode for `bwf`, PCM stored as-is → read → `CreateImported` + `Created`
  history), write-permission checked BEFORE staging.
- **Virtual EDL files (US4)**: `catalog.files.kind` (`audio | edl`, migration **V13**) +
  `catalog.file_edl` (verbatim document, 32 KB `EdlDocument` VO mirrored in the Catalog context) +
  `catalog.file_edl_references` (CLIENT-SUPPLIED source list — the server never parses the
  envelope). `POST /folders/{id}/files/edl`, `GET/PUT /files/{id}/edl` (in-place re-save appends
  `edlUpdated` history); the editor binds via `editorStore.virtualFileId` (Save = PUT in place,
  Save-as-new = POST). Trashing a referenced source **warns** (409 `catalog.file.referenced_by_edl`
  + `referencedBy`) and proceeds only with `?confirm=true`; folder deletes check external subtree
  references the same way. Search/browse carry `kind`; EDL files badge as virtual and open into the
  editor.
- **Overwrite-on-overlap (US5)**: gestures stay snap-legal; a single-segment move/paste whose
  INTENT overlapped parks `editorStore.pendingOverlap` and the inline `OverlapChooser` converts it —
  `moveWithCrossfade` (simple pair only) or `moveWithOverwrite` (via `clearRegion`, the punch
  primitive's extracted core) — each one undo step. Multi-segment group gestures keep the
  whole-group snap and never surface the chooser.

Tested per Principle VIII (red first): `edlModelV7`/`curves`/`playbackScheduleV7`/`renderEditV7`/
`renderRange`/`mergeModel`/`edlModelOverwrite` (pure), `crossfadeFlow`/`mergeFlow`/`saveToCatalog`/
`virtualEdl`/`overlapChooser` (flows), `envelopeV7RoundTrip`; back-end domain/application/contract
suites for edit assets, save-rendered-edit, virtual EDL + the trash warn-then-confirm.
*(Remaining manual gates: the Principle-V glitch-free-join check on the ≥8-track load target and
the ≤10 s merge/save budget; the dark/light visual review of crossfade shapes, curved fades, and
the virtual-file badge — quickstart §Performance gate / §Cross-cutting.)*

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
