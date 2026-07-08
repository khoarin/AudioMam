---
description: "Task list for Sprint 14 — Advanced Search, Profiles, History & Result Customization"
---

# Tasks: Advanced Search, Profiles, History & Result Customization (Sprint 14)

**Input**: Design documents from `specs/022-advanced-search-profiles-history/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/search-advanced.openapi.yaml](contracts/search-advanced.openapi.yaml)

**Tests**: REQUIRED. Constitution Principle VIII (Test-First, NON-NEGOTIABLE) and spec FR-020 mandate ≥1 automated + ≥1 manual test per story, written red before implementation. Every story phase leads with failing tests.

**Organization**: Grouped by user story (US1–US4, spec priority order) so each is independently implementable, testable, and demoable. Builds strictly on the delivered Sprint 13 search stack (spec 021) and the Workspaces persistence pattern (spec 013); Sprint 13 matching semantics are frozen (FR-021).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1–US4; Setup/Foundational/Polish carry no story label

## Path Conventions

Web-app monorepo (per plan.md): back end under `src/` (Api/Application/Domain/Infrastructure), tests under `tests/AudioMam.Tests/`, front end under `apps/web/`, migrations under `infrastructure/postgres/migration/`, API contract under `docs/api/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Scaffolding shared by all stories. The project is mature (features 001–021 delivered); setup is thin.

