# Implementation Plan: Advanced Search, Profiles, History & Result Customization

**Branch**: `main` (spec directory `022-advanced-search-profiles-history`) | **Date**: 2026-07-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/022-advanced-search-profiles-history/spec.md`

## Summary

Sprint 14 turns the Sprint 13 quick search into a **capable search**, extending the **same search popup** (no second surface) along four lines: **(1) boolean query** — explicit `AND`/`OR`/`NOT` and quoted phrases on top of the existing implicit-AND terms, flat grammar with fixed precedence `NOT` > `AND` > `OR`, no parentheses; **(2) structured filters** — file name, title, a date range over a **user-selectable date field** (import date `file_media.imported_at` or air date `catalog.files.air_at`), and a duration range over `file_media.duration_ms`; **(3) search profiles** — named, per-user, private saved searches (query + filters + result-view config), unique per user (re-save upserts); **(4) history & result customization** — a per-user rolling history bucketed Today / Last 7 days / Last 30 days (older aged out), plus customizable, sortable result columns whose selection/sort persists per user, with an applied profile's layout **transient** over that standing preference. All four inherit the Sprint 13 matching semantics **unchanged** (diacritic/case folding, substring, name/title weighting, top-25 cap, 3-char minimum, near-real-time freshness, permission scoping) and sit behind the existing `Search` feature flag.

Technical approach — **extend, don't rebuild**. The read side stays where Sprint 13 put it (`Application/Catalog/SearchFiles` + the `IFileSearchReader` port), extended to carry a neutral boolean query, filters, and a sort spec so **Elasticsearch remains a drop-in swap** (user directive; guarded by the existing architecture test). The query string is parsed by a new pure `SearchQuery` type (extends the `SearchQueryText` idea) into **disjunctive normal form** (OR of AND-groups of required/excluded terms and phrases) — a shape both the PostgreSQL adapter and a future ES adapter can honour. The persisted per-user state (profiles, history, standing view preference) is a **new `Search` bounded context** modelled exactly on the delivered **Workspaces** feature (`shell` schema, V3): an owner-scoped aggregate with a `name_key` uniqueness index, a repository port in Domain, a Dapper repository in Infrastructure, CRUD use cases, and endpoints — this persistence lives on PostgreSQL regardless of the search engine, so it sits **outside** the ES swap seam. One migration (`V9`) adds the three `search.*` tables plus btree indexes on the date/duration columns the filters and sorts touch; no new catalog columns are needed (import date, air date, duration, format, status all already exist). Per constitution Principle V a short spike confirms combined boolean-OR + filter + sort latency at the ~10k tier before "done".

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# / .NET 10 minimal API + Dapper/Npgsql under `src/`. Unchanged from features 002–021.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, react-i18next, shadcn/ui, lucide-react (front end); Dapper, Npgsql, Microsoft.FeatureManagement, Testcontainers (back end). **No new application dependency.** No new PostgreSQL extensions (`unaccent`/`pg_trgm` already enabled by V8).

**Storage**: PostgreSQL — one new migration `V9__search_profiles_history.sql`: a new `search` schema with `search.profiles` (owner-scoped, `name_key` unique per owner, versioned `definition` jsonb capped in the app layer), `search.history` (owner-scoped executed-query log, `executed_at`, dedupe + 30-day prune), and `search.result_view_preference` (owner PK, `view` jsonb = columns + sort); plus btree indexes on `catalog.files (air_at)`, `catalog.file_media (imported_at)`, and `catalog.file_media (duration_ms)` to keep range filters and column sorts fast. No new catalog columns; the filters/sorts read columns that features 014/015/018 already provide (data-model §5).

**Testing**: Test-first (Principle VIII). Back end: xUnit + FluentAssertions + NSubstitute for the pure `SearchQuery` boolean parser (precedence, phrases, malformed/dangling operators repaired non-fatally — FR-003), the extended `SearchFiles` use case (filter application, sort spec, scope composition unchanged), and the new `Search` context use cases (profile upsert-on-name, list/apply/rename/delete; history bucketing/dedupe/prune; view-preference get/set). `CatalogApiFactory` (Testcontainers PostgreSQL) contract tests for the extended `GET /api/search` (boolean matrix incl. `A AND B`, `NOT` exclusion, `OR` union, phrases; date-field-selectable range filter; duration range; sort by column asc/desc; missing-value ordering; permission matrix and Sprint 13 semantics preserved) and the new `search/profiles`, `search/history`, `search/preferences` endpoints (per-user isolation, upsert, transient apply, bucket boundaries, clear, flag-off). Front end: Vitest/RTL for the advanced input (operator hinting), filters panel (date field picker, ranges, clear-one/clear-all, active-filter indicator), results table (column toggle, sort, persisted prefs, transient profile layout), profiles (save/apply/rename/delete, upsert), and history (buckets, re-run, clear) against MSW. The **architecture test** continues to guard that Application/Domain never reference the Postgres search adapter (ES seam); a new architecture assertion keeps the `Search` context repositories behind their Domain ports.

**Target Platform**: Evergreen browsers; Linux containers — unchanged.

**Project Type**: Web application monorepo — touches `src/` (Api/Application/Domain/Infrastructure), `apps/web/`, `infrastructure/postgres/migration/`, `tests/`, `docs/api/`.

**Performance Goals**: 95% of advanced queries (operators + filters + sort) return within 1 s at the ~10k-entry tier (SC-006); no perceptible popup freeze. Trigram GIN (V8) serves the term matching; new btree indexes serve the date/duration range filters and column sorts. The boolean-OR expansion and sort are the new latency risk and are spike-verified.

**Constraints**: Flat boolean grammar `NOT`>`AND`>`OR`, no grouping, non-fatal parse (FR-001–FR-004); exactly four filters — name, title, user-selectable date range, duration range — combinable and clearable (FR-005–FR-008); customizable + sortable columns, persisted per user, missing values ordered predictably (FR-010–FR-012); profiles private, name-unique-per-user (upsert), apply transient over standing prefs (FR-013–FR-015); history rolling Today/7d/30d, deduped, cleared, aged out (FR-016/FR-017); Sprint 13 matching semantics frozen (FR-021); behind the `Search` flag, faults contained (FR-018); OpenAPI-first (FR-019); **search read served behind the swappable `IFileSearchReader` port so Elasticsearch can replace PostgreSQL without touching Application/Domain/Api** (user directive, carried from Sprint 13).

**Scale/Scope**: Small tier carried forward — ~100 items/folder, ~10k entries overall, folder depth ≤ 3, ≥10 concurrent users; single-account auth with rights scenarios exercised programmatically. Per-user profile cap and history retention set as app-layer defaults (data-model §2/§3).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Four prioritized stories, each demoable end-to-end alone (US1 boolean+filters is a working increment on the Sprint 13 base; US2 columns/sort, US3 profiles, US4 history each independently testable); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Verified on the standard sample content **extended with Vietnamese entries**; the boolean/phrase and filter matrices run over the Vietnamese samples, and folding stays correct under operators (SC-001/SC-002) | PASS |
| III | Feature Flags & Zero Regression | All new endpoints/UI reuse the existing `Search` flag; a fault in advanced query/filters/profiles/history is contained to the popup and never blocks browse/import/edit or the Sprint 13 quick search (FR-018); existing suites stay green | PASS |
| IV | Non-Destructive Editing | Search read is read-only; profiles/history/preferences are per-user state that mutates no catalog media or metadata and adds no editing surface | PASS (N/A) |
| V | Performance Budgets | SC-006 (≤1 s/95%) acceptance-tested at the ~10k tier; a **spike proves combined boolean-OR + filter + sort latency** on the sample set before "done" | PASS |
| VI | Repository Architecture & API-First | Extended `GET /api/search` and new `search/profiles`, `search/history`, `search/preferences` contracted in `contracts/search-advanced.openapi.yaml`, merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; schema in `infrastructure/postgres/migration/V9__search_profiles_history.sql` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD | PASS |
| VIII | Test-First | Parser, use-case, contract, and component tests written red before implementation, per story | PASS |

**Back-end (constitution-csharp-backend.md)**: The read stays a **query** use case (`SearchFiles`, extended) — a read that bypasses the aggregate with an optimized read model (§VI) via the technology-neutral **port `IFileSearchReader`** (extended to carry a neutral boolean DNF query + filters + sort). Boolean parsing (normalize, tokenize, precedence, phrases, non-fatal repair) is **pure logic** in `SearchQuery`, unit-testable without infrastructure. The new **`Search` bounded context** owns three per-user aggregates/records (`SearchProfile` with a `ProfileName` value object mirroring `WorkspaceName`; `SearchHistoryEntry`; `ResultViewPreference`) with repository ports in Domain and Dapper adapters in Infrastructure — business rules (name uniqueness, dedupe, bucketing, prune, definition validation/size cap) live in Domain/Application, never in the endpoint or SQL. Async-all-the-way with `CancellationToken`. **ES-swap readiness (user directive):** the extended search port is still neutral (DNF + filters + sort, no SQL/ORM leak); the architecture test continues to assert Application/Domain never reference the Postgres search adapter. The `Search` context repositories are ordinary Postgres persistence (not the search engine) and are correctly outside the swap seam — **no violation**; the one deliberate seam remains the search port, recorded below.

**Front-end (constitution-frontend.md + §XV)**: The advanced surface **extends the existing `SearchDialog`** (shared shadcn `Dialog`) — no new overlay: an advanced input with operator hinting, a filters area (shared `Select` for the date-field picker, range inputs, active-filter chips with clear-one/clear-all), a results **table** with a column-customization control (shared `Popover` + checkboxes) and sortable headers, a profiles list (save/apply/rename/delete), and a history view (bucketed). Server state via TanStack Query with debounced keys, `enabled` gated on the 3-char minimum (unchanged); standing column/sort preference persisted via the preferences endpoint; applying a profile is **transient** (local view state, standing preference untouched — FR-014). Keyboard-navigable, accessible (focus trap/return via Dialog, Escape/click-away), en+vi i18n for all new labels; Vietnamese input round-trips through operators and filters. **No violations.**

**Result**: No violations pre-design. The single deliberate seam (the search port, now carrying boolean+filters+sort) is unchanged in spirit from Sprint 13 and re-recorded in Complexity Tracking with the simpler no-abstraction alternative rejected on record.

## Project Structure

### Documentation (this feature)

```text
specs/022-advanced-search-profiles-history/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── search-advanced.openapi.yaml   # extended /api/search + search/profiles|history|preferences
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
infrastructure/postgres/migration/
└── V9__search_profiles_history.sql      # CREATE SCHEMA search; search.profiles (owner_id, name,
                                         #   name_key unique-per-owner, definition jsonb, timestamps);
                                         #   search.history (owner_id, definition jsonb, query_key,
                                         #   executed_at); search.result_view_preference (owner_id PK,
                                         #   view jsonb, updated_at); btree ix on catalog.files(air_at),
                                         #   file_media(imported_at), file_media(duration_ms) (data-model §5)

