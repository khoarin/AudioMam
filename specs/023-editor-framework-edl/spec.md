# Feature Specification: Editor Framework & EDL Model

**Feature Branch**: `023-editor-framework-edl`

**Created**: 2026-07-08

**Status**: Draft

**Input**: User description: "do sprint 15" — Sprint 15 of the master roadmap: *Editor framework & EDL model — fill the Editor panel: open a file, draw its waveform, non-destructive EDL/segment model, drag a file in (reuse proven PoC). Test: open sample → segments → EDL save/load. Dep: Sprint 9 (file browser/import/preview).*

## Overview

Sprint 15 turns the Editor panel from a visual placeholder into the **first working editing surface**. A user can bring a catalog audio file into the editor, see its **waveform**, and build up an **edit** as an arrangement of **segments** on a timeline — where every segment merely *references* a source file and a portion of it, so the underlying media is **never altered** (non-destructive). The edit is captured as an **Edit Decision List (EDL)** the user can **save and reopen** to continue later. This is the foundation every later editor sprint fills in: transport/audition (S16), tracks & selection (S17), segment editing (S18), recording (S19+), effects and mixing (S23–24). Sprint 15 deliberately delivers the *framework and the model* — not playback, not cut/copy/paste, not multitrack management.

The editor stays behind the existing `Editor` feature flag; a fault in the editor is contained to the Editor panel and never blocks browse, import, metadata, or search.

## Clarifications

### Session 2026-07-09

- Q: Where do saved edits (EDLs) live, and what is their access scope? → A: Server-side, per-user, private — an owner-scoped bounded context mirroring the shipped Workspaces / Search-profiles pattern (new API endpoints + migration); edits survive across devices/sessions and are not shared between users.
- Q: On a single track, how may segments be positioned along the timeline? → A: Free positioning — each segment has an explicit start position; gaps are allowed, but two segments on the same track MUST NOT overlap.
- Q: How are saved edits named and identified? → A: Name is unique per owner; re-saving under the same name overwrites (upsert), matching the Workspaces / Search-profiles convention.
- Q: How is the waveform produced for display? → A: Client-side decode reusing the proven preview/playback path (native decode for WAV/BWF, WASM decode for MP2, peaks computed in the browser); no new waveform/peaks endpoint this sprint.
- Q: How do "open a file" and "drag-in / add to edit" relate? → A: There is no separate "open" that replaces the edit — every bring-in (folder tree, file browser, search, drag) appends the file as a new segment to the current edit; starting over is a distinct explicit "New edit" action.
- Q: Where does a newly added segment land by default? → A: At the start of the timeline (time 0); if that would overlap an existing segment on the track, it snaps forward to the earliest position that avoids overlap.
- Q: What time precision does the EDL model use for positions and in/out offsets? → A: Sample-accurate — positions and offsets are expressed in sample frames (not milliseconds).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Bring a file in and see its waveform (Priority: P1)

An editor brings a catalog audio file into the editor (from the folder tree, file browser, or search) and sees an accurate waveform of its audio drawn across a time ruler, so they can visually locate content before doing any work.

**Why this priority**: Without bringing a file in and rendering its waveform there is no editor at all. This is the minimum viable editing surface and everything else builds on it; it is demoable on its own (bring in a sample → waveform appears).

**Independent Test**: With the `Editor` flag on, bring a standard sample file (PCM WAV, BWF, and MPEG-1 Layer II) from the folder tree / file browser / search into the editor and confirm a waveform matching the audio is drawn along a time ruler with the correct total duration, for each sample format.

**Acceptance Scenarios**:

1. **Given** the Editor flag is on and the editor is empty, **When** the user brings a sample WAV file in, **Then** it is added as the first segment (at time 0) and a waveform for the whole file is drawn along a time ruler whose extent equals the file's duration.
2. **Given** a BWF and an MPEG-1 Layer II sample, **When** each is brought in, **Then** a correct waveform renders for each (the MP2 file decodes and renders like the natively supported formats).
3. **Given** the editor already contains an edit, **When** the user invokes the "New edit" action, **Then** the editor returns to an empty state with no stale waveform artifacts from the previous edit.
4. **Given** a file whose format is not a supported audio format, **When** the user tries to bring it into the editor, **Then** the editor shows a clear, localized message and does not corrupt the current edit.

---

### User Story 2 - Build a non-destructive edit from segments (Priority: P2)

An editor assembles an edit by adding one or more source files to the timeline as **segments**, arranging their order/position, so they can compose material — while the original files on disk remain byte-for-byte unchanged.

