# Quickstart — Advanced Search, Profiles, History & Result Customization (Sprint 14)

Runnable validation for Sprint 14. Proves the four user stories end-to-end and the sprint's named
acceptance tests: **"A AND B" + date filter · save profile → reuse · history buckets · sort columns**.
Builds on the Sprint 13 search popup; all frozen Sprint 13 semantics must still hold.

## Prerequisites

- The Sprint 13 search stack is present and green (spec 021): `GET /api/search`, the `Search` feature
  flag (`FeatureManagement:Search: true`), the V8 trigram/`unaccent` migration, and the search popup.
- PostgreSQL reachable; migrations applied through **V9** (`V9__search_profiles_history.sql` creates
  the `search` schema + btree indexes). Per the recall memory, **apply pending migrations before
  restarting the API**, or the new endpoints will 500.
- Standard sample content loaded, **extended with Vietnamese entries** across several folders, with
  varied import dates (`file_media.imported_at`), air dates (`catalog.files.air_at`), and durations
  (`file_media.duration_ms`) so filters and sorts have something to bite on (Principle II).
- Two identities with different folder rights (browse-only vs read) for the permission checks.

## Setup

```bash
# From repo root — apply migrations (through V9) then run the API + web app.
# (Use the project's standard migrate + run scripts; see specs/021 quickstart for the exact commands.)
dotnet run --project src/AudioMam.Api        # API with FeatureManagement:Search = true
pnpm --dir apps/web dev                       # Web client
```

Back-end tests (Testcontainers spins its own PostgreSQL — no local DB needed):

```bash
dotnet test tests/AudioMam.Tests
pnpm --dir apps/web test
```

## Story validation

### US1 — Boolean operators + structured filters (P1) — the headline

1. Open the search popup. Type `bão AND lũ`. **Expect** only files whose metadata contains **both**
   terms; switch to `bão OR lũ` → files containing **either**; `bão NOT 2020` → `bão` files with any
   `2020` mention excluded. Quote `"thu âm buổi sáng"` → only contiguous-phrase matches.
2. With `bão` typed, set a **date filter**: pick `Air date`, choose a from/to range. **Expect** the
   result narrows to `bão` files whose `air_at` is in range (the sprint's **"A AND B" + date filter**
   check — combine with `AND`). Switch the date field to `Import date` and confirm it ranges over
   `imported_at` instead.
3. Set a **duration** range (e.g. min 10:00). **Expect** only files with `duration_ms` in range;
   files with no media drop out (not an error). Confirm the active-filter indicator shows both filters
   and that **clear-one** / **clear-all** widen the results.
4. Confirm frozen Sprint 13 behaviour is intact: diacritic/case folding still works under operators,
   ranking still weights name/title, the 3-char minimum still gates, results still cap at 25 with the
   "more" hint, and permission scoping is unchanged.

Automated: `SearchQueryTests` (precedence/phrases/repair), `SearchFiltersTests` (range normalization),
`SearchBooleanMatchingTests` + `SearchFilterEndpointTests` (Testcontainers, VN samples).

### US2 — Customize & sort result columns (P2) — "sort columns"

1. Open the columns menu; enable `Duration` and `Air date`, disable another. **Expect** the table
   shows exactly the selected columns.
2. Click the `Air date` header to sort **descending** → newest-first; click again → **ascending**.
   Sort by `Duration` → longest/shortest as chosen. **Expect** row order matches the column values;
   files missing that value sort **last** and never error.
3. With an explicit sort active, confirm it overrides relevance; clear the sort → relevance order
   returns.
4. Reopen the popup / run another search. **Expect** your column selection and sort **persisted**
   (loaded from `GET /api/search/preferences`).

Automated: `SearchSortEndpointTests`, `ViewPreferenceTests`, `searchColumns.test.tsx`.

### US3 — Save a profile & reuse it (P3) — "save profile → reuse"

1. Build a search (operators + a filter + a non-default column/sort). Save it as
   `Thời sự tuần này — dài > 10′`. **Expect** it appears in the profiles list.
2. Clear the popup (or start a fresh session), pick the profile. **Expect** the query text, every
   filter, and the column/sort are **restored exactly** and the search runs against the **current**
   catalog.
3. Save a *different* configuration under the **same name** → **Expect** the existing profile is
   **updated in place** (no duplicate — upsert, FR-013).
4. Confirm **transient layout**: apply a profile whose columns/sort differ from your standing
   preference, then run a plain (non-profile) search → **Expect** your standing column/sort returns
   (the profile did not overwrite it, FR-014).
5. Rename and delete the profile; confirm the list updates. As the second user, confirm you **cannot**
   see the first user's profiles.

Automated: `SaveProfileTests` (upsert/limit), `SearchProfileEndpointTests` (CRUD, isolation, flag off),
`searchProfiles.test.tsx`.

### US4 — Time-bucketed history (P4) — "history buckets"

1. Run several distinct searches. Open the history view. **Expect** them grouped **Today / Last 7 days
   / Last 30 days** (rolling), most-recent first.
2. Run the identical search twice in a row → **Expect** no duplicate history entry (coalesced).
3. Pick a history entry → **Expect** its query and filters restore and re-run against the current
   catalog.
4. Clear history → **Expect** it empties. As the second user, confirm history is per-user.

Automated: `SearchHistoryTests` (bucket boundaries with injected clock, dedupe, 30-day prune),
`SearchHistoryEndpointTests`, `searchHistory.test.tsx`.

## Cross-cutting checks

- **Feature flag (FR-018):** set `FeatureManagement:Search: false` → the popup returns to Sprint 13
  behaviour with no advanced controls, and every `search/*` endpoint 404s. A forced fault in advanced
  query/filters/profiles/history stays contained to the popup; browse/import/edit and the Sprint 13
  quick search keep working.
- **Permissions (FR-009, SC-007):** as the browse-only user, confirm no filter, column, profile, or
  history re-run reveals a file or read-level detail you couldn't reach by browsing; a profile/history
  re-run after access is revoked shows nothing newly exposed.
- **ES seam (research §7):** `SearchPortIsolationTests` stays green — Application/Domain reference no
  Postgres search adapter; the new `SearchFilters`/`SearchSort`/DNF types are neutral.
- **Performance (SC-006, Principle V):** run the latency spike (research §9) at ~10k rows — a two-group
  `OR`, a query+date+duration filter, and a sort-by-column each 95% < 1 s.
- **Docs (Principle VII):** `docs/api/audiomam-api.openapi.yaml` merged from `contracts/`; architecture
  overview's search section updated to note advanced query, filters, profiles, history, and the new
  `search` schema.

## Definition of Done (this feature)

Test-first (red → green) per story; ≥1 automated + ≥1 manual scenario each; regression suite green;
OpenAPI + architecture docs synced; behind the `Search` flag; reviewed and merged to main.
