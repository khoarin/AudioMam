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

## Deferred (by design)

Audio handling and the file model beyond a by-name listing (Sprint 4 import; Sprint 12 display
modes), the full multi-file trash/restore UI (Sprint 7), availability/uptime targets and load
testing (Hardening H1), full metrics/distributed tracing, and the formal CI host choice.
