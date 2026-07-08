# Feature Specification: Full-text Search (Vietnamese) (Sprint 13)

**Feature Branch**: `021-vietnamese-fulltext-search`

**Created**: 2026-07-08

**Status**: Draft

**Input**: User description: "do sprint 13" (Sprint Plan v2.1 — Sprint 13: Full-text search (Vietnamese); fills the Search panel with indexing, Vietnamese (Unicode) full-text, and quick search. Test: diacritic keyword → correct file. Dep: S8.)

## Clarifications

### Session 2026-07-08

- Q: How should search treat Vietnamese diacritics and letter case when matching? → A: Diacritic- AND case-insensitive by default; an exact diacritic/case match ranks at least as high as a folded one (confirms the spec default, FR-007). No strict/exact toggle this sprint.
- Q: What unit should a typed term match against in the metadata text? → A: Substring — a term matches anywhere within a word, not only whole words or word-prefixes (e.g. `am` matches inside `programme`). The minimum-query policy (FR-013) is what keeps a trivially short substring from returning the whole catalog.
- Q: When should a quick search run? → A: Search-as-you-type — results update live as the user types, debounced (~300 ms after typing stops); no explicit submit is required.
- Q: How current must results be after a catalog change (import, metadata edit, trash)? → A: Near-real-time — the index updates asynchronously and a change is reflected within a few seconds (target ≤ ~5 s); the write path is not blocked on indexing.
- Q: What minimum query length must be reached before an as-you-type search runs? → A: 3 characters — below 3 characters no search runs (FR-013).
- Q: How many results should the panel show before indicating more exist? → A: Top 25 — show the 25 highest-ranked matches, then a clear "more results exist / refine your search" indicator (FR-012).
- Q: Should some matched fields count as stronger matches than others in ranking? → A: Yes — a match in the file's **name or title** outranks a match only in the other descriptive fields (description, author, editor, source, keywords) (FR-004).
- Q: What kind of popup should the folder-panel search box open? → A: A **centered modal dialog** (dims/blocks the background, focus-trapped, Escape/click-away to dismiss) — not a non-modal inline dropdown (FR-001).

## User Scenarios & Testing *(mandatory)*

Until now the platform has let users **navigate** to content — browse the folder tree, open a folder, and see its files in the Browser panel. It has never let them **find** content by what it says. As the catalog grows to thousands of entries, a producer who remembers a programme by a word in its title, a reporter's name, or a keyword — but not where it lives — has no way to reach it except by clicking through folders. Sprint 13 closes that gap for the first time.

This sprint adds a **search box to the folder panel** — styled to the product mockup (`docs/mockup/edit-page.html`): a rounded field with a search icon and a "find file" placeholder, pinned above the folder tree. Activating that box opens a **search popup** hosting a **quick full-text search**: the user types a keyword and the system returns every file whose descriptive metadata matches, drawn from across the whole catalog the user is allowed to see, ranked so the best matches come first. Activating a result takes the user to that file. Because the product's content and users are Vietnamese, the search MUST be correct for Vietnamese text — Unicode/diacritics preserved end to end — and MUST match the way broadcast staff actually type: a keyword entered **without** diacritics (`thu am`) still finds the file titled **with** them (`Thu Âm`), and vice-versa. The sprint's stated acceptance test — "diacritic keyword → correct file" — is the hard criterion.

The primary actor is the authorized user from Sprint 0 working in the Web client. Search reads the descriptive metadata delivered by earlier sprints: the file name and title (feature 014, Sprint 8) and the AM descriptive fields — description, author, editor, source, keywords (feature 018, Sprint 11). It respects the Sprint 8 group-based, folder-inherited permission model: a user only finds what they may already see. Verification uses the project's standard sample content, extended with Vietnamese-language entries per constitution Principle II.

**Explicitly out of scope this sprint (it is Sprint 14):** boolean operators (AND/OR), structured filters (by folder, duration, format, date, status, category, owner), saved search profiles, search history, and customising/sorting the result columns. Sprint 13 delivers the single-box quick search and the indexing that powers it; Sprint 14 builds advanced query and result management on top.