docs/api/audiomam-api.openapi.yaml       # extend /api/search (bool query, filters, sort, richer result
                                         #   fields); + /api/search/profiles, /profiles/{id},
                                         #   /api/search/history, /api/search/preferences (from contracts/)

src/AudioMam.Application/Catalog/
├── Search/SearchQuery.cs                # NEW pure parser: normalize/tokenize; AND/OR/NOT + quoted
│                                        #   phrases; precedence NOT>AND>OR; non-fatal repair (FR-003);
│                                        #   emits neutral DNF (OR of AND-groups of +term/-term/phrase)
├── Search/SearchFilters.cs              # NEW value type: nameContains, titleContains, dateField enum
│                                        #   (Import|Air) + from/to, durationSec from/to; open-ended /
│                                        #   inverted-range normalization (FR-006/FR-007)
├── Search/SearchSort.cs                 # NEW value type: field enum + direction; null = relevance
├── SearchFiles/SearchFiles.cs           # EXTEND query: accept SearchQuery + SearchFilters + SearchSort;
│                                        #   scope composition unchanged; pass neutral shape to reader
├── CatalogDtos.cs                       # + richer SearchResultDto fields (duration, dates, format,
│                                        #   status, author/editor/source/keywords — permission-gated)
└── CatalogErrors.cs                     # reuse SearchQueryTooShortException; + filter/sort validation

