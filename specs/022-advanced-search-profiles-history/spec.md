# Feature Specification: Advanced Search, Profiles, History & Result Customization (Sprint 14)

**Feature Branch**: `022-advanced-search-profiles-history`

**Created**: 2026-07-08

**Status**: Draft

**Input**: User description: "do sprint 14" (Sprint Plan v2.1 — Phase R3, Sprint 14: Advanced search, Profiles, History & Result customization. Work: boolean AND/OR; filter by title/duration/name/date; search profiles; history (today/7d/month); customize & sort result columns. Test: "A AND B" + date filter; save profile → reuse; history buckets; sort columns. Dep: S13. → milestone R2 — browse + search complete.)

## Clarifications

### Session 2026-07-08

- Q: Which structured filters must Sprint 14 deliver as required filters — should any facets beyond the plan's four be promoted? → A: Just the plan's four (name, title, date range, duration range). The broader facets (folder, format, status, owner) remain selectable result columns only this sprint; they are not required filters (FR-005).
- Q: Which date does the date-range filter apply to? → A: Both — the filter targets both the import date (feature 015 media, `imported_at`) and the air/broadcast date (feature 018, `air_at`), and the user picks which date field the range applies to (FR-006).
- Q: How deep is the boolean query grammar this sprint? → A: Flat grammar — `AND`/`OR`/`NOT` plus quoted phrases, no parenthesised grouping; fixed documented precedence where `AND` binds tighter than `OR` and `NOT` binds tightest (FR-004).
- Q: How are the history time buckets defined and what is retained? → A: Rolling windows — Today, Last 7 days, Last 30 days — with entries older than ~30 days aged out (FR-016/FR-017).
- Q: When a profile carrying its own column/sort setup is applied, how does it interact with the user's persisted column/sort preference? → A: Transient — the profile's layout applies only while that profile is active; the user's standing per-user preference is untouched and returns on the next plain (non-profile) search (FR-012/FR-014).
- Q: Must a user's profile names be unique? → A: Yes — unique per user; saving under an existing name updates (upserts) that profile rather than creating a duplicate (FR-013).

## User Scenarios & Testing *(mandatory)*

Sprint 13 gave users their first way to **find** content: a single search box in the folder panel that opens a modal popup and, as they type, returns the files whose descriptive metadata matches — Vietnamese-correct, permission-scoped, ranked, capped at the top 25. It is deliberately a *quick* search: one box, all-terms-required, a fixed result presentation, no memory. That is enough to locate a file you can describe in a word or two, but it runs out of power the moment a producer needs to be precise ("programmes about flooding **but not** the 2020 archive"), to constrain by a property rather than a word ("only files **longer than 10 minutes**, aired **last week**"), to work the same rich query again tomorrow without retyping it, or to see the results the way *they* want to read them (sorted by air date, showing duration and status). Sprint 14 turns the quick search into a **capable search**: it adds query power, remembered searches, and result control on top of the exact same popup — completing the R2 "browse + search" milestone.

This sprint extends the Sprint 13 **search popup** (it does **not** introduce a second search surface) along four lines. **(1) Advanced query:** the search box gains **boolean operators** — explicit `AND`, `OR`, `NOT`, and quoted phrases — layered on the implicit all-terms behaviour it already has, so a user can combine and exclude terms precisely. **(2) Structured filters:** alongside the text box, the popup offers **filters that constrain by property rather than by word** — file **name**, **title**, a **date** range, and a **duration** range — which narrow the text results (or stand on their own). **(3) Search profiles:** a user can **save** a fully configured search — its query, its filters, and its result-column setup — under a name, then **recall** it later in one action, so a routine search is set up once, not rebuilt each time. **(4) History & result customization:** the popup keeps a **history** of the searches the user has run, grouped into **Today / Last 7 days / Last 30 days** buckets so a recent search can be re-run without retyping; and the result list becomes **customizable** — the user chooses **which columns** are shown and **sorts** the results by any of them (e.g. by date or duration, ascending or descending).

