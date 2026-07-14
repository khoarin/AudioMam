# Feature Specification: Editor Clipbin — Collapsible Bin in the Folder Panel

**Feature Branch**: `033-clipbin-panel`

**Created**: 2026-07-14

**Status**: Draft

**Input**: User description: "do sprint 25" — Sprint 25 of the master roadmap: *Clipbin panel (item 16) — fill Clipbin panel: tabs; insert selection/segment/file (from editor/folder/search); preview; drag clip into track. Test: insert from editor + from search → preview → drag to track inserts. Dep: Sprint 18, Sprint 14.*

## Overview

Sprint 25 fills the **Clipbin** — the editor's reusable **staging library** for audio — as a **collapsible section inside the left Folder panel**, exactly as the mockup shows it (`docs/mockup/edit-page.html`): the left panel stacks a file-search box, the **folder tree** (*Thư mục*), and the **Clipbin** below it. The Clipbin is **not** a separately-docked panel; it shares the Folder panel and can be **expanded or collapsed** so it gets out of the way when unused. Until now the Clipbin has existed only as an empty registered placeholder standalone dock panel (`panelRegistry` id `clipbin`, `shell.panel.clipbin`); this sprint **replaces that standalone placeholder** with a Clipbin section living in the Folder panel. It turns the Clipbin into a working bin where an editor **collects** clips from three places — a **selection or segment** lifted from the editor timeline, a whole **file** from the folder tree, and a **search result** — organizes them into named **bins**, **previews** (auditions) any clip in place, and **drags a clip onto a track** in the editor timeline to insert it. It is the editor's answer to "keep the bits I reuse — jingles, stings, stock takes, saved selections — one drag away."