src/AudioMam.Application/Abstractions/
└── IFileSearchReader.cs                 # EXTEND port: SearchAsync(query DNF, filters, sort, scope sets,
                                         #   limit, ct) -> ranked SearchHit list (still SQL-free)

src/AudioMam.Domain/Search/              # NEW bounded context (mirrors Domain/Shell workspaces)
├── SearchProfile.cs                     # aggregate: owner, name, definition; Rename; upsert rule
├── ValueObjects/ProfileName.cs          # 1–60 chars; NameKey = lower(trim(NFC)) (mirrors WorkspaceName)
├── ValueObjects/SearchDefinition.cs     # validated envelope: query text + filters + sort + columns; size cap
├── SearchHistoryEntry.cs                # owner, definition, query_key (dedupe), executed_at
├── ResultViewPreference.cs              # owner, columns[], sort; standing per-user view (FR-012)
└── Ports/ISearchProfileRepository.cs, ISearchHistoryRepository.cs, IResultViewPreferenceRepository.cs

src/AudioMam.Application/Search/         # NEW use cases (mirror Application/Shell)
├── SaveProfile/SaveProfile.cs           # upsert by (owner, name_key) — FR-013
├── ListProfiles / GetProfile / RenameProfile / DeleteProfile
├── RecordSearch/RecordSearch.cs         # append history + dedupe consecutive + prune >30d (FR-017)
├── GetHistory/GetHistory.cs             # bucket Today / 7d / 30d at query time (FR-016)
├── ClearHistory/ClearHistory.cs
├── GetViewPreference / SetViewPreference
├── SearchDtos.cs, SearchErrors.cs       # ProfileNameRequired, ProfileNotFound, ProfileLimitReached