The primary actor is the same authorized Web-client user as Sprint 13. Everything this sprint adds is **built on and bounded by the Sprint 13 foundation**: it searches the same descriptive metadata corpus (name, title, description, author, editor, source, keywords — features 014 and 018) plus the structured properties needed for the new filters and columns (duration, dates, status, format, folder); it obeys the same Sprint 8 group-based, folder-inherited permission model as the sole authority on visibility; it inherits the same near-real-time freshness contract; and it sits behind the same `Search` feature flag so it never destabilises shipped browse/open/edit flows. Profiles and history are **new per-user persisted data** and are the only genuinely new state this sprint introduces. Verification uses the project's standard sample content, extended with Vietnamese-language entries per constitution Principle II.

**Explicitly out of scope this sprint (later work):** full-text search of audio *content*/transcripts (depends on the Vietnamese STT stream); **sharing** profiles between users or team/global saved searches (profiles are private this sprint); saved **alerts**/notifications that run a profile on a schedule; deep result pagination beyond a raised cap; and any change to the underlying matching semantics (diacritic/case folding, substring matching, field weighting) established in Sprint 13, which carry forward unchanged.

### User Story 1 - Combine and exclude terms with boolean operators and property filters (Priority: P1)

A user needs to be precise. In the search popup they type a query using operators — `bão AND lũ NOT 2020` — and/or set one or more **filters**: constrain by file **name** or **title**, restrict to a **date range**, restrict to a **duration range** (e.g. only files longer than 10 minutes). The result list updates to only the files that satisfy **both** the text query **and** every active filter, still ranked and still permission-scoped exactly as Sprint 13 defined. A clear indicator shows which filters are active, and the user can clear any one filter or all of them to widen the search again.

**Why this priority**: This is the sprint's headline capability and its stated acceptance test ("'A AND B' + date filter"). It is the reason quick search needed a successor: the ability to narrow precisely. It is independently valuable and demonstrable on its own — even with no profiles, history, or column control, boolean operators plus filters is a complete, shippable increment of "capable search," and everything else this sprint builds on the queries it produces.

**Independent Test**: Seed files with distinct terms, dates, and durations. Run queries mixing `AND`/`OR`/`NOT` and quoted phrases and confirm the returned set matches boolean expectations exactly (a `NOT` term excludes; `OR` widens; implicit adjacency still requires all bare terms). Then apply a date-range filter and a duration-range filter, alone and combined with a text query, and confirm results are exactly the intersection — files outside the range are excluded, files inside and matching the text remain, ranking and permission scoping unchanged.

**Acceptance Scenarios**:

1. **Given** files where some contain both `bão` and `lũ` in searched metadata and some contain only one, **When** the user searches `bão AND lũ`, **Then** only files containing **both** terms are returned; **When** they search `bão OR lũ`, **Then** files containing **either** term are returned.
2. **Given** files matching `bão`, some of which also mention `2020`, **When** the user searches `bão NOT 2020`, **Then** files matching `bão` but not `2020` are returned and those mentioning `2020` are excluded.
3. **Given** a multi-word phrase, **When** the user wraps it in quotes (`"thu âm buổi sáng"`), **Then** only files where those words occur as a contiguous phrase match, whereas the unquoted words match by the implicit all-terms rule.
4. **Given** a set of matching files with varied dates, **When** the user sets a date-range filter, **Then** only files whose relevant date falls inside the range remain in the results; files outside it are removed even if their text matches.
5. **Given** matching files of varied length, **When** the user sets a duration filter (e.g. minimum 10 minutes), **Then** only files whose duration falls in the range remain.
6. **Given** a text query and one or more active filters together, **When** the search runs, **Then** results are exactly the files satisfying the query **and** all filters, ranked and permission-scoped per Sprint 13; **When** the user clears a filter, **Then** results widen accordingly and the active-filter indicator updates.
7. **Given** an unrecognised or malformed operator usage, **When** the query runs, **Then** the popup degrades gracefully to a sensible interpretation (e.g. treating a stray operator as literal text) rather than erroring, and communicates what it did.