- [X] T001 [P] Create the new `Search` bounded-context folders and ensure they compile in the existing projects: `src/AudioMam.Domain/Search/` (+ `ValueObjects/`, `Ports/`) and `src/AudioMam.Application/Search/`
- [X] T002 [P] Merge the Sprint 14 contract (paths + schemas) from [contracts/search-advanced.openapi.yaml](contracts/search-advanced.openapi.yaml) into `docs/api/audiomam-api.openapi.yaml` (API-first, Principle VI) — the extended `/search` operation plus `/search/profiles`, `/search/history`, `/search/preferences`
- [X] T003 [P] Add en+vi i18n key stubs for the advanced-search surface (operators help, filter labels, column names, profiles, history, new error codes) in `apps/web/src/i18n/locales/en.json` and `apps/web/src/i18n/locales/vi.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema, the widened search port/contract shapes, the endpoint group skeleton, and the architecture guard — all shared across ≥2 stories.

**⚠️ CRITICAL**: No user-story work begins until this phase is complete.

- [X] T004 Author migration `infrastructure/postgres/migration/V9__search_profiles_history.sql`: `CREATE SCHEMA search`; `search.profiles` (owner_id, name, name_key, definition jsonb, timestamps; UNIQUE(owner_id, name_key); INDEX(owner_id)); `search.history` (owner_id, definition jsonb, query_key, executed_at; INDEX(owner_id, executed_at DESC), INDEX(owner_id, query_key)); `search.result_view_preference` (owner_id PK, view jsonb, updated_at); btree indexes on `catalog.files (air_at)`, `catalog.file_media (imported_at)`, `catalog.file_media (duration_ms)` — per [data-model.md](data-model.md) §2–§5
- [X] T005 Extend the search port in `src/AudioMam.Application/Abstractions/IFileSearchReader.cs`: `SearchAsync(SearchQuery query, SearchFilters filters, SearchSort sort, IReadOnlySet<Guid> browsable, IReadOnlySet<Guid> readable, int limit, ct)`; extend `SearchHit` with permission-gated column fields (ImportedAt?, AirAt?, DurationMs?, Format?, StatusCode, Author?, Editor?, Source?, Keywords?) — data-model §1 (contract only; keep neutral, no SQL)
- [X] T006 [P] Add the `SearchDefinition` value object (validated versioned envelope: query + filters + sort + columns; app-layer size cap ~8 KB) in `src/AudioMam.Domain/Search/ValueObjects/SearchDefinition.cs` — shared by US3 (profiles) and US4 (history)
- [X] T007 [P] Extend `SearchResultDto`/`SearchResponseDto` with the richer permission-gated fields in `src/AudioMam.Application/Catalog/CatalogDtos.cs` to match the extended `SearchHit`
- [X] T008 Create the endpoint group skeleton `src/AudioMam.Api/Endpoints/SearchEndpoints.cs` (route group `/api/search/*`, all `WithSearchFlag`, actor resolved from the request identity), map it in the app, and add a `Search`-context registration block in `src/AudioMam.Infrastructure/DependencyInjection.cs` (empty, filled per story)
- [X] T009 [P] Extend `tests/AudioMam.Tests/Architecture/SearchPortIsolationTests.cs`: Application/Domain reference no PostgreSQL search adapter (widened port stays neutral), and `Search`-context repositories are reached only through their Domain ports (research §7)

**Checkpoint**: Schema, port, DTOs, endpoint group, and the seam guard exist — stories can begin.

---

## Phase 3: User Story 1 — Boolean operators + structured filters (Priority: P1) 🎯 MVP

**Goal**: Precise querying — `AND`/`OR`/`NOT` + quoted phrases (flat, `NOT`>`AND`>`OR`, non-fatal) combined with name/title/date-range(import|air)/duration-range filters; results are exactly the intersection, ranked and permission-scoped per Sprint 13.

**Independent Test**: `bão AND lũ` / `OR` / `NOT 2020` / `"phrase"` return boolean-correct sets on the Vietnamese samples; adding a date-range (air or import) and a duration-range narrows to the intersection; frozen Sprint 13 semantics (folding, weighting, cap, 3-char gate, permissions) intact. Covers the sprint's **"A AND B" + date filter** test.

### Tests for User Story 1 (write first, must FAIL) ⚠️

- [X] T010 [P] [US1] Unit tests `tests/AudioMam.Tests/Application/Catalog/SearchQueryTests.cs`: precedence `NOT>AND>OR`, implicit-AND bare terms, quoted phrases, and non-fatal repair of dangling/doubled/leading operators (FR-001–FR-004)
- [X] T011 [P] [US1] Unit tests `tests/AudioMam.Tests/Application/Catalog/SearchFiltersTests.cs`: open-ended bounds, inverted/empty range handling, media-less/air-less exclusion (FR-006/FR-007)
- [X] T012 [P] [US1] Contract tests `tests/AudioMam.Tests/Catalog/SearchBooleanMatchingTests.cs` (Testcontainers PG): `A AND B`, `OR` union, `NOT` exclusion, phrase match on Vietnamese samples; folding preserved under operators (SC-001/SC-002)
- [X] T013 [P] [US1] Contract tests `tests/AudioMam.Tests/Catalog/SearchFilterEndpointTests.cs`: date-field range (import & air), duration range, filters combined with a boolean query, filters-only query, 3-char gate unchanged
- [X] T014 [P] [US1] Front-end tests `apps/web/tests/catalog/search/searchFilters.test.tsx` and operator-hinting cases in `apps/web/tests/catalog/search/searchInput.test.tsx` (date-field picker, ranges, active-filter indicator, clear-one/clear-all) against MSW

### Implementation for User Story 1

- [X] T015 [P] [US1] Implement the pure `SearchQuery` parser → DNF (OR of AND-groups of required/excluded terms + phrases) in `src/AudioMam.Application/Catalog/Search/SearchQuery.cs` (research §1)
- [X] T016 [P] [US1] Implement the `SearchFilters` value type (name/title contains; date field enum + from/to; duration from/to in **milliseconds** — domain unit; range normalization) in `src/AudioMam.Application/Catalog/Search/SearchFilters.cs`. **Unit boundary:** UI accepts mm:ss → API carries whole **seconds** (`durationFromSec`/`durationToSec`) → endpoint converts to **ms** for the domain/reader
- [X] T017 [US1] Extend `SearchFilesHandler` to accept `SearchQuery` + `SearchFilters` (scope composition via `IFolderAccessEvaluator` unchanged) in `src/AudioMam.Application/Catalog/SearchFiles/SearchFiles.cs` (depends T015, T016)
- [X] T018 [US1] Extend `PostgresFileSearchReader`: translate DNF → `WHERE (group) OR (group)` with folded `LIKE`/`NOT LIKE`, apply name/title/date(field)/duration filters, preserve the Sprint 13 relevance ordering in `src/AudioMam.Infrastructure/Persistence/PostgresFileSearchReader.cs` (depends T005)
- [X] T019 [US1] Extend `GET /api/search` with the boolean `q` + filter query params in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs` (make `q` optional when filters present; validate `dateField` accompanies a date bound)
- [X] T020 [P] [US1] Front-end: add operator hinting to `apps/web/src/features/catalog/search/SearchInput.tsx` and create `apps/web/src/features/catalog/search/SearchFiltersPanel.tsx` (date-field `Select`, range inputs, active-filter chips, clear-one/clear-all)
- [X] T021 [US1] Wire advanced search through `apps/web/src/features/catalog/api.ts`, `apps/web/src/lib/apiClient.ts`, `apps/web/src/features/catalog/search/searchSchemas.ts`, `apps/web/src/lib/errors.ts`, `apps/web/src/mocks/handlers.ts`, and the i18n files; host `SearchFiltersPanel` in `apps/web/src/features/catalog/search/SearchDialog.tsx`

**Checkpoint**: US1 fully functional — boolean + filter search works end-to-end (MVP).

---

## Phase 4: User Story 2 — Customize & sort result columns (Priority: P2)

**Goal**: Choose which columns show and sort by any of them asc/desc (server-authoritative, pre-cap); selection + sort persist per user; missing values ordered NULLS LAST.

**Independent Test**: Toggle columns and confirm the table shows exactly those; sort by date/duration and confirm order matches values with missing-value rows last; reopen/re-search and confirm the choice persisted. Covers the **sort columns** test.

### Tests for User Story 2 (write first, must FAIL) ⚠️

- [X] T022 [P] [US2] Contract tests `tests/AudioMam.Tests/Catalog/SearchSortEndpointTests.cs`: sort by each column asc/desc, explicit sort overrides relevance, missing values NULLS LAST (FR-011)
- [X] T023 [P] [US2] Unit tests `tests/AudioMam.Tests/Application/Search/ViewPreferenceTests.cs`: get/set, default fallback to the Sprint 13 fixed view (FR-012)
- [X] T024 [P] [US2] Contract tests `tests/AudioMam.Tests/Catalog/SearchPreferenceEndpointTests.cs`: persist columns/sort, per-user isolation, flag off
- [X] T025 [P] [US2] Front-end tests `apps/web/tests/catalog/search/searchColumns.test.tsx` and table cases in `apps/web/tests/catalog/search/searchResults.test.tsx` (toggle columns, sortable headers, prefs persist)

### Implementation for User Story 2

- [X] T026 [P] [US2] Implement the `SearchSort` value type (field enum incl. Relevance + direction) in `src/AudioMam.Application/Catalog/Search/SearchSort.cs`
- [X] T027 [US2] Extend `PostgresFileSearchReader` to apply `ORDER BY` the sort field (NULLS LAST) or the relevance bucket, and to populate the richer permission-gated result fields in `src/AudioMam.Infrastructure/Persistence/PostgresFileSearchReader.cs` (depends T018)
- [X] T028 [US2] Thread `SearchSort` through `SearchFilesHandler` + map the richer fields into `SearchResultDto`, and add `sortField`/`sortDirection` params to `GET /api/search` in `src/AudioMam.Application/Catalog/SearchFiles/SearchFiles.cs` and `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`
- [X] T029 [P] [US2] Add the `ResultViewPreference` record + `IResultViewPreferenceRepository` port in `src/AudioMam.Domain/Search/ResultViewPreference.cs` and `src/AudioMam.Domain/Search/Ports/IResultViewPreferenceRepository.cs`
- [X] T030 [P] [US2] Implement `ResultViewPreferenceRepository` (Dapper upsert on owner_id) in `src/AudioMam.Infrastructure/Persistence/ResultViewPreferenceRepository.cs`
- [X] T031 [US2] Implement `GetViewPreference` / `SetViewPreference` use cases + DTOs in `src/AudioMam.Application/Search/` (depends T029)
- [X] T032 [US2] Add `GET`/`PUT /api/search/preferences` routes in `src/AudioMam.Api/Endpoints/SearchEndpoints.cs` and register the preference repo/use cases in `src/AudioMam.Infrastructure/DependencyInjection.cs`
- [X] T033 [US2] Front-end: convert `apps/web/src/features/catalog/search/SearchResultList.tsx` to a sortable table, create `apps/web/src/features/catalog/search/ResultColumnsMenu.tsx`, load/persist prefs via new hooks in `api.ts`/`apiClient.ts`/`searchSchemas.ts`, MSW + i18n. Duration column/inputs render and parse **mm:ss**, converting to whole seconds for the API (see T016 unit boundary). Include loading/error/empty states for the results table and preference fetch, contained within the popup (FR-018)

**Checkpoint**: US1 + US2 work independently — advanced search with customizable, sortable, persisted columns.

---

## Phase 5: User Story 3 — Save & reuse search profiles (Priority: P3)

**Goal**: Save a fully configured search (query + filters + columns/sort) as a named, private, per-user profile (unique name → upsert); list/apply/rename/delete; applying restores config and runs against the live catalog; applying is transient over the standing view preference.

**Independent Test**: Save a configured search; restore it exactly in one action; re-save same name upserts (no duplicate); apply-then-plain-search reverts to standing prefs; a second user sees none of it. Covers **save profile → reuse**.

### Tests for User Story 3 (write first, must FAIL) ⚠️

- [X] T034 [P] [US3] Unit tests `tests/AudioMam.Tests/Application/Search/SaveProfileTests.cs`: upsert on `(owner, name_key)`, per-user profile limit (`ProfileLimitReached`), `SearchDefinition` validation (FR-013)
- [X] T035 [P] [US3] Contract tests `tests/AudioMam.Tests/Catalog/SearchProfileEndpointTests.cs`: create/list/get/rename/delete, per-user isolation, upsert-on-name, flag off (FR-014/FR-015)
- [X] T036 [P] [US3] Front-end tests `apps/web/tests/catalog/search/searchProfiles.test.tsx`: save/apply/rename/delete, upsert on same name, transient apply reverts to standing prefs (FR-014)

### Implementation for User Story 3

- [X] T037 [P] [US3] Implement the `ProfileName` value object (1–60 chars; `NameKey` = lower(trim(NFC))) in `src/AudioMam.Domain/Search/ValueObjects/ProfileName.cs` (mirror `WorkspaceName`)
- [X] T038 [P] [US3] Implement the `SearchProfile` aggregate (owner, name, definition; `Rename`) + `ISearchProfileRepository` port in `src/AudioMam.Domain/Search/SearchProfile.cs` and `src/AudioMam.Domain/Search/Ports/ISearchProfileRepository.cs`
- [X] T039 [US3] Implement `SearchProfileRepository` (Dapper; upsert by owner+name_key, list/get/rename/delete) in `src/AudioMam.Infrastructure/Persistence/SearchProfileRepository.cs` (mirror `WorkspaceRepository`; depends T038)
- [X] T040 [US3] Implement `SaveProfile`/`ListProfiles`/`GetProfile`/`RenameProfile`/`DeleteProfile` use cases + `SearchDtos`/`SearchErrors` (ProfileNameRequired, ProfileNotFound, ProfileLimitReached) in `src/AudioMam.Application/Search/` (depends T039, T006)
- [X] T041 [US3] Add profile routes (`GET`/`POST /api/search/profiles`, `GET`/`PUT`/`DELETE /api/search/profiles/{id}`) in `src/AudioMam.Api/Endpoints/SearchEndpoints.cs` and register in `src/AudioMam.Infrastructure/DependencyInjection.cs`
- [X] T042 [US3] Front-end: create `apps/web/src/features/catalog/search/SearchProfilesMenu.tsx` (save/apply/rename/delete; upsert), implement **transient** profile application over standing prefs in `apps/web/src/features/catalog/search/SearchDialog.tsx` (FR-014), plus hooks/schemas/MSW/i18n. SearchProfilesMenu MUST render loading/error/empty states (no profiles yet; save/list/delete failures) contained within the popup (FR-018)

**Checkpoint**: US1–US3 independently functional — advanced search with saved profiles.

---

## Phase 6: User Story 4 — Time-bucketed search history (Priority: P4)

**Goal**: Per-user rolling history (Today / Last 7 days / Last 30 days), recorded on committed searches, deduped consecutively, aged out past 30 days; re-run a history entry; clear history.

**Independent Test**: Run searches across time points → correct buckets, most-recent first; identical consecutive search not duplicated; re-run restores query+filters; clear empties; per-user. Covers **history buckets**.

### Tests for User Story 4 (write first, must FAIL) ⚠️

- [X] T043 [P] [US4] Unit tests `tests/AudioMam.Tests/Application/Search/SearchHistoryTests.cs`: bucket boundaries with an injected clock, dedupe-consecutive, 30-day prune (FR-016/FR-017)
- [X] T044 [P] [US4] Contract tests `tests/AudioMam.Tests/Catalog/SearchHistoryEndpointTests.cs`: bucketed listing, record + coalesce, re-run restore, clear, per-user isolation, flag off
- [X] T045 [P] [US4] Front-end tests `apps/web/tests/catalog/search/searchHistory.test.tsx`: buckets render, re-run, clear

### Implementation for User Story 4

- [X] T046 [P] [US4] Implement the `SearchHistoryEntry` record + `ISearchHistoryRepository` port in `src/AudioMam.Domain/Search/SearchHistoryEntry.cs` and `src/AudioMam.Domain/Search/Ports/ISearchHistoryRepository.cs`
- [X] T047 [US4] Implement `SearchHistoryRepository` (Dapper; dedupe-consecutive by query_key, prune > 30 days on write) in `src/AudioMam.Infrastructure/Persistence/SearchHistoryRepository.cs` (depends T046)
- [X] T048 [US4] Implement `RecordSearch` / `GetHistory` (bucketing via injected clock) / `ClearHistory` use cases in `src/AudioMam.Application/Search/` (depends T047, T006). A history re-run restores **query + filters only**; stored columns/sort in the definition are ignored on re-run (the user's standing view preference applies) — per spec US4 scenario 2
- [X] T049 [US4] Add history routes (`GET`/`POST`/`DELETE /api/search/history`) in `src/AudioMam.Api/Endpoints/SearchEndpoints.cs` and register in `src/AudioMam.Infrastructure/DependencyInjection.cs`
- [X] T050 [US4] Front-end: create `apps/web/src/features/catalog/search/SearchHistoryView.tsx` (buckets, re-run, clear), wire record-on-commit (Enter/activate/apply, not per keystroke) in `apps/web/src/features/catalog/search/SearchDialog.tsx`, plus hooks/schemas/MSW/i18n. SearchHistoryView MUST render loading/error/empty states (no history yet; fetch/clear failures) contained within the popup (FR-018)

**Checkpoint**: All four stories independently functional — R2 "browse + search complete".

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T051 [P] Extend `tests/AudioMam.Tests/Catalog/SearchPermissionMatrixTests.cs`: no filter, column, profile re-run, or history re-run leaks a file or withheld detail (SC-007); access re-checked on activation
- [ ] T052 Performance spike (research §9, Principle V) at ~10k Vietnamese-inclusive rows: two-group `OR`, query + date-range + duration-range, and sort-by-column each 95% < 1 s (SC-006); document any OR-group cap
- [X] T053 [P] Update `docs/architecture/overview.md` search section — advanced boolean query, filters, columns/sort, profiles, history, and the new `search` schema (Principle VII)
- [X] T054 Verify `docs/api/audiomam-api.openapi.yaml` fully matches the shipped endpoints/shapes and validate the spec document lints clean (Principle VI)
- [X] T055 Run the full regression suite (features 015–021 back-end + shell/catalog front-end) green and confirm flag-off parity with the Sprint 13 behaviour (FR-018, Principle III)
- [ ] T056 Execute [quickstart.md](quickstart.md) end-to-end for all four stories and the named sprint tests; produce the manual UI test checklist (DoD)

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (P1)**: no dependencies.
- **Foundational (P2)**: after Setup — **blocks all stories** (schema, port, DTOs, endpoint skeleton, seam guard).
- **US1 (P3)** → **US2 (P4)** → **US3 (P5)** → **US4 (P6)**: priority order; each starts after Foundational. US2/US3/US4 are independently testable but share a few files with earlier stories (see below), so run sequentially by default or coordinate on those files if parallelised.
- **Polish (P7)**: after all targeted stories.

### Cross-story shared-file notes (avoid conflicts)

- `PostgresFileSearchReader.cs`: T018 (US1) then T027 (US2) — sequential.
- `SearchEndpoints.cs` + `DependencyInjection.cs`: T008 (found.) → T032 (US2) → T041 (US3) → T049 (US4) — sequential.
- `SearchDialog.tsx`: T021 (US1) → T042 (US3, transient apply) → T050 (US4, record-on-commit) — sequential.
- `CatalogEndpoints.cs`/`SearchFiles.cs`: T017/T019 (US1) → T028 (US2) — sequential.
- `SearchDefinition` (T006, foundational) is required by US3 (T040) and US4 (T048).

### Within each story

Tests (write first, must fail) → domain/value types → repository/reader → use cases → endpoints → front end. Models before services before endpoints.

### Parallel opportunities

- Setup: T001, T002, T003 in parallel.
- Foundational: T006, T007, T009 in parallel (after T004/T005 land the schema+port they don't touch).
- Each story's test tasks (T010–T014, T022–T025, T034–T036, T043–T045) run in parallel.
- Pure value types marked [P] (T015/T016, T026, T037/T038, T046) run in parallel with their sibling test tasks already red.

---

## Parallel Example: User Story 1

```bash
# Write US1 tests together (all must fail first):
Task: "SearchQueryTests.cs — precedence/phrases/repair"
Task: "SearchFiltersTests.cs — range normalization"
Task: "SearchBooleanMatchingTests.cs — A AND B / OR / NOT / phrase on VN samples"
Task: "SearchFilterEndpointTests.cs — date/duration filters + combined"
Task: "searchFilters.test.tsx + searchInput operator hints"

# Then the independent pure types in parallel:
Task: "SearchQuery parser → DNF in Application/Catalog/Search/SearchQuery.cs"
Task: "SearchFilters value type in Application/Catalog/Search/SearchFilters.cs"
```

---

## Implementation Strategy

### MVP first (US1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (blocks everything) → 3. Phase 3 US1 → **STOP & validate** boolean + filter search against the Vietnamese samples (the "A AND B" + date-filter test) → demo. That alone is a shippable increment of "capable search".

### Incremental delivery

Foundation → US1 (boolean+filters, MVP) → US2 (columns/sort) → US3 (profiles) → US4 (history). Each adds value without regressing the Sprint 13 quick search or prior stories; ship/demo at each checkpoint.

### Notes

- [P] = different files, no incomplete dependency. [Story] = traceability to spec user stories.
- Verify every test fails for the right reason before implementing (Principle VIII).
- Sprint 13 matching semantics are frozen (FR-021) — do not alter folding/substring/weighting/cap/min-length/freshness.
- The `IFileSearchReader` port stays SQL-free; the `SearchPortIsolationTests` guard must stay green (ES swap seam).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