src/AudioMam.Infrastructure/Persistence/
├── PostgresFileSearchReader.cs          # EXTEND: translate DNF → (OR of AND-clauses) SQL; apply name/
│                                        #   title/date(field)/duration filters; ORDER BY sort field or
│                                        #   the relevance bucket; missing-value NULLS LAST
├── SearchProfileRepository.cs, SearchHistoryRepository.cs, ResultViewPreferenceRepository.cs
│                                        # NEW Dapper adapters (mirror WorkspaceRepository)
└── DependencyInjection.cs               # register new use cases + Search-context repositories

src/AudioMam.Api/Endpoints/
├── CatalogEndpoints.cs                  # EXTEND GET /api/search (query/filter/sort/columns params)
└── SearchEndpoints.cs                   # NEW: /api/search/profiles(+{id}), /history, /preferences —
                                         #   all WithSearchFlag; actor from the request identity

apps/web/src/features/catalog/search/
├── SearchDialog.tsx                     # EXTEND: host filters panel, profiles & history views
├── SearchInput.tsx                      # EXTEND: operator hinting (client-side, server authoritative)
├── SearchResultList.tsx                 # EXTEND → sortable table; permission-gated cells
├── SearchFiltersPanel.tsx               # NEW: name/title, date-field picker + range, duration range,
│                                        #   active-filter chips, clear-one/clear-all
├── ResultColumnsMenu.tsx                # NEW: choose visible columns (shared Popover); persists pref
├── SearchProfilesMenu.tsx               # NEW: save / apply / rename / delete; upsert on same name
├── SearchHistoryView.tsx                # NEW: Today / Last 7 days / Last 30 days buckets; re-run; clear
└── searchSchemas.ts                     # EXTEND: Zod for advanced request/response, profile, history,
                                         #   preference shapes

apps/web/src/features/catalog/api.ts     # + advanced search params; profiles/history/preferences hooks
apps/web/src/lib/apiClient.ts            # + advanced search + profile/history/preference client fns/types
apps/web/src/lib/errors.ts               # + profile_name_required / profile_not_found / profile_limit
apps/web/src/i18n/locales/{en,vi}.json   # operators help, filter labels, column names, profile/history UI
apps/web/src/mocks/handlers.ts           # MSW: advanced /api/search + search/profiles|history|preferences