---

### User Story 2 - Customize and sort the result columns (Priority: P2)

A user reads results on their own terms. From the search popup they choose **which columns** the result list shows — from an available set of the file's identifying and structured properties (name, title, folder, date, duration, format, status, and the descriptive fields) — and they **sort** the results by any shown column, ascending or descending (e.g. newest first by date, or longest first by duration). Their chosen columns and sort persist for their next search, so the presentation they prefer is not re-set every time.

**Why this priority**: Advanced queries and filters (P1) produce richer, larger, property-varied result sets; being able to sort by date or duration and to surface the columns that matter is what makes those results usable rather than just correct. It ranks below P1 because it refines the presentation of results that P1 must first produce, and it is independently testable against any non-empty result list.

**Independent Test**: Run a search returning several files with differing dates and durations. Toggle individual columns on and off and confirm the list shows exactly the selected columns. Sort by a column ascending and descending and confirm the row order matches the values in that column. Re-open the popup / run another search and confirm the chosen columns and sort order are retained.

**Acceptance Scenarios**:

1. **Given** a result list, **When** the user opens the column-customization control and enables the `duration` and `date` columns and disables another, **Then** the result rows show exactly the enabled columns.
2. **Given** results with differing dates, **When** the user sorts by the date column descending, **Then** rows are ordered newest-first; **When** ascending, oldest-first.
3. **Given** results sorted by a chosen column, **When** relevance (Sprint 13 ranking) would otherwise order them, **Then** the user's explicit sort takes precedence while it is active, and clearing the sort returns to relevance order.
4. **Given** a customized column/sort setup, **When** the user runs a new search or reopens the popup, **Then** their column selection and sort order are retained (persisted for the user) rather than reset to the default.
5. **Given** a column whose value is absent for some files (e.g. a file with no duration), **When** sorting by it, **Then** those rows are ordered predictably (e.g. grouped at the end) and never cause an error.

---

### User Story 3 - Save a configured search as a profile and reuse it (Priority: P3)

A user who runs the same rich search repeatedly saves it once. After building a query (operators + filters) and arranging the result columns, they **save it as a named profile** ("Thời sự tuần này — dài > 10′"). Later they **pick that profile** from a list and the popup restores the whole configuration — the query text, every filter, and the column/sort setup — and runs it, in one action. They can **rename** and **delete** their profiles. Profiles are private to the user this sprint.

**Why this priority**: It removes repeated setup cost for power users and is the sprint's "save profile → reuse" acceptance test, but it depends on P1 (and benefits from P2) existing to have something worth saving. It is a convenience layer over the query capability rather than the capability itself, so it ranks below both.

**Independent Test**: Build a search with operators, at least one filter, and a non-default column/sort setup. Save it under a name. Clear the popup (or start a fresh session), then select the saved profile and confirm every element — query text, each filter, column selection, and sort — is restored exactly and the search runs. Rename the profile and confirm the new name is shown; delete it and confirm it disappears and no longer applies. Confirm a second user does not see the first user's profiles.

**Acceptance Scenarios**:

1. **Given** a fully configured search (query + filters + columns/sort), **When** the user saves it as a named profile, **Then** it appears in their profile list under that name.
2. **Given** a saved profile, **When** the user selects it, **Then** the popup restores the exact query text, all filters, and the column/sort configuration and runs the search, producing the same results those settings would produce now.
3. **Given** a saved profile, **When** the user renames it, **Then** the list shows the new name and the configuration is unchanged; **When** they delete it, **Then** it is removed from the list and can no longer be applied.
4. **Given** an existing profile named `X`, **When** the user saves a different configuration under the same name `X`, **Then** the existing profile is updated (upserted) in place — no duplicate `X` appears in the list.
5. **Given** a profile whose saved column/sort layout differs from the user's standing preference, **When** the user applies the profile and then runs a plain (non-profile) search, **Then** the profile's layout applied only while the profile was active and the user's standing column/sort preference is restored (unchanged).
6. **Given** two users, **When** each saves profiles, **Then** neither sees the other's profiles (profiles are per-user and private this sprint).
7. **Given** a profile saved earlier whose query would now return different files because the catalog changed, **When** it is applied, **Then** it runs the saved *query* against the current catalog (a profile stores the search definition, not a frozen result set) and respects current permissions and liveness.