### User Story 1 - Find files by a keyword across the catalog (Priority: P1)

A user clicks the search box in the folder panel; a search popup opens. They type a keyword and immediately see a list of the files whose descriptive metadata contains it — regardless of which folder each lives in — with enough information per result (name, title, containing folder, and key metadata) to recognise the right one. Results are ranked so the strongest matches appear first. The user clicks a result and is taken to that file (the popup closes, its folder is selected, and the file revealed/opened in the Browser).

**Why this priority**: This is the sprint's reason to exist and its minimum viable product — "type a word, get the files." Every other capability this sprint (Vietnamese-correct matching, permission scoping, live freshness) is a refinement of this one flow, and it is independently demonstrable against catalog entries the earlier sprints already create.

**Independent Test**: Seed several folders with file entries carrying distinct titles and metadata (via the existing Sprint 8/11 contracts), type a keyword present in some of them, and verify exactly the matching files are listed with their identifying metadata, ranked with the closest matches first, and that activating a result navigates to that file. Type a keyword present in none and confirm a clear "no results" state.

**Acceptance Scenarios**:

1. **Given** the search popup open over a catalog with files across several folders, **When** the user types a keyword that appears in the title of some of them, **Then** the popup lists exactly those files (and any others matching the keyword in another searched field), each showing at least its name, title, and containing folder.
2. **Given** a keyword matching content in more than one searched field (e.g. it appears in one file's title and another's author), **When** the search runs, **Then** all matching files are returned and ordered by relevance, with the strongest matches first.
3. **Given** a result list, **When** the user activates a result, **Then** the application navigates to that file — its containing folder becomes the active selection and the file is revealed/opened in the Browser.
4. **Given** a keyword that matches no file, **When** the search runs, **Then** the panel shows a clear empty-result state (not an error and not a stale previous list).
5. **Given** the user clears the search box, **When** the query becomes empty, **Then** the result list clears (no query runs on an empty box).
6. **Given** a query that matches many files, **When** results are returned, **Then** the panel remains responsive and presents the results within the stated performance budget.

---

### User Story 2 - Vietnamese-correct, diacritic-insensitive matching (Priority: P2)

A user searching Vietnamese content finds the right file whether or not they type the diacritics. Typing `thu am` finds the file titled `Thu Âm`; typing `Thu Âm` finds it too; case never matters. Vietnamese characters entered, stored, displayed, and matched are never corrupted. This makes the search usable for the people and content it exists for.

**Why this priority**: It is the sprint's named acceptance test ("diacritic keyword → correct file") and what makes the search real for Vietnamese broadcast staff, who routinely type without diacritics for speed. It ranks just below P1 because the quick-search flow (P1) must exist first for accent handling to refine; a plain Unicode-exact search is a viable but incomplete increment on its own.

**Independent Test**: Seed entries whose titles and metadata contain Vietnamese diacritics. Search each with the diacritic form, the diacritic-stripped form, and mixed case, and confirm every variant returns the same correct file(s). Confirm displayed results show the diacritics intact and that no character corruption occurs anywhere in the round-trip.

**Acceptance Scenarios**:

1. **Given** a file whose title is `Thu Âm Buổi Sáng`, **When** the user searches `thu am buoi sang` (no diacritics, lower case), **Then** that file is returned.
2. **Given** the same file, **When** the user searches `Thu Âm` (with diacritics), **Then** that file is returned.
3. **Given** files whose only difference is diacritics or case, **When** either variant is searched, **Then** all corresponding files are found and their titles display with correct diacritics in the results.
4. **Given** a keyword containing Vietnamese characters typed into the box, **When** it is submitted and the matching file shown and opened, **Then** the characters are preserved without corruption end to end (input → match → display).
5. **Given** a diacritic-insensitive match, **When** results are ranked, **Then** an exact diacritic-and-case match is ordered at least as high as a diacritic-folded match of the same term.