tests/AudioMam.Tests/
├── Application/Catalog/SearchQueryTests.cs        # precedence, phrases, malformed/dangling repair (FR-003)
├── Application/Catalog/SearchFiltersTests.cs      # open-ended/inverted range normalization
├── Application/Catalog/SearchFilesTests.cs        # EXTEND: filter+sort application, scope unchanged
├── Application/Search/SaveProfileTests.cs         # upsert-on-name, limit, definition validation
├── Application/Search/SearchHistoryTests.cs       # bucketing boundaries, dedupe, 30d prune
├── Application/Search/ViewPreferenceTests.cs      # get/set, default fallback
├── Catalog/SearchBooleanMatchingTests.cs          # A AND B, NOT, OR, phrases on VN samples (hard)
├── Catalog/SearchFilterEndpointTests.cs           # date-field range, duration range, combined w/ query
├── Catalog/SearchSortEndpointTests.cs             # sort by column asc/desc, missing-value ordering
├── Catalog/SearchProfileEndpointTests.cs          # CRUD, per-user isolation, upsert, flag off
├── Catalog/SearchHistoryEndpointTests.cs          # buckets, re-run restore, clear, per-user isolation
├── Catalog/SearchPreferenceEndpointTests.cs       # persist columns/sort
├── Catalog/SearchPermissionMatrixTests.cs         # EXTEND: filters/columns never leak withheld detail
└── Architecture/SearchPortIsolationTests.cs       # EXTEND: + Search-context repos behind Domain ports

apps/web/tests/catalog/search/
├── searchFilters.test.tsx               # date-field picker, ranges, clear-one/all, active indicator
├── searchColumns.test.tsx               # toggle columns, sort asc/desc, prefs persist, transient profile
├── searchProfiles.test.tsx              # save/apply/rename/delete, upsert on same name, per-user
├── searchHistory.test.tsx               # buckets render, re-run, clear
├── searchInput.test.tsx                 # EXTEND: operator hinting; 3-char gate unchanged
└── searchResults.test.tsx               # EXTEND: table render, sortable headers, activate → navigate
```

**Structure Decision**: Two clean seams. **(1) Read side** stays under `Catalog` and behind the existing `IFileSearchReader` port; the only change is that the port now carries a **neutral boolean DNF query + filters + sort** instead of a bare term list, keeping the Elasticsearch swap a single-adapter change (research §1/§7). Boolean parsing is isolated in the pure `SearchQuery` type so precedence and non-fatal repair are unit-tested without a database (research §1). **(2) Per-user state** is a **new `Search` bounded context** modelled on the shipped Workspaces feature (research §4) — an owner-scoped aggregate with `name_key` uniqueness for the upsert rule (FR-013), plus a history log and a standing view preference. This persistence is ordinary PostgreSQL and deliberately **outside** the search-engine swap seam, because profiles/history/preferences do not move when the search engine does. One migration (`V9`) adds the `search.*` tables and the btree indexes the date/duration filters and sorts need; no catalog columns are added because import date, air date, duration, format and status already exist (research §5, data-model §5).

## Complexity Tracking

> One deliberate seam, unchanged from Sprint 13 and mandated by the user's "must support changing to Elasticsearch in the future" directive. Re-recorded because this sprint widens the port's contract.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Technology-neutral `IFileSearchReader` port now carrying a boolean DNF query + filters + sort (instead of the use case building SQL) | User directive: Elasticsearch must be able to replace PostgreSQL later without touching Application/Domain/Api. The neutral query/filter/sort shape is what a future ES adapter maps to its own query DSL; the port is the single swap point, guarded by the existing architecture test. | Inlining the boolean/filter/sort SQL in the use case (or widening the port with Postgres-specific SQL fragments) would satisfy Sprint 14 but force an Application rewrite at the ES swap — the exact rework the directive exists to prevent. Widening an already-existing port by three neutral parameters is minimal cost and preserves the seam. |