---

### User Story 4 - Re-run a recent search from time-bucketed history (Priority: P4)

A user recalls a search they ran but did not save. The popup keeps a **history** of the searches they have executed, presented in **time buckets — Today, Last 7 days, Last 30 days** — most-recent first. They pick one and the popup restores that query (and its filters) and runs it again, without retyping. They can clear their history.

**Why this priority**: History is a low-effort recall aid that captures the many searches a user never bothers to formalise as a profile; it is the sprint's "history buckets" acceptance test. It ranks last because it is the most incidental of the four capabilities — pure convenience over queries P1 already makes — and the sprint delivers value without it.

**Independent Test**: Run several distinct searches across simulated time points. Open the history view and confirm entries appear under the correct Today / Last 7 days / Last 30 days buckets, ordered most-recent-first, with identical consecutive searches not duplicated. Select a history entry and confirm the query and filters are restored and re-run. Clear history and confirm it empties.

**Acceptance Scenarios**:

1. **Given** the user has run several searches, **When** they open the history view, **Then** past searches are listed grouped into **Today**, **Last 7 days**, and **Last 30 days** buckets, most-recent first.
2. **Given** a history entry, **When** the user selects it, **Then** the popup restores that query and its filters and runs it against the current catalog.
3. **Given** the user runs the identical search twice in a row, **When** history is shown, **Then** it is not duplicated (history dedupes or coalesces repeats) so the list stays useful.
4. **Given** history exists, **When** the user clears it, **Then** the history is emptied and no past searches remain listed.
5. **Given** history is per-user, **When** another user views history, **Then** they see only their own searches.

---

### Edge Cases

- What happens when a query mixes operators and bare terms (`thu âm AND "bản tin" báo`)? → Bare terms keep the Sprint 13 implicit all-terms behaviour; explicit operators apply between the operands they join; quoted spans match as contiguous phrases. The interpretation is deterministic and, where ambiguous, documented and consistent.
- What happens with a dangling or doubled operator (`bão AND`, `AND lũ`, `bão OR OR lũ`)? → The query is repaired to a sensible interpretation (ignore/treat the stray operator as literal) and runs; it never surfaces as an error or an empty crash state.
- What happens when a filter alone is set with an empty text box (e.g. only a duration range, no words)? → The filter runs on its own, returning all permitted files in that range (subject to the minimum-query rules where a text term is present); a filters-only search is valid.
- What happens when a date or duration range is inverted (from > to) or partially filled (only a lower bound)? → An open-ended range is honoured (lower-bound-only means "≥ x"); an inverted range is corrected or reported as empty rather than erroring.
- What happens when a `NOT`/exclusion removes every result? → A clear empty-result state is shown (as in Sprint 13), distinct from an error and from a stale prior list.
- What happens when the user sorts by a column and then changes the query? → The chosen sort persists across the new query where the column still applies; relevance ordering resumes only when the user clears the explicit sort.
- What happens when a saved profile references a column or filter that later becomes unavailable, or a permission change hides files it would return? → The profile applies what still applies and ignores what does not, without error; permission filtering is always re-evaluated at run time, so a profile never exposes newly-restricted content.
- What happens when history/profile storage grows large? → History is bounded (recent entries retained; older ones aged out beyond the supported buckets) and profiles have a sane per-user limit; neither degrades search responsiveness.
- What happens to profiles/history when the catalog changes (files trashed, moved, re-permissioned)? → They store search *definitions*, not results; every recall runs against the live, permission-filtered catalog per the Sprint 13 freshness and permission contracts.
- What happens if the search subsystem or the profile/history store is unavailable? → Search degrades to at least the Sprint 13 quick behaviour where possible, or reports a clear contained failure inside the popup; the rest of the application is unaffected and the feature flag can disable the whole surface (Principle III).