---

### User Story 3 - Results respect permissions and stay current (Priority: P3)

Search only ever returns files the user is entitled to see under the Sprint 8 permission model, and its results reflect the live state of the catalog: a file that was just imported or whose metadata was just edited becomes findable, and a file that was trashed or whose folder was deleted stops appearing. Search never becomes a side-channel that exposes content a user could not otherwise reach.

**Why this priority**: Correctness and trust — a search that leaks restricted content or returns links to deleted files is worse than no search. It depends on P1 producing results at all and is the guard rail around them.

**Independent Test**: With two permission scopes, confirm a user's search never returns files in folders they may not browse, and that detail withheld by the permission rules is not exposed through result rows. Then import a new file, edit an existing file's metadata, and trash another; after each, confirm the search reflects the change (new/edited files become findable on their new content; trashed/deleted files drop out) within the stated freshness budget.

**Acceptance Scenarios**:

1. **Given** files in folders the user may **not** browse, **When** the user searches a keyword those files match, **Then** none of them appear in the results.
2. **Given** a folder the user may browse but whose entries they may not read in detail, **When** a file there matches, **Then** the result honours the Sprint 8 permission rules — withheld detail is not exposed through the result row.
3. **Given** a newly imported or newly edited file that matches a keyword, **When** the user searches after the change is saved, **Then** the file appears (edited files match on their new content and no longer match on removed content) within the freshness budget.
4. **Given** a file that has been trashed or whose containing folder has been deleted, **When** the user searches a keyword it used to match, **Then** it no longer appears in the results.
5. **Given** a result the user could see when the list was produced but whose access is revoked before they activate it, **When** they activate it, **Then** access is re-checked and denied gracefully rather than granting entry through the stale result.

---

### Edge Cases

- What happens when the query is only whitespace, or only punctuation/diacritic marks with no letters? → It is treated as an empty query: no search runs and the result list is empty, not an error.
- What happens when the user types several words? → All typed terms must be satisfied (implicit narrowing across the searched fields); files matching only some terms rank lower or are excluded. Explicit AND/OR operators are Sprint 14 and are treated as literal text this sprint, not operators.
- What happens with a very short query (one or two characters)? → Below 3 characters no search runs, so a short fragment does not substring-match the whole catalog; the threshold is communicated (e.g. a hint) rather than returning an error. At 3+ characters, as-you-type search resumes automatically.
- What happens when the same keyword matches the same file in multiple fields? → The file appears once, and multiple-field matches may raise its relevance; it is never duplicated in the list.
- What happens when a query returns a very large number of matches (thousands)? → Only the top 25 highest-ranked results are shown so the popup stays responsive; the user is clearly told more exist and prompted to refine (deep pagination and result-column customisation are Sprint 14).
- What happens to files that have no descriptive text at all (a named empty file with only a name)? → They are searchable on the fields they do have (at least the name); absence of other metadata never causes an error.
- What happens when a file's metadata is edited or it is renamed/moved between searches? → The next search reflects the new content and location within the freshness budget; stale matches on removed content do not persist.
- What happens with mixed-language content (Vietnamese and Latin/ASCII in one field)? → Both are searchable; ASCII terms match ASCII content and diacritic-folded Vietnamese terms match Vietnamese content in the same field.
- What happens when two users search concurrently as the catalog changes? → Each search returns a self-consistent snapshot; no user sees another's permission scope.
- What happens if the search subsystem is unavailable? → The search popup reports a clear, transient failure state and the rest of the application (browse, open, edit) is unaffected — dismissing the popup returns to a fully working folder panel (Principle III — search is behind a flag and never blocks shipped features).

## Requirements *(mandatory)*

### Functional Requirements

**Search panel & quick search**

