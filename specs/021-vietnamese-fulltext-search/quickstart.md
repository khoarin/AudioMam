# Quickstart: Full-text Search (Vietnamese)

**Feature**: 021-vietnamese-fulltext-search · **Date**: 2026-07-08

Runnable validation for Sprint 13. Proves the three user stories end-to-end and the sprint's hard
criterion — *diacritic keyword → correct file* — on Vietnamese sample content. See [spec.md](spec.md)
for FRs/SCs, [data-model.md](data-model.md) for the projection and query semantics, and
[contracts/search.openapi.yaml](contracts/search.openapi.yaml) for the endpoint.

## Prerequisites

- Back end (`src/`) and Web (`apps/web`) build; PostgreSQL up (Docker compose) with migrations
  applied — **including `V8__file_search.sql`** (extensions + generated columns + trigram indexes).
  Apply migrations before starting the API, or search reads 500 (project convention).
- `FeatureManagement:Search = true` in `src/AudioMam.Api/appsettings.json` (flag off ⇒ endpoint 404
  and the panel shows its disabled/placeholder state).
- Seeded catalog with the standard sample content **plus Vietnamese-named entries** across at least
  two folders with different permission grants — e.g. a file titled `Thu Âm Buổi Sáng`, another with
  author `Đài Tiếng Nói`, and one whose description contains `chương trình`.

## Setup

```bash
# 1. DB + migrations (V8 must be present)
docker compose -f infrastructure/docker/docker-compose.yml up -d db
# apply Flyway migrations per the project's migration step, then:

# 2. API
dotnet run --project src/AudioMam.Api

# 3. Web
pnpm --dir apps/web dev
```

## Spike first (constitution Principle V — before "done")

Prove Vietnamese diacritic-folded substring matching and latency on real samples:

```bash
# Confirms unaccent folds Vietnamese (đ→d, tone marks stripped) as required by FR-007.
dotnet test tests/AudioMam.Tests --filter FullyQualifiedName~SearchVietnameseMatchingTests
```

Expected: every Vietnamese sample matches from both its diacritic and diacritic-stripped forms, and a
query at the ~10k-row tier returns within the SC-003 budget. If any glyph folds wrong, extend the
`catalog.f_unaccent` dictionary (data-model §2) and re-run.

## Story validation

### US1 — Find files by a keyword across the catalog (P1)

1. In the **folder panel**, confirm the **search box** (mockup pill: search icon + "Tìm file…")
   sits above the tree. Click it.
   - **Expected**: a **search popup** opens with the input focused.
2. Type a keyword that appears in the title of a few files in *different* folders (≥3 chars).
   - **Expected**: those files list within ~1 s, each showing name + title + containing folder,
     strongest matches first; below 3 chars nothing runs and a hint shows.
3. Type a keyword present in **no** file.
   - **Expected**: a clear "no results" state (not an error, not a stale list).
4. Clear the input; press **Escape** (or click away).
   - **Expected**: on empty input no request fires; Escape/click-away dismisses the popup back to the
     folder panel with no side effect.
5. Reopen, search, and click a result.
   - **Expected**: the popup closes and the app navigates to that file — its folder is selected and
     the file revealed in the Browser (FR-006).
6. With the `Search` flag **off**, reload.
   - **Expected**: the folder panel renders as before with **no** search box (FR-014); no `search`
     dock panel exists in the layout.

Automated: `SearchFilesTests` (term split, min-length, weighting, top-25 + hasMore),
`SearchEndpointTests` (contract + flag-off 404), `searchTrigger.test.tsx` (box + open/dismiss),
`searchInput.test.tsx`, `searchResults.test.tsx`.

### US2 — Vietnamese-correct, diacritic-insensitive matching (P2)

1. Search `thu am buoi sang` (no diacritics, lower case).
   - **Expected**: `Thu Âm Buổi Sáng` is returned.
2. Search `Thu Âm` (with diacritics) and `THU AM` (upper case).
   - **Expected**: same file returned; results show diacritics intact; no character corruption.
3. Search `dai` and `Đài`.
   - **Expected**: the `Đài Tiếng Nói` entry matches from both forms (đ↔d folding).

Automated: `SearchVietnameseMatchingTests` — the diacritic/case/substring matrix (hard criterion,
SC-002/SC-004).

### US3 — Results respect permissions and stay current (P3)

1. As a user **without browse** on Folder B, search a keyword that only Folder B files match.
   - **Expected**: none of them appear (FR-009).
2. As a user with **browse but not read** on a folder, search a keyword that matches only a file's
   **description** there.
   - **Expected**: it does **not** surface (detail-field match needs read); a keyword matching the
     **name** does surface but the row withholds detail (data-model §4).
3. **Freshness**: import a new file / edit a file's metadata / trash a file, then search.
   - **Expected**: within a few seconds (≤ ~5 s) the new/edited file is findable on its new content
     and the trashed file has dropped out — without the write being blocked (FR-011/SC-006).
4. Open a result whose access is revoked between listing and activation.
   - **Expected**: access is re-checked and denied gracefully — no entry via the stale result.

Automated: `SearchPermissionMatrixTests`, `SearchFreshnessTests`.

## Elasticsearch-swap seam check (user directive)

```bash
dotnet test tests/AudioMam.Tests --filter FullyQualifiedName~SearchPortIsolationTests
```

Expected: `AudioMam.Application`/`AudioMam.Domain` reference no Postgres search adapter — search is
served entirely through `IFileSearchReader`, so a future `ElasticFileSearchReader` swaps in via one
DI line without touching Application/Domain/Api (research §6).

## Performance note (SC-003)

At the ~10k-entry tier a GIN **trigram** index answers substring (`ILIKE '%term%'`) queries in
single-digit milliseconds, so the 95%/1 s budget has wide margin; the as-you-type debounce (~300 ms)
plus the 3-character minimum bound query volume. A dedicated timed CI assertion stays low-value at
supported scale (consistent with prior features, e.g. 018 T037) — record the measured local timing
here when running the reader integration suite against Testcontainers PostgreSQL. *(Measurement runs
in a Docker-enabled environment; not captured in the current no-DB pass.)*

## Done checklist (maps to DoD)

- [ ] Spike green: Vietnamese diacritic-folded substring matching + latency proven on samples (Prin. V).
- [ ] All three stories pass manually per the steps above; each has ≥1 automated + 1 manual scenario.
- [ ] `V8__file_search.sql` applied; `docs/api/audiomam-api.openapi.yaml` carries `/api/search`.
- [ ] `Search` flag toggles the whole feature (folder-panel box + popup); a search fault stays
      contained to the popup (FR-014).
- [ ] Search box styled to the mockup; opens a popup; result activation navigates and closes it.
- [ ] Obsolete `search` dock panel removed from registry + default layout; shell tests updated.
- [ ] Existing 015–018 suites still green (zero regression); architecture test guards the ES seam.