## Requirements *(mandatory)*

### Functional Requirements

**Advanced query — boolean operators**

- **FR-001**: The search popup's query input MUST support **boolean operators** layered on the Sprint 13 implicit all-terms behaviour: explicit `AND` (both operands required), `OR` (either operand), and `NOT`/negation (exclude the operand). Bare adjacent terms continue to behave as implicit-AND (all required), so Sprint 13 queries keep their meaning. Operator matching for the term operands MUST reuse the Sprint 13 semantics unchanged — diacritic- and case-insensitive, substring, field-weighted.
- **FR-002**: The query input MUST support **quoted phrases**: a double-quoted span matches those words as a contiguous phrase (still diacritic-/case-folded), distinct from the same words unquoted (which match by implicit-AND).
- **FR-003**: Operator parsing MUST be **robust and non-fatal**: malformed, dangling, or repeated operators MUST be repaired to a deterministic, documented interpretation (e.g. a stray operator treated as literal text) and the search MUST still run — a query MUST never fail with an error because of operator syntax.
- **FR-004**: The grammar is **flat**: the supported operators are `AND`, `OR`, and `NOT` plus quoted phrases, with **no parenthesised grouping** this sprint. Precedence is fixed and documented — `NOT` binds tightest, then `AND`, then `OR` (so `a OR b AND c` means `a OR (b AND c)`) — so the same query always yields the same interpretation.

**Structured filters**

- **FR-005**: The search popup MUST offer exactly these **structured filters** that constrain results by property rather than by matched word: file **name**, **title**, a **date range**, and a **duration range** (the four the sprint plan names, per clarification). The broader structured facets (folder, format, status, owner) are NOT required filters this sprint — they are selectable result **columns** only (FR-010). Filters MUST be combinable with each other and with the text query; the result set MUST be exactly the files satisfying the text query **and** every active filter.
- **FR-006**: The **date** filter MUST let the user choose which date field the range applies to — **both** the file's import date (feature 015 media, `imported_at`) and its air/broadcast date (feature 018, `air_at`) MUST be selectable targets (per clarification). It MUST accept a range (from/to), MUST honour open-ended bounds (lower-only = "on or after", upper-only = "on or before"), and MUST handle an inverted or empty range gracefully (corrected or reported as empty, never an error). A file lacking the selected date (e.g. no air date) MUST be handled predictably — excluded from a range bounded on that field rather than erroring.
- **FR-007**: The **duration** filter MUST accept a numeric range (min/max) over the file's audio duration, with the same open-ended-bound and graceful-invalid-range handling as the date filter; files with no duration MUST be handled predictably (excluded from a duration-bounded search rather than erroring).
- **FR-008**: The popup MUST clearly indicate **which filters are active**, and the user MUST be able to **clear any single filter or all filters**, with results widening accordingly. A filters-only search (filters set, text box empty) MUST be valid and MUST return the permitted files matching the filters.
- **FR-009**: Filters and boolean queries MUST NOT change the Sprint 13 **ranking, permission scoping, freshness, result cap, or minimum-query** rules; they narrow the candidate set that those rules already govern. Permission scoping (Sprint 8 model) remains the sole visibility authority and MUST be re-checked on result activation.

**Result customization — columns & sort**

