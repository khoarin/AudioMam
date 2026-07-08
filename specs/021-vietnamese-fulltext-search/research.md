# Research: Full-text Search (Vietnamese)

**Feature**: 021-vietnamese-fulltext-search · **Date**: 2026-07-08

Resolves the open technical decisions for Sprint 13. The behavioural questions were settled in the
spec's Clarifications (diacritic folding, substring, as-you-type, ≤~5 s freshness, 3-char minimum,
top-25 cap, name/title-weighted ranking); this document decides **how** to serve them.

## §1 — Search shape: read model behind a port, not an aggregate

**Decision**: Model search as a read-only **query** use case (`SearchFiles`) over an optimized read
model reached through a port (`IFileSearchReader`). No new domain aggregate; the catalog (`FileEntry`
+ folder permissions) stays the single source of truth. Search reads, never writes.

**Rationale**: Constitution §VI permits reads to bypass aggregates with optimized read models, and
the codebase already does this for browsing (`IFolderContentReader`/`FolderContentReader`). Search is
a projection/query, so an aggregate would be wrong (nothing is consistency-bounded here). The spec's
own entity note requires the index "never a source of truth that could diverge from the catalog's
permission and liveness rules" — a read model derived from the catalog rows satisfies that by
construction.

**Alternatives considered**: A `SearchIndexEntry` aggregate (rejected — invents an owner for data the
catalog already owns, risks divergence). Querying the domain repositories and filtering in memory
(rejected — cannot rank or scale, defeats the point of an index).

## §2 — Engine: PostgreSQL `pg_trgm` + `unaccent`, not native FTS, not a separate engine

**Decision**: Serve substring, diacritic-folded matching with the **`pg_trgm`** trigram extension
(GIN indexes accelerating `ILIKE '%term%'`) over **`unaccent`-normalized, lower-cased** text. Do
**not** use PostgreSQL's native `tsvector`/`tsquery` FTS, and do **not** stand up Elasticsearch now.

**Rationale**:
- **Substring is the deciding requirement (FR-003a).** `tsvector`/`tsquery` is lexeme-based — it
  matches whole words + prefixes, so `am` would not match inside `programme`. That fails the
  clarified substring behaviour. `pg_trgm` + `ILIKE '%..%'` matches anywhere in the text and is
  index-accelerated by a GIN trigram index — the correct Postgres tool here.
- **The 3-char minimum aligns with trigrams.** `pg_trgm` decomposes text into 3-character grams, so
  index-backed substring search is most effective at ≥3 chars — precisely the FR-013 threshold. The
  two decisions reinforce each other (the minimum is what keeps substring queries index-efficient).
- **Scale is tiny (~10k rows).** A trigram GIN index answers these queries in single-digit ms
  locally; Elasticsearch would add an operational service, a sync pipeline, and a second security/
  permission surface for no performance gain at this scale.
- **Permission + freshness consistency (the real ES tax).** Visibility is folder-inherited group
  grants (§4); in Postgres it is a filter in the same query against live rows. A separate engine
  forces denormalizing permissions into the index and re-syncing on every grant change, plus an
  eventual-consistency window — exactly the divergence the spec forbids. One store avoids all of it.
- **Fits the stack** — Dapper/Npgsql on PostgreSQL already; `unaccent`/`pg_trgm` are stock contrib
  extensions enabled by a Flyway migration (§VI). No new application dependency.

**Alternatives considered**: **Native FTS (tsvector)** — rejected, no substring. **Elasticsearch/
OpenSearch now** — rejected at this scale for the operational, permission-sync, and freshness costs
above; kept as a **future swap** (§6) per the user directive. **`LIKE` without a trigram index** —
rejected, sequential scan per keystroke under as-you-type would blow SC-003 as the catalog grows.

## §3 — Normalization & index layout: IMMUTABLE wrapper + STORED generated columns

