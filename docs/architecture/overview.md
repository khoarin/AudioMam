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

## Deferred (by design)

Audio media inside file entries (Sprint 9 import/decode; catalog records exist since Sprint 8),
file display modes (Sprint 9), file metadata updates (Sprint 10 rename/move; Sprint 11 AM form),
the multi-file trash/restore workflow (Sprint 10 — soft-deleted rows are retained but no restore
endpoint exists yet), the status state machine (Sprint 11), group deletion and administrator
roles (multi-user/SSO work), availability/uptime targets and load testing (Hardening H1), full
metrics/distributed tracing, and the formal CI host choice.