**Why this priority**: The EDL/segment model is the core deliverable of this sprint and the abstraction every later editing operation depends on. It delivers value on top of US1 (compose from multiple sources) and proves the non-destructive contract, but it is only reachable once a file can be brought in and drawn (US1).

**Independent Test**: Bring one file in (US1), then **drag a second catalog file into the editor** (and/or use an explicit "add to edit" action); confirm each added file appears as a distinct segment on the timeline referencing its source, that segments can be arranged (ordered/positioned) along the time ruler, and that after these actions the original source files are unchanged on disk.

**Acceptance Scenarios**:

1. **Given** the editor already contains a segment, **When** the user drags another catalog file into the editor, **Then** a new segment referencing that file is added — defaulting to time 0 and snapping forward to the earliest non-overlapping position — and its waveform is drawn.
2. **Given** two or more segments on one track, **When** the user changes a segment's start position along the time ruler, **Then** the edit reflects the new position, gaps between segments are allowed, and the system prevents the segment from overlapping another segment on the same track (no silent overwrite of another segment's source data).
3. **Given** a segment that references only part of a source file (defined start/end offsets within the source), **When** the segment is shown, **Then** only the referenced portion's waveform and duration are represented, and the source file itself is not modified.
4. **Given** any sequence of add / arrange actions, **When** the user inspects the referenced source files, **Then** their bytes, size, and metadata are identical to before the actions (non-destructive guarantee).

---

### User Story 3 - Save an edit and reopen it later (Priority: P3)

An editor saves the current edit (the EDL) and later reopens it, finding the same segments, arrangement, and source references restored, so work survives across sessions.

**Why this priority**: Persistence is what makes the editor usable beyond a single session and is the explicit sprint acceptance ("EDL save/load"). It depends on there being an edit to save (US2), so it is prioritized last of the three while still being in-scope this sprint.

**Independent Test**: Build an edit with several segments (US2), save it under a name, close/clear the editor, then reopen the saved edit and confirm the segments, their order/positions, source references, and per-segment offsets are restored identically; a saved edit that references a source file which no longer exists is handled gracefully.

**Acceptance Scenarios**:

1. **Given** an edit with multiple segments, **When** the user saves it, **Then** the edit is stored and can be listed and reopened later by the same user.
2. **Given** a previously saved edit, **When** the user reopens it, **Then** every segment, its source reference, its in/out offsets, and its timeline position are restored so the arrangement matches what was saved.
3. **Given** a saved edit that references a source file that has since been deleted or moved out of reach, **When** the user reopens it, **Then** the editor loads the still-valid segments and clearly flags the unresolved segment(s) without failing the whole load.
4. **Given** an empty editor (no segments), **When** the user saves, **Then** the system either saves an empty edit or clearly indicates there is nothing to save (predictable, non-destructive behavior).

---

### Edge Cases

- **Unsupported / corrupt source**: bringing in a non-audio file, or a file whose media fails to decode, shows a localized error and leaves any current edit intact.
- **Very long file**: bringing in a long-duration file renders a waveform without freezing the UI (progressive/summarized rendering acceptable) and stays within the performance budget at the sample tier.
- **MPEG-1 Layer II**: MP2 sources decode client-side (reusing the proven preview/PoC decode path) and render like natively supported formats.
- **Missing source on reopen**: a saved EDL that points to a deleted/moved/permission-withheld source loads the resolvable segments and flags the rest rather than erroring out.
- **Zero-length / degenerate segment**: a segment whose in/out offsets collapse to zero length is rejected or normalized, never crashing the edit.
- **Overlap attempt**: positioning a segment so it would overlap another segment on the same track is prevented (rejected or snapped), leaving both segments intact.
- **Duplicate save name**: saving an edit under a name the owner already used overwrites that existing edit (upsert), not a second copy.
- **Empty edit**: opening the editor with nothing loaded is a valid state; saving an empty edit behaves predictably. The "New edit" action returns to this empty state.
- **Mixed sample rates**: segments whose sources have different sample rates coexist in one edit; sample-accurate positions/offsets are handled without cumulative rounding drift across the timeline.
- **Flag off**: with the `Editor` flag off, the Editor panel remains a placeholder and no editor markup, actions, or persistence surface leak into the shell.
- **Concurrency**: the same user reopening the same saved edit in two places sees a predictable last-writer-wins result on save (no data corruption).
- **Permission scope**: a user cannot bring in, add, or reference a source file they are not permitted to see, and cannot list or reopen another user's saved edits.