A **clip is a non-destructive reference to audio**, never a copy of source bytes (Principle IV): it records where the audio lives (a catalog file, or a segment/selection's source range with its Sprint-21 processing), plus a display name and color. Collecting a clip copies **no media**; previewing it plays that referenced audio; dragging it into a track inserts a **new segment that references the same source** — exactly the non-destructive placement the editor already uses for paste/drop (Sprint 18) and the overlap resolution shipped in Sprint 22 (crossfade / overwrite chooser). Nothing this sprint mutates an original source file or the current edit's own document, and every timeline insert is a single undoable step.

The sprint delivers, capability by capability:

- **Collect clips from editor / folder / search (US1)** — add a clip to the Clipbin from an **editor selection or segment** (via the editor), a **file in the folder tree/browser** (via its actions menu / drag), and a **search result** (via the search results popup). Each becomes a clip entry in the active bin with a name, a color, and a note of where it came from. Collecting copies no audio and never alters the source.
- **Drag a clip into a track (US2)** — drag a clip from the Clipbin onto a position on a track in the editor timeline; it inserts as a **new segment referencing the clip's source** at the drop point, obeying the editor's existing placement and overlap rules (Sprint 18 drop; Sprint 22 crossfade/overwrite chooser on overlap), as a **single undoable** step. This is the sprint's headline payoff and explicit acceptance test.
- **Preview a clip (US3)** — audition a clip **inside the Clipbin** (play / stop) without touching the timeline playhead or transport, reusing the Sprint-16 playback/audition engine, so the editor can confirm a clip before inserting it.
- **Organize clips into named bins, and collapse the Clipbin (US4)** — create, rename, delete, and reorder **bins** (the mockup's *Intro*, *Tiếng nền*); each bin is a named group holding its own set of clips; a **default** bin always exists; clips are added to the **active** bin. The whole Clipbin **section header expands/collapses** to hide or show its content within the Folder panel, and that collapsed/expanded state is remembered. Bins make the Clipbin a browsable library rather than one flat list.
- **Manage & persist clips (US5)** — **rename**, **recolor**, **remove**, and **reorder** clips within a bin, and have the whole Clipbin (bins + clips) **persist per user across reload and re-login** so a curated library survives sessions.

Sprint 25 deliberately delivers **the Clipbin as a collapsible, multi-bin section of the Folder panel: collect-from-editor/folder/search, in-place preview, and drag-to-track insert** — and nothing else. It does **not** add the **effects rack** (Sprint 23) or **automation envelopes / auto-save / the Mixer panel** (Sprint 24, though the Clipbin's own persistence is delivered here), and it is **not** a rendering feature: a clip references audio, it does not bounce a new file (that is Sprint 22's Save-into-catalog / Merge, spec 032). It does not add **multiple editor windows, broadcast import/export, or the action log** (Sprint 26). The EDL/segment model and drop placement (Sprints 15/18), the audition engine (Sprint 16), the overlap chooser (Sprint 22), the catalog file & folder model (Sprints 8–12), and full-text/advanced search (Sprints 13/14) are **reused here, not re-specified**.

## Clarifications

### Session 2026-07-14

- Q: How should the Clipbin (bins, clips, active bin, collapsed/expanded state) be persisted? → A: **Per-user, server-backed** — the Clipbin persists across devices and re-logins (like the Sprint-15 `editor.edits` store and Sprint-7 workspaces); another user's Clipbin is never shown. This requires a new **OpenAPI contract** under `docs/api/` and a **DB migration** under `infrastructure/<db-type>/migration/` (Principles VI/VII) — this sprint carries back-end work.
- Q: How does a clip capture its audio, especially a multi-track / multi-segment editor selection? → A: **Single-lane EDL reference** — a clip is **one audio lane**: a reference to a single source region with its Sprint-21 processing (a catalog file, a segment, or a single-track slice of a selection). It captures **no rendered media** and drops in as **exactly one segment** referencing that source. A selection is **not** captured as a multi-track mixdown; genuine multi-track/multi-segment consolidation is out of scope here — that is **Merge** (Sprint 22).
- Q: How should the named bins be presented inside the collapsible Clipbin section (narrow left panel)? → A: **Accordion sub-sections** — each bin is its own collapsible group stacked under the Clipbin section header (matching the mockup's stacked labels *Intro* / *Tiếng nền*); more than one bin may be open at once.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Collect clips into the Clipbin from the editor, folder, and search (Priority: P1)

An editor keeps reaching for the same handful of audio — a station jingle, a clean two seconds of room tone, a take they might re-use. They want a place to stash it. From the **editor** they select a range (or a segment) and **Add to Clipbin**; from the **folder tree / browser** they add a whole **file**; from a **search result** they add a found file. Each lands in the Clipbin's active bin as a clip with a readable name and a color, noting where it came from. No audio is copied and no source changes — the clip is a lightweight reference.

**Why this priority**: A bin you cannot fill is worthless; collecting from the three named sources (editor / folder / search) is the sprint's foundational slice and half of its explicit test ("insert from editor + from search"). It is demoable on its own: add from the editor, the folder, and search → three clip entries appear. It builds only on already-shipped surfaces (editor selection S17, folder/browser S8–9, search S13–14).

**Independent Test**: With the `Clipbin` flag on, **add** a clip from (a) an editor selection/segment, (b) a folder-tree/browser file, and (c) a search result — confirm each appears as a distinct clip in the active bin with a name, color, and source indicator; confirm collecting copies **no source bytes** and leaves the source file and the current edit **unchanged** (Principle IV); confirm an add from a source the user cannot read is refused with clear feedback.

**Acceptance Scenarios**:

1. **Given** an editor selection (or a selected segment) on the timeline, **When** the user chooses **Add to Clipbin**, **Then** a clip referencing that selection/segment (with its Sprint-21 processing) appears in the active bin, named and colored, and neither the source nor the current edit is mutated.
2. **Given** a file in the folder tree or browser, **When** the user adds it to the Clipbin, **Then** a clip referencing that catalog file appears in the active bin.
3. **Given** a file in the search results popup, **When** the user adds it to the Clipbin, **Then** a clip referencing that file appears in the active bin.
4. **Given** a source the user lacks read permission for (or that has been deleted), **When** the user tries to add it, **Then** the add is refused with clear, localized feedback and no clip is created.

---

### User Story 2 - Drag a clip from the Clipbin into a track (Priority: P1)

Having stashed clips, the editor wants to use one. They drag a clip from the Clipbin onto a position on a track in the editor timeline. It drops in as a **new segment** referencing the clip's source audio at the drop point — obeying the editor's existing placement rules; if it lands on existing content, the Sprint-22 overlap chooser offers crossfade or overwrite. The insert is one undoable step and copies no source bytes.

**Why this priority**: Inserting a clip into a track is the reason the Clipbin exists and the sprint's headline test ("drag to track inserts"). It is independently demoable: with a clip in the bin, drag it onto a track → a new segment appears and plays the clip's audio; undo removes it. It builds on Sprint-18 drop/placement and reuses the Sprint-22 overlap resolution.

**Independent Test**: With the `Clipbin` and `Editor` flags on and at least one clip in the bin, **drag** the clip onto a track at a chosen position — confirm a **new segment referencing the clip's source** is inserted at that position (frame-accurate), that playback of the inserted segment matches the clip's preview, that an overlap triggers the Sprint-22 **crossfade/overwrite chooser**, that the insert is a **single undo/redo** step persisted across save/reopen (Sprint 15), that **no source bytes change** (Principle IV), and that dropping onto a **locked** target (Sprint 18) is refused with clear feedback.

**Acceptance Scenarios**:

1. **Given** a clip in the Clipbin and an editor with a track, **When** the user drags the clip onto empty space on that track, **Then** a new segment referencing the clip's source is inserted at the drop position (frame-accurate), plays the clip's audio, and it is a single undoable step persisted across save/reopen — no source bytes change.
2. **Given** a drop position that overlaps existing content, **When** the user drops the clip, **Then** the Sprint-22 inline overlap chooser offers **Crossfade** / **Overwrite** (plus cancel) and the chosen action applies as one undoable step.
3. **Given** a clip whose source has been deleted since it was collected, **When** the user drops it, **Then** the insert is refused with clear feedback (missing source) and nothing is added.
4. **Given** a **locked** target segment/track (Sprint 18), **When** the user drops a clip onto it, **Then** the insert is refused/warned with clear, localized feedback and nothing changes.

---

### User Story 3 - Preview a clip in the Clipbin (Priority: P2)

Before committing a clip to the timeline, the editor wants to hear it. They press **play** on a clip in the Clipbin; it auditions the clip's audio in place — start and stop — without moving the timeline playhead or interrupting the timeline transport, so they can confirm the right clip before dragging it in.

**Why this priority**: Previewing is the middle step of the roadmap's test chain ("insert … → preview → drag") and prevents inserting the wrong clip, but it is a convenience over the collect/insert core, so it is P2. It is independently demoable: press play on a clip → its audio plays → stop. It reuses the Sprint-16 audition engine.

**Independent Test**: With the `Clipbin` flag on and a clip in the bin, **preview** it — confirm the clip's audio plays and stops on demand, that preview does **not** move the editor timeline playhead or hijack the timeline transport, that only one clip previews at a time (starting a second stops the first), and that previewing mutates **no source and no edit** (Principle IV).

**Acceptance Scenarios**:

1. **Given** a clip in the Clipbin, **When** the user presses play on it, **Then** the clip's referenced audio auditions and a stop control ends it, without moving the timeline playhead or stopping/altering timeline transport.
2. **Given** a clip previewing, **When** the user previews a second clip, **Then** the first stops and the second plays (single active preview).
3. **Given** a clip whose source is missing/unreadable, **When** the user previews it, **Then** preview reports the missing source with clear feedback rather than failing silently.

---

### User Story 4 - Organize clips into named bins and collapse the Clipbin (Priority: P2)

An editor's library grows past one flat list, so they organize it. They **create** a new bin, **rename** it (e.g. "Jingles", "Room tone"), **reorder** bins, and **delete** one they no longer need. Each bin is its own group of clips; a **default** bin always exists and cannot leave the Clipbin empty of bins; new clips are added to the **active** bin. Because the Clipbin lives in the Folder panel below the folder tree, they can **collapse** the whole Clipbin section to reclaim vertical space for the tree, and **expand** it again when they need their clips — and that state is remembered.

**Why this priority**: Named bins are the explicit "tabs" work item and what makes the Clipbin a usable library instead of an ever-growing list, and collapse/expand is what lets the Clipbin coexist with the folder tree in one panel (per the mockup); but the collect/preview/insert loop works with a single default bin and an expanded section, so this is P2. Independently demoable: create a bin → rename it → add a clip → switch bins → collapse/expand the section → delete a bin. It builds on the collect model (US1) and the Folder-panel integration.

**Independent Test**: With the `Clipbin` flag on, **create / rename / reorder / delete** bins — confirm each bin holds its own set of clips, that the **active** bin receives newly-collected clips, that a **default** bin always remains (deleting the last bin is prevented or recreates a default), and that deleting a bin warns before discarding its clips. Confirm the Clipbin **section header collapses and expands** its content within the Folder panel without disturbing the folder tree above it, and that both the bin structure and the collapsed/expanded state **persist across reload** (US5).

**Acceptance Scenarios**:

1. **Given** the Clipbin section in the Folder panel, **When** the user creates a bin and renames it, **Then** the new named bin appears as its own collapsible **accordion sub-section** (openable independently), and newly-collected clips land in whichever bin is active.
2. **Given** several bins, **When** the user reorders them, **Then** the new order is reflected and preserved.
3. **Given** a bin containing clips, **When** the user deletes it, **Then** the user is warned that its clips will be removed and, on confirm, the bin and its clips are removed; the Clipbin never ends with zero bins (a default bin remains or is recreated).
4. **Given** the Clipbin section in the Folder panel, **When** the user collapses it via its section header, **Then** its bins/clips hide and the folder tree above keeps its place; expanding restores them, and the collapsed/expanded state is remembered across reload.

---

### User Story 5 - Manage and persist clips across sessions (Priority: P3)

The editor curates the bin over time: they **rename** a clip to something memorable, **recolor** it, **reorder** clips within a bin, and **remove** clips they no longer need. Because a curated library is only useful if it survives, the whole Clipbin — bins and clips — is saved **per user** and comes back intact after a reload or a fresh login.

**Why this priority**: Per-clip management and persistence make the Clipbin a durable tool rather than a scratchpad, but the sprint's demoable value (collect → preview → drag) stands without them within a session, so they are P3. Independently demoable: rename/recolor/reorder/remove clips, reload → the Clipbin returns exactly. It layers on US1/US4.

**Independent Test**: With the `Clipbin` flag on and a populated bin, **rename / recolor / reorder / remove** clips — confirm each change is reflected and that removing a clip does **not** affect its source or any timeline segment already inserted from it (a clip is only a reference). Reload the app and re-login — confirm the Clipbin's bins and clips **return exactly** (per-user), and that a removed clip stays removed.

**Acceptance Scenarios**:

1. **Given** a clip in a bin, **When** the user renames or recolors it, **Then** the change shows immediately and persists.
2. **Given** several clips in a bin, **When** the user reorders or removes clips, **Then** the order/removal is reflected; removing a clip leaves its source file and any already-inserted timeline segment untouched.
3. **Given** a populated Clipbin, **When** the user reloads the app or logs in again, **Then** the same bins and clips return for that user (persistence), and clips from other users are not shown.

---

### Edge Cases

- **Add a multi-track / multi-segment editor selection**: a clip is a **single audio lane** — a selection spanning **multiple tracks** captures only the **focused single track's** slice (or the Add action is unavailable with feedback pointing to **Merge**, Sprint 22, to consolidate first); it is **never** a rendered multi-track mixdown. A single-track selection captures that one lane and drops in as one segment. A zero-length/empty selection cannot be added (the Add action is unavailable with feedback).
- **Add the same source twice**: adding a source that is already in the bin creates a **second, distinct clip** (duplicates are allowed — the same take can appear in two bins); the bin does not silently dedupe.
- **Source deleted/moved after collecting**: a clip whose source is later deleted, trashed, or moved becomes a **dangling reference** — it is shown as unavailable (clear indicator), preview and drag report the missing source rather than failing silently, and the clip is not auto-removed (the user removes it).
- **Drag a clip when no editor is open / `Editor` flag off**: dragging into a track requires the editor surface; with no editor open or the `Editor` flag off, the drop target is unavailable (collect/preview/organize still work behind the `Clipbin` flag).
- **Drop onto a locked segment/track (Sprint 18)**: refused/warned with localized feedback; nothing is inserted.
- **Drop that overlaps existing content**: resolved via the Sprint-22 inline **crossfade / overwrite** chooser (or the editor's no-overlap placement where 22 is unavailable); a single undoable step.
- **Preview vs timeline transport**: clip preview is independent of the timeline transport and playhead; starting a preview never moves the playhead or stops timeline playback, and starting timeline playback does not stop a running preview unless the same audio device forces it (in which case the interaction is predictable, not a crash).
- **Delete the last bin**: prevented, or the Clipbin recreates an empty **default** bin — the Clipbin never has zero bins.
- **Delete a bin with clips**: warns before discarding the bin's clips; confirm required; removing clips never touches their sources or already-inserted segments.
- **Collapse the Clipbin section**: collapsing hides the Clipbin's bins/clips within the Folder panel and gives the vertical space back to the folder tree above; it does **not** stop any in-progress preview from being controllable and does not lose bin/clip state; the collapsed/expanded state is remembered per user (US5). The folder tree remains fully usable whether the Clipbin is collapsed or expanded.
- **Very large bin / very long clip source**: the Clipbin lists remain responsive with many clips (Sprint-17 load target); a clip references audio and is bounded only by the platform's standard 2 GiB media size limit on the source it points at — collecting stores a reference, not the media.
- **Concurrency / multiple browser sessions**: the Clipbin is per-user; if edited in two browser sessions, the last write wins on reload with no corruption (no partial/torn bin state).
- **Persistence with a missing source on reload**: the Clipbin reloads all clips including dangling ones (shown unavailable); a missing source never prevents the rest of the bin from loading.

## Requirements *(mandatory)*

### Functional Requirements

**Collect clips from editor / folder / search (US1)**

- **FR-001**: Users MUST be able to **add a clip to the Clipbin** from three sources — (a) an **editor selection or a selected segment** (via an editor action), (b) a **file in the folder tree or browser** (via its actions menu and/or drag), and (c) a **search result** (via the search results popup). Each add MUST create a clip in the **active bin** carrying a display **name**, a **color**, and an indicator of its **source kind**, and MUST copy **no source media** and leave the source file and the current edit **unmutated** (Principle IV).
- **FR-002**: A clip added from an **editor selection or segment** MUST be a **single audio lane** — a reference to **one source region** with its Sprint-21 processing (gain/fade/pan/stretch) so preview and later insert reproduce what the editor heard — and MUST capture **no rendered media** and drop in as **exactly one segment** (US2). A selection is **not** captured as a multi-track mixdown: a selection spanning **multiple tracks** MUST capture only the **focused single track's** slice, or the action MUST be unavailable with feedback directing the user to **Merge** (Sprint 22) first for multi-track consolidation. An **empty/zero-length** selection MUST NOT be addable (action unavailable with feedback).
- **FR-003**: Adding from a source the user **cannot read**, or that has been **deleted**, MUST be **refused with clear, localized feedback** and create no clip. Adding an already-present source MUST create a **second distinct clip** (duplicates allowed; no silent dedupe).

**Drag a clip into a track (US2)**

- **FR-004**: Users MUST be able to **drag a clip from the Clipbin onto a position on a track** in the editor timeline; the drop MUST insert a **new segment referencing the clip's source** at the drop position (frame-accurate), whose playback matches the clip's preview, as a **single undoable/redoable** step (Sprint 16) **persisted across save/reopen** (Sprint 15), copying **no source bytes** (Principle IV).
- **FR-005**: A drop that **overlaps existing content** MUST resolve via the Sprint-22 inline **Crossfade / Overwrite** chooser (plus cancel); where the overlap-chooser surface is unavailable the editor's existing **no-overlap placement** applies. A drop onto a **locked** segment/track (Sprint 18) MUST be **refused/warned** with clear feedback and change nothing; a drop of a clip whose **source is missing** MUST be refused with clear feedback (nothing inserted).

**Preview a clip (US3)**

- **FR-006**: Users MUST be able to **preview (audition) a clip inside the Clipbin** — play and stop — reusing the Sprint-16 playback engine. Preview MUST NOT move the editor **timeline playhead** or hijack/stop the **timeline transport**, and only **one clip** MUST preview at a time (starting another stops the first). Preview MUST mutate no source and no edit (Principle IV), and a clip with a **missing/unreadable source** MUST report it clearly rather than fail silently.

**Organize clips into named bins & collapse the Clipbin (US4)**

- **FR-007**: Users MUST be able to **create, rename, reorder, and delete named bins** in the Clipbin (the mockup's *Intro*, *Tiếng nền*). Bins MUST be presented as **accordion sub-sections** — each bin its own collapsible group stacked under the Clipbin section header, with more than one bin openable at once. Each bin holds its own set of clips, newly-collected clips go to the **active** bin, and a **default** bin MUST always exist (deleting the last bin is prevented or recreates a default — the Clipbin never has zero bins).
- **FR-008**: Deleting a bin that **contains clips** MUST **warn** that its clips will be removed and require **confirmation**; removing a bin/clip MUST never touch the clips' **source files** or any timeline **segment already inserted** from them (a clip is only a reference).
- **FR-019**: The Clipbin MUST render as a **collapsible section inside the left Folder panel** — below the folder tree, matching the mockup (`docs/mockup/edit-page.html`) — and MUST NOT be a separately-docked panel; the pre-existing standalone `clipbin` placeholder panel is **superseded** by this section. The section header MUST **expand/collapse** the Clipbin's content within the Folder panel without disturbing the folder tree above it, and the collapsed/expanded state MUST be remembered per user (US5).

**Manage & persist clips (US5)**

- **FR-009**: Users MUST be able to **rename, recolor, reorder, and remove** clips inside a bin; each change MUST be reflected immediately and MUST not affect the clip's source or already-inserted segments.
- **FR-010**: The Clipbin (its **bins, clips, active bin, and collapsed/expanded state**) MUST **persist per user** across reload and re-login so a curated library survives sessions; another user's Clipbin MUST NOT be shown. A clip whose source is later missing MUST still load (shown **unavailable**) without preventing the rest of the bin from loading.

**Clip model, non-destructive, containment, flag, accessibility, localization, visuals, contracts & performance**

- **FR-011**: A **clip MUST be a non-destructive reference to audio** (Principle IV) — a source reference (a catalog file, or a segment/selection's source range with its processing) plus a name, color, and source kind — never a copy of source media. No operation this sprint (collect, preview, drag-insert, organize, manage) MUST mutate an original source file or the current edit's own document; the only timeline change is the **insert** in US2, which is itself a single undoable step.
- **FR-012**: All Sprint-25 Clipbin surfaces (collect actions, the Folder-panel Clipbin section, bins, preview, and clip management) MUST sit behind a **`Clipbin` feature flag**; with the flag off the Clipbin section does **not** appear in the Folder panel (the folder tree renders as before) and no collect/preview/insert surface is reachable (Principle III, zero regression). The **drag-into-track** capability (US2) additionally requires the existing **`Editor`** surface to be present.
- **FR-013**: A fault in any Clipbin operation MUST be **contained** and MUST NOT block browse, import, metadata/status, search, or any already-shipped editor surface (Sprints 15–24); a failed collect, preview, or insert MUST leave the Clipbin, the timeline, and the catalog **consistent** (no partial/corrupt bin, no orphaned segment).
- **FR-014**: Any new or changed **HTTP contract** for reading/writing the per-user Clipbin (bins + clips) MUST have its **OpenAPI definition under `docs/api/`** updated in the same change set, and any **schema change** MUST ship a **migration under `infrastructure/<db-type>/migration/`** in the same change set (Principles VI/VII).
- **FR-015**: All new controls (add-to-Clipbin actions on editor/folder/search, the Clipbin section collapse/expand toggle, bin create/rename/reorder/delete, clip preview/rename/recolor/reorder/remove, and the drag-to-track affordance) MUST be **keyboard-operable and screen-reader labeled** (accessible name; discoverable shortcut where provided; the collapse/expand toggle exposing its expanded/collapsed state), with a non-drag keyboard/menu alternative to insert a clip into a track so the feature is usable without a pointer; shortcuts MUST NOT activate when the `Clipbin` flag is off or focus is outside the relevant surface.
- **FR-016**: All new user-facing labels, actions, and messages (Clipbin, bin, add-to-Clipbin, collapse/expand, preview, insert, rename/recolor/remove, and clamp/refusal/lock/missing-source/duplicate feedback) MUST be **localized in English and Vietnamese**.
- **FR-017**: The Clipbin section (in the Folder panel), its bins, clip entries, collapse/expand affordance, preview controls, and any dialogs MUST be drawn in the editor's established visual style using shared design-system **theme tokens** (reusing the existing clip color tokens and the folder-panel item styling; never ad-hoc colors), crisp on high-DPI displays, and correct in both the dark (default) and light themes.
- **FR-018**: Clip **preview** MUST meet the agreed audition **latency/quality threshold** (Principle V — no perceptible delay/glitch on play), and the Clipbin **lists MUST stay responsive** with a large number of clips and while collecting/previewing (Sprint-17 load target); a drag-insert MUST complete without freezing the Editor.

### Key Entities *(include if feature involves data)*

- **Clip**: A **non-destructive reference to audio** held in the Clipbin — a source reference (a catalog file, or a segment/selection's source range with its Sprint-21 processing), a **source kind** (editor-selection / editor-segment / folder-file / search-result), a display **name**, and a **color**. Carries **no rendered media**. Distinct from a timeline segment (Sprint 15) and from a saved catalog file (Sprint 22): inserting a clip creates a segment; a clip itself is never a browsable catalog file.
- **Bin**: A named container within the Clipbin holding an ordered set of clips (the mockup's *Intro*, *Tiếng nền*), presented as an **accordion sub-section** (its own collapsible group under the Clipbin header). A **default** bin always exists; one bin is **active** and receives newly-collected clips. Bins are ordered and renamable.
- **Clipbin (per-user store)**: The persisted, **per-user** collection of bins and their clips — plus the active bin and the section's **collapsed/expanded** state — that survives reload and re-login. Rendered as a **collapsible section inside the Folder panel** (not a standalone dock panel). Not shared between users. Its contents are references only — deleting a clip or bin never affects source files or inserted segments.
- **Clip source kind**: The origin marker distinguishing an editor selection, an editor segment, a folder file, and a search result — used for the source indicator and to resolve the referenced audio for preview and insert.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can **add a clip to the Clipbin** from an **editor selection/segment**, a **folder/browser file**, and a **search result**; each appears in the active bin named, colored, and marked with its source, with **no source bytes copied** and no change to the source or current edit — verified end-to-end (the roadmap's "insert from editor + from search" test).
- **SC-002**: A user can **drag a clip onto a track** and it inserts as a **new segment referencing the clip's source** at the drop position (frame-accurate), whose playback matches the clip's preview; an overlap triggers the Sprint-22 crossfade/overwrite chooser; the insert is a single undo/redo step surviving save/reopen and changes no source bytes — verified end-to-end (the roadmap's "drag to track inserts" test).
- **SC-003**: A user can **preview** any clip in the Clipbin (play/stop) without moving the timeline playhead or interrupting timeline transport, with only one clip previewing at a time — verified end-to-end (the roadmap's "preview" step).
- **SC-004**: The Clipbin renders as a **collapsible section inside the Folder panel** (below the folder tree, per the mockup), not a standalone dock panel; a user can **collapse/expand** it without disturbing the folder tree, and can **create, rename, reorder, and delete bins** — the active bin receives new clips, a default bin always remains, and deleting a bin with clips warns before discarding them — verified end-to-end.
- **SC-005**: A user can **rename, recolor, reorder, and remove** clips, and the whole Clipbin (bins + clips + active bin + collapsed/expanded state) **persists per user** across reload and re-login (another user's Clipbin is never shown); removing a clip leaves its source and any already-inserted segment untouched — verified end-to-end.
- **SC-006**: Every Clipbin operation is **non-destructive** — no source bytes are ever mutated and the current edit's document is untouched except by the US2 insert, which restores exact prior state on undo — verified against the standard sample media (Principle IV).
- **SC-007**: Missing/unavailable sources are handled gracefully — a dangling clip is shown unavailable, and preview/drag report the missing source with clear feedback rather than failing silently; a locked target refuses an insert with localized feedback; invalid actions (empty selection, last-bin delete) are handled with clear feedback rather than silent no-ops — verified end-to-end.
- **SC-008**: Every new control is **keyboard-operable and screen-reader labeled** with a non-pointer alternative to insert a clip, all new labels/values/messages are **localized in English and Vietnamese**, and shortcuts do not fire with the flag off or focus outside the surface — verified.
- **SC-009**: With the `Clipbin` flag off, the Clipbin section does not appear in the Folder panel (the folder tree renders as before) and no collect/preview/insert surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15–24 editor suites remain green (zero regression, Principle III) — verified.
- **SC-010**: The Clipbin section, its bins, clips, collapse/expand affordance, preview controls, and dialogs match the editor's established visual style, are theme-token-driven (reusing the existing clip color tokens and folder-panel item styling), crisp on high-DPI displays, and correct in both dark and light themes — confirmed by a design/visual review.
- **SC-011**: Clip preview meets the agreed audition latency threshold (no perceptible delay/glitch) and the Clipbin lists stay responsive with a large number of clips while collecting/previewing, with drag-insert never freezing the Editor (Principle V) — verified on at least the Sprint-17 load target.

## Assumptions

- **Scope is the Clipbin as a collapsible, multi-bin section of the Folder panel: collect-from-editor/folder/search, in-place preview, and drag-to-track insert — and nothing else.** The effects rack is Sprint 23; automation envelopes, auto-save, and the Mixer panel are Sprint 24 (the Clipbin's own per-user persistence is delivered here); multiple editor windows, broadcast import/export, and the action log are Sprint 26. This sprint renders nothing — a clip is a reference, not a bounced file (that is Sprint 22 / spec 032).
- **A clip is a non-destructive reference to audio, not a copy.** Collecting stores where the audio lives (a catalog file, or a segment/selection's source range plus its Sprint-21 processing) with a name/color/source-kind; it copies no media and never alters the source. Preview plays the referenced audio; drag-insert creates a new segment referencing the same source. This keeps the whole sprint non-destructive (Principle IV) and cheap to store.
- **A clip is a single audio lane (one source region + processing), never a multi-track mixdown.** A single-segment or single-track-slice add references that one source region with its Sprint-21 processing and drops in as exactly one segment, with no rendering. A selection spanning multiple tracks captures only the focused single track, or the Add action is unavailable and points the user to **Merge** (Sprint 22) to consolidate first. This keeps collect and insert render-free and non-destructive (Principle IV) and keeps "insert = one segment" true; multi-track consolidation stays Sprint 22's job.
- **Drag-to-track reuses existing placement and overlap resolution.** A drop inserts a segment at the drop position using the Sprint-18 drop/placement model; an overlap uses the Sprint-22 inline crossfade/overwrite chooser (present on this branch as `OverlapChooser`). The Clipbin does not add a new overlap model.
- **Collect entry points reuse shipped surfaces.** "Add to Clipbin" is exposed on the editor selection/segment actions (Sprint 17/18), the folder-tree/browser file actions menu (Sprints 8–9, `FileActionsMenu`/`useFileActions`), and the search results popup (Sprints 13–14). The Clipbin does not build new browse/search UI; it consumes these.
- **Preview reuses the Sprint-16 audition engine and is independent of the timeline transport.** Previewing a clip plays it in the Clipbin without moving the timeline playhead or stopping timeline playback; only one clip previews at a time. No new audio engine is introduced.
- **The Clipbin is per-user and persistent, server-backed** (confirmed in Clarifications). Bins and clips — plus the active bin and the section's collapsed/expanded state — are stored per user (like the Sprint-15 `editor.edits` store and Sprint-7/13 workspaces) and returned on reload/re-login; another user's Clipbin is never shown. This requires a server contract (OpenAPI under `docs/api/`) and a schema migration (`infrastructure/<db-type>/migration/`) delivered in the same change set (Principles VI/VII).
- **The Clipbin is a collapsible section inside the left Folder panel, per the mockup — not a standalone dock panel.** `docs/mockup/edit-page.html` shows the left panel stacking a file-search box, the folder tree (*Thư mục*), and the Clipbin (*Intro*, *Tiếng nền*) below it. The pre-existing standalone `clipbin` placeholder in `panelRegistry` (`shell.panel.clipbin`, `region: 'left'`) is **superseded**: this sprint removes/retires that separate panel and adds the Clipbin as a section of the Folder panel that **expands/collapses** via its section header, reusing the folder-panel item styling. This keeps search + folders + clips in one place as designed.
- **The whole surface sits behind a new `Clipbin` feature flag** (runtime flag from `GET /features`, like `Editor`/`Catalog`); with it off the Folder panel renders without the Clipbin section (folder tree unchanged) and no collect/preview/insert surface is reachable. Drag-to-track additionally needs the `Editor` surface. A fault is contained to the Clipbin and never blocks shipped browse/import/metadata/search or the Sprint-15–24 editor surfaces (zero regression).
- **Duplicates are allowed and dangling references are tolerated.** Adding the same source twice yields two distinct clips (no silent dedupe); a clip whose source is later deleted/moved becomes a dangling reference shown as unavailable (preview/drag report it) and is not auto-removed. A missing source never blocks the rest of the bin from loading.
- **Clips reuse the existing clip color tokens** (`clip-default`/`clip-amber`/…) and the editor's visual language; the panel is theme-token-driven and correct in dark (default) and light themes, crisp on high-DPI.
- **A clip references audio bounded by the platform's standard 2 GiB media size limit** on its source (the cap used by import/record/export and Sprint 22); the clip itself stores only a reference, so the Clipbin has no separate media cap.
- **This sprint builds on Sprints 8–24 and reuses their models.** The catalog file/folder model (S8–12), full-text/advanced search (S13–14), the EDL/segment model and save/load (S15), transport/undo-redo/audition (S16), tracks/selection (S17), segment editing incl. lock/drop/placement (S18), and the Sprint-22 overlap chooser (spec 032) are consumed here, not re-specified.
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint (including Vietnamese-content files for search-sourced clips); verification measures collect from all three sources, faithful preview, frame-accurate insert matching preview, bin organization and section collapse/expand, and exact per-user reload of the Clipbin. Independent-test scenarios run against these.
