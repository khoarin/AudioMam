# Data Model: Full-text Search (Vietnamese)

**Feature**: 021-vietnamese-fulltext-search · **Date**: 2026-07-08

Search adds **no new catalog data** — it reads the descriptive fields delivered by features 014/018.
It adds only a **derived, query-optimized projection** (normalized text + trigram indexes) that rides
the existing rows, plus the application/transport types for a search request and its results. Nothing
here is a domain aggregate; the catalog remains the single source of truth (research §1).

## 1. Domain / application types (no persistence)

### `SearchQueryText` — value type (Application, `Catalog/Search/`)
Small, pure, testable-without-infrastructure normalization of the raw query.

| Concern | Rule |
| --- | --- |
| Trim | Leading/trailing whitespace removed. |
| Normalize | Unicode **NFC** applied so diacritic sequences compare consistently (FR-008). |
| Split | Split on runs of whitespace into distinct **terms** (FR-003). |
| Minimum length | If the trimmed query has **fewer than 3 characters**, it is an *empty* query — no terms, no search (FR-013). |
| Empty | Whitespace-only / punctuation-only-with-no-letters ⇒ empty query, empty result (edge case). |
| Term folding | Each term is lower-cased + diacritic-folded for matching by the reader (the value type carries the raw terms; folding is applied in SQL via `f_unaccent`, §2). |

> The 3-character rule lives here (one place), so both the endpoint and the use case agree, and it is
> unit-tested independent of the database.

### `SearchHit` — reader output (Infrastructure → Application)
One ranked match returned by `IFileSearchReader`. Technology-neutral (research §6), so an Elastic
adapter can produce the same shape.

| Field | Type | Notes |
| --- | --- | --- |
| `FileId` | `Guid` | The matching file entry. |
| `FolderId` | `Guid` | Its containing folder (for navigation + the result row). |
| `FolderPath` | `string` | Human-readable containing-folder label for the result row (FR-005); built by the reader from `catalog.folders` (folder name / short ancestor path, depth ≤ 3). |
| `Name` | `string` | Always present (visible at browse level). |
| `Title` | `string?` | Present only when the folder is **readable** (detail withheld otherwise, §4/FR-009). |
| `DetailPermitted` | `bool` | Whether the actor has read on the folder (drives detail withholding in the row). |
| `Rank` | ordering key | Field-weighted score + exactness tie-break (research §7); ordering only, not shown. |

### DTOs (`Catalog/CatalogDtos.cs`)
- **`SearchResultDto`** = `(Guid FileId, Guid FolderId, string Name, string? Title, string FolderPath)`
  — one result row; `FolderPath` is the human-readable containing-folder label for FR-005.
- **`SearchResponseDto`** = `(IReadOnlyList<SearchResultDto> Results, bool HasMore)` — the top-25
  results plus the "more exists" flag (FR-012).

### Error (`Catalog/CatalogErrors.cs`)
- **`SearchQueryTooShortException`** → stable code `search_query_too_short`. Returned when a query
  below the 3-char minimum reaches the endpoint directly (the Web client normally gates first). Maps
  to RFC 7807 ProblemDetails at the API edge (§XI). *(Not an error in the as-you-type path — the
  client simply does not call; this covers direct/API callers.)*

## 2. Persistence projection — migration `V8__file_search.sql`

No new tables. Extensions, an immutable folding wrapper, generated normalized columns, and trigram
indexes on the existing catalog rows.

### Extensions
```sql
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

### Immutable folding wrapper
```sql
-- unaccent() is only STABLE and so cannot be used in an index/generated expression; wrapping it with
-- a pinned dictionary makes it IMMUTABLE (standard pattern). Folds Vietnamese diacritics + đ→d.
CREATE OR REPLACE FUNCTION catalog.f_unaccent(text)
    RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT lower(unaccent('unaccent', $1)) $$;
```

### Generated normalized columns + trigram indexes

On `catalog.files` (same-row descriptive fields):

| Generated column | Expression | Index |
| --- | --- | --- |
| `search_name` | `catalog.f_unaccent(name)` STORED | `gin (search_name gin_trgm_ops)` |
| `search_title` | `catalog.f_unaccent(coalesce(title,''))` STORED | `gin (search_title gin_trgm_ops)` |
| `search_description` | `catalog.f_unaccent(coalesce(description,''))` STORED | `gin (…)` |
| `search_author` | `catalog.f_unaccent(coalesce(author,''))` STORED | `gin (…)` |
| `search_editor` | `catalog.f_unaccent(coalesce(editor,''))` STORED | `gin (…)` |
| `search_source` | `catalog.f_unaccent(coalesce(source,''))` STORED | `gin (…)` |

On `catalog.file_keywords`:

| Generated column | Expression | Index |
| --- | --- | --- |
| `search_keyword` | `catalog.f_unaccent(keyword)` STORED | `gin (search_keyword gin_trgm_ops)` |

> **Weighting groups** (research §7): `search_name`, `search_title` → **high** weight; the rest +
> keywords → **low** weight. A partial index on `WHERE is_deleted = false` MAY be added if the spike
> shows it helps; correctness comes from the reader's `is_deleted`/live-folder filter regardless.

### Freshness (no extra machinery)
Generated columns recompute inside the transaction that writes `name/title/description/author/editor/
source` or a keyword row — so every existing catalog mutation (create, import, edit, rename, move,
status change, trash, restore, folder-cascade delete) keeps the projection current on commit,
non-blocking, within the ≤~5 s budget (FR-011, research §5).

## 3. Query semantics (reader contract)

`IFileSearchReader.SearchAsync(terms, browsableFolderIds, readableFolderIds, limit, ct)`:

- **Candidate set**: live `catalog.files` (`is_deleted = false`) whose `folder_id ∈ browsableFolderIds`
  (FR-009/FR-010). *(Link appearances are out of the search corpus this sprint — search returns the
  root file once; navigation resolves the folder. Confirm at review against 017 link semantics.)*
- **Per term** (implicit AND, FR-003): the term (folded) matches if it is a substring of any *visible*
  searched column —
  `search_name LIKE %t%` OR (`folder ∈ readable` AND (`search_title LIKE %t%` OR `search_description
  …` OR `search_author …` OR `search_editor …` OR `search_source …` OR `EXISTS keyword search_keyword
  LIKE %t%`)).
- **All terms** must match for the file to qualify.
- **Rank**: sum of matched-field weights across terms, exactness/`similarity()` tie-break (FR-004);
  order by rank desc, then a deterministic tiebreak (name in `catalog.vietnamese` collation, then id).
- **Bound**: `LIMIT @limit + 1` (limit = 25); `HasMore = returned > 25`; return the first 25 (FR-012).

## 4. Visibility rules (summary)

| Actor right on file's folder | Appears in results? | Which fields may match | Detail (title) in row |
| --- | --- | --- | --- |
| none (cannot browse) | No | — | — |
| browse only | Yes | `name` only | withheld |
| read (implies browse) | Yes | all searched fields | shown |
| file trashed / folder deleted | No | — | — |

Access is **re-checked on activation** through the existing read path; a stale result never grants
entry (FR-009).

## 5. Transport (see `contracts/search.openapi.yaml`)

- `GET /api/search?q={query}` → `200` `SearchResponse { results: SearchResult[], hasMore: boolean }`.
- `SearchResult { fileId, folderId, name, title?, folderPath }`.
- `400 search_query_too_short` when `q` (trimmed) < 3 chars for direct callers.
- Behind the `Search` feature flag (flag off ⇒ `404`, consistent with other flagged groups).
