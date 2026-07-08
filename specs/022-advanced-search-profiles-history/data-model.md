# Data Model — Advanced Search, Profiles, History & Result Customization (Sprint 14)

Derived from the spec's Key Entities and Functional Requirements, and grounded in the delivered
schema (features 013/014/015/018/021). **New persisted state** this sprint is confined to a new
`search` schema (three tables). The catalog gains **no new columns** — only indexes. The read side
extends in-memory/contract shapes only.

Legend: **NEW** = introduced this sprint · *(existing)* = delivered earlier, read unchanged.

---

## §1 — Read-side shapes (no persistence; in-memory + contract)

### SearchQuery **NEW** — pure Application value type (`Application/Catalog/Search/SearchQuery.cs`)

The parsed boolean query in **disjunctive normal form** (research §1).

| Field | Type | Notes |
| --- | --- | --- |
| `Groups` | `IReadOnlyList<AndGroup>` | OR-ed groups; ≥1 when `HasQuery` |
| `MeetsMinimumLength` | `bool` | longest required term ≥ 3 chars (FR-013, frozen) |
| `HasQuery` | `bool` | at least one group with a required term/phrase |

`AndGroup` = `{ RequiredTerms: string[], ExcludedTerms: string[], Phrases: string[] }`. All terms
carried verbatim (folding happens in the adapter). Parse is **non-fatal**: malformed/dangling
operators repaired deterministically (FR-003). Precedence `NOT`>`AND`>`OR`; no grouping (FR-004).

### SearchFilters **NEW** — pure Application value type (`Application/Catalog/Search/SearchFilters.cs`)

| Field | Type | Rule |
| --- | --- | --- |
| `NameContains` | `string?` | folded substring on name (FR-005) |
| `TitleContains` | `string?` | folded substring on title (FR-005) |
| `DateField` | `enum { Import, Air }?` | which date the range targets (FR-006, clarified) |
| `DateFrom` / `DateTo` | `DateTimeOffset?` | open-ended bounds honoured; inverted ⇒ empty; NULL date-field row excluded |
| `DurationFromMs` / `DurationToMs` | `long?` | over `duration_ms`; open-ended honoured; media-less row excluded (FR-007) |

A filters-only search (all query groups empty, ≥1 filter set) is valid (FR-008).

### SearchSort **NEW** — pure Application value type (`Application/Catalog/Search/SearchSort.cs`)

| Field | Type | Notes |
| --- | --- | --- |
| `Field` | `enum { Relevance, Name, Title, ImportDate, AirDate, Duration, Format, Status }` | default `Relevance` |
| `Direction` | `enum { Asc, Desc }` | ignored for `Relevance` |

Explicit sort overrides relevance while active; missing values ordered **NULLS LAST** (FR-011).

### SearchHit *(existing, extended)* — port DTO (`Abstractions/IFileSearchReader.cs`)

Sprint 13 fields (`FileId`, `FolderId`, `FolderPath`, `Name`, `Title`, `DetailPermitted`) **plus**
permission-gated column data: `ImportedAt?`, `AirAt?`, `DurationMs?`, `Format?`, `StatusCode`,
`Author?`, `Editor?`, `Source?`, `Keywords?`. Detail fields remain **null unless the folder is
readable** (FR-009 — a column never leaks withheld detail). `Name`/`FolderPath`/`StatusCode` are
browse-level; the rest are read-level.

`SearchResultDto` (`CatalogDtos.cs`) mirrors `SearchHit` for the API response.

---

## §2 — `search.profiles` **NEW** (aggregate `SearchProfile`) — mirrors Workspaces (V3)

| Column | Type | Constraint |
| --- | --- | --- |
| `id` | uuid | PK |
| `owner_id` | uuid | NOT NULL |
| `name` | text | NOT NULL, `char_length BETWEEN 1 AND 60` |
| `name_key` | text | NOT NULL — `lower(trim(NFC(name)))`; **unique per owner** |
| `definition` | jsonb | NOT NULL — validated `SearchDefinition` envelope; size capped in app layer (~8 KB) |
| `created_at` | timestamptz | NOT NULL |
| `updated_at` | timestamptz | NOT NULL |

Indexes: `UNIQUE (owner_id, name_key)` (per-user case-insensitive uniqueness, FR-013 upsert key);
`(owner_id)` for listing.

