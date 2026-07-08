# Implementation Plan: Full-text Search (Vietnamese)

**Branch**: `main` (spec directory `021-vietnamese-fulltext-search`) | **Date**: 2026-07-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/021-vietnamese-fulltext-search/spec.md`

## Summary

Sprint 13 adds a **search box to the folder panel** (styled to `docs/mockup/edit-page.html`) that
opens a **search popup** hosting a **single-box quick full-text search** over the descriptive metadata
of file entries (name, title, description, author, editor, source, keywords — features 014/018),
across the whole catalog the user may see. (The `search` dock-panel placeholder is superseded by this
mockup-driven design and removed from the default layout — search is a popup, not a docked panel.) Matching is **diacritic- and
case-insensitive** (`thu am` → `Thu Âm`) and **substring** (`am` matches inside `programme`),
results are **ranked with name/title weighted above the other fields**, capped at the **top 25**,
run **as-you-type** (debounced ~300 ms) above a **3-character minimum**, permission-filtered by the
Sprint 8 folder-inherited grant model, and **near-real-time fresh** (a catalog change is findable
within a few seconds without blocking the write).

Technical approach — **PostgreSQL now, Elasticsearch-swappable later** (user directive). The catalog
already runs on PostgreSQL with Dapper; search is served by `pg_trgm` (trigram GIN) + `unaccent`, not
a separate engine, which fits the ~10k-entry scale and — critically — keeps permission filtering and
freshness consistent with the catalog in one store. The 3-character minimum maps exactly onto
trigram indexing. Diacritic folding uses an IMMUTABLE `catalog.f_unaccent(text)` wrapper so the
normalized text can live in **STORED generated columns** on `catalog.files` (name/title/description/
author/editor/source) plus a normalized column on `catalog.file_keywords` — generated columns update
inside the writing transaction, so freshness is immediate and non-blocking with **no async pipeline
and no separate index store**. The whole search capability sits behind a **technology-neutral port,
`IFileSearchReader`** (Application), implemented by `PostgresFileSearchReader` today; a future
`ElasticFileSearchReader` implements the same port, and an optional `IFileSearchIndexer` seam (a
no-op for the Postgres generated-column adapter, driven by catalog domain events) lets an ES adapter
maintain its own index without touching Domain/Application/Api. One migration (`V8`), one read use
case (`SearchFiles`), one endpoint (`GET /api/search`), and a Web `SearchDockPanel` behind a new
`Search` feature flag. Per constitution Principle V a spike proves Vietnamese diacritic-folded
substring matching + as-you-type latency on the Vietnamese sample set before the feature is "done".

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`; back end C# /.NET 10
minimal API + Dapper/Npgsql under `src/`. Unchanged from features 002–018.

**Primary Dependencies**: Existing only — TanStack Query, Zustand, react-i18next, shadcn/ui,
lucide-react (front end); Dapper, Npgsql, Microsoft.FeatureManagement, Testcontainers (back end).
**No new application dependency.** New PostgreSQL **extensions** only: `unaccent` and `pg_trgm`
(stock contrib, enabled by migration V8).

**Storage**: PostgreSQL — one new migration `V8__file_search.sql`: `CREATE EXTENSION unaccent`,
`CREATE EXTENSION pg_trgm`, an IMMUTABLE `catalog.f_unaccent(text)` wrapper, STORED generated
normalized columns on `catalog.files` (name/title/description/author/editor/source) + a normalized
column on `catalog.file_keywords`, and GIN trigram indexes on each. No new tables; the index rides
the existing rows (data-model §2).

