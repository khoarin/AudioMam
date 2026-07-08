# Feature Specification: Multi-mode Open, Watch-folder Export & MP3 Download

**Feature Branch**: `019-open-modes-export-download`

**Created**: 2026-07-08

**Status**: Draft

**Input**: User description: "do sprint 12" (Sprint Plan v2.1 — Sprint 12: Multi-mode open, Watch folder export & MP3 download, items 12 & 18; merges v2 S17 + S18; depends on S9, S11; delivers milestone **R2a — file management complete**)

## Clarifications

### Session 2026-07-08

- Q: How deep should the watch-folder / Dalet export integration go this sprint? → A: **Local drop-folder + XML sidecar** — export writes the media file plus a Dalet-style XML sidecar into a configured server-side export directory; no live Dalet/Netia API this sprint. The XML structure is a documented broadcast-standard interpretation, validated against the requirements document at plan review; a real MAM connector is a later sprint. (Resolves the plan's S12 NFI "Dalet integration depth; XML structure; watch folder".)
- Q: What should "open in a mode" (metadata / production / on-air / preview) actually do now, given the audio editor does not exist until Sprint 15? → A: **View intents, editor deferred** — each mode routes to the appropriate surface (metadata = AM form in the Info panel; preview = player/listen); production and on-air open a clearly-labelled placeholder surface until the editor (S15) and playout exist. Opening carries **no** lock/checkout side effect and does not change status this sprint. Modes are read-oriented entry points.
- Q: Sprint 11 deferred automatic status migration ("move → auto status") to Sprint 12 — what triggers an automatic status change now? → A: **No automatic migration this sprint** — status stays fully manual (as shipped in S11); neither move nor export changes status automatically. The migration-rule NFI is deferred again to a later sprint, when a confirmed state machine exists. Export and open modes are therefore status-neutral.
- Q: What format does the download produce? → A: **The original stored format, byte-faithful (no transcode)** — download serves the file's stored bytes exactly as held (PCM WAV, BWF, or MPEG-1 Layer II), a lossless copy for external use. Content type is `audio/wav` (PCM/BWF) or `audio/mpeg` (MPEG-1 Layer II) and the suggested filename carries the matching extension (`.wav` / `.mp2`). (Supersedes the earlier MP3-transcode-on-download decision; transcoding now applies only to the export path, which still targets canonical BWF.)
- Q: What format is the media file written to the watch folder in — the stored format as-is, or a canonical broadcast format? → A: **Always a canonical broadcast format** — the exported media is transcoded to a single canonical broadcast format (assumption: **BWF**, falling back to PCM WAV) regardless of the file's stored format, so every drop-folder artifact is uniform for the downstream broadcast system. The canonical target format is a documented default, validated against the requirements document / downstream system's ingest spec at plan review.
- Q: How is a re-export of the same file named in the drop-folder — unique name, overwrite, or refuse on collision? → A: **Always a unique name per export** — each export writes a distinct media + XML pair whose base name carries a disambiguator (timestamp or sequence), so an export never overwrites a pair the downstream watcher may not yet have consumed, and every re-export is independently traceable (and recorded in history). The drop-folder may therefore hold multiple pairs for one file.
- Q: Is an MP3 download recorded in the file's history, like an export is? → A: **No** — downloads are not audited this sprint. Only exports produce a history event (FR-007); MP3 download and opening a file in a mode are lightweight read-style actions and add no history entry. Auditing downloads can be added in a later sprint without breaking this contract.
- Q: Do download and export act on a single file or a multi-selection? → A: **Single file only** this sprint — download, export, and open each act on exactly one selected file. Batch/multi-select download and export are out of scope and deferred to a later sprint; this keeps the "get files out" slice minimal and independently testable, and the operation contract can extend to batches later without rework.

## User Scenarios & Testing *(mandatory)*

Sprints 8–11 built the platform's file-management core: files live in folders with permissions (S8), are browsed/imported/previewed (S9), renamed/moved/copied/linked/trashed/restored (S10), and carry an editable AM form, a mutable status, and an auditable history (S11). Everything so far keeps files **inside** the system. Sprint 12 is the "get files out" sprint and closes phase R2a: a user can **open a file in a specific working mode** (metadata / production / on-air / preview), **export a file to a watch folder** as media plus a Dalet-style XML sidecar for downstream broadcast systems, and **download a file as MP3** for use in any external player — transcoding when the stored format is not already MP3.

The primary actor is the authorized user working in the Web client's catalog surfaces (File browser panel, Folder panel tree, Info panel), acting on live (non-trashed) files. All operations respect the group-based per-folder rights delivered in Sprint 8 (browse / read / write / delete, owner never locked out) and the catalog's refresh-on-action freshness rule. Consistent with the clarifications, opening a file in any mode and exporting or downloading it are **status-neutral** — they never change the file's lifecycle status.

### User Story 1 - Download a file in its original format (Priority: P1)

A user selects a live file they may read and downloads it. The file's stored bytes are delivered unaltered — a lossless, byte-faithful copy in its original format (PCM WAV, BWF, or MPEG-1 Layer II). The download plays correctly in a standard external media player, and the downloaded file name reflects the catalog file with the correct extension.

**Why this priority**: It is the smallest, most self-contained slice of "get files out" and delivers standalone value to every user immediately — no external system, folder mapping, transcode, or mode routing required. Serving the stored bytes reuses the Sprint 9 preview path, so it is also the lowest-risk slice.

**Independent Test**: Import a BWF sample → download it → the file downloads with a sensible name and plays end-to-end in an external player at the expected duration, byte-identical to the source; repeat with a PCM sample and an MPEG-1 Layer II sample → each downloads and plays in its original format.

**Acceptance Scenarios**:

1. **Given** a live file the user may read, **When** they download it, **Then** they receive the file's original stored bytes unaltered (no transcode), which play end-to-end in a standard external player with identical content and duration to the source.
2. **Given** files stored as PCM WAV, BWF, and MPEG-1 Layer II, **When** each is downloaded, **Then** it is served in that same format with the appropriate content type (`audio/wav` for PCM/BWF, `audio/mpeg` for MPEG-1 Layer II) and file extension.
3. **Given** a file whose title contains Vietnamese diacritics, **When** it is downloaded, **Then** the suggested download file name carries the title/name safely (no corruption; filesystem-safe).
4. **Given** an "empty" file entry that has no stored media (a named file reserved for later recording), **When** a user attempts to download it as MP3, **Then** the action is unavailable / refused with a clear reason and nothing is produced.
5. **Given** a user without the read right on the file's folder, **When** they attempt to download it, **Then** the attempt is denied without producing a file or exposing content.
6. **Given** a trashed file, **When** a user who can see it in the trash attempts to download it, **Then** the action is refused with a clear reason (getting files out is a live-file operation).

---

### User Story 2 - Export a file to the watch folder (media + Dalet XML) (Priority: P2)

A user selects a live file they may read and exports it to the configured watch folder. The system writes the media file and a companion Dalet-style XML sidecar (carrying the file's descriptive metadata) into the export drop-folder, where a downstream broadcast system can pick them up. The export is recorded in the file's history with the acting user and time; the file's status is unchanged.

**Why this priority**: Export is the sprint's item-18 headline and the integration point with downstream broadcast systems, but it depends on the media/transcode plumbing proven by P1 and on the descriptive record from S11. It delivers value on its own — a valid media+XML pair in the drop-folder — without needing the open-mode routing of P3.

**Independent Test**: Configure an export drop-folder → open a file with a filled AM form → export it → the drop-folder contains a media file plus a well-formed XML sidecar whose fields match the AM form → the file's history shows the export event with the actor and time → the file's status is unchanged.

**Acceptance Scenarios**:

1. **Given** a live file the user may read, **When** they export it to the watch folder, **Then** a media file and a companion XML sidecar are written to the configured export drop-folder, the pair shares a matching base name, and the XML is well-formed and validates against the documented schema.
2. **Given** a file with descriptive metadata (title, author, category, keywords, language, air date, etc.), **When** it is exported, **Then** the XML sidecar carries those field values faithfully, including Vietnamese diacritics, and the media file is playable.
3. **Given** a successful export, **When** the file's history is viewed, **Then** the export appears as an entry with the acting user and the time; **and** the file's lifecycle status is unchanged (export is status-neutral, per clarification).
4. **Given** the export drop-folder is not configured, is unreachable, or is not writable, **When** an export is attempted, **Then** it fails cleanly with a clear message, nothing partial is left behind (no orphaned media without XML or vice versa), and no history entry claims success.
5. **Given** a user without the read right on the file's folder, **When** they attempt to export it, **Then** the attempt is denied without writing anything.
6. **Given** an "empty" file entry with no stored media, **When** an export is attempted, **Then** it is refused with a clear reason (there is no media to export).
7. **Given** a file exported once already, **When** it is exported again, **Then** the second export is written under a distinct, unique base name (never overwriting the prior pair), both pairs coexist in the drop-folder, and the second export is recorded in history too.

---

### User Story 3 - Open a file in a working mode (metadata / production / on-air / preview) (Priority: P3)

A user chooses how to open a file from its actions — **metadata** (the AM form for describing it), **preview** (listen/audition), **production** (the editing surface), or **on-air** (the playout surface). Metadata and preview open their real, working surfaces; production and on-air open a clearly-labelled placeholder that states the editing/playout capability arrives in a later sprint. Opening in any mode is read-oriented, changes no status, and takes no lock.

**Why this priority**: The four open modes are the sprint's item-12 UI surface and the entry points the later editor/playout sprints plug into, but two of the four are placeholders today, so this story is the least immediately valuable slice. It is independently testable: each mode opens the correct surface (or a labelled placeholder) with the right rights checks.

**Independent Test**: Select a live file → open it in metadata mode → the AM form opens on that file; open it in preview mode → the player opens and can audition it; open it in production and on-air modes → each opens a labelled placeholder that names the file and states the capability is forthcoming; none of the four changes the file's status.

**Acceptance Scenarios**:

1. **Given** a live file the user may read, **When** they open it in **metadata** mode, **Then** its AM form opens (in the Info panel) showing that file's descriptive record.
2. **Given** a live file the user may read whose entry has stored media, **When** they open it in **preview** mode, **Then** a player opens and can audition the file; **and given** an empty entry with no media, preview is unavailable / states there is nothing to play.
3. **Given** a live file, **When** they open it in **production** or **on-air** mode, **Then** a clearly-labelled placeholder surface opens identifying the file and stating that editing (S15) / playout arrives in a later sprint — no error, no dead end.
4. **Given** any of the four open modes, **When** a file is opened, **Then** its lifecycle status is unchanged and no lock or checkout is taken (opening is status-neutral and non-exclusive, per clarification).
5. **Given** a user without the read right on the file's folder, **When** they attempt to open it in any mode, **Then** the attempt is denied without exposing content.
6. **Given** a link appearance of a file (Sprint 10 link), **When** it is opened in any mode, **Then** the mode operates on the root file's single record, consistent with Sprint 10/11's "operations happen on the root" rule.

---

### Edge Cases

- What happens when a download or export is requested on a **link** row (Sprint 10 links)? → It resolves to the **root file's** media and metadata; there is one media stream and one descriptive record however many folders the file appears in.
- What happens when an **export transcode fails** (corrupt or unexpected content that passed import but cannot be re-encoded to the canonical format)? → The export fails cleanly with a clear message and leaves no orphaned media/XML. (Download never transcodes — it streams the original bytes — so it has no transcode-failure mode.)
- What happens when an **export is interrupted** partway (process/disk failure)? → The drop-folder must not be left with a half-written media file or a media file without its XML sidecar; a downstream watcher must never see an incomplete pair (media and XML appear atomically or the export is reported failed).
- What happens when the export **base name would collide** with an existing pair in the drop-folder? → Every export is written under a unique base name (base name + timestamp/sequence disambiguator), so it never overwrites an existing pair; the acting user can tell exactly what was written, and multiple exports of one file coexist.
- What happens to **Vietnamese diacritics** in the XML sidecar and the suggested download file name? → Preserved end to end without corruption; the download name is also filesystem-safe across common operating systems.
- What happens when a user opens the **same file in two modes** (e.g. metadata and preview)? → Both are allowed; opening takes no exclusive lock (per clarification), so nothing blocks.
- What happens when a file is **trashed after** its AM form was exported earlier? → The prior export in the drop-folder is untouched (it is a copy handed off); the file itself becomes non-exportable/non-downloadable while trashed.
- What format does a **download** carry? → The file's original format, unaltered — an MPEG-1 Layer II file downloads as MPEG-1 Layer II (`audio/mpeg`, `.mp2`), a PCM/BWF file as a WAV container (`audio/wav`, `.wav`); no transcode ever runs on the download path.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users with the read right on a live file's folder MUST be able to download the file's stored audio in its ORIGINAL format, byte-faithful and unaltered (no transcode) — served as `audio/wav` (PCM WAV, BWF) or `audio/mpeg` (MPEG-1 Layer II).
- **FR-002**: The downloaded file MUST play end-to-end in standard external players with identical content and duration to the source, and MUST be delivered as an attachment with a sensible, filesystem-safe file name derived from the file's title/name and carrying the format's extension (`.wav` / `.mp2`), preserving Vietnamese text without corruption.
- **FR-003**: Users with the read right on a live file's folder MUST be able to export the file to a configured server-side watch drop-folder, producing a media file and a companion Dalet-style XML metadata sidecar that share a matching base name; the XML MUST be well-formed and conform to the documented schema. The exported media MUST be transcoded to a single canonical broadcast format (documented default BWF, falling back to PCM WAV) regardless of the file's stored format, so every exported artifact is uniform for the downstream system.
- **FR-004**: The exported XML sidecar MUST faithfully carry the file's descriptive metadata (at least: name, title, owner, group, category, status, description, author, editor, keywords, source, language, air date) and the media's technical properties, preserving Vietnamese diacritics; the exported media MUST be playable.
- **FR-005**: Export MUST be atomic from a downstream watcher's perspective: a partial or failed export MUST NOT leave a media file without its XML sidecar (or vice versa), and MUST NOT leave a truncated media file the watcher could pick up as complete. Each export MUST be written under a unique base name (base name + timestamp/sequence disambiguator) so it never overwrites an existing pair; multiple exports of one file coexist in the drop-folder.
- **FR-006**: When the export drop-folder is unconfigured, unreachable, or not writable, or when a transcode/write fails, the operation MUST fail with a clear message, leave nothing partial behind, and record no success.
- **FR-007**: Every successful export MUST be recorded in the file's history (Sprint 11) with the acting user and the time; export MUST NOT change the file's lifecycle status. MP3 downloads and opening a file in a mode are NOT recorded in the file's history this sprint (per clarification) — export is the only Sprint 12 operation that produces a history event.
- **FR-008**: Users with the read right MUST be able to open a live file in one of four working modes — **metadata**, **preview**, **production**, **on-air**. Metadata MUST open the file's AM form (Info panel); preview MUST open a player able to audition the file; production and on-air MUST open a clearly-labelled placeholder surface that identifies the file and states the editing/playout capability arrives in a later sprint.
- **FR-009**: Opening a file in any mode MUST be status-neutral and non-exclusive — it MUST NOT change the file's status and MUST NOT take any lock or checkout (per clarification).
- **FR-010**: Download, export, and open in preview/production/on-air MUST require stored media; an "empty" file entry (no media) MUST refuse download/export/preview with a clear reason, while metadata mode remains available.
- **FR-011**: All Sprint 12 operations MUST enforce the established rights model — read to open (any mode), download, or export; owner always allowed — denying unpermitted attempts without producing output or exposing content.
- **FR-012**: Download, export, and open MUST operate on **live** files only; a trashed file MUST refuse all three with a clear reason while remaining viewable to whoever may see it in the trash.
- **FR-013**: Download, export, and open MUST resolve a link appearance (Sprint 10) to the root file's single media stream and descriptive record.
- **FR-014**: The system MUST NOT perform any automatic status migration this sprint — neither move nor export changes status automatically (the migration-rule NFI is deferred; status changes remain the manual Sprint 11 operation).
- **FR-015**: Download, export, and open each MUST operate on exactly one selected file this sprint; batch/multi-select download and export are out of scope (deferred to a later sprint).

### Key Entities

- **Export drop-folder (watch folder)**: a configured server-side destination directory into which exports are written as a media + XML pair for downstream broadcast systems to collect. Configuration-level, not user-managed content; a real external MAM connector is out of scope this sprint.
- **Export XML sidecar**: a Dalet-style XML document generated per export, carrying the file's descriptive metadata and technical properties in a documented schema; a broadcast-standard interpretation to be validated against the requirements document at plan review.
- **Download artifact**: the file's original stored bytes streamed on demand as an attachment for external use; unaltered (no transcode) and not persisted as a new catalog entry.
- **Open mode**: the user's chosen working intent for a file — metadata, preview, production, or on-air — that routes to the appropriate surface (real or placeholder). A UI/interaction concept, not stored file state; carries no status or lock side effect this sprint.
- **File entry (reused)**: the Sprint 8–11 catalog record; this feature reads its media (`MediaInfo`) and its descriptive fields for download/export, and appends an export event to its history. No new persistent field is added to the file itself.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of live files with stored media can be downloaded in their original format and play end-to-end in a standard external player, for each supported stored format (PCM, BWF, MPEG-1 Layer II), byte-identical to the source.
- **SC-002**: 100% of successful exports place a matching media + well-formed XML pair in the drop-folder whose XML fields equal the file's AM-form values (including Vietnamese text) with 100% fidelity, and every export appears in the file's history with the correct actor and time.
- **SC-003**: 0% of failed or interrupted exports leave a consumable partial artifact (no lone media, no lone XML, no truncated media) in the drop-folder.
- **SC-004**: 100% of unpermitted attempts (download/export/open without the read right) and all three operations on trashed or empty-media files are denied with a clear reason and produce no output.
- **SC-005**: Each of the four open modes opens its correct surface (or labelled placeholder) for a permitted file within 2 seconds under normal working conditions, and never changes the file's status.
- **SC-006**: An MP3 download or a watch-folder export of a typical broadcast file completes within an acceptable interactive time under normal working conditions (target: ≤ 10 seconds for a file up to the 2 GiB import limit's typical working sizes), or streams progress rather than appearing hung.

## Assumptions

- The **watch-folder export** is a local server-side drop-folder plus a documented Dalet-style XML sidecar; there is no live Dalet/Netia API integration this sprint (per clarification). The XML schema is a broadcast-standard interpretation to be validated against the requirements document at plan review and adjusted there if it differs; a real MAM connector is a later sprint.
- The **exported media is transcoded to one canonical broadcast format** (assumed BWF, falling back to PCM WAV) for every export regardless of stored format (per clarification), so the drop-folder is uniform for the downstream system. The canonical target is a documented default, validated against the requirements document / downstream ingest spec at plan review. This is distinct from the MP3 download path (US1), which targets external players.
- **Open modes are view intents** (per clarification): metadata and preview open real surfaces; production and on-air open labelled placeholders until the editor (Sprint 15) and playout arrive. Opening takes no lock and changes no status.
- **No automatic status migration** ships this sprint (per clarification): status remains the manual Sprint 11 operation; the plan's "move → auto status" and the S11 "state machine & migration rules" NFI are deferred to a later sprint with a confirmed state machine.
- **Download** serves the file's original stored bytes unaltered — no transcode (per clarification, superseding the earlier MP3-on-download decision). Only the **export** path transcodes, and only to the canonical broadcast format (BWF). A separate MP3/other download format can be added later without changing this contract.
- The **rights model** carried from Sprints 8/10/11 applies unchanged: read = open (any mode), download, export; delete stays reserved for trash/restore; the owner is never locked out. No new right is introduced.
- The catalog's **refresh-on-action** freshness rule (no live push) continues to apply; the export history event is read like any other Sprint 11 history entry.
- The **Info panel** (AM form) and the **preview/player** already exist from Sprints 11 and 9 respectively; metadata and preview modes route to those existing surfaces rather than building new ones.
- **Link and trash** semantics are inherited: operations resolve to the root file (Sprint 10) and are refused on trashed files (getting files out is a live-file operation).
- The **single authorized account** from Sprint 0 continues to act on behalf of end users; "actor" in the export history event means the authenticated user identity available today.
- Export destination configuration (drop-folder path) is an **operator/deployment setting**, not a per-user or in-app managed value this sprint.