- **FR-001**: The folder panel MUST present a **search box** styled to the product mockup (`docs/mockup/edit-page.html`) — a rounded field with a search icon and a "find file" placeholder, pinned above the folder tree. Activating the box (click or keyboard) MUST open a **search popup** — a **centered modal dialog** that dims/blocks the background, traps focus, and is dismissed by Escape or click-away (per clarification; not a non-modal inline dropdown) — providing a single quick-search input running **as the user types** — results update live, debounced (~300 ms after typing stops), with no explicit submit required (per clarification). Each non-empty query MUST return the file entries whose searched metadata matches, drawn from across the entire catalog the user is permitted to see (not limited to the currently selected folder). An empty or whitespace-only query MUST run no search and show an empty result list. Dismissing the popup (Escape / click-away) MUST return the user to where they were with no side effect.
- **FR-002**: Search MUST match against the file entry's descriptive text fields: name, title, and the AM descriptive fields — description, author, editor, source, and keywords (features 014 and 018). Structured facets (folder, group, category, status, language, air time) and technical properties (duration, format, sample rate) are NOT quick-search targets this sprint; filtering by them is Sprint 14.
- **FR-003**: When a query contains multiple terms, all terms MUST be satisfied by a matching file (implicit narrowing across the searched fields). Explicit boolean operators (AND/OR) are out of scope this sprint and MUST be treated as ordinary query text, not operators.
- **FR-003a**: A term MUST match as a **substring** — it matches wherever it occurs within the searched text, including inside a word (e.g. `am` matches within `programme`), not only whole words or word-prefixes (per clarification). Substring matching is diacritic- and case-folded per FR-007, and the minimum-query policy (FR-013) guards against trivially short substrings returning the whole catalog.
- **FR-004**: Results MUST be ranked by relevance with the strongest matches first. Field weighting: a match in the file's **name or title** MUST rank above a match found only in the other descriptive fields (description, author, editor, source, keywords) (per clarification). Within the same weighting, an exact (diacritic- and case-exact) match MUST rank at least as high as a diacritic-folded or case-folded match of the same term. A file matching a term in more than one field MUST appear exactly once (never duplicated).
- **FR-005**: Each result row MUST carry enough information to identify the file — at minimum its name, title, and containing folder — subject to the permission rules of FR-009. A fixed default result presentation is sufficient this sprint; customising or sorting result columns is Sprint 14.
- **FR-006**: Activating a result MUST navigate the user to that file — selecting its containing folder and revealing/opening the entry in the Browser — so search is a way in, not a dead end.

**Vietnamese / Unicode correctness**

- **FR-007**: Search matching MUST be **diacritic-insensitive and case-insensitive** for Vietnamese (and Latin) text (confirmed via clarification): a query typed without diacritics MUST match content stored with them and vice-versa, and letter case MUST never affect whether a file matches. No strict/exact-match mode is offered this sprint. Correct handling of the standard Vietnamese sample content is a hard acceptance criterion (constitution Principle II).
- **FR-008**: Every text path introduced by this feature — query input, indexed metadata, matching, ranking, and result display — MUST handle Unicode/UTF-8 end to end so Vietnamese text with diacritics is never corrupted between what is typed, what is matched, and what is shown.

**Permissions, freshness & indexing**

- **FR-009**: Search MUST enforce the Sprint 8 permission model: a file MUST NOT appear in results for a user who may not browse its folder, and detail withheld by the read-permission rules MUST NOT be exposed through a result row. Search MUST NOT reveal, by presence or by detail, anything the user could not reach by browsing. Access MUST be re-checked when a result is activated (a stale result MUST NOT grant entry).
- **FR-010**: Soft-deleted (trashed) entries and entries in deleted folders MUST NOT appear in results.
- **FR-011**: The searchable index MUST reflect catalog changes made through the platform — creation, import, metadata edit, rename, move, status change, trash, restore, and folder delete — so that newly matching files become findable and no-longer-matching files drop out, within a **near-real-time freshness budget: a change MUST be reflected within a few seconds (target ≤ ~5 s)** (per clarification). Indexing MAY be asynchronous and MUST NOT block or delay the originating write (create/import/edit/etc.). Edited files MUST match on their new content and MUST stop matching on removed content.
- **FR-012**: Large result sets MUST be bounded to the **top 25** highest-ranked results (per clarification) so the popup stays responsive; when more matches exist than are shown, the popup MUST indicate this clearly (e.g. a "more results exist — refine your search" hint). Deep pagination and the filters that would narrow such sets are Sprint 14.
- **FR-013**: A minimum query length of **3 characters** MUST be enforced (per clarification): below 3 characters no search runs, preventing a trivially short query from substring-matching a large fraction of the catalog — a real risk given substring matching (FR-003a) and as-you-type triggering (FR-001). The threshold MUST be communicated to the user (e.g. a hint) rather than surfacing as an error, and as-you-type search MUST resume automatically once the query reaches 3 characters.