**Decision**:
- Create an **IMMUTABLE** SQL wrapper `catalog.f_unaccent(text)` that calls `unaccent('unaccent', $1)`
  with an explicit dictionary (the stock `unaccent` function is only STABLE, so it cannot be indexed
  directly; the pinned-dictionary wrapper is the standard way to make it index-safe).
- Add **STORED generated columns** to `catalog.files` holding `lower(catalog.f_unaccent(col))` for
  `name`, `title`, `description`, `author`, `editor`, `source`; add the same normalized column to
  `catalog.file_keywords.keyword`. Build a **GIN `gin_trgm_ops`** index on each.
- Matching queries `WHERE <normcol> LIKE '%' || <normterm> || '%'`, where `normterm =
  lower(f_unaccent(term))` computed in the adapter/SQL.

**Rationale**: Generated columns are maintained by PostgreSQL **inside the writing transaction**, so
the search text is always consistent with the row and becomes searchable the instant the write
commits — no trigger, no async job, no separate table (§5 freshness for free). Generated columns
require an IMMUTABLE expression, which the wrapper provides. Keywords live in a child table, so they
get their own normalized column + trigram index and are matched via an `EXISTS` sub-query. Storing
the normalized form (rather than normalizing at query time) is what lets the GIN index do the work.

**Vietnamese correctness (Principle V spike)**: The default `unaccent` dictionary folds Latin
diacritics including Vietnamese vowel marks and `đ`→`d`. This is asserted, not assumed — the spike
runs the diacritic/case/substring matrix over the Vietnamese sample entries (`Thu Âm`, `Buổi Sáng`,
`Đài`, …) and confirms both the diacritic-stripped and diacritic-typed forms match before the feature
is "done". If any Vietnamese glyph folds wrongly, a small custom rules addition to the wrapper's
dictionary is the fallback (documented in the migration).

**Alternatives considered**: **Nondeterministic ICU collation (strength=primary)** for accent/case
folding — rejected: `LIKE`/`pg_trgm` do not work with nondeterministic collations, so it cannot serve
substring. **Normalize at query time (`lower(f_unaccent(col))` in the WHERE without a stored column)**
— rejected: not index-sargable, forces a scan. **A separate `catalog.file_search` table maintained by
triggers** — rejected as unnecessary given generated columns cover the same-row fields; keywords stay
in their child table.

## §4 — Permission scoping: compose folder-id sets from the existing evaluator

**Decision**: The `SearchFiles` use case resolves the actor's visibility **once per query** using the
existing `IFolderAccessEvaluator` over the folder tree (depth ≤ 3, few folders), producing two sets:
`browsableFolderIds` and `readableFolderIds`. It passes both to `IFileSearchReader`. The reader:
- returns a file only if its folder ∈ `browsableFolderIds` (FR-009 presence rule) and the file is
  live and in a live folder (FR-010);
- counts a match on a **detail field** (title, description, author, editor, source, keywords) only
  where the folder ∈ `readableFolderIds`; a **name** match counts with browse alone;
- withholds detail fields in the result row for browse-only folders (mirrors 015 FR-005).

Activation re-checks access in the existing per-file/folder read path (FR-009), so a stale result
cannot grant entry.

