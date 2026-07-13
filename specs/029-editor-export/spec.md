# Feature Specification: Editor Export — Render the Current Edit to a Deliverable Audio File

**Feature Branch**: `029-editor-export`

**Created**: 2026-07-11

**Status**: Draft

**Input**: User description: "Export (editor → file): easy win, do this first. Render the EDL client-side to PCM WAV (OfflineAudioContext + reuse encodeWav), then let the user pick a delivery rendition and reuse the existing FFmpeg IAudioTranscoder (MP3 / BroadcastWav). This is the DRY path — no new encoders, and it mirrors feature 019's delivery model exactly. Adding more export targets later = adding TranscodeFormat enum values + FFmpeg args, nothing domain-breaking."

## Overview

Sprints 15–19 built the editor into a working non-destructive workstation: an Edit Decision List (EDL) of segments referencing source files across multiple tracks, with transport/playback, undo/redo, selection, per-track levels, segment editing, and live recording. Everything the editor produces so far stays **inside** the edit — the timeline can be played, saved, and reopened, but there is no way to turn an edit into a single, finished audio file another system or person can use. The editor's File ▸ Export menu entry has been an inert placeholder since the editor shell shipped.

This feature makes **Export** real — reachable from a visible **Export button in the editor toolbar** (the primary entry point) and the File ▸ Export menu item. A user working on an edit can flatten (mix down) the whole arrangement — every track and segment in position, per-track levels and phase-fixes applied, gaps rendered as silence — into one deliverable audio file, independently choose the delivery **format** (MP3 or Broadcast WAV) and **destination** — get that file out **downloaded** to their device, or **exported to the configured watch folder** for a downstream broadcast system to collect (any format may go to any destination). The rendered file is an audible, faithful mixdown of exactly what the editor plays.

Export is a **read-only, non-destructive** operation (Principle IV): it reads the current edit and its source media and writes a new deliverable artifact; it never alters the edit, its segments, or any source bytes. It reuses the platform's existing delivery machinery from feature 019 — the same canonical broadcast-format transcode for the watch-folder path, the same atomic write / unique-naming / clean-failure rules, the same rights and freshness model — so this feature adds a *new source* (the rendered edit) for the *existing* delivery pipeline rather than a parallel one. Adding further export formats later is an additive change to the delivery rendition set, not a redesign.

Export stays behind the existing **Editor** feature flag (Principle III); a fault in any export operation is contained to the Editor surface and never blocks browse, import, metadata, search, or the already-shipped editor capabilities.

This feature deliberately delivers **mixdown-and-deliver of the whole current edit in a chosen format, by download or watch-folder** — not stem/per-track export, not fade/normalize/loudness-processing on export, not a background/queued render farm, not multi-edit batch export, and not new stored-catalog formats. Rendering fidelity must match the editor's existing playback; export does not introduce new audio processing beyond what playback already applies.

## Clarifications

### Session 2026-07-11