- **FR-010**: The result list MUST let the user **choose which columns are displayed** from an available set drawn from the file's identifying and structured properties — at minimum name, title, folder, date, duration, format, status, and the descriptive fields (author/editor/source/keywords) — subject to the permission rules (a column MUST NOT expose detail the read-permission rules withhold).
- **FR-011**: The user MUST be able to **sort results by any displayed column**, ascending or descending. An explicit sort MUST take precedence over relevance ordering while active; clearing it MUST restore Sprint 13 relevance order. Sorting MUST place missing/absent values predictably (e.g. grouped last) and never error.
- **FR-012**: The user's **column selection and sort order MUST persist** for the user across searches and sessions (per-user preference), rather than resetting to the default each time; the Sprint 13 fixed default remains the starting point for a user who has customised nothing. Applying a **profile** whose saved layout differs from this standing preference MUST NOT overwrite the standing preference — the profile's layout is transient and applies only while that profile is active (per clarification; see FR-014).

**Search profiles (new per-user data)**

- **FR-013**: A user MUST be able to **save a fully configured search as a named profile**, capturing the query text (including operators), all active filters, and the column/sort configuration. Saving MUST require a name and MUST store the search **definition**, not a frozen result set. Profile names MUST be **unique per user**: saving under an existing name MUST update (upsert) that profile rather than create a duplicate (per clarification).
- **FR-014**: A user MUST be able to **list, apply, rename, and delete** their profiles. Applying a profile MUST restore the exact saved configuration into the popup and run the search against the **current** catalog, honouring current permissions and liveness (a profile MUST NOT resurrect trashed/hidden files). Applying a profile MUST be **transient with respect to the standing column/sort preference** (FR-012): the profile's layout applies only while that profile is active and the user's persisted preference returns on the next plain (non-profile) search (per clarification).
- **FR-015**: Profiles MUST be **private to the user** this sprint — a user MUST NOT see or apply another user's profiles. Sharing, team, or global profiles are out of scope. A sane per-user profile limit MUST be enforced to bound storage.

**Search history (new per-user data)**

- **FR-016**: The popup MUST record the searches a user runs into a **per-user history** and present it grouped into **rolling** time buckets — **Today**, **Last 7 days**, and **Last 30 days** (per clarification) — most-recent first. History MUST be private to the user.
- **FR-017**: Selecting a history entry MUST restore its query (and filters) and re-run it against the current catalog under current permissions. Identical consecutive searches MUST NOT create duplicate history entries (dedupe/coalesce). The user MUST be able to **clear their history**. History MUST be bounded: entries older than the last 30 days MUST be aged out (per clarification) so it does not grow without limit or slow the popup.

**Cross-cutting (carried forward from Sprint 13)**

- **FR-018**: The entire Sprint 14 surface MUST sit behind the existing `Search` **feature flag** (constitution Principle III): with the flag off the folder panel and popup behave exactly as before this sprint; a fault in advanced query, filters, profiles, or history MUST surface as a clear, contained failure inside the popup and MUST NOT block or destabilise any shipped capability (browse, import, preview, open, edit, or the Sprint 13 quick search).
- **FR-019**: Every new or changed service capability introduced this sprint (extended query contract, filter parameters, result-column/sort options, and the profile and history management surfaces) MUST be documented in the project's API contract under `docs/api/` as the source of truth, in the same change set as the implementation (constitution Principle VI).
- **FR-020**: The feature MUST be developed **test-first** and ship with at least one automated test and one documented manual test scenario (`sample input → expected result`) per delivered user story, exercising the standard sample content including Vietnamese-language entries (constitution Principles I, II, VIII). The named sprint tests — `"A AND B"` + date filter, save-profile-then-reuse, history buckets, and column sort — MUST each be covered.
- **FR-021**: The Sprint 13 **matching semantics MUST be preserved unchanged** — diacritic-/case-insensitive folding, substring matching, name/title field weighting, the top-25 result cap (a raised cap is a plan-time option, not a semantics change), the 3-character minimum for text terms, and near-real-time freshness. Sprint 14 adds query power and presentation control on top of these; it MUST NOT alter them.