**Rationale**: The Sprint 8 model resolves rights by walking folder→root to the first folder with
grants — not a simple JOIN. Computing effective rights in the use case via the one existing evaluator
keeps a **single visibility authority** (search adds no new access path) and turns the reader's job
into a set-membership filter, which is trivial and correct. Matching detail fields only where readable
prevents search from leaking read-protected content (a browse-only user learning "a file whose
description contains X exists"). Folder counts are tiny, so resolving the sets per query is cheap.

**Alternatives considered**: A recursive-CTE permission JOIN inside the search SQL — rejected: it
would re-implement the grant-chain evaluation in SQL, duplicating (and risking divergence from) the
domain's authority. Post-filtering an over-fetched candidate list per row via the evaluator —
rejected: unbounded candidate fetch when the user lacks broad access; the precomputed set is simpler
and bounded.

## §5 — Freshness: immediate via generated columns (well inside ≤~5 s), non-blocking

**Decision**: Rely on the STORED generated columns (§3): every catalog mutation that already writes
`catalog.files`/`catalog.file_keywords` (create, import, metadata edit, rename, move, status change,
trash, restore, folder delete-cascade) updates the normalized search columns in the **same
transaction**. No additional indexing step for the Postgres backend.

**Rationale**: This satisfies FR-011 with margin — a change is findable on commit (≪ 5 s) — and is
"non-blocking" in the practical sense the spec means: index maintenance is part of the normal write,
adding negligible cost at this scale, with no separate pipeline that could lag or fail. Trashed/
deleted rows drop out because the reader filters `is_deleted`/live-folder (FR-010), not because of
re-indexing.

**Alternatives considered**: An async outbox/worker re-indexing job — rejected for Postgres
(unnecessary complexity; generated columns already give better freshness). **Retained** conceptually
for the ES swap (§6), where push indexing *is* needed — hence the optional indexer seam.

## §6 — Elasticsearch-swappable design (user directive)

**Decision**: Make search replaceable without touching Application/Domain/Api via two seams:
1. **Query seam — `IFileSearchReader`** (Application-owned port). Contract is technology-neutral:
   `SearchAsync(IReadOnlyList<string> terms, IReadOnlySet<Guid> browsableFolderIds, IReadOnlySet<Guid>
   readableFolderIds, int limit, CancellationToken)` → ranked `SearchHit` list (fileId, folderId,
   name, title?, matched-field weight, whether detail is permitted). `PostgresFileSearchReader`
   implements it now; a future `ElasticFileSearchReader` implements the same interface. DI wires one
   or the other — swapping is a **one-line composition-root change**.
2. **Indexing seam — `IFileSearchIndexer`** (optional projection port). Postgres binds
   `NoOpFileSearchIndexer` (generated columns need no push). A future ES adapter binds a real indexer
   driven by the catalog's domain events (§IX) / an outbox, preserving the FR-011 freshness contract
   for a store that does not share the catalog's transaction.

An **architecture test** (`SearchPortIsolationTests`) asserts `AudioMam.Application`/`AudioMam.Domain`
carry no reference to the Postgres search adapter, guarding the seam (constitution §XIII "protect the
boundaries").

**Rationale**: The user explicitly requires PostgreSQL first with a clean path to Elasticsearch. The
port is the swap point; the read-model boundary already exists in this codebase (`IFolderContentReader`),
so this is idiomatic, not speculative gold-plating. The neutral contract deliberately expresses
*visibility as folder-id sets* (not SQL) and *ranking as a field-weight enum* (not a Postgres score),
so an ES adapter can honor the same semantics (field boosts, filters) natively. Cost is one interface
+ one no-op + one architecture test — recorded in the plan's Complexity Tracking.

**Alternatives considered**: Inlining Postgres SQL in the use case — rejected: guarantees an
Application/Domain rewrite at swap time (the rework the directive exists to prevent). A heavier
"search abstraction framework" — rejected as over-engineering; one query port + one optional indexer
port is the minimum that makes the swap a configuration change.

## §7 — Ranking & multi-term semantics

**Decision**: Split the query on whitespace into terms (NFC-normalized, folded). **All terms must
match** (implicit AND, FR-003) — each term must be found in at least one *visible* searched field of
the file. Rank by a **field-weight score**: a match in `name`/`title` contributes a high weight, a
match only in the other fields a low weight; sum across terms, with `similarity()`/exactness as a
tie-break so an exact diacritic/case match ranks ≥ a folded one (FR-004). De-duplicate to one row per
file (multi-field matches raise weight, never duplicate). `LIMIT 26` and report `hasMore = rows > 25`
for the top-25 cap + "more exists" hint (FR-012).

**Rationale**: Directly encodes the clarified ranking and multi-term rules in SQL the trigram indexes
support. Fetching 26 to detect "more" avoids a second `COUNT(*)` query. Operator syntax (AND/OR) is
Sprint 14; typed operators are treated as literal text this sprint (FR-003).

**Alternatives considered**: `word_similarity`/ranked `%` threshold only — kept as the tie-break but
insufficient alone for field weighting. A full `ts_rank` — N/A (not using tsvector).

## §8 — Front-end: mockup-driven search box in the folder panel → search popup

**Decision**: Follow the product mockup (`docs/mockup/edit-page.html`, the left `<aside>`): the search
entry is a **box at the top of the folder panel**, not a docked panel. Concretely:
- **`SearchBoxTrigger`** renders inside `FolderTreeDockPanel` (and the standalone `FolderTreePanel`),
  above the tree, only when the `Search` flag is on. It reproduces the mockup pill — a rounded field
  (search icon + muted "Tìm file…"/"Find file…" placeholder). It is a **button** (not a live input):
  activating it (click or keyboard) opens the popup.
- **`SearchDialog`** is the search popup, built on the shared shadcn **`Dialog`** (already in
  `components/ui/dialog.tsx`) — so focus trap/return, Escape, and click-away dismissal come for free
  and accessibly (FR-001 dismissal, front-end a11y rules). It hosts `SearchInput` (autofocused,
  debounced ~300 ms) and `SearchResultList`.
- A debounced query value drives a TanStack Query whose key includes the debounced term and whose
  `enabled` is `term.trim().length >= 3` (FR-001/FR-013) — below 3 chars no request fires and a hint
  shows. Render explicit **empty / loading / no-results / error** states inside the popup; a fetch
  error is contained to the popup and never affects the rest of the app (FR-014). Result rows show
  name, title, and containing folder (FR-005), keyboard-navigable; activating a row **closes the
  popup** and calls the existing folder-select + reveal path (FR-006).
- The registered **`search` dock panel is removed** from `panelRegistry` and the default layout
  (the mockup has no such panel); affected shell tests (ViewMenu, defaultGroups, panels-in-regions,
  WorkspaceShell.structure) are updated in the same change.

**Mockup styling reference** (to reproduce with Tailwind v4 tokens / shadcn, not inline styles):
rounded container (~`rounded-lg`), hairline border (mockup `0.5px` → the app's `border` token),
small padding (`px-2 py-1`), `gap` between a ~13px muted search icon and ~12px muted placeholder
text, sitting above the "Thư mục" (Folders) group. Use the design-system tokens
(`text-muted-foreground`, `border`, `bg-card`) — no hard-coded colors.

**Rationale**: The user directive and the mockup both put search in the folder panel as a popup
launcher, not a dock panel — this matches how the real product presents it and removes an unused
placeholder. Reusing the shared `Dialog` keeps it accessible and on-design-system with no bespoke
overlay code. Debounce + 3-char `enabled` gate keeps as-you-type query volume and backend load
bounded (server state stays in TanStack Query, no manual fetch effects — front-end constitution).

**Alternatives considered**: A docked `SearchDockPanel` filling the registered placeholder — rejected:
contradicts the mockup and the user's explicit instruction (search is a popup off the folder panel). A
non-modal inline results dropdown under the box (combobox/`Popover`) — viable and closer to a pure
"typeahead", but the mockup and "show pop up" instruction indicate a modal search surface; the shadcn
`Dialog` gives the strongest accessibility for free, so it is chosen (a `Popover`/`Command` combobox
remains an easy future refinement if a lighter inline surface is wanted). Search-on-submit — rejected
by clarification (as-you-type). Client-side filtering of a prefetched catalog — rejected: does not
scale to 10k, cannot apply server-side permissions, and would duplicate ranking.
