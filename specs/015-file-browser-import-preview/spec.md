# Feature Specification: File Browser, Import, Preview & Format Reading (Sprint 9)

**Feature Branch**: `015-file-browser-import-preview`

**Created**: 2026-07-06

**Status**: Draft

**Input**: User description: "do sprint 9" (Sprint Plan v2.1 — Sprint 9: File browser panel, Import, Preview & Format reading; fills the Browser panel with 3 display modes, drag-drop import with BWF/MPEG1L2/PCM reading, preview/play, and creating a named empty file to record into later)

## Clarifications

### Session 2026-07-06

- Q: When a dropped file's name collides with an existing live entry in the target folder, what should the import do? → A: Auto-rename — the import succeeds under a uniquified name (e.g. "name (2)"), matching OS file-manager convention; collisions never fail an import. (Supersedes the earlier reject-on-collision default. The explicit-name flows — named empty file creation — still reject collisions, since there the name is deliberate user input.)
- Q: What form should the stored media take after import? → A: Keep the original bytes unaltered as the stored source of truth; technical properties are extracted alongside, no transcoding or proxy generation this sprint. Preview plays the original content.
- Q: Should preview support seeking this sprint? → A: No — preview is linear play/pause/resume/stop with a visible position only; seeking/scrubbing/speeds are the Sprint 16 transport scope (confirms the spec's default).
- Q: Are the default upload limits acceptable? → A: Yes — maximum 2 GB per file and 20 files per drop are confirmed as this sprint's limits; the sprint spike validates technical feasibility only, not the numbers.
- Q: Where can files be dropped for import? → A: Onto the Browser panel only, importing into the currently selected folder — the sole drop target this sprint; dropping onto folder-tree nodes is deferred (confirms the spec's default).
- Q: Do mosaic/snippet modes include a waveform thumbnail per file this sprint? → A: No — all three modes are text-and-icon presentations (name, duration, format, media/empty indicator); no waveform rendering in the browser this sprint (waveform drawing arrives with the Sprint 15 editor).
- Q: In what order does the browser list a folder's entries? → A: Alphabetically by name, ascending, locale-aware and diacritic-correct for Vietnamese, identical in all three modes; user-controlled sorting/column customization is Sprint 14.
- Q: How does the browser reflect folder changes made by other users/sessions? → A: On navigation or manual refresh — the list refreshes when the user re-selects a folder, and an explicit refresh action is available; no live push or periodic polling this sprint (own imports still appear automatically per FR-014).

## User Scenarios & Testing *(mandatory)*

Sprint 9 makes the platform's content visible and lets real audio into the system for the first time. Sprint 8 (feature 014) delivered the data backbone — file catalog entries with metadata, reference data, and per-folder permissions — but those entries are catalog records only, reachable through the service contract, with no media inside them and no way for a user to see them. This sprint closes that gap on both ends:

1. **See files** — the Browser panel (an empty placeholder since the shell work) fills with the file entries of the selected folder, presented in three switchable display modes: **detail** (a columned list), **mosaic** (a tile grid), and **snippet** (a compact list with a per-item metadata summary).
2. **Get files in** — a user drags audio files from their operating system's file manager onto the application and they are uploaded into the selected folder. The system reads the three first-class broadcast formats — PCM (WAV), BWF, and MPEG-1 Layer II — extracts their technical properties (duration, sample rate, channels, format), and the new entries appear in the browser.
3. **Hear files** — a user previews (plays) an imported file directly from the browser and hears audio that matches the source.
4. **Prepare for recording** — a user creates a **named empty file**: a catalog entry with no media yet, visually distinguishable, reserved as the destination that the Sprint 19 recording flow will record into.

The primary actor is the authorized user from Sprint 0 working in the Web client. Everything builds on delivered foundations: the dockable panel shell and workspaces (features 006–013), the folder tree panel (features 002/004), and the file catalog with permissions (feature 014). Verification uses the project's standard sample files — PCM, BWF, MPEG1L2 — as the canonical inputs (constitution Principle II); reading the BWF and MPEG1L2 samples correctly is a hard acceptance criterion.

### User Story 1 - Browse a folder's files in three display modes (Priority: P1)

A user selects a folder in the folder tree and the Browser panel shows that folder's live file entries with their descriptive metadata (name, title, owner, group, category, status) and — once media exists — technical properties (duration, format). The user switches between detail, mosaic, and snippet modes; all three present the same content, and the chosen mode is remembered for the next session.

**Why this priority**: The browser is the sprint's foundation — import, preview, and empty-file creation all surface their results here, and it is independently testable today against catalog entries that Sprint 8 can already create through the service contract. Without it, nothing else in the sprint is demonstrable.

**Independent Test**: Seed a folder with file entries (via the existing Sprint 8 contract), select the folder in the tree, and verify the entries render correctly and completely in each of the three modes; switch modes and confirm equivalence; reload the application and confirm the last-used mode is restored.

**Acceptance Scenarios**:

1. **Given** a folder containing live file entries, **When** the user selects it in the folder tree, **Then** the Browser panel lists exactly those entries with their metadata (soft-deleted entries never appear).
2. **Given** the browser showing a folder, **When** the user switches to each of detail, mosaic, and snippet modes, **Then** each mode renders the same set of entries in its own presentation (detail: columned rows; mosaic: tile grid; snippet: compact rows with a metadata summary) with no entries gained or lost.
3. **Given** a user who selected mosaic mode, **When** they sign out and sign back in, **Then** the browser opens in mosaic mode.
4. **Given** a folder the user may browse but whose entries they may not read in detail, **When** the folder is shown, **Then** listing succeeds while detail-level information is withheld, per the Sprint 8 permission rules.
5. **Given** an empty folder, **When** it is selected, **Then** the browser clearly shows an empty state rather than an error.
6. **Given** entries with Vietnamese names and titles, **When** rendered in any of the three modes, **Then** diacritics display correctly.

---

### User Story 2 - Import audio by drag-and-drop (Priority: P2)

A user drags one or more audio files from their operating system's file manager and drops them onto the Browser panel. Each file uploads into the currently selected folder with visible progress. The system verifies the format is supported — PCM (WAV), BWF, or MPEG-1 Layer II — reads the audio, extracts technical properties (duration, sample rate, channel count, format), creates a catalog entry named after the source file — auto-uniquified (e.g. "name (2)") if that name is already taken in the folder — stores the media durably, and shows the new entry in the browser when done. Files that fail (unsupported format, corrupt content, too large, no rights) are reported individually without blocking the rest of the drop and without leaving partial state.

**Why this priority**: Import is the sprint's headline capability — "get files into the system" — and the prerequisite for preview (P3) and for every later sprint that consumes real media (editor, search, export). It ranks below P1 only because its results are invisible without the browser.

**Independent Test**: Drag the three standard sample files (PCM, BWF, MPEG1L2) onto the browser in one drop; verify all three upload with progress shown, appear as entries with accurate duration/sample rate/channels/format, and survive a reload. Then drop an unsupported file and a corrupt file and verify each is rejected with a clear per-file message while valid files in the same drop still succeed.

**Acceptance Scenarios**:

1. **Given** a selected folder the user may write to, **When** they drop a standard sample file (each of PCM, BWF, MPEG1L2 in turn) onto the browser, **Then** the file uploads with visible progress, an entry named after the source file appears in the browser without a full reload, and its stored technical properties (duration, sample rate, channels, format) match the source.
2. **Given** several files dropped together, **When** the import runs, **Then** each file is processed independently with per-file outcome reported, and one file's failure does not stop the others.
3. **Given** a dropped file whose format is not supported this sprint, or whose content is corrupt or truncated, **When** import is attempted, **Then** that file is rejected with a clear, per-file error and no catalog entry or media remains.
4. **Given** a dropped file exceeding the maximum upload size, **When** import is attempted, **Then** it is rejected with a clear message stating the limit.
5. **Given** a dropped file whose name collides with a live entry in the folder (per the existing case-insensitive, Unicode-normalized uniqueness rule), **When** import runs, **Then** the import succeeds under an automatically uniquified name (e.g. "name (2)"), the applied name is visible in the outcome, and other files in the drop are unaffected.
6. **Given** a user without write rights on the selected folder, **When** they attempt a drop, **Then** the import is denied per the Sprint 8 permission rules and no content is stored.
7. **Given** an upload interrupted mid-transfer (e.g., connection loss), **When** the interruption occurs, **Then** no partial entry or media remains and the user can retry.

---

### User Story 3 - Preview an imported file (Priority: P3)

A user activates preview on a file in the browser and hears its audio play back, with the ability to pause, resume, stop, and see the playback position. What they hear matches the source that was imported. Only one preview plays at a time — starting a new one stops the previous.

**Why this priority**: Preview is the proof that import actually worked — "import a sample → preview matches source" is the sprint's stated test — and the first audible feature of the platform. It depends on P2 having put media into the system.

**Independent Test**: Import each standard sample file, preview each, and confirm by listening that playback matches the source (content, no corruption or artifacts) and that the displayed position advances; verify pause/resume/stop behave and that starting a second preview stops the first.

**Acceptance Scenarios**:

1. **Given** an imported standard sample file, **When** the user starts preview, **Then** playback begins promptly and the audio audibly matches the source.
2. **Given** a playing preview, **When** the user pauses, resumes, or stops, **Then** playback responds accordingly and the playback position is shown.
3. **Given** a playing preview, **When** the user starts preview on another file, **Then** the first stops and the second plays.
4. **Given** a file entry with no media (a named empty file, or a Sprint 8 catalog-only entry), **When** the user views it, **Then** preview is clearly unavailable for it rather than failing obscurely.
5. **Given** a user with browse but not read rights on a folder, **When** they attempt to preview a file in it, **Then** preview is denied per the Sprint 8 permission rules.

---

### User Story 4 - Create a named empty file to record into later (Priority: P4)

A user creates a new file entry in the selected folder by giving it a name (and optionally other metadata), without any media. The entry appears in the browser, visually distinguishable as having no audio yet, and serves as the reserved destination that the recording flow (Sprint 19) will later record into.

**Why this priority**: A small, self-contained slice that seeds the Sprint 19 recording workflow. It delivers value on its own (planning/reserving assets ahead of a session — a normal broadcast workflow) but nothing else this sprint depends on it.

**Independent Test**: Create an empty file with a valid name; verify it appears in all three browser modes visibly marked as empty (no duration), that preview is unavailable for it, that it persists across sessions, and that invalid or duplicate names are rejected under the existing naming rules.

**Acceptance Scenarios**:

1. **Given** a selected folder the user may write to, **When** they create a named empty file, **Then** an entry with that name appears in the browser, carrying the Sprint 8 metadata defaults and clearly indicating it has no media (e.g., no duration).
2. **Given** an empty-file name that is invalid (empty, whitespace-only, over-length) or collides with a live entry in the folder, **When** creation is attempted, **Then** it is rejected with a clear error and nothing is stored, per the existing naming rules.
3. **Given** a created empty file, **When** the application is reloaded in a later session, **Then** the entry is still present and still marked as empty.

---

### Edge Cases

- What happens when a dropped item is a folder rather than files? → Folder drops are not supported this sprint; the user gets a clear message and nothing is imported. Files dropped alongside it are still processed.
- What happens when a file's extension claims a supported format but its content is another (or is corrupt)? → The system judges by content, not extension: unreadable or mismatched content is rejected with a clear error and no partial state.
- What happens when the same file is dropped twice into the same folder? → Both imports succeed: the second entry gets an auto-uniquified name (e.g. "name (2)") per the clarified collision policy (soft-deleted entries do not block name reuse, per the Sprint 8 rule).
- What happens when many files are dropped at once (up to the per-drop limit)? → All are accepted and processed with per-file progress and outcome; exceeding the per-drop limit is rejected up front with a clear message.
- What happens when the user navigates to another folder while an import is still running? → The import continues against the folder it was dropped on and its outcome remains discoverable; entries never land in the wrong folder.
- What happens when a BWF file carries embedded descriptive metadata? → The embedded description is preserved and used as the entry's default title when the user supplies none; it never overwrites an explicit title.
- What happens when two users import into the same folder concurrently with the same file name? → Both succeed; at most one holds the original name and the other is auto-uniquified — the folder's uniqueness invariant is never violated (consistent with the Sprint 8 concurrency rule).
- What happens when a preview is playing and the underlying entry's folder is soft-deleted by another actor? → Playback for content the user can no longer access stops or completes without granting further access; the entry disappears from live browsing.
- What happens with very short (< 1 s) or very long (multi-hour, up to the size limit) valid files? → Both import and preview correctly; duration is reported accurately for both.
- What happens to Vietnamese file names with diacritics arriving from the operating system? → Stored, displayed in all three modes, and previewable without corruption, end to end.
- What happens when the browser panel shows a folder at the supported scale (~100 items)? → All three modes render completely and remain responsive within the stated performance criteria.
- What happens when another user imports into the folder the user is currently viewing? → The new entry appears when the viewer re-selects the folder or uses the explicit refresh action; the view is not pushed live this sprint (per clarification).

## Requirements *(mandatory)*

### Functional Requirements

**Browser panel**

- **FR-001**: The Browser panel MUST display the live (non-deleted) file entries of the folder currently selected in the folder tree, updating when the selection changes; soft-deleted entries MUST never appear. Entries are listed alphabetically by name, ascending — locale-aware and diacritic-correct for Vietnamese — identically in all three modes (per clarification; user-controlled sorting is Sprint 14).
- **FR-002**: The browser MUST offer three display modes presenting the same set of entries: **detail** — rows with metadata columns (at minimum name, title, duration, format, status, category, owner); **mosaic** — a grid of tiles each showing at minimum name and duration; **snippet** — compact rows each with a name and a short metadata summary. All three modes are text-and-icon presentations — no waveform thumbnails this sprint (per clarification). The user MUST be able to switch modes at any time without losing their place.
- **FR-003**: The chosen display mode MUST persist per user across sessions.
- **FR-004**: Entries with media MUST display technical properties (at minimum duration and format); entries without media (named empty files, catalog-only entries) MUST be visually distinguishable as having no audio.
- **FR-005**: The browser MUST enforce the Sprint 8 permission rules: listing requires browse rights; detail-level information and preview require read rights; denied information MUST NOT be exposed.

**Import**

- **FR-006**: Users MUST be able to import audio files by dragging them from the operating system's file manager and dropping them onto the Browser panel — the sole drop target this sprint (per clarification); dropped files upload into the currently selected folder, which requires write rights.
- **FR-007**: The system MUST support importing PCM (WAV), BWF, and MPEG-1 Layer II files, and MUST correctly read the project's standard sample files of each format (constitution Principle II — hard acceptance criterion for BWF and MPEG1L2).
- **FR-008**: On import the system MUST read the audio content (judging format by content, not file extension) and extract and store technical properties: duration, sample rate, channel count, bit depth where applicable, and format. Embedded BWF descriptive metadata MUST be preserved; its description becomes the entry's default title when no title is supplied.
- **FR-009**: Each imported file MUST produce a catalog entry named after the source file, carrying the Sprint 8 metadata defaults (owner, primary group, uncategorized category, initial status), subject to the existing name validation rules. When the derived name collides with a live entry in the folder (case-insensitive, Unicode-normalized), the system MUST automatically uniquify it (e.g. "name (2)") so the import succeeds — never overwriting an existing entry and never failing on collision — and MUST surface the applied name in the import outcome. Uniquification MUST hold under concurrent imports (the folder-uniqueness rule is never violated).
- **FR-010**: The stored media MUST be the imported source content preserved unaltered (no transcoding, normalization, or proxy substitution this sprint) and MUST persist durably: after import, the entry and its media MUST survive session restarts and reloads, and preview MUST reproduce that original content.
- **FR-011**: Multiple files dropped together MUST be processed with per-file independence: individual progress, individual outcome reporting, and no cross-file blocking — one file's failure MUST NOT abort the others.
- **FR-012**: Imports that are invalid MUST be rejected with a clear, per-file, locale-independent error and MUST leave no partial catalog entry or media. Invalid cases include at minimum: unsupported format, corrupt or unreadable content, size over the upload limit, drop count over the per-drop limit, and missing write rights. An interrupted upload MUST likewise leave no partial state and MUST be retryable.
- **FR-013**: The system MUST enforce a maximum upload size of 2 GB per file and a maximum of 20 files per drop (per clarification), communicated clearly when exceeded.
- **FR-014**: Upload progress MUST be visible to the user, and a completed import MUST appear in the browser without requiring a full application reload. Changes made by other users or sessions are reflected when the user re-selects the folder or triggers an explicit refresh action (which MUST be available); no live push or periodic polling this sprint (per clarification).

**Preview**

- **FR-015**: Users MUST be able to preview (play) a file with media directly from the browser, with play, pause, resume, and stop controls and a visible playback position (no seeking this sprint, per clarification); playback MUST reproduce the imported source faithfully, verified against the standard sample files.
- **FR-016**: At most one preview plays at a time; starting a preview MUST stop any other preview in progress. Preview MUST be clearly unavailable (not an obscure failure) for entries without media.

**Named empty file**

- **FR-017**: Users MUST be able to create a named empty file in the selected folder (write rights required): a catalog entry with a user-supplied name, optional metadata, Sprint 8 defaults, and no media — validated under the existing naming rules — persisted durably and shown in the browser as empty. Recording into it is out of scope (Sprint 19); this sprint only guarantees the entry exists and is distinguishable.

**Cross-cutting**

- **FR-018**: All user-facing text handling introduced by this feature (file names from the operating system, titles, metadata shown in all three modes) MUST handle Unicode/UTF-8 end to end so Vietnamese text with diacritics survives import, storage, display, and retrieval without corruption.
- **FR-019**: Every new or changed service capability (media upload, media retrieval/streaming for preview, technical-metadata exposure, empty-file creation) MUST be documented in the project's API contract under `docs/api/` as the source of truth (constitution Principle VI).
- **FR-020**: The feature MUST be developed test-first and ship with at least one automated test and one documented manual test scenario (`sample input → expected result`) per user story delivered, exercising the standard sample files where audio is involved (constitution Principles I, II, VIII).

### Key Entities *(include if feature involves data)*

- **File entry** *(existing, extended)*: The Sprint 8 catalog record, now optionally carrying audio media. Gains an observable media state — has media vs. empty — and, when media exists, technical properties. Naming, defaults, uniqueness, permissions, and soft-delete behavior are unchanged.
- **Audio media**: The stored audio content attached to a file entry — the imported source preserved unaltered (per clarification); durable; reproducible via preview; one media content per entry this sprint.
- **Technical properties**: Facts read from the audio at import — duration, sample rate, channel count, bit depth (where applicable), format — stored with the entry and shown in the browser.
- **Import (per-file operation)**: The upload-validate-read-store handling of one dropped file, with its own progress and terminal outcome (succeeded / rejected with reason); independent of other files in the same drop.
- **Display mode preference**: The user's last-chosen browser mode (detail / mosaic / snippet), persisted per user across sessions.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the standard sample files (PCM, BWF, MPEG1L2) import successfully via drag-and-drop and appear in the browser with correct format identification, correct sample rate and channel count, and duration accurate to within 0.1 seconds of the source.
- **SC-002**: For 100% of imported standard samples, preview playback audibly matches the source (no corruption, truncation, or artifacts) as confirmed by a documented listening check, and playback begins within 2 seconds of activation under normal staging conditions.
- **SC-003**: All three display modes render a folder of ~100 mixed entries (with media, empty, Vietnamese-named) completely and correctly, with mode switching completing within 1 second; the persisted mode is restored in 100% of sign-out/sign-in cycles.
- **SC-004**: 100% of invalid import attempts (unsupported format, corrupt content, oversized, over the per-drop count, missing rights, interrupted transfer) are rejected with a clear per-file message and leave zero partial entries or media, and never prevent valid files in the same drop from succeeding; 100% of name collisions during import resolve by auto-uniquification with the applied name reported.
- **SC-005**: A user can complete the drop-to-visible flow — drop a standard sample, watch progress, see the entry appear — without any manual refresh, and a multi-file drop of 10 valid files yields 10 correct entries with 10 individual outcomes.
- **SC-006**: A user can create a named empty file in under 30 seconds from the browser, and 100% of empty entries are visually distinguishable from media-bearing entries in all three modes, with preview clearly unavailable.
- **SC-007**: 100% of Vietnamese file names, titles, and metadata with diacritics round-trip from import through display in every mode without character corruption.
- **SC-008**: Imported entries, their media, technical properties, and the browser's display-mode preference survive session restarts with 100% fidelity.

## Assumptions

- **Sprint identity**: "Sprint 9" is Sprint Plan v2.1's merged sprint "File browser panel, Import, Preview & Format reading" (formerly v2 S10+S11), depending on Sprint 8 (feature 014, delivered).
- **Codec scope (resolves the sprint's "needs further investigation" item)**: Exactly three formats are in scope — PCM (WAV), BWF, MPEG-1 Layer II — matching the constitution's first-class set and the standard sample files. No transcoding this sprint (MP3 download/transcode is Sprint 12); files in any other format are rejected with a clear error. Any codec-list expansion is a later, separately-specified change confirmed by spike.
- **Dalet/Netia depth**: Out of scope this sprint. Interoperability conventions already shaped the Sprint 8 data model; actual Dalet XML / watch-folder exchange is Sprint 12.
- **"Drag from Explorer" interpretation (resolves NFI)**: Standard web drag-and-drop of files from the operating system's file manager into the application. Dragging content out of the application to the desktop, importing whole folders, and dropping onto folder-tree nodes (per clarification — the Browser panel is the sole drop target) are out of scope this sprint.
- **Upload limits (resolves NFI)**: Maximum 2 GB per file and 20 files per drop, confirmed by clarification. The sprint spike (per the constitution's spike-before-ambiguity rule) validates technical feasibility of these limits, not the numbers themselves; the behavior (clear rejection when exceeded) is fixed by FR-012/FR-013.
- **Format reading is proven**: Decoding of the three formats was demonstrated in the earlier proof-of-concept (per the sprint plan, "reuse proven PoC"); this spec treats correct reading of the standard samples as a requirement, not a research risk.
- **Preview is audition, not editing**: Preview plays the stored media as-is. Waveform display, seeking within the timeline, and all editing belong to the editor sprints (S15+). Pause/resume/stop and a visible position are the full preview surface this sprint.
- **Snippet mode definition**: Following the broadcast MAM convention this product interoperates with, snippet mode is a compact list where each item shows its name plus a short multi-line metadata summary. Exact fields per mode beyond the FR-002 minimums are a design-time decision, within the clarified bound that all modes are text-and-icon only (no waveform thumbnails this sprint).
- **Name derivation on import**: The catalog entry name is the source file's name; the BWF embedded description, when present, becomes the default title. Collisions are resolved by automatic uniquification (per clarification) — the Sprint 8 folder-uniqueness rule itself is unchanged, and explicit-name flows (named empty file) still reject collisions.
- **Empty file semantics**: A named empty file is a normal catalog entry with no media. Recording into it — including any arming/locking semantics — is entirely Sprint 19. Editing it is the editor sprints. This sprint it can be browsed, and (Sprint 10 onward) will be operable like any entry.
- **Permissions and authentication carry forward**: The Sprint 8 group-based, folder-inherited permission model governs all new operations (browse to list, read to preview, write to import/create). The single-credential authentication from Sprint 0 remains; multi-user provisioning is out of scope.
- **Scale tier carries forward**: ~100 items per folder, ~10,000 entries overall, folder depth ≤ 3, at least 10 concurrent users — unchanged from feature 014.
- **Storage of media**: Imported media is stored as the original, unaltered source content (per clarification — no transcode/normalization/proxy this sprint), durably, and retained recoverably under the existing soft-delete model (media of a soft-deleted entry is recoverable until purged; purge policy is a later concern with the Sprint 10 trash feature).