## Requirements *(mandatory)*

### Functional Requirements

**Bring-in & waveform (US1)**

- **FR-001**: Users MUST be able to bring a catalog audio file into the current edit from the existing file surfaces (folder tree, file browser, and/or search result); each brought-in file is appended as a new segment and never replaces or discards the current edit.
- **FR-002**: The system MUST render a waveform of each segment's source audio aligned to a shared time ruler, with the ruler covering the full extent of the edit's placed segments and each segment's drawn extent equal to its true duration.
- **FR-003**: The system MUST render correct waveforms for all standard sample formats — PCM WAV, BWF, and MPEG-1 Layer II — by decoding the source in the browser (reusing the existing preview/playback path: native decode for WAV/BWF, client-side WASM decode for MP2) and computing display peaks client-side; no server-side waveform/peaks endpoint is introduced this sprint.
- **FR-004**: The system MUST provide an explicit "New edit" action that clears the editor to an empty edit without leaving stale waveform artifacts; only "New edit" or loading a saved edit (FR-013) replaces the working edit — bringing a file in never does.
- **FR-005**: Bringing in a file whose format is unsupported or whose media cannot be decoded MUST produce a clear, localized message and MUST NOT corrupt or discard the current edit.

**Non-destructive EDL / segment model (US2)**

- **FR-006**: The system MUST represent an edit as an ordered arrangement of **segments** on a timeline, where each segment **references** a source file and a portion of it (source in/out offsets) plus a timeline position. All positions and in/out offsets MUST be expressed sample-accurately (in sample frames), not in milliseconds.
- **FR-007**: The system MUST NOT alter, re-encode, or delete any referenced source file, its bytes, or its metadata as a result of any bring-in / add / arrange action (non-destructive guarantee).
- **FR-008**: Users MUST be able to add a source file to the current edit as a new segment by **dragging the file into the editor** and/or via an explicit "add to edit" action. A newly added segment MUST default to the start of the timeline (time 0), snapping forward to the earliest position that does not overlap an existing segment on the track.
- **FR-009**: Users MUST be able to arrange segments along the time ruler by setting each segment's start position; the edit reflects the new arrangement, gaps between segments on a track are allowed, and two segments on the same track MUST NOT overlap.
- **FR-010**: A segment MUST be able to reference only part of its source (start/end offsets within the source), representing only that portion's duration and waveform, without modifying the source.
- **FR-011**: The system MUST prevent or normalize degenerate segments (e.g., zero or negative length) so the edit never enters a corrupt state.

**Save / load the EDL (US3)**

- **FR-012**: Users MUST be able to save the current edit (EDL) under a name so it persists server-side beyond the session and can be reopened later. The edit name MUST be unique per owner; saving under a name that already exists for that owner overwrites (upserts) the existing edit.
- **FR-013**: Reopening a saved edit MUST restore every segment's source reference, in/out offsets, and timeline position so the arrangement matches what was saved.
- **FR-014**: Users MUST be able to list and reopen their own saved edits (server-persisted, owner-scoped).
- **FR-015**: Reopening a saved edit whose source file(s) are missing/moved/withheld MUST load the resolvable segments and clearly flag the unresolved one(s) rather than failing the entire load.
- **FR-016**: Saved edits MUST be private to their owner — a user cannot list, open, or otherwise access another user's saved edits; sharing edits between users is out of scope this sprint.

**Containment, scope & documentation**

- **FR-017**: All editor UI, actions, and persistence MUST sit behind the existing `Editor` feature flag; with the flag off the Editor panel remains a placeholder and no editor surface leaks into the shell.
- **FR-018**: A fault in the editor (bring-in, waveform, add, arrange, save, load) MUST be contained to the Editor panel and MUST NOT block browse, import, metadata/status, or search.
- **FR-019**: The system MUST enforce existing permission scoping — a user cannot bring in, add, or reference a source file they are not permitted to see.
- **FR-020**: All new user-facing labels, actions, and messages MUST be localized in English and Vietnamese, consistent with existing surfaces, and Vietnamese file names/titles MUST round-trip through bring-in/add/save/reopen.
- **FR-021**: Any new persistence and any new/changed request contracts MUST be documented (data model + API contract) in the same change set, consistent with the project's living-documentation and API-first practices.
- **FR-022**: The waveform MUST be rendered in the editor's established visual style shown in the approved editor mockup — a mirrored amplitude waveform inside a rounded, tinted segment block with an accent edge and a segment label — using the shared design-system theme tokens (not ad-hoc colors), rendered crisply on high-DPI displays, and correct in both the dark (default) and light editor themes.