**Cross-cutting**

- **FR-014**: The feature MUST sit behind a feature flag (constitution Principle III): when the flag is off the folder panel MUST render exactly as before (no search box), and a search subsystem fault MUST surface as a clear, contained failure state **inside the search popup** and MUST NOT block or destabilise any already-shipped capability (browse, import, preview, open, edit) — the folder tree keeps working with the popup dismissed.
- **FR-015**: Every new or changed service capability introduced by search (query endpoint, result contract, any index-management surface) MUST be documented in the project's API contract under `docs/api/` as the source of truth, in the same change set as the implementation (constitution Principle VI).
- **FR-016**: The feature MUST be developed test-first and ship with at least one automated test and one documented manual test scenario (`sample input → expected result`) per delivered user story, exercising the standard sample content including Vietnamese-language entries (constitution Principles I, II, VIII).

### Key Entities *(include if feature involves data)*

- **File entry** *(existing — features 014/018)*: The catalog record being searched. Its descriptive text fields (name, title, description, author, editor, source, keywords) are the search corpus; its folder, permissions, and soft-delete state govern whether and to whom it is findable. Search reads these; it does not change them.
- **Search query**: What the user typed — one or more terms in a single box, interpreted diacritic- and case-insensitively, with all terms required. Transient; not persisted this sprint (saved profiles and history are Sprint 14).
- **Search result**: A ranked reference to a matching file entry, carrying enough identifying, permission-filtered metadata to recognise and navigate to it, plus its relevance ordering. One result per matching file.
- **Search index** *(new, internal)*: The derived, query-optimised representation of the searchable metadata that makes full-text and diacritic-insensitive matching fast at catalog scale. Kept current with the catalog per FR-011; an implementation-owned artifact, not user-facing data, and never a source of truth that could diverge from the catalog's own permission and liveness rules.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Given a catalog at the target scale (~10,000 entries), a user can find a known file by a distinctive keyword from its metadata in a single query, with the correct file among the top results in 100% of the standard search test cases.
- **SC-002**: For 100% of the Vietnamese sample entries, searching the keyword **without** diacritics and **with** diacritics both return the correct file, and case variations never change the result — the sprint's "diacritic keyword → correct file" criterion holds for every sample.
- **SC-003**: With as-you-type search debounced (~300 ms), 95% of quick searches over the target-scale catalog return results within 1 second of the debounce firing under normal staging conditions, and the popup remains responsive (no perceptible freeze or dropped keystrokes) even on queries matching thousands of files.
- **SC-004**: 100% of Vietnamese text round-trips (query typed → file matched → title/metadata displayed → file opened) preserve diacritics with zero character corruption.
- **SC-005**: In 100% of permission-scoped test cases, search returns no file the user could not reach by browsing, and exposes no detail the read-permission rules withhold; activating a result whose access was revoked is denied gracefully.
- **SC-006**: After a create/import, a metadata edit, or a trash/delete, the change is reflected in search results within a few seconds (target ≤ ~5 s) in 100% of cases — new/edited files become findable on their new content and trashed/deleted files disappear — without blocking the originating write.
- **SC-007**: A first-time user can locate a file by keyword without training or documentation — typing a word and clicking the right result — completing the find-and-open flow in under 30 seconds in a usability check.