- Q: What does an export operate on — the whole edit, or the current selection/time-range? → A: **The whole current edit** — export flattens all tracks and all segments across the full timeline (from timeline start / frame 0, including any leading silence, to the end of the last segment). Exporting only a selection or a time-range is out of scope this feature and can be added later without changing the contract.
- Q: How does the chosen format map to where the file goes? → A: **Format and destination are independent (full matrix)** — the user picks a **format** (MP3 or Broadcast WAV) and a **destination** (download to device, or the configured watch folder) independently; all four combinations are supported, **including MP3 to the watch folder**. The watch-folder path still reuses feature 019's write mechanics (atomicity, unique-naming, clean-failure, audit) unchanged, but its artifact is now the user-chosen format rather than always the canonical Broadcast WAV — so the drop-folder is **no longer format-uniform** and a downstream consumer must accept both formats.
- Q: Must the edit be saved before it can be exported? → A: **No** — export operates on the current in-editor edit (whatever is on the timeline now, saved or not). The rendered file reflects the current arrangement at the moment of export.
- Q: What audio does the mixdown contain relative to what the user hears? → A: **Audibly identical to editor playback** — the same track mix, per-track levels, phase-fixes, and silence for gaps that the transport produces; export introduces no new processing or format-specific coloration beyond the format's own encoding.
- Q: What sample rate / channel layout is the rendered master produced at? → A: **The edit's own project sample rate**, with a channel layout that matches the mix; the delivery transcode (e.g. to MP3) may resample as its format requires. No user-facing sample-rate/bit-depth chooser this feature (documented defaults).
- Q: What channel layout does the flattened master use when mono and stereo sources are mixed? → A: **Match the mix** — the master is **stereo** if any contributing source is stereo or any segment carries a stereo phase-fix, otherwise **mono** (no needless up/down-mixing, consistent with feature 027). No user-facing channel-layout chooser this feature.
- Q: Is there a maximum size/length for an export? → A: **Bounded by the platform's 2 GiB media limit** — the same cap imports and recorded takes enforce; an edit whose flattened render would exceed 2 GiB is refused up front (before rendering) with a clear reason, producing no file. No separate export-specific cap this feature.
- Q: How is the master handled when multiple tracks sum past full scale (0 dBFS)? → A: **Match playback — sum straight and hard-clip at full scale**; no normalization, limiting, or loudness processing is applied (faithful to playback per FR-002; those remain out of scope, feature 021+). Avoiding clipping is the user's responsibility via per-track levels.
- Q: What is the quantified performance budget for an export (Principle V gate)? → A: **≤ 10 seconds for a typical broadcast-length edit** (render + transcode + deliver) under normal conditions, mirroring feature 019's SC-006 budget; any longer export MUST show progress and stay cancellable (US3) rather than appear hung, and the Editor surface stays interactive throughout.
- Q: Is an export recorded in history, like a feature-019 export is? → A: **Watch-folder exports are auditable, downloads are not** — consistent with feature 019, a watch-folder export records an audit event (actor + time, associated with the saved edit when the edit has been saved); an MP3/WAV download is a lightweight read-style action and is not audited. If the edit is unsaved, the watch-folder export still succeeds; the audit association is best-effort.
- Q: Where is the watch-folder export audit event recorded, given the subject is an edit (not a single file)? → A: **On the saved edit's own history** — edits become auditable entities; the export appends actor, time, format, and destination to the saved edit's history record (best-effort/skipped when the edit is unsaved). It is NOT recorded against the edit's source files (semantically the sources were not exported). If saved edits have no history surface yet, one is added for this purpose.
- Q: Does the exported file include leading silence when the first segment does not start at time 0? → A: **Yes — the exported span is timeline frame 0 → end of the last segment**, including any leading silence and inter-segment gaps (faithful to playback, FR-002), with no trailing silence past the last segment. The exported duration therefore equals the edit's timeline duration; trimming leading silence is not offered this feature.

## User Scenarios & Testing *(mandatory)*

The primary actor is an authorized user working on an edit in the Web client's Editor surface, with the Editor feature flag enabled. Exporting reads the edit's source media, so it respects the same per-folder read rights and refresh-on-action freshness rules the catalog established; the watch-folder path additionally reuses feature 019's export configuration and rules. Export never changes the edit or any source and never changes a file's lifecycle status.

### User Story 1 - Download the current edit as a finished audio file (Priority: P1)

A user has an edit on the timeline (segments across one or more tracks, with levels and edits applied) and wants a single finished file to share, review, or use in another player. They choose Export, pick a format — **MP3** (compressed, universal) or **Broadcast WAV** (uncompressed, highest fidelity) — and the system flattens the whole edit into that format and downloads it to their device with a sensible, filesystem-safe name. The downloaded file plays end-to-end in a standard external player and sounds exactly like the edit does in the editor.

**Why this priority**: It is the smallest, most self-contained slice of "get my edit out" and delivers standalone value to every editor user immediately — no watch-folder configuration, no downstream system, no server drop-folder required. It exercises the core render-the-edit-and-transcode path end to end, which every other export path builds on, so it is both the MVP and the lowest-risk first slice.

**Independent Test**: Build an edit from standard sample media (multiple segments across ≥2 tracks, with a per-track level change and a gap) → Export as MP3 → the file downloads with a sensible name and plays end-to-end in an external player at the expected total duration, audibly matching editor playback → repeat choosing Broadcast WAV → an uncompressed WAV downloads and plays identically.

**Acceptance Scenarios**:

1. **Given** an edit with at least one segment on the timeline, **When** the user exports it as MP3 (download), **Then** a single audio file is produced that is a flattened mixdown of the whole edit, downloads as an attachment with a sensible filesystem-safe name and `.mp3` extension, and plays end-to-end in a standard external player at the edit's total duration.
2. **Given** the same edit, **When** the user exports it as Broadcast WAV (download), **Then** an uncompressed WAV file downloads (`.wav`) that plays end-to-end and is audibly identical to the MP3 export aside from lossy-compression artifacts.
3. **Given** an edit with per-track level changes, phase-fixes, and gaps between segments, **When** it is exported, **Then** the rendered file reflects those levels and fixes and renders each inter-segment gap as silence — audibly matching what the editor plays.
4. **Given** an edit whose title/name contains Vietnamese diacritics, **When** it is exported as a download, **Then** the suggested download file name carries the name safely (no corruption; filesystem-safe across common operating systems).
5. **Given** an empty edit (no segments on any track), **When** the user attempts to export, **Then** the action is unavailable or refused with a clear reason and nothing is produced (there is no audio to render).
6. **Given** an edit that references a source whose media is unavailable or unreadable at export time, **When** the user attempts to export, **Then** the export fails cleanly with a clear message identifying the problem, and no partial file is delivered.

---

### User Story 2 - Export the current edit to the watch folder (Priority: P2)

A user finishes an edit destined for a downstream broadcast system and exports it to the configured watch folder in their chosen format (MP3 or Broadcast WAV). The system flattens the edit, transcodes it to that format, and writes it into the export drop-folder using the same atomic, unique-named, clean-failure handoff feature 019 established, so a downstream watcher only ever sees a complete artifact. The export is recorded as an audit event (actor and time) when the edit has been saved; the edit and all source files are unchanged.

**Why this priority**: This is the broadcast-integration payoff — it puts a finished edit into the existing downstream handoff — but it depends on the render-and-transcode path proven by P1 and on the watch-folder configuration and rules already delivered by feature 019. It delivers value on its own (a complete broadcast artifact in the drop-folder) without needing the download UX of P1 to be exercised further.

**Independent Test**: With an export drop-folder configured (feature 019) → build an edit from sample media → export it to the watch folder in each format → the drop-folder receives a complete artifact in the chosen format under a unique name that plays end-to-end at the expected duration → the audit trail shows the export with the acting user and time → the edit and its sources are unchanged.

**Acceptance Scenarios**:

1. **Given** a configured export watch folder and an edit with at least one segment, **When** the user exports the edit to the watch folder in a chosen format (MP3 or Broadcast WAV), **Then** a complete rendition of the flattened edit in that format is written into the drop-folder, regardless of the source segments' stored formats.
2. **Given** a watch-folder export, **When** it is written, **Then** it appears atomically from a downstream watcher's perspective — no truncated or half-written file the watcher could pick up as complete — and is written under a unique name so it never overwrites a prior export; multiple exports of the same edit coexist in the drop-folder.
3. **Given** a successful watch-folder export of a saved edit, **When** the audit trail is viewed, **Then** the export appears with the acting user and the time; **and** no file's lifecycle status is changed by the export (status-neutral, per feature 019).
4. **Given** the export watch folder is unconfigured, unreachable, or not writable, or the transcode/write fails, **When** a watch-folder export is attempted, **Then** it fails with a clear message, leaves nothing partial behind in the drop-folder, and records no success.
5. **Given** an edit that has not been saved, **When** it is exported to the watch folder, **Then** the artifact is still written correctly; the audit association to a saved edit is best-effort and its absence does not fail the export.
6. **Given** a user without the read right on a folder holding one of the edit's source files, **When** they attempt any export of that edit, **Then** the attempt is denied without producing a file or exposing content.

---

### User Story 3 - Understand and control a long-running export (Priority: P3)

A user exports a long or complex edit. Rather than a frozen UI or an ambiguous wait, the export communicates that it is working (progress or a clear busy state) and can be cancelled; the editor stays interactive and no partial artifact is delivered or left behind if the export is cancelled or fails.