### Key Entities *(include if data involved)*

- **Edit (EDL Document)**: A named, owner-scoped, non-destructive editing project persisted server-side. Its name is unique per owner (re-save under the same name upserts). Holds an ordered collection of tracks/segments and enough state to reopen. Owned by one user; private to that user.
- **Track**: A lane on which segments are placed. Sprint 15 establishes the concept; a working edit uses at least one track. (Adding/removing multiple tracks is Sprint 17.)
- **Segment**: A placed reference on the timeline — points to a Source reference, a start/end offset within that source, and an explicit timeline start position (and belongs to a track). Positions and offsets are expressed in sample frames (sample-accurate), not milliseconds. Segments on the same track may have gaps between them but MUST NOT overlap. Carries no audio data of its own.
- **Source reference**: A pointer to an existing catalog file + its stored media (format, duration). The source is read-only from the editor's perspective.
- **Waveform / peaks**: A visual summary of a source's (or segment's) amplitude over time, derived from the source media for display only; not authoritative edit data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can bring any standard sample file (PCM WAV, BWF, MPEG-1 Layer II) into the editor and see a correct waveform aligned to a time ruler matching the file's duration — verified for all three formats.
- **SC-002**: A user can build an edit of at least 3 segments drawn from 2+ source files (via drag-in and/or add action) and arrange them along the timeline.
- **SC-003**: After any bring-in / add / arrange sequence, 100% of referenced source files are byte-for-byte and metadata identical to before — the non-destructive guarantee holds with zero exceptions.
- **SC-004**: A saved edit reopened later restores 100% of its segments, source references, in/out offsets, and positions identically to the saved state.
- **SC-005**: Reopening a saved edit with one missing source loads all resolvable segments and flags exactly the unresolved segment(s), with no whole-load failure.
- **SC-006**: Bringing a sample-tier file into the editor and rendering its waveform completes within ~2 seconds with no perceptible UI freeze at the standard sample-media tier.
- **SC-007**: With the `Editor` flag off, no editor surface, action, or persisted-edit access is reachable, and existing browse/import/metadata/search suites remain green.
- **SC-008**: The rendered waveform matches the approved editor mockup's visual style — mirrored amplitude, rounded tinted segment block with an accent edge and label — is visually crisp on high-DPI displays (no blur), and renders correctly in both the dark and light editor themes, confirmed by a design/visual review against the mockup.

## Assumptions

- **Scope of this sprint is the framework and model, not playback or editing operations.** Transport/audition (play/seek/zoom/undo/scrub) is Sprint 16; segment cut/copy/paste/split/trim is Sprint 18; add/delete track and selection/lasso is Sprint 17; recording is Sprint 19+. Sprint 15 delivers: bring-in + waveform + non-destructive segment/EDL model + drag-in + save/load.
- **A working edit uses a single (initial) track this sprint**; the model is designed so multiple tracks can be added in Sprint 17 without reshaping the EDL.
- **Waveform generation reuses the proven in-browser decode path** already used for preview/playback (native decode for WAV/BWF, client-side WASM decode for MP2), with display peaks computed client-side (see Clarifications). No server-side waveform/peaks endpoint is added this sprint; the requirement is that a correct waveform renders within the performance budget, using progressive/summarized rendering for long files if needed.
- **Saved edits are persisted server-side, per user, and private** with an owner-unique name (re-save upserts), mirroring the delivered Workspaces / Search-profiles persistence pattern (see Clarifications). Cross-user sharing/collaboration on edits is out of scope.
- **Adding a file creates a segment for the whole source by default**, placed at time 0 and snapped forward past any existing segment (see Clarifications); per-segment in/out offsets are captured by the model and honored on save/reopen even though the fine-grained interactive trimming UI arrives in Sprint 18.
- **Bringing a file in always appends; there is no replace-on-open.** Starting over is an explicit "New edit" action, and loading a saved edit replaces the working edit. No unsaved-changes prompt is required this sprint (kept minimal; can be added later).
- **The EDL is sample-accurate**: positions and in/out offsets are stored in sample frames, not milliseconds, to avoid rounding drift and data-model rework when trimming (S18) and time/level processing (S21) arrive. Sources with differing sample rates are supported.
- **The editor operates on existing catalog files**; importing new files from the machine into the editor is out of scope here (Sprint 26 covers editor import/export).
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint; independent-test scenarios run against them.
- **Non-destructive is a hard constraint** (project constitution): the editor never mutates stored media; all edits live in the EDL only.
