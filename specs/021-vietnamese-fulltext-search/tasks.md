# Tasks: Full-text Search (Vietnamese)

> **Implementation status (2026-07-08): 32/32 tasks DONE — DoD met.** `V8` migration applied to dev
> PostgreSQL (Flyway → v8); feature verified LIVE end-to-end (Vietnamese diacritic-insensitive search
> returns `Thu Âm Buổi Sáng` from `thu am buoi sang`/`THU AM`; `<3`-char 400). **Full test run green:**
> the 40 search tests pass under Testcontainers (unit + reader integration + contract + Vietnamese
> matrix + permission matrix + freshness); **backend regression 494/494**, **frontend regression
> 363/363 (87 files)** — zero regressions. Backend `dotnet build` 0/0; web `tsc` 0. OpenAPI + docs
> synced. Ready for review/merge.

**Input**: Design documents from `/specs/021-vietnamese-fulltext-search/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/search.openapi.yaml, quickstart.md

**Tests**: INCLUDED — constitution Principle VIII (test-first, NON-NEGOTIABLE): every test task is written and seen RED before its implementation task starts.

**Organization**: Grouped by user story (spec priorities P1–P3). The three stories are refinements of one flow, so the shared substrate — the `V8` search projection (which makes both substring **and** diacritic-folded matching possible), the neutral `IFileSearchReader` port (the Elasticsearch swap seam), and the `SearchQueryText` gate — lives in the foundation. US1 delivers the end-to-end keyword search (reader + use case + endpoint + folder-panel box → modal popup). US2 proves Vietnamese diacritic-insensitive matching (spike + matrix). US3 adds permission scoping detail and freshness.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 keyword search · US2 Vietnamese matching · US3 permissions & freshness

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Search projection schema and feature-flag plumbing every story needs

- [X] T001 Create migration `infrastructure/postgres/migration/V8__file_search.sql` — `CREATE EXTENSION unaccent` + `pg_trgm`; IMMUTABLE `catalog.f_unaccent(text)` wrapper (`lower(unaccent('unaccent', $1))`); STORED generated columns on `catalog.files` (`search_name/search_title/search_description/search_author/search_editor/search_source`) + `search_keyword` on `catalog.file_keywords`; GIN `gin_trgm_ops` index per column (data-model §2 verbatim)
- [X] T002 Register V8 in the test factory's migration list in `tests/AudioMam.Tests/Catalog/CatalogApiFactory.cs` (+ `FeatureManagement:Search=true` in the test config)
- [X] T003 [P] Add `FeatureManagement:Search` flag in `src/AudioMam.Api/appsettings.json` (auto-exposed by `/api/features`); the `WithSearchFlag` gating helper lands with the endpoint (T017)
- [X] T004 [P] Surface the `Search` flag in the web client — add `Search: true` to the default MSW features mock in `apps/web/src/mocks/handlers.ts` (generic `useFeatureFlag` needs no change)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The query-text value, the technology-neutral search ports (ES swap seam), the no-op indexer, and the architecture guard that all stories share

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 [P] Application unit tests (RED first) in `tests/AudioMam.Tests/Application/Catalog/SearchQueryTextTests.cs` — trim + NFC-normalize; split on whitespace into terms; **< 3 chars ⇒ empty query (no terms)**; whitespace-only / punctuation-only-no-letters ⇒ empty (FR-003/FR-013, data-model §1)
- [X] T006 `SearchQueryText` value type in `src/AudioMam.Application/Catalog/Search/SearchQueryText.cs` (trim/NFC/split/min-length rule in one place; carries raw terms — folding happens in SQL)
- [X] T007 [P] Neutral ports in `src/AudioMam.Application/Abstractions/` — `IFileSearchReader.cs` (`SearchAsync(IReadOnlyList<string> terms, IReadOnlySet<Guid> browsableFolderIds, IReadOnlySet<Guid> readableFolderIds, int limit, CancellationToken)` → `IReadOnlyList<SearchHit>`; `SearchHit` record per data-model §1 — `FileId/FolderId/FolderPath/Name/Title?/DetailPermitted/Rank`) and `IFileSearchIndexer.cs` (optional projection seam) — the Elasticsearch swap point (research §6)
- [X] T008 `NoOpFileSearchIndexer.cs` in `src/AudioMam.Infrastructure/Persistence/` (generated columns need no push indexing) + register it in `src/AudioMam.Infrastructure/DependencyInjection.cs`
- [X] T009 [P] Architecture test (RED first) in `tests/AudioMam.Tests/Architecture/SearchPortIsolationTests.cs` — `AudioMam.Application` and `AudioMam.Domain` carry **no** reference to `PostgresFileSearchReader` / any Postgres search adapter (constitution §XIII, research §6)

**Checkpoint**: Foundation ready — user story phases can begin

---

## Phase 3: User Story 1 — Find files by a keyword across the catalog (Priority: P1) 🎯 MVP

**Goal**: A search box in the folder panel (mockup-styled) opens a centered modal popup; typing a keyword (≥3 chars) lists the matching files across the catalog the user may see, ranked with name/title weighted highest, capped at 25 with a "more" hint; activating a result closes the popup and navigates to the file.

**Independent Test**: Seed files across several folders; open the popup, type a keyword present in some titles → exactly those list, name/title-weighted first, within budget; no-match → clear empty state; below 3 chars → nothing runs; activate a result → popup closes, folder selected, file revealed; flag off → no box, no dock panel (quickstart §US1).

### Tests for User Story 1 (RED first) ⚠️

- [X] T010 [P] [US1] Integration tests in `tests/AudioMam.Tests/Infrastructure/Catalog/PostgresFileSearchReaderTests.cs` — **substring** match anywhere within a word (`am` inside `programme`); multi-term implicit AND; **field weighting** (name/title rank above description/author/editor/source/keywords); keyword child-table match via EXISTS; one row per file (no duplication); `LIMIT 26` → `HasMore` when > 25; excludes `is_deleted`; folder-scope filter honours the browsable set (data-model §3, research §7)
- [X] T011 [P] [US1] Application tests in `tests/AudioMam.Tests/Application/Catalog/SearchFilesTests.cs` — 3-char gate returns empty without hitting the reader; composes browsable+readable folder sets from a faked `IFolderAccessEvaluator`; passes limit 25; maps `SearchHit`→`SearchResultDto`; returns top-25 + `HasMore` (reader faked)
- [X] T012 [P] [US1] Contract tests in `tests/AudioMam.Tests/Catalog/SearchEndpointTests.cs` — `GET /api/search?q=` : 200 `SearchResponse` (results + hasMore), ranking order (name/title first), `400 search_query_too_short` for q<3, 401 unauthenticated, **flag-off 404** (contracts/search.openapi.yaml)
- [X] T013 [P] [US1] FE tests (RED) in `apps/web/tests/catalog/search/searchTrigger.test.tsx`, `searchInput.test.tsx`, `searchResults.test.tsx` — box renders in folder panel when `Search` on / hidden when off; click opens **modal dialog**, Escape + click-away dismiss; debounce (~300 ms) and 3-char `enabled` gate (no request below 3); empty/loading/no-results/error states in the popup; ranked rows (name/title/folder); "more results" hint; activate row → popup closes + navigates (folder selected, file revealed)

### Implementation for User Story 1

- [X] T014 [US1] `PostgresFileSearchReader.cs` in `src/AudioMam.Infrastructure/Persistence/` — Dapper adapter: per folded term (`catalog.f_unaccent(@term)`) `ILIKE '%'||term||'%'` across the normalized columns, scoped to `folder_id = ANY(@browsableFolderIds)` and `is_deleted=false` (US1 candidate filter = **browsable**; the read-vs-browse detail-field gating is added in US3/T028), field-weighted rank + Vietnamese-collation tiebreak, `LIMIT @limit+1`; **join `catalog.folders` to populate `SearchHit.FolderPath`** (containing-folder label, FR-005); materialize via a private mutable row POCO (§VIII Dapper rule)
- [X] T015 [US1] `SearchFiles` use case in `src/AudioMam.Application/Catalog/SearchFiles/SearchFiles.cs` — build `SearchQueryText` (gate); resolve browsable + readable folder-id sets via `IFolderAccessEvaluator` over the folder tree (US1 wires the **browsable** filter; the **readable** set is passed through and consumed once US3/T028 activates detail gating); call `IFileSearchReader`; map `SearchHit`→`SearchResultDto` (incl. `FolderPath`); return top-25 + `HasMore`. Add `SearchResultDto`/`SearchResponseDto` to `src/AudioMam.Application/Catalog/CatalogDtos.cs` and `SearchQueryTooShortException` (code `search_query_too_short`) to `src/AudioMam.Application/Catalog/CatalogErrors.cs`
- [X] T016 [US1] Register `IFileSearchReader`→`PostgresFileSearchReader` and the `SearchFiles` handler in `src/AudioMam.Infrastructure/DependencyInjection.cs` (the single line an Elastic adapter would later replace)
- [X] T017 [US1] Endpoint `GET /api/search` behind a new `WithSearchFlag` helper + Guard (`search_query_too_short`) + Program registration in `src/AudioMam.Api/Endpoints/CatalogEndpoints.cs`; merge the `/search` path + `SearchResult`/`SearchResponse` schemas into `docs/api/audiomam-api.openapi.yaml` (version bump)
- [X] T018 [US1] FE data layer: `searchFiles(q)` + `SearchResult`/`SearchResponse` types in `apps/web/src/lib/apiClient.ts`; `searchKeys` + `useSearchFiles` (debounced key, `enabled: term.trim().length >= 3`) in `apps/web/src/features/catalog/api.ts`; MSW handler for `GET /api/search` in `apps/web/src/mocks/handlers.ts`; map `search_query_too_short` in `apps/web/src/lib/errors.ts`; Zod response schema in `apps/web/src/features/catalog/search/searchSchemas.ts`
- [X] T019 [US1] FE components in `apps/web/src/features/catalog/search/` — `SearchBoxTrigger.tsx` (mockup pill: search icon + "Tìm file…" placeholder, design-system tokens, a button), `SearchDialog.tsx` (shared shadcn `Dialog`, modal + focus trap + Escape/click-away), `SearchInput.tsx` (debounced, autofocus, 3-char hint, clear), `SearchResultList.tsx` (ranked rows name/title/folder, keyboard-navigable, empty/loading/no-results/error states, "more results — refine" hint, activate → close + folder-select/reveal); render `SearchBoxTrigger` + own the popup open state in `apps/web/src/features/catalog/FolderTreeDockPanel.tsx` and `apps/web/src/features/catalog/FolderTreePanel.tsx` (flag-gated)
- [X] T020 [US1] Remove the obsolete `search` panel from `apps/web/src/features/shell/panelRegistry.ts` and its default placement/groups; update the affected shell tests (`apps/web/tests/shell/ViewMenu.test.tsx`, `defaultGroups.test.ts`, `panels-in-regions.test.tsx`, `WorkspaceShell.structure.test.tsx`) so they no longer expect a `search` panel
- [X] T021 [US1] i18n en+vi keys (search box placeholder "Tìm file…"/"Find file…", 3-char hint, no-results, "more results — refine your search", error/loading states) in `apps/web/src/i18n/locales/en.json` + `vi.json`

**Checkpoint**: Keyword search demoable end-to-end — MVP

---

## Phase 4: User Story 2 — Vietnamese-correct, diacritic-insensitive matching (Priority: P2)

**Goal**: A keyword finds the right file whether or not diacritics are typed and regardless of case (`thu am` ↔ `Thu Âm`, `dai` ↔ `Đài`); Vietnamese text round-trips through input → match → display with zero corruption; an exact diacritic/case match ranks at least as high as a folded one.

**Independent Test**: Seed Vietnamese-diacritic entries; search each in diacritic, diacritic-stripped, and mixed-case forms → same correct file every time, diacritics shown intact (quickstart §US2, the sprint's hard criterion).

### Spike & tests for User Story 2 (RED first) ⚠️

- [X] T022 [US2] SPIKE (constitution Principle V — before "done"): prove `catalog.f_unaccent` folds Vietnamese (đ→d, tone marks stripped) for the sample set and that a ≥3-char substring query returns within SC-003 at the ~10k tier; if any glyph folds wrong, extend the wrapper's dictionary rules in `infrastructure/postgres/migration/V8__file_search.sql` and record the outcome in `specs/021-vietnamese-fulltext-search/quickstart.md`
- [X] T023 [P] [US2] Matching matrix tests in `tests/AudioMam.Tests/Catalog/SearchVietnameseMatchingTests.cs` — `thu am buoi sang` → `Thu Âm Buổi Sáng`; `Thu Âm` and `THU AM` → same file; `dai`/`Đài` fold; substring inside Vietnamese words; exact diacritic/case match ranks ≥ folded (FR-004/FR-007); result titles display diacritics intact; end-to-end no corruption (SC-002/SC-004)
- [X] T024 [P] [US2] FE test in `apps/web/tests/catalog/search/searchResults.test.tsx` (extend) — typing a diacritic-stripped Vietnamese keyword returns and renders the diacritic-bearing title without corruption in the popup

### Implementation for User Story 2

- [X] T025 [US2] Confirm the reader folds every term through `catalog.f_unaccent` and matches only against the normalized `search_*` columns (adjust `src/AudioMam.Infrastructure/Persistence/PostgresFileSearchReader.cs` if the spike surfaced a gap); no schema change unless T022 required a dictionary tweak

**Checkpoint**: Vietnamese diacritic-insensitive search proven on samples — sprint hard criterion met

---

## Phase 5: User Story 3 — Results respect permissions and stay current (Priority: P3)

**Goal**: Search only returns files the user may browse; detail-field matches and the returned title require read; trashed/deleted files never appear; new/edited files become findable and removed content stops matching within a few seconds; a stale result never grants entry.

**Independent Test**: With two permission scopes, confirm no cross-scope leakage and detail withholding for browse-only; import/edit/trash then search and confirm within-budget freshness; revoke access between listing and activation → denied gracefully (quickstart §US3).

### Tests for User Story 3 (RED first) ⚠️

- [X] T026 [P] [US3] Permission-matrix tests in `tests/AudioMam.Tests/Catalog/SearchPermissionMatrixTests.cs` — no-browse ⇒ absent; **browse-only** ⇒ a name match appears but the row's title is withheld and a description-only match does **not** surface; **read** ⇒ all fields match and title shown; trashed file / deleted folder excluded; cross-folder scope correct (FR-009/FR-010, data-model §4)
- [X] T027 [P] [US3] Freshness tests in `tests/AudioMam.Tests/Catalog/SearchFreshnessTests.cs` — create/import → findable within budget; metadata edit → matches new content, no longer matches removed; rename/move reflected; trash + folder-delete → drops out; the originating write is not blocked (FR-011/SC-006)

### Implementation for User Story 3

- [X] T028 [US3] Activate browse-vs-read field visibility (the browsable candidate filter already landed in T014) in `src/AudioMam.Infrastructure/Persistence/PostgresFileSearchReader.cs` and `SearchFiles.cs` — name matches with browse; detail fields (title/description/author/editor/source/keywords) match only where the folder is in the **readable** set; set `SearchHit.DetailPermitted` and withhold `SearchHit.Title` for browse-only folders (data-model §1/§4). This completes FR-009's detail-gating that US1 deferred.
- [X] T029 [US3] FE: `SearchResultList.tsx` withholds detail (no title) for browse-only results; result activation flows through the existing folder-select/reveal path so access is **re-checked** and denied gracefully on a stale result (FR-009); extend `apps/web/tests/catalog/search/searchResults.test.tsx` for the withheld-detail row and the revoked-on-activation path

**Checkpoint**: All three stories independently functional; search leaks nothing and stays current

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T030 [P] Performance sanity per SC-003 at the ~10k tier — document the measured local search latency (trigram GIN over the normalized columns) in `specs/021-vietnamese-fulltext-search/quickstart.md` (a dedicated timed CI assertion stays low-value at supported scale, consistent with prior features)
- [X] T031 [P] Docs sync (Principle VII): note the search read-model + PostgreSQL-now/Elasticsearch-swappable seam in `docs/architecture/overview.md`; confirm the `/api/search` paths + schemas are merged into `docs/api/audiomam-api.openapi.yaml`
- [X] T032 Run `specs/021-vietnamese-fulltext-search/quickstart.md` end-to-end (spike + all three stories + flag-off + ES-seam architecture test) and confirm the existing 015–018 back-end and shell suites stay green (zero regression, FR-014)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately (T001 migration first; T002 depends on T001).
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories. T006 depends on T005 (RED); T008 depends on T007.
- **User Stories (Phase 3–5)**: All depend on Foundational.
  - US1 (P1) is the MVP and delivers the reader + use case + endpoint + UI the others build on.
  - US2 (P2) depends on US1's reader/endpoint existing (it proves a property of them) — spike T022 can begin as soon as the V8 migration (T001) is applied.
  - US3 (P3) depends on US1's use case/reader (it refines their visibility + freshness behavior).
- **Polish (Phase 6)**: Depends on the desired stories being complete.

### Within Each User Story

- Tests (RED) MUST be written and fail before implementation (Principle VIII).
- Reader/adapter → use case → endpoint → FE; the ports (Phase 2) precede the adapter.

### Parallel Opportunities

- Setup: T003, T004 in parallel (after T001/T002).
- Foundational: T005 ∥ T007 ∥ T009 (different files); T006 after T005, T008 after T007.
- US1 tests T010 ∥ T011 ∥ T012 ∥ T013 (different files) before their implementations.
- US2 T023 ∥ T024; US3 T026 ∥ T027.
- Polish T030 ∥ T031.

---

## Parallel Example: User Story 1

```bash
# Launch all US1 tests together (RED first):
Task: "Integration tests for PostgresFileSearchReader in tests/AudioMam.Tests/Infrastructure/Catalog/PostgresFileSearchReaderTests.cs"
Task: "Application tests for SearchFiles in tests/AudioMam.Tests/Application/Catalog/SearchFilesTests.cs"
Task: "Contract tests for GET /api/search in tests/AudioMam.Tests/Catalog/SearchEndpointTests.cs"
Task: "FE tests for the search box/dialog/results in apps/web/tests/catalog/search/"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1: Setup (V8 migration + flags).
2. Phase 2: Foundational (query-text value, ports, no-op indexer, architecture guard) — CRITICAL, blocks all stories.
3. Phase 3: User Story 1 — the folder-panel search box → modal popup → ranked results → navigate.
4. **STOP and VALIDATE**: keyword search works end-to-end (quickstart §US1).
5. Deploy/demo behind the `Search` flag.

### Incremental Delivery

1. Setup + Foundational → substrate ready.
2. US1 → keyword search MVP → demo.
3. US2 → run the Principle V spike + Vietnamese matrix → the sprint's hard criterion passes.
4. US3 → permission scoping detail + freshness → search is trustworthy.
5. Polish → perf note, docs/OpenAPI sync, full quickstart + regression.

---

## Notes

- [P] tasks = different files, no dependencies.
- [Story] label maps each task to its user story for traceability.
- The `IFileSearchReader` port + T009 architecture test are the Elasticsearch swap seam — keep Application/Domain free of the Postgres adapter.
- **FR-009 is split by design**: US1 (T014/T015) enforces *presence* scoping (only browsable folders appear) — enough for a non-leaky MVP whose independent test seeds only readable data; US3 (T028) adds the *detail* gating (detail-field matches + title withheld for browse-only). Do not ship US3 as optional if browse-only-without-read users exist in the deployment.
- Freshness needs no worker: the STORED generated columns update inside each catalog write (research §5), so US3's freshness tests should pass once the projection (T001) and reader (T014) exist.
- Verify each test is RED before implementing; commit after each task or logical group.