**Aggregate rules.** `ProfileName` value object (1–60 chars, `NameKey` = folded) — copied from
`WorkspaceName`. `SearchDefinition` value object validates a versioned envelope
`{ version, query: string, filters: {...}, sort: {...}, columns: string[] }`; rejects oversize/malformed.
`SaveProfile` upserts by `(owner_id, name_key)` (re-save updates in place — FR-013); enforces a
per-user limit (default **50**, `ProfileLimitReached`). `RenameProfile` re-checks uniqueness.
`DeleteProfile` is a hard delete (cheap to recreate). Private per owner — every use case filters by
`owner_id` (FR-015).

**Lifecycle.** create → (rename | apply | overwrite-via-upsert)\* → delete. Applying is a **read** (no
state change): the client fetches the definition and re-runs the search; the profile stores a
definition, never a result (scenario 7).

---

## §3 — `search.history` **NEW** (record `SearchHistoryEntry`)

| Column | Type | Constraint |
| --- | --- | --- |
| `id` | uuid | PK |
| `owner_id` | uuid | NOT NULL |
| `definition` | jsonb | NOT NULL — same envelope as a profile, no name |
| `query_key` | text | NOT NULL — stable normalised hash of `definition` (dedupe) |
| `executed_at` | timestamptz | NOT NULL |

Indexes: `(owner_id, executed_at DESC)` for bucketed listing; `(owner_id, query_key)` to find the
most-recent identical entry for dedupe.

**Rules (research §3).** `RecordSearch` — if the owner's most-recent entry has the same `query_key`,
update its `executed_at` (coalesce consecutive, FR-017) else insert; then prune the owner's rows with
`executed_at < now − 30 days`. `GetHistory` buckets by `executed_at` vs an **injected clock**: Today
(≥ start-of-today), Last 7 days (≥ now−7d, excl. Today), Last 30 days (≥ now−30d, excl. prior two);
most-recent first within each. `ClearHistory` deletes all of the owner's rows. Private per owner
(FR-016). Recorded only on a **committed** search (research §8), never per keystroke.

---

## §4 — `search.result_view_preference` **NEW** (record `ResultViewPreference`)

| Column | Type | Constraint |
| --- | --- | --- |
| `owner_id` | uuid | **PK** (one row per user) |
| `view` | jsonb | NOT NULL — `{ columns: string[], sort: { field, direction } }` |
| `updated_at` | timestamptz | NOT NULL |

**Rules.** The user's **standing** column selection + sort (FR-012), persisted across sessions/devices.
`GetViewPreference` returns the row or the Sprint 13 **fixed default** (name, title, folder; relevance
order) when absent. `SetViewPreference` upserts on `owner_id`. Applying a **profile** does **not**
write this row — the profile's layout is transient client state (FR-014); only an explicit column/sort
change by the user persists here.

---

## §5 — Catalog schema: indexes only, no new columns (research §5)

`V9` adds btree indexes to keep the new range filters and column sorts fast at the ~10k tier — the
underlying columns already exist:

| Index **NEW** | Serves |
| --- | --- |
| `catalog.files (air_at)` | Air-date range filter (FR-006) + sort by air date |
| `catalog.file_media (imported_at)` | Import-date range filter (FR-006) + sort by import date |
| `catalog.file_media (duration_ms)` | Duration range filter (FR-007) + sort by duration |

Term matching continues to use the **V8 trigram GIN** indexes on the normalized `search_*` columns
(unchanged). Status/format sorts are low-cardinality and served acceptably without a dedicated index
at this scale (revisit only if the spike §9 shows otherwise).

---

## §6 — Relationships & integrity

- `search.profiles`, `search.history`, `search.result_view_preference` are keyed by `owner_id`
  (identity) — **no FK to the catalog**: they store *definitions*, not references to files/folders, so
  a trashed/deleted file simply drops out when the saved query is re-run (scenario 7; FR-014). This is
  deliberate — profiles/history never pin catalog rows and never resurrect deleted content.
- Every read/write in the `Search` context is **owner-scoped**; there is no cross-user path (FR-015).
- Permission and liveness are **always** evaluated at search-run time by the existing
  `IFolderAccessEvaluator` + `is_deleted`/`air_at` filters in the read path — a profile or history
  re-run gains no access and shows no trashed entry (FR-009/FR-010, frozen from Sprint 13).
- The `search` schema is independent of the search **engine**: it persists on PostgreSQL whether the
  read is served by Postgres or a future Elasticsearch adapter (research §7).
