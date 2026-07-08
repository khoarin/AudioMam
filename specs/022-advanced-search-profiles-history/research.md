# Research — Advanced Search, Profiles, History & Result Customization (Sprint 14)

Resolves the open technical decisions for Sprint 14. All behavioural questions were settled by the
two `/speckit-clarify` sessions (filter scope, date field, boolean grammar, history buckets,
profile-vs-prefs semantics, profile-name uniqueness — see spec Clarifications). What remains here is
*how* to realise them on top of the delivered Sprint 13 architecture (spec 021), the Workspaces
persistence pattern (spec 013), and the existing catalog schema — without breaking the Elasticsearch
swap seam or the frozen Sprint 13 matching semantics.

---

## §1 — Boolean query: parse to a neutral disjunctive normal form (DNF)

**Decision.** Add a pure `SearchQuery` type in `Application/Catalog/Search` that parses the raw box
text into **disjunctive normal form**: an OR of one or more **AND-groups**, where each group is a set
of *required* terms, *excluded* terms (from `NOT`), and *quoted phrases*. Grammar is **flat**: tokens
are bare terms, quoted phrases, and the uppercase operators `AND` / `OR` / `NOT`; precedence is fixed
`NOT` (tightest) → `AND` → `OR`; **no parentheses**. Bare adjacent terms bind with implicit `AND`
(preserving Sprint 13 behaviour). Parsing is **non-fatal**: a dangling/doubled/leading operator is
repaired (dropped or treated as a literal term) and a deterministic result is always produced.

**Rationale.** DNF is the shape both back-ends can execute directly: PostgreSQL runs it as `WHERE
(group1) OR (group2) …`, each group an `AND` of trigram `LIKE`s (required) / `NOT LIKE`s (excluded)
over the V8 normalized columns; a future Elasticsearch adapter maps the same DNF to a `bool` query
(`should` of `must`/`must_not`). Keeping the *parser* in pure Application code and the *execution* in
the adapter means precedence and repair logic are unit-tested with zero infrastructure (Principle
VIII), and the port stays SQL-free (§7). Precedence `NOT>AND>OR` is the near-universal convention and
is the one documented in the spec (FR-004), so `a OR b AND c` = `a OR (b AND c)` needs no grouping.

**Alternatives considered.** (a) *Full expression tree with parentheses* — rejected: the spec
explicitly excludes grouping this sprint (FR-004), and a general tree complicates the neutral port
contract and the SQL translation for marginal expressiveness. (b) *Pass the raw string to the adapter
and let Postgres `websearch_to_tsquery` parse it* — rejected: it couples query semantics to Postgres
(breaks the ES seam), changes the frozen substring/trigram matching model to tsvector word matching
(violates FR-021), and gives no place to unit-test precedence/repair. (c) *Keep implicit-AND only and
treat operators as text* — rejected: that is Sprint 13; the sprint's headline test is `A AND B`.