### Key Entities *(include if feature involves data)*

- **File entry** *(existing — features 014/018)*: The catalog record being searched. Its descriptive text fields remain the text corpus; its structured properties (duration, dates, format, status, folder) become the basis for the new filters and columns. Its folder permissions and soft-delete state still govern findability. Search reads these; it does not change them.
- **Advanced query** *(extended)*: What the user expressed — bare terms, boolean operators (`AND`/`OR`/`NOT`), and quoted phrases — combined with a set of **active filters** (name, title, date range, duration range). Transient per search, but capturable into a profile or history entry. Interpreted deterministically per FR-004.
- **Result view configuration** *(new, per-user preference)*: The user's chosen visible columns and active sort (column + direction). Persisted per user (FR-012); part of what a profile captures.
- **Search profile** *(new, per-user persisted)*: A named, private saved search owned by a user, storing a query definition + filters + result-view configuration — not results. Its name is **unique per user** (re-saving the same name upserts). Listable, applicable, renamable, deletable (FR-013–FR-015). Applying it is transient over the user's standing column/sort preference (FR-014).
- **Search history entry** *(new, per-user persisted)*: A record that the user ran a given query (with filters) at a point in time, used to populate the Today / Last 7 days / Last 30 days buckets and to re-run a past search. Private, deduped, bounded (FR-016–FR-017).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For 100% of the boolean test cases, results match boolean expectations exactly — `AND` returns only files matching all operands, `OR` returns the union, `NOT` excludes its operand, and quoted phrases match only contiguous occurrences — with Sprint 13 ranking and permission scoping preserved.
- **SC-002**: For 100% of filter test cases, applying a date range and/or a duration range (alone or with a text query) returns exactly the files inside the range(s) that also satisfy the query; files outside the range are never returned and no in-range matching file is dropped. The sprint's `"A AND B"` + date-filter test passes.
- **SC-003**: A user can save a fully configured search (query + filters + columns/sort) and later restore it in a single action with 100% fidelity — every element re-applied exactly — in 100% of profile round-trip tests, and a second user never sees the first user's profiles.
- **SC-004**: A user's executed searches appear in the correct Today / Last 7 days / Last 30 days bucket in 100% of history test cases, identical consecutive searches are not duplicated, and selecting a history entry re-runs its query and filters correctly.
- **SC-005**: A user can choose which result columns are shown and sort by any of them ascending/descending, with row order matching the sorted values in 100% of sort test cases; the chosen columns and sort persist to the user's next search and session.
- **SC-006**: Advanced queries and filters return results within the Sprint 13 responsiveness budget — 95% of advanced searches over the target-scale catalog (~10,000 entries) return within 1 second of the search firing, with no perceptible popup freeze, even for queries combining operators and multiple filters.
- **SC-007**: In 100% of permission-scoped test cases, no advanced query, filter, column, profile, or history recall returns or exposes any file or detail the user could not reach by browsing; access is re-checked on result activation and on every profile/history re-run.
- **SC-008**: With the `Search` feature flag off, the folder panel and search popup behave exactly as they did at the end of Sprint 13 (no advanced controls, profiles, or history), and a fault in any Sprint 14 capability remains contained to the popup with all other capabilities unaffected — verified in 100% of the flag-off and fault-injection checks.
- **SC-009**: A user familiar with the Sprint 13 quick search can, without training, build a boolean+filter query, save it as a profile, and re-run it from the profile list — completing the build-save-reuse flow in under 90 seconds in a usability check.

## Assumptions