**Why this priority**: Rendering and transcoding a large edit takes real time; without feedback the feature feels broken on exactly the long edits where export matters most. It is the least immediately valuable slice (the export still works without it), but it is what makes the feature trustworthy at scale and satisfies the platform's responsiveness expectations.

**Independent Test**: Export an edit long enough that rendering is not instantaneous → the editor shows a working/progress state and stays responsive → cancel mid-export → the operation stops cleanly with no file delivered and no partial artifact left in the drop-folder → re-run to completion → the full file is produced correctly.

**Acceptance Scenarios**:

1. **Given** an edit whose export is not instantaneous, **When** the export runs, **Then** the user sees a clear working/progress indication rather than an unexplained freeze, and the editor remains interactive.
2. **Given** an export in progress, **When** the user cancels it, **Then** the export stops promptly, no file is delivered (download) and no partial artifact remains (watch folder), and the edit is unchanged.
3. **Given** an export that fails partway (source read error, transcode failure, or write failure), **When** the failure occurs, **Then** the user is told clearly what went wrong and no partial or corrupt artifact is delivered or left behind.

---

### Edge Cases

- What happens when the edit is **empty** (no segments), or contains only zero-level/effectively-silent tracks? → An empty edit is refused with a clear reason (nothing to render). An edit that has segments but renders to silence (all tracks at minimum level) still produces a valid file of the expected duration.
- What happens when a segment references a **source whose media is missing, moved, or unreadable** at export time? → The export fails cleanly with a message identifying the unavailable source; nothing partial is delivered.
- What happens to **gaps between segments** and **leading silence** before the first segment? → Rendered as silence, exactly as the editor plays them; the exported duration spans from **timeline start (frame 0), including leading silence,** to the end of the last segment (no trailing silence past the last segment).
- What happens when the exported edit would be **very large** (approaching the platform's media size limits)? → An edit whose rendered master would exceed the platform's **2 GiB media limit** (the same cap imports and recorded takes enforce) is **refused up front** with a clear reason, before rendering begins. Below that cap, the export communicates progress and either completes or reports failure, rather than appearing hung; it never silently produces a truncated file.
- What happens to **per-track levels, phase-fixes, and any playback-applied processing**? → They are applied in the mixdown identically to playback; export adds no new processing.
- What happens when **multiple tracks sum past full scale (0 dBFS)**? → The master sums straight and hard-clips at full scale, exactly as playback does — no normalization or limiting is applied. Avoiding clipping is the user's responsibility via per-track levels; loudness/normalize processing is out of scope (feature 021+).
- What happens when the same edit is **exported to the watch folder more than once**? → Each export is written under a unique name; prior artifacts are never overwritten; each is independently traceable (mirroring feature 019).
- What happens when the user **edits or closes the edit while an export is running**? → The export renders the arrangement as it was captured at export start; it neither blocks editing nor is corrupted by subsequent edits, and cancelling/closing stops the export cleanly.
- What happens when the export **format list grows later** (a new delivery rendition)? → Adding a format is an additive change to the delivery rendition set; existing exports and their contract are unaffected.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to export the current edit from the Editor surface via a **visible Export button in the editor toolbar** (the primary entry point, alongside New/Save) **and** the File ▸ Export menu item (which becomes live) — both opening the same export flow — producing a single audio file that is a flattened mixdown of the **whole** current edit (all tracks and all segments in timeline position) without altering the edit or any source. The Export control MUST be disabled/refused when the edit is empty (no segments).
- **FR-002**: The rendered mixdown MUST be **audibly faithful to editor playback** — applying the same track mix, per-track levels, phase-fixes, and inter-segment/leading silence the transport produces — introducing no new audio processing beyond the chosen delivery format's own encoding. Where multiple tracks **sum past full scale (0 dBFS)**, the master MUST sum straight and hard-clip at full scale exactly as playback does; **no normalization, limiting, or other loudness processing** is applied (those remain out of scope, feature 021+).
- **FR-003**: Users MUST be able to choose the export **format** from the supported delivery renditions — at minimum **MP3** (compressed) and **Broadcast WAV** (uncompressed canonical broadcast format) — before the export runs, **independently of the delivery destination**: any supported format may be delivered to any destination (download or watch folder), all combinations supported.
- **FR-004**: Users MUST be able to **download** the exported file to their device as an attachment with a sensible, filesystem-safe name derived from the edit's name and carrying the format's correct extension (`.mp3` / `.wav`), preserving Vietnamese text without corruption; a downloaded export plays end-to-end in standard external players at the edit's total duration.
- **FR-005**: Users MUST be able to **export the edit to the configured watch folder** in the chosen format (MP3 or Broadcast WAV), reusing feature 019's delivery pipeline: the artifact is written atomically (no consumable partial) and under a unique name that never overwrites a prior export. Because the watch-folder format is now user-chosen (not always canonical Broadcast WAV), the drop-folder is no longer format-uniform; downstream consumers MUST accept both formats.
- **FR-006**: The export MUST reuse the platform's existing transcode/delivery capability rather than introducing a new encoder; supporting an additional export format later MUST be an additive change to the delivery rendition set, not a redesign of the export contract.
- **FR-007**: When an export cannot be produced — an empty edit, an unavailable/unreadable source, an unconfigured/unreachable/unwritable watch folder, or a render/transcode/write failure — the operation MUST fail with a clear, specific message, deliver no partial file, and leave nothing partial behind (no orphaned or truncated artifact in the drop-folder).
- **FR-008**: A successful **watch-folder** export MUST be recorded as an audit event on the **saved edit's own history** (the exported subject is the edit, not its source files), capturing at least the acting user, the time, the chosen format, and the destination; when the edit is unsaved the audit is best-effort and its absence MUST NOT fail the export. **Downloads** are NOT audited. Export MUST NOT change any file's lifecycle status (status-neutral, per feature 019).
- **FR-009**: Export MUST operate on the current in-editor edit whether or not it has been saved; it MUST NOT require the edit to be saved first, and it MUST NOT mutate the edit, its segments, its markers, or any source media (non-destructive, Principle IV).
- **FR-010**: Export MUST enforce the established rights model — the user MUST have the read right on the folders holding the edit's source files; an unpermitted attempt MUST be denied without producing a file or exposing content. The watch-folder path additionally honors feature 019's export configuration and rights.
- **FR-011**: A non-instantaneous export MUST communicate progress or a clear working state and keep the Editor surface interactive; the user MUST be able to **cancel** an in-progress export, after which no file is delivered, no partial artifact remains, and the edit is unchanged.
- **FR-012**: Export MUST stay behind the **Editor** feature flag, and any fault in an export operation MUST be contained to the Editor surface — it MUST NOT block or corrupt browse, import, metadata, search, playback, or any already-shipped editor capability.
- **FR-013**: The exported mixdown MUST be produced at the edit's project sample rate with a channel layout that **matches the mix** — **stereo** when any contributing source is stereo or any segment carries a phase-fix, otherwise **mono** (no needless up/down-mixing); the delivery transcode MAY resample as the target format requires. No user-facing sample-rate/bit-depth/channel selection is offered this feature.
- **FR-014**: The exported master MUST be bounded by the platform's existing **2 GiB media limit** (the same cap import and recording enforce); an edit whose flattened render would exceed it MUST be **refused before rendering begins** with a clear reason and produce no file, rather than failing partway or exhausting memory.

### Key Entities *(include if feature involves data)*

- **Edit (EDL) — reused**: the non-destructive Edit Decision List already central to the editor (segments referencing sources across tracks, with per-track levels, phase-fixes, and markers). Export reads it; it is the *source* of the render and is never modified by export.
- **Rendered master**: the transient, flattened mixdown of the whole edit at the project sample rate — the faithful audio the editor would play, produced in memory for the export and not persisted as a catalog entry.
- **Delivery rendition**: the user-chosen output format of an export — MP3 or Broadcast WAV today, an extensible set. Reuses the platform's existing transcode capability; either format may be delivered to either destination (download or watch folder).
- **Export artifact**: the delivered file — a download to the user's device, or a uniquely-named file in the chosen format written into feature 019's export drop-folder for a downstream broadcast system. Not a new catalog file.
- **Export watch folder (reused)**: feature 019's configured server-side drop-folder and its atomicity / unique-naming / clean-failure rules, reused unchanged as one of this feature's delivery destinations.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of edits with at least one segment can be exported to a single downloadable file in each supported format (MP3, Broadcast WAV) that plays end-to-end in a standard external player at the edit's total duration.
- **SC-002**: The exported mixdown is **audibly identical to editor playback** for a standard-sample-media edit exercising multiple tracks, per-track level changes, phase-fixes, and inter-segment gaps — verified against the standard sample set (Principle II), with the exported duration matching the edit's timeline duration.
- **SC-003**: 100% of watch-folder exports place a complete, uniquely-named artifact in the chosen format in the drop-folder, and 0% of failed, cancelled, or interrupted exports leave a consumable partial artifact (no truncated file, no overwrite of a prior export).
- **SC-004**: 100% of un-exportable attempts — empty edit, unavailable source, over-2-GiB render, unconfigured/unwritable watch folder, or insufficient rights — are refused with a clear, specific reason and produce no file and no partial artifact.
- **SC-005**: A typical broadcast-length edit exports (render + transcode + deliver) within **≤ 10 seconds** under normal working conditions (mirroring feature 019's SC-006 budget), and any longer export shows progress and stays cancellable rather than appearing hung (Principle V); the Editor surface remains interactive throughout.
- **SC-006**: Export never mutates the edit or any source: after any number of exports (including cancelled and failed ones), the edit, its segments/markers, and every source file are byte-for-byte unchanged.
- **SC-007**: Adding one further export format is demonstrably an additive change (a new rendition option) that requires no change to the export user flow or contract, evidencing the DRY delivery-reuse design.

## Assumptions

- **Delivery reuse (feature 019 mechanics)**: this feature adds the *rendered edit* as a new source for the delivery pipeline established in feature 019; the transcode capability, watch-folder configuration, atomic write, unique naming, clean-failure handling, status-neutrality, and audit model are reused rather than reinvented. Unlike feature 019 (whose watch-folder artifact was always canonical Broadcast WAV for downstream uniformity), the watch-folder format here is **user-chosen**, so the drop-folder is no longer format-uniform and downstream consumers must accept both MP3 and Broadcast WAV. MP3 and Broadcast WAV are the initial renditions; the set is extensible without redesign.
- **Render fidelity equals playback**: the mixdown is defined as "what the editor plays," so export reuses the editor's existing playback/mix semantics (track mix, per-track levels, phase-fixes, silence for gaps) and introduces no new DSP (fades, normalize, loudness) — those are explicitly out of scope this feature.
- **Whole-edit only**: export flattens the entire current edit; stem/per-track export and selection/time-range export are out of scope and can be added later without changing this contract.
- **No new stored formats**: export produces *delivery* renditions (output-only) — it does not add to the closed set of stored/readable catalog formats, and exported artifacts are not created as new catalog files this feature.
- **Sample rate / channels**: the rendered master uses the edit's project sample rate and a channel layout that matches the mix (stereo if any source is stereo or any phase-fix is present, else mono); format-specific resampling happens in the delivery transcode. No user-facing sample-rate/bit-depth/channel chooser this feature (documented defaults, validated against the sample set at plan review).
- **Unsaved edits are exportable**: export acts on the current in-editor arrangement; saving is not a precondition. Audit association for a watch-folder export is best-effort when the edit is unsaved.
- **Edit-scoped audit surface**: watch-folder exports are audited on the **saved edit's own history record** (actor / time / format / destination), not on the edit's source files. If the saved-edit model does not yet carry a history surface, adding one is in scope for this feature; the association is best-effort / skipped for unsaved edits.
- **Rights and freshness**: the read-right model and refresh-on-action freshness rule carried from the catalog/feature 019 apply unchanged; the owner is never locked out; no new right is introduced. **FR-010 is enforced at the point the client resolves/decodes each source** (a source the user cannot read is flagged unresolved), so an edit with any unresolved/forbidden source **refuses to export** before rendering — the server export endpoints receive an already-authorized rendered master and do not re-verify per-source folder rights.
- **Feature flag & isolation**: the feature ships behind the existing Editor flag with the editor's fault-isolation guarantee; disabling the flag hides Export entirely.
- **Watch-folder configuration** is an operator/deployment setting (feature 019), not a per-user in-app value; a missing configuration disables only the watch-folder delivery path, not the download path.