**Preserved (FR-021).** Each term/phrase still matches as a **diacritic- and case-folded substring**
via `catalog.f_unaccent` over the V8 normalized columns; name/title still outrank body-only matches;
the 3-character minimum still gates (measured on the longest single required term, so `NOT` and short
stop-tokens don't defeat it). The parser carries terms verbatim; folding stays in the adapter SQL.

---

## §2 — Search profiles: an owner-scoped aggregate modelled on Workspaces

**Decision.** Create `search.profiles` and a `SearchProfile` aggregate that mirrors the shipped
`Workspace` (spec 013, migration V3) almost line-for-line: `id`, `owner_id`, `name` (1–60 chars),
`name_key` = `lower(trim(NFC(name)))`, a `definition` **jsonb** envelope, `created_at`, `updated_at`.
A **unique index on `(owner_id, name_key)`** enforces case-insensitive **per-user name uniqueness**;
`SaveProfile` performs an **upsert** keyed on it (re-saving a name updates in place — FR-013). The
`definition` is a **validated, versioned** envelope (`SearchDefinition` value object): query text +
filters + sort + selected columns, with a `version` field and a **size cap enforced in the
application layer** (as Workspaces caps its snapshot at 256 KB) — a profile definition is tiny, so a
small cap (e.g. 8 KB) is ample. A **per-user profile limit** (default 50) is enforced in `SaveProfile`
(`ProfileLimitReached`); tunable, not user-facing.

**Rationale.** Workspaces already solved "named, per-user, case-insensitive-unique, persisted config"
with a clean DDD shape (value object for the name, repository port, Dapper adapter, CRUD use cases,
endpoints). Reusing it verbatim minimises risk and review surface and keeps the codebase consistent.
Unlike a Workspace snapshot (opaque to the server), a profile definition **must be re-runnable**, so
it is a *typed, validated* contract — the server reconstructs a `SearchQuery`/`SearchFilters`/`sort`
from it and can reject a malformed one, rather than trusting an opaque blob.

**Alternatives considered.** (a) *Store the raw URL/query-string of the search* — rejected: brittle,
unversioned, and leaks transport shape into storage. (b) *Freeze the result set* — rejected by spec
(FR-013/scenario 7: a profile stores the definition, runs against the live catalog). (c) *Put
profiles under the existing `Shell` context beside Workspaces* — rejected: they are a search concern,
not a shell/layout concern; a dedicated `Search` context keeps ownership obvious (§4).

---

## §3 — Search history: append-only log, bucketed at read time, pruned at write time

**Decision.** `search.history` rows: `id`, `owner_id`, `definition` jsonb (same envelope as a
profile, minus the name), `query_key` (a stable hash/normalised form of the definition for dedupe),
`executed_at timestamptz`. **Dedupe:** `RecordSearch` coalesces an identical *consecutive* search by
comparing `query_key` with the owner's most-recent row and updating its `executed_at` instead of
inserting (FR-017). **Bucketing** is computed at **read time** in `GetHistory` from `executed_at`
relative to "now": **Today** (≥ start of today), **Last 7 days** (≥ now − 7 d, excluding Today),
**Last 30 days** (≥ now − 30 d, excluding the prior two). **Aging:** `RecordSearch` prunes the
owner's rows older than 30 days on each insert (cheap at this volume; no scheduler). A recording
happens only on a **committed** search (not per keystroke) — see §8.

**Rationale.** Read-time bucketing keeps rows simple and correct as time passes (a "Today" row rolls
into "Last 7 days" tomorrow with no migration of data). Prune-on-write avoids a background job for a
tiny table. Dedupe-consecutive (not global) matches the spec ("identical consecutive searches" —
FR-017) and keeps re-running the same search from cluttering the list. `query_key` also lets the
client highlight the currently-active history entry.

**Determinism note.** Bucketing and pruning need "now". `GetHistory`/`RecordSearch` take an injected
clock (the codebase's existing time abstraction) so bucket-boundary tests are deterministic — no
`DateTime.Now` in Domain/Application (matches the spec's determinism/zero-flakiness testing rule).

**Alternatives considered.** (a) *Persist a `bucket` column* — rejected: stale the moment time
advances. (b) *Nightly prune job* — rejected: over-engineered for a ≤30-day, per-user, tiny table.
(c) *Global dedupe across all history* — rejected: contradicts "consecutive" and would hide a
legitimately repeated-later search.

---

## §4 — A dedicated `Search` bounded context for per-user state

**Decision.** Put the three persisted concerns in a new **`Search` bounded context**:
`Domain/Search` (aggregates `SearchProfile`, `SearchHistoryEntry`, `ResultViewPreference`; value
objects `ProfileName`, `SearchDefinition`; repository ports), `Application/Search` (use cases),
`Infrastructure/Persistence` (Dapper repos), a `search` **schema**. The **read** side stays under
`Catalog` (the `SearchFiles` query use case and `IFileSearchReader`) because it composes catalog
permissions and reads catalog data.

**Rationale.** This mirrors how Workspaces got their own `Shell` context + schema rather than being
bolted onto `Catalog`. Profiles/history/preferences are per-user *search state*, not catalog
aggregates; giving them their own context keeps the catalog aggregate clean and makes the ownership
boundary explicit. The read use case legitimately stays in `Catalog` because it is a read model over
catalog data guarded by the catalog's `IFolderAccessEvaluator` — moving it would be churn for no gain.

**Alternatives considered.** (a) *Everything under `Catalog`* — rejected: pollutes the catalog
context with per-user UI state. (b) *Everything (incl. the read) under a new `Search` context* —
rejected: would relocate the delivered Sprint 13 read code and its tests for no functional benefit.

---

## §5 — Filters & sort map onto existing columns; only indexes are new

**Decision.** No new catalog columns. The four filters and the sortable/selectable columns read
columns that features 014/015/018 already provide:

| Concern | Column | Source |
| --- | --- | --- |
| Name filter / column | `catalog.files.name` (folded `search_name`) | 014 / V8 |
| Title filter / column | `catalog.files.title` (folded `search_title`) | 014 / V8 |
| **Date filter — Import** | `catalog.file_media.imported_at` | 015 / V5 |
| **Date filter — Air** | `catalog.files.air_at` | 018 / V7 |
| Duration filter / column | `catalog.file_media.duration_ms` | 015 / V5 |
| Format column | `catalog.file_media.format` | 015 / V5 |
| Status column | `catalog.files.status_id` → `catalog.statuses.code` | 013 / V4 |
| Author/editor/source/keywords columns | `catalog.files.*` + `catalog.file_keywords` | 018 / V8 |

`V9` adds btree indexes on `catalog.files (air_at)`, `catalog.file_media (imported_at)`, and
`catalog.file_media (duration_ms)` so range filters and column sorts stay fast at the ~10k tier.

**Rationale.** The date clarification resolved to **both** import and air date, user-selectable — both
already exist (`imported_at`, `air_at`); no schema addition, only indexing. Files without media (named
empty entries) have no `imported_at`/`duration_ms` and files without an air date have `air_at IS
NULL`; per FR-006/FR-007 they are **excluded from a range bounded on that field** (a `LEFT JOIN` +
`WHERE col BETWEEN …` naturally excludes NULLs) and, when sorting, ordered **NULLS LAST** (FR-011).

**Alternatives considered.** (a) *Materialise a denormalised search row with all filter/sort columns*
— rejected: unnecessary at this scale and duplicates state that generated columns/joins already serve
cheaply; the trigram GIN + three btrees cover it. (b) *Add a generic `created_at` to files for the
date filter* — rejected: import date (`imported_at`) is the meaningful "created" moment and already
exists; inventing a second timestamp would duplicate it.

---

## §6 — Result columns & sort: server sorts, client chooses columns

**Decision.** **Sort** is a server concern (it must apply before the top-25 cap), passed to the reader
as a neutral `SearchSort` (field enum ∈ {Relevance, Name, Title, ImportDate, AirDate, Duration,
Format, Status} + direction); when absent the reader uses the Sprint 13 relevance order. **Column
selection** is a presentation concern: the reader always returns the full permitted field set on each
`SearchHit`/`SearchResultDto`; the client shows/hides columns locally. The **standing** column+sort
choice persists per user in `search.result_view_preference` (`ResultViewPreference`); applying a
**profile** overrides it **transiently** (client view state only — the preference row is untouched,
FR-014).

**Rationale.** Sorting must be authoritative and pre-cap, so it belongs on the server; column
visibility is pure presentation, so shipping all fields and letting the client pick avoids a
round-trip per column change and keeps the endpoint stable. Persisting the standing view server-side
(not just localStorage) meets FR-012's "across sessions and devices". Transient profile application is
a client-state rule — the profile's view is applied to the live view model without writing the
preference — which is exactly the clarified behaviour and needs no server support beyond returning the
profile's stored columns/sort.

**Alternatives considered.** (a) *Client-side sort of the 25 returned rows* — rejected: sorting after
the cap would sort the wrong 25 (relevance-top rows, not date-top rows). (b) *Server-projected columns
(return only selected fields)* — rejected: adds request complexity and cache churn for no gain at 25
rows; permission-gating already governs which fields are populated.

---

## §7 — The ES swap seam survives: widen the port neutrally

**Decision.** Extend `IFileSearchReader.SearchAsync` to accept the neutral **DNF query** (§1),
**`SearchFilters`**, and **`SearchSort`** alongside the existing scope sets and limit — no SQL, no
Postgres types cross the boundary. `PostgresFileSearchReader` translates them; a future
`ElasticFileSearchReader` maps the same inputs to a `bool` query + range filters + sort. The existing
`SearchPortIsolationTests` architecture test (Application/Domain never reference the PG adapter) is
extended to cover the new types. `IFileSearchIndexer` stays a no-op (generated columns keep freshness;
FR-021). The `Search`-context repositories (profiles/history/preferences) are **ordinary Postgres
persistence, not the search engine**, and are intentionally **outside** the swap seam — they don't
move when the engine does.

**Rationale.** This is the user's standing directive (Sprint 13) preserved: the port remains the
single swap point. Widening it with three neutral parameters is the minimal change that keeps advanced
query/filter/sort engine-agnostic; the architecture test makes the boundary enforceable.

**Alternatives considered.** (a) *Two ports (one for terms, one for advanced)* — rejected: needless
duplication; one reader answers one query. (b) *Bypass the port for filters/sort via a Postgres-typed
method* — rejected: reintroduces exactly the coupling the directive forbids.

---

## §8 — Front end: extend the popup; record history on commit, not per keystroke

**Decision.** Extend the existing `SearchDialog` (shared shadcn `Dialog`) rather than add a surface.
The advanced query typing stays **as-you-type** (debounced ~300 ms, 3-char gate) for the *results*;
**history is recorded only on a committed search** — the user pressing Enter, activating a result, or
applying a filter/profile — so as-you-type keystrokes never flood history (FR-017 dedupe further
coalesces). Filters use shared `Select` (date-field picker) + range inputs with active-filter chips;
columns use a shared `Popover` checklist; results become a keyboard-navigable, sortable **table**;
profiles and history are lists within the dialog. Standing view preference is loaded once and written
on change; a profile's view is applied to local state only (transient). Duration is entered as
**mm:ss** and converted to ms/seconds for the API. All new strings are en+vi i18n; Vietnamese input
round-trips through operators, filters, and profile names.

**Rationale.** One surface (spec: "extends the same popup"), minimal new component surface, and a
commit-based history trigger that avoids both keystroke spam and a GET side-effect (recording is an
explicit `POST /api/search/history`, keeping the search GET idempotent). shadcn primitives keep it
within the front-end constitution (no bespoke overlays) and accessible via the Dialog's focus
management.

**Alternatives considered.** (a) *Record history server-side inside `GET /api/search`* — rejected: a
mutating side-effect on a GET, and it would record every debounced keystroke. (b) *A separate advanced
"page"* — rejected by spec (single popup surface). (c) *Persist columns/sort only in localStorage* —
rejected: fails FR-012 cross-device.

---

## §9 — Performance: one lightweight spike (Principle V)

**Decision.** Before "done", run a short spike loading ~10k Vietnamese-inclusive sample rows and
measuring: a two-group `OR` boolean query, a query + date-range + duration-range filter, and a
sort-by-column, each against the trigram GIN + the three new btree indexes, confirming SC-006 (95% <
1 s). If OR-expansion of many groups is a risk, cap the number of OR-groups (documented) rather than
regress latency.

**Rationale.** Sprint 13 spiked Vietnamese folding + as-you-type latency; the *new* risk this sprint
is boolean-OR fan-out and pre-cap sorting. A focused measurement de-risks the budget without a full
load-test, matching Principle V ("set the threshold via a spike before the feature is done").

**Alternatives considered.** *Skip the spike and rely on Sprint 13's numbers* — rejected: OR-expansion
and sort are new query shapes not covered by the quick-search spike.