**Testing**: Test-first (Principle VIII). Back end: xUnit + FluentAssertions + NSubstitute for the
`SearchFiles` use case (term splitting, min-length gate, field weighting, permission-scope
composition) with the search reader and access evaluator faked; `CatalogApiFactory` (Testcontainers
PostgreSQL) contract tests for `GET /api/search` — the **diacritic/substring matrix on the
Vietnamese sample set** (the sprint's hard criterion), field-weighted ranking order, top-25 cap +
"more" flag, 3-char gate, permission matrix (browse-only vs read, cross-folder, trashed/deleted
excluded), and near-real-time freshness (mutate → within-budget visibility). Front end: Vitest/RTL
for the search box (debounce, 3-char gate, empty/loading/no-results/error states, result activation
→ navigate) against MSW handlers. An **architecture test** guards that Application/Domain do not
reference the Postgres search adapter (the ES swap seam).

**Target Platform**: Evergreen browsers; Linux containers — unchanged.

**Project Type**: Web application monorepo — touches `src/` (Api/Application/Domain/Infrastructure),
`apps/web/`, `infrastructure/postgres/migration/`, `tests/`, `docs/api/`.

**Performance Goals**: 95% of as-you-type queries return within 1 s of the debounce firing at the
~10k-entry tier (SC-003); catalog change reflected in results within a few seconds, target ≤ ~5 s
(SC-006). Trigram GIN over ~10k rows answers substring queries in single-digit ms locally.

**Constraints**: diacritic- + case-insensitive (FR-007); substring anywhere (FR-003a); multi-term
implicit-AND, no operator syntax (FR-003); name/title ranked above other fields, exact ≥ folded
(FR-004); top-25 + "more exists" (FR-012); 3-char minimum, no search below it (FR-013); as-you-type
debounced ~300 ms (FR-001); global scope, permission-filtered — browse to appear, read for detail,
trashed/deleted excluded, access re-checked on activation (FR-009/FR-010); near-real-time,
non-blocking indexing (FR-011); Unicode/UTF-8 end to end (FR-008); search behind a `Search` flag,
faults contained (FR-014); **search served behind a swappable port so Elasticsearch can replace
PostgreSQL later without touching Application/Domain/Api** (user directive).

**Scale/Scope**: Small tier carried forward — ~100 items/folder, ~10k entries overall, folder depth
≤ 3, ≥10 concurrent users; single-account auth with rights scenarios exercised programmatically.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Three prioritized stories, each demoable end-to-end alone (US1 keyword search is a working increment against 014/018 data); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Verified on the standard sample content **extended with Vietnamese entries**; the diacritic-folded substring matrix on the Vietnamese samples is the hard acceptance criterion (SC-002) | PASS |
| III | Feature Flags & Zero Regression | Endpoint, panel, and index reads behind a new `Search` flag (same pattern as `Media`/`Metadata`/`FileOps`); a search fault is contained and never blocks browse/import/edit (FR-014); existing suites stay green | PASS |
| IV | Non-Destructive Editing | Search is read-only over the catalog; it mutates no media or metadata and adds no editing surface | PASS (N/A) |
| V | Performance Budgets | SC-003 (≤1 s/95%) and SC-006 (≤~5 s freshness) acceptance-tested at the ~10k tier; a **spike proves Vietnamese diacritic-folded substring matching + as-you-type latency before "done"** | PASS |
| VI | Repository Architecture & API-First | `GET /api/search` contracted in `contracts/search.openapi.yaml`, merged into `docs/api/audiomam-api.openapi.yaml` in the same change set; schema in `infrastructure/postgres/migration/V8__file_search.sql` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; architecture overview + OpenAPI sync in DoD | PASS |
| VIII | Test-First | Contract, application, and component tests written red before implementation, per story | PASS |

**Back-end (constitution-csharp-backend.md)**: Search is a **query** use case (`SearchFiles`) — a
read that legitimately **bypasses the aggregate with an optimized read model** (§VI) via a
technology-neutral **port `IFileSearchReader`** declared in Application and implemented in
Infrastructure (§VII: ports & adapters, no ORM/IQueryable leak). Query parsing (trim, split, NFC,
3-char gate) is small pure logic testable without infrastructure; the **domain owns no new
aggregate** (nothing is mutated). Permission scoping reuses the existing `IFolderAccessEvaluator`
(the sole visibility authority) — search adds no new access path. The Postgres adapter resolves
provider quirks in the adapter and maps rows through a private mutable row POCO (§VIII, Dapper
rule). Async-all-the-way with `CancellationToken` flowed from the endpoint (§XV). **ES-swap
readiness (user directive):** the port is the swap seam; an architecture test asserts
Application/Domain never reference the Postgres search adapter, and an optional event-driven
`IFileSearchIndexer` seam (no-op for Postgres) preserves the freshness contract for a future push-
indexed ES adapter — **no violation**; the added seam is justified below.

**Front-end (constitution-frontend.md + §XV)**: search box lives in the folder panel
(`FolderTreeDockPanel`/`FolderTreePanel`), styled to the mockup, opening a **search popup** built from
the shared shadcn `Dialog` — no bespoke overlay, minimal and content-first. Server state in TanStack
Query with a debounced query key, `enabled` gated on the 3-char minimum; keyboard-navigable results
and correct empty/loading/no-results/error states; the popup is accessible (focus trap/return via the
shared Dialog, Escape/click-away dismiss); en+vi i18n (placeholder "Tìm file…"); Vietnamese input
round-trips. The obsolete `search` dock panel is removed from the registry and default layout, with
the affected shell tests updated. **No violations.**

**Result**: No violations pre- or post-design. The one deliberate added seam (search port +
optional indexer seam) is recorded in Complexity Tracking as required by the user's ES-swap
directive, with the simpler no-abstraction alternative rejected on record.

## Project Structure

### Documentation (this feature)

```text
specs/021-vietnamese-fulltext-search/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── search.openapi.yaml    # GET /api/search + SearchResult schemas (merged into docs/api/)
├── checklists/
│   └── requirements.md        # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
infrastructure/postgres/migration/
└── **V8__file_search.sql**     # unaccent + pg_trgm extensions; IMMUTABLE catalog.f_unaccent(text);
                                #   STORED normalized generated columns on catalog.files
                                #   (name/title/description/author/editor/source) + normalized
                                #   column on catalog.file_keywords; GIN trigram indexes (data-model §2)

docs/api/audiomam-api.openapi.yaml   # + /api/search path, SearchResult/SearchResponse schemas,
                                     #   search_query_too_short error (merged from contracts/)

src/AudioMam.Application/Catalog/
├── **SearchFiles/SearchFiles.cs**   # NEW query use case: trim/split/NFC + 3-char gate; resolve the
│                                    #   actor's browsable + readable folder scope via the access
│                                    #   evaluator; call IFileSearchReader; return top-25 + hasMore
├── **Search/SearchQueryText.cs**    # NEW small value type: normalize + split terms + min-length rule
├── CatalogDtos.cs                   # + **SearchResultDto**, **SearchResponseDto**
└── CatalogErrors.cs                 # + **SearchQueryTooShortException** (stable code)

src/AudioMam.Application/Abstractions/  (or Domain/Catalog/Ports)
├── **IFileSearchReader.cs**         # NEW technology-neutral query port (the ES swap seam):
│                                    #   SearchAsync(terms, browsableFolderIds, readableFolderIds,
│                                    #   limit, ct) -> ranked SearchHit list
└── **IFileSearchIndexer.cs**        # NEW optional projection seam (no-op for Postgres; real for ES)

src/AudioMam.Infrastructure/
├── Persistence/**PostgresFileSearchReader.cs**  # NEW Dapper adapter: per-term trigram ILIKE over the
│                                                #   normalized columns scoped to folder-id sets, field-
│                                                #   weighted rank, LIMIT 26 to detect "more"
├── Persistence/**NoOpFileSearchIndexer.cs**     # NEW: generated columns need no push indexing
└── DependencyInjection.cs                       # register SearchFiles + Postgres search adapters
                                                 #   (single line to swap to an Elastic adapter later)

src/AudioMam.Api/
├── Endpoints/CatalogEndpoints.cs    # + GET /api/search behind a new Search flag (WithSearchFlag)
└── appsettings.json                 # FeatureManagement:Search

apps/web/src/features/catalog/search/
├── **SearchBoxTrigger.tsx**         # NEW: the folder-panel search box (mockup pill — search icon +
│                                    #   "Tìm file…" placeholder); a button that opens the popup
├── **SearchDialog.tsx**             # NEW: the search popup (shadcn Dialog) — hosts input + results
│                                    #   + states; Escape/click-away dismiss; result activate → close
├── **SearchInput.tsx**              # NEW: debounced input, 3-char hint, clear, autofocus on open
├── **SearchResultList.tsx**         # NEW: ranked rows (name/title/folder), "more results" hint,
│                                    #   keyboard navigable; empty/loading/no-results/error states
└── **searchSchemas.ts**             # NEW: Zod schema for the search response

apps/web/src/features/catalog/FolderTreeDockPanel.tsx  # + render SearchBoxTrigger atop the tree
                                       #   (flag-gated); owns the popup open/close state
apps/web/src/features/catalog/FolderTreePanel.tsx      # + same search box on the standalone page
apps/web/src/features/catalog/api.ts   # + searchKeys, useSearchFiles (debounced, enabled ≥3 chars)
apps/web/src/features/shell/panelRegistry.ts   # REMOVE the 'search' panel entry (superseded)
apps/web/src/features/shell/*(default groups/layout)  # drop 'search' from default placement
apps/web/src/lib/apiClient.ts          # + searchFiles(query); SearchResult/SearchResponse types
apps/web/src/lib/errors.ts             # + search_query_too_short → i18n key
apps/web/src/i18n/locales/{en,vi}.json # search box placeholder ("Tìm file…"/"Find file…"), hints,
                                       #   no-results, "more results", errors
apps/web/src/mocks/handlers.ts         # MSW: GET /api/search

tests/AudioMam.Tests/
├── Application/Catalog/**SearchFilesTests.cs**   # term split, 3-char gate, field weighting, scope
│                                                 #   composition, top-25 + hasMore (reader faked)
├── Catalog/**SearchEndpointTests.cs**            # contract: GET /api/search + error code + flag off
├── Catalog/**SearchVietnameseMatchingTests.cs**  # diacritic/case/substring matrix on VN samples (hard)
├── Catalog/**SearchPermissionMatrixTests.cs**    # browse-only vs read, cross-folder, trashed/deleted
├── Catalog/**SearchFreshnessTests.cs**           # create/edit/trash ⇒ within-budget visibility
└── Architecture/**SearchPortIsolationTests.cs**  # Application/Domain never reference the PG adapter

apps/web/tests/catalog/search/
├── **searchTrigger.test.tsx**       # folder-panel box renders (flag on) / hidden (flag off);
│                                    #   click opens popup; Escape/click-away dismisses
├── **searchInput.test.tsx**         # debounce, 3-char gate, clear, empty/loading/error states
├── **searchResults.test.tsx**       # ranked render, "more" hint, activate → close popup + navigate
apps/web/tests/shell/               # UPDATE: ViewMenu / defaultGroups / panels-in-regions /
                                    #   WorkspaceShell.structure — drop the removed 'search' panel
apps/web/tests/catalog/             # (existing 015–018 suites) guards: behavior unchanged
```

**Structure Decision**: Search is a **read model behind one port** (`IFileSearchReader`), not a new
aggregate — the catalog remains the single source of truth and search never mutates it (research
§1). PostgreSQL serves it via `pg_trgm` + `unaccent` on **STORED generated columns**, so the index is
maintained inside the ordinary write transaction — freshness is immediate and non-blocking with no
second store to keep consistent and no permission-sync problem, which is exactly why Postgres beats a
separate engine at this scale (research §2–3). The **port is the Elasticsearch swap seam** demanded
by the user directive: swapping stores changes only Infrastructure + one DI line, guarded by an
architecture test; an optional `IFileSearchIndexer` (no-op today) preserves the freshness contract if
a future ES adapter needs push indexing (research §6). Permission scoping is composed in the use case
from the existing `IFolderAccessEvaluator` and passed to the reader as folder-id sets, so the
visibility rule has exactly one authority (research §4). On the front end the search surface follows
the product mockup — a search box in the folder panel that opens a **popup** (shared shadcn `Dialog`),
not a docked panel; the registered `search` placeholder is therefore removed (research §8).

## Complexity Tracking

> One deliberate seam, mandated by the user's "must support changing to Elasticsearch in the future"
> directive. Recorded per Governance because it adds abstraction ahead of the second implementation.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Technology-neutral `IFileSearchReader` port (+ optional no-op `IFileSearchIndexer`) instead of the use case calling a Postgres reader directly | User directive: Elasticsearch must be able to replace PostgreSQL later without touching Application/Domain/Api. The port is the swap point; the indexer seam preserves the freshness contract for a push-indexed engine. | Inlining Postgres SQL in the use case (or a Postgres-typed reader with no neutral contract) would satisfy Sprint 13 but force an Application/Domain rewrite at the ES swap — the exact rework the directive exists to prevent. The seam is one interface + an architecture test; cost is minimal and the read-model boundary already exists in the codebase (e.g. `IFolderContentReader`). |