- **Sprint identity**: "Sprint 14" is Sprint Plan v2.1's Phase R3 sprint "Advanced search, Profiles, History & Result customization" (item 17), depending on Sprint 13 (spec 021, delivered) and completing milestone **R2 — browse + search complete**. Spec directory numbers do not track sprint numbers; this is spec **022**, the next available number after 021.
- **Built on the Sprint 13 popup, not a new surface**: All four capabilities extend the existing centered modal **search popup** opened from the folder-panel search box. No second search surface, and no separate "advanced search page," is introduced; the `search` dock-panel placeholder removed in Sprint 13 stays removed.
- **Matching semantics are frozen (carried forward)**: Diacritic-/case-insensitive folding, substring matching, name/title field weighting, the 3-character text-term minimum, near-real-time freshness, and the permission model are inherited from Sprint 13 unchanged (FR-021). This sprint changes *query expression, result set narrowing, and presentation*, not *how a single term matches a field*.
- **Filter set (plan-driven, deliberately bounded — confirmed via clarification)**: The required filters this sprint are exactly the four the sprint plan names — **name, title, date, duration** (FR-005). The broader structured facets floated in Sprint 13's forward-look (folder, format, status, category, owner) are **not required filters** this sprint; they are surfaced as selectable result **columns** (FR-010) and remain a natural, separately-specifiable extension for a later sprint.
- **Which "date" the date filter targets (confirmed via clarification)**: The date filter lets the user choose the target date field, and **both** the import date (feature 015 media, `imported_at`) and the air/broadcast date (feature 018, `air_at`) are selectable (FR-006). A file lacking the chosen date is excluded from a range bounded on that field rather than erroring.
- **Boolean grammar scope (confirmed via clarification)**: The grammar is **flat** — `AND`, `OR`, `NOT`, and quoted phrases, with **no parenthesised grouping** this sprint. Precedence is fixed and documented: `NOT` tightest, then `AND`, then `OR` (FR-004). Interpretation is deterministic and non-fatal (FR-003). Operators are recognised case-sensitively as uppercase tokens (or a documented equivalent) so ordinary lowercase words like the Vietnamese/English "and" are not misread as operators.
- **Profiles and history are private per-user (new persisted state)**: Both are scoped to the individual user, are the only new stored data this sprint, and store search *definitions*, not results. Sharing, team/global profiles, and scheduled/alerting profiles are explicitly out of scope. Profile names are **unique per user** (re-save = upsert, per clarification), and applying a profile is **transient** over the user's standing column/sort preference (per clarification; FR-012/FR-014). Per-user limits and history retention/aging are set to sane defaults at plan time to bound storage and keep the popup responsive.
- **History buckets (confirmed via clarification)**: The buckets are **rolling** windows — **Today**, **Last 7 days**, **Last 30 days** — matching the plan's "today/7d/month" as rolling ranges. Entries older than the last 30 days are **aged out** rather than shown in additional buckets this sprint (FR-016/FR-017); a longer-retention or all-time view is a future option.
- **Result cap and pagination**: The Sprint 13 top-25 cap and "more results exist" hint carry forward. Deep pagination remains out of scope; a modest raise of the cap (if the plan finds it safe within the latency budget) is an implementation option, not a new capability.
- **Persistence & identity**: Per-user preferences (columns/sort), profiles, and history rely on the existing single-credential authentication and group-based permission identity from Sprint 0/Sprint 8; no new auth or multi-tenant user provisioning is introduced.
- **Engine carries forward**: The Sprint 13 search engine decision (PostgreSQL `pg_trgm`/`unaccent` behind the technology-neutral `IFileSearchReader` port, Elasticsearch-swappable later) is assumed to serve advanced query and filters; boolean/filters/sort are expressed through the same port so the swap seam is preserved. Confirming the port covers boolean+filter+sort without leaking a store-specific contract is a plan-time task (constitution Principle V — spike any ambiguity in target-scale latency for combined queries).
- **Scale tier carries forward**: ~10,000 entries overall, ~100 items per folder, folder depth ≤ 3, ≥ 10 concurrent users — unchanged from features 014/021. Performance budgets (SC-006) are stated against this tier.
- **Platform**: Web client only this sprint. The Mobile stream (M1) depends on Sprint 14 and reuses this capability; mobile UI is out of scope here.