## Assumptions

- **Sprint identity**: "Sprint 13" is Sprint Plan v2.1's Phase R3 sprint "Full-text search (Vietnamese)", depending on Sprint 8 (feature 014, the data model, delivered). Spec directory numbers do not track sprint numbers (e.g. spec 013 was Sprint 7 / Workspaces); this is spec 021, the next available number.
- **Search surface placement (mockup-driven)**: The search entry is a **search box at the top of the folder panel**, styled to `docs/mockup/edit-page.html` (rounded field, search icon, "find file" placeholder). Clicking it opens a **search popup** that hosts the query input and the ranked results; the popup is the search surface. The `search` dock-panel placeholder registered in the shell is **superseded** by this design and is removed from the default layout — search is no longer a docked panel. Any earlier wording referring to a "Search panel" means this popup surface.
- **Scope boundary vs Sprint 14 (deliberate)**: This sprint is the single-box quick search plus the indexing behind it. Boolean AND/OR, structured filters (title/duration/name/date/format/status/category/owner), saved search profiles, search history (today/7d/month), and result-column customisation/sorting are all explicitly Sprint 14 and out of scope here. The result presentation this sprint is a sensible fixed default.
- **Search corpus**: The descriptive text metadata of file entries — name, title, description, author, editor, source, keywords (features 014 and 018). Full-text search of audio *content* (transcripts) is not in scope; it depends on the Vietnamese STT AI stream (A3) and is a later, separately-specified feature.
- **Diacritic-insensitivity is the default (confirmed via clarification)**: Matching folds diacritics and case by default, because broadcast staff routinely type without diacritics and the sprint's headline test demands it. Exact diacritic/case matches still rank at least as high as folded matches (FR-004), so users who do type diacritics are not penalised. No strict/exact-match mode ships this sprint; any such option is a future, separately-specified change.
- **Substring matching (confirmed via clarification)**: A term matches anywhere within the searched text, including inside a word (FR-003a). This is more forgiving than whole-word/prefix matching but costlier at scale and prone to broad short-query matches — hence the minimum-query guard (FR-013). The plan/spike must confirm this stays within the latency budget (SC-003) at the target scale.
- **As-you-type triggering (confirmed via clarification)**: Search runs live as the user types, debounced (~300 ms); no explicit submit. This raises query volume, which the plan must account for alongside the substring-matching cost.
- **Multi-term behaviour**: Multiple typed words all narrow the results (implicit all-terms). This is standard quick-search behaviour and does not pre-empt Sprint 14's explicit boolean operators, which introduce operator *syntax* on top.
- **Global scope, permission-filtered**: Quick search spans the whole catalog the user may see, not just the selected folder — finding files you have lost is the point. The Sprint 8 group-based, folder-inherited permission model is the sole authority on visibility; search adds no new access.
- **Freshness model (confirmed via clarification)**: Near-real-time index updates driven by catalog changes, reflected within a few seconds (target ≤ ~5 s, FR-011). Indexing may be asynchronous and MUST NOT block the originating write. Search is not required to be transactionally instantaneous with a write, only current within that budget, and never stale in a way that leaks deleted content on activation (FR-009/FR-010).
- **Index technology is a plan-time decision**: Whether full-text search is served by the primary datastore's capabilities or a dedicated index engine is deliberately left to `/speckit-plan`; the constitution's spike-before-ambiguity rule applies to proving Vietnamese diacritic-insensitive matching and target-scale latency before the feature is considered complete (Principle V).
- **Scale tier carries forward**: ~10,000 entries overall, ~100 items per folder, folder depth ≤ 3, at least 10 concurrent users — unchanged from feature 014. Performance budgets (SC-003) are stated against this tier.
- **Authentication carries forward**: The single-credential authentication from Sprint 0 remains; per-user permission scoping uses the group model already in place. Multi-user provisioning is out of scope.
- **Platform**: Web client only this sprint. Mobile search is delivered in the Mobile stream (M1), reusing this capability; it is out of scope here.
