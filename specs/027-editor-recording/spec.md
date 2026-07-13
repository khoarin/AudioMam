# Feature Specification: Editor Recording — Single-track, Multitrack Overdub & Preview

**Feature Branch**: `027-editor-recording`

**Created**: 2026-07-10

**Status**: Draft

**Input**: User description: "do sprint 19" — Sprint 19 of the master roadmap: *Recording: single-track & multitrack + Preview (integrated) — record on 1 track (reuse proven PoC); record into a pre-created named file (from S9); arm auto-engage/release; markers while recording; record multiple tracks; preview head/tail. Test: arm → record → marker → stop; record into a named empty file; 2 tracks in sync; head/tail preview. Dep: Sprint 18 (segment editing), Sprint 9 (file browser / named empty files).*

## Overview

Sprint 19 makes the editor **record**. Sprint 15 gave the editor a non-destructive EDL/segment model; Sprint 16 added transport, playhead, and undo/redo; Sprint 17 added multiple tracks, segment selection, moving segments, and per-track input/output levels; Sprint 18 added segment editing (cut/copy/paste/delete, split, trim-silence, lock, rename/recolor). Until now the timeline could only hold audio that was **imported** (Sprint 9). This sprint lets an editor **capture live audio directly onto a track** — the single most-requested broadcast/voice workflow and the reason the whole Web stream exists (real-time in-browser record/playback is the constitution's go/no-go gate, Principle V).

The sprint delivers: **arm a track** and **record** a live take onto it (the Record control, inert since Sprint 16, becomes live); the captured audio is saved durably as the media of a **destination file** — either a **pre-created named empty file** reserved earlier (Sprint 9) or a **newly-created file** made on the fly — and a **new segment referencing that source** appears on the armed track at the record position; **arm auto-engages** capture on record and **auto-releases** on stop; **markers** can be dropped during a take to flag spots; **multitrack overdub** lets an editor record a new track while previously-recorded tracks **play back in sync**; and **head/tail preview** auditions just the start and end of a take to confirm it captured cleanly. Each armed track applies its **per-track default input level** (the value stored but unused in Sprint 17).

Recording fits the **non-destructive** model: capturing a take **creates a brand-new source** and places a segment that references it; it never rewrites or mutates any existing source media. Once captured, a recorded source is immutable like any imported source, and every edit to the recorded segment (move, split, trim, etc.) stays non-destructive. On **Stop**, the user **keeps or discards** the take: only a **kept** take is saved durably as a catalog file and placed on the track; a **discarded** take writes nothing (no file, no segment). Placing a kept take on the timeline is an undoable EDL operation (Sprint 16); the kept take's saved media is a durable catalog artifact managed through the normal catalog file operations, not deleted by an editor undo. The editor stays behind the existing `Editor` feature flag; input-device access is requested with clear consent and a graceful fallback when denied; a fault in any recording operation is contained to the Editor panel and never blocks browse, import, metadata, search, or the already-shipped Sprint-15/16/17/18 surfaces.

Sprint 19 deliberately delivers **arm-and-record onto a track (single and multitrack overdub), recording into a reserved or newly-created destination file, markers while recording, per-track input level on capture, and head/tail preview** — not punch-in/out, pre-roll, sentence re-record, or edit-while-recording (Sprint 20), not simultaneous multi-input hardware capture, not fades/gain/normalize/time-stretch/pan (Sprint 21+), and not crossfade/merge, save-file, or virtual-EDL export (Sprint 22+). Tracks, selection, moving, per-track levels, and all segment editing shipped in Sprints 17–18 and are reused here, not re-specified.

## Clarifications

### Session 2026-07-10

- Q: How should "record multiple tracks" work (roadmap test "2 tracks in sync")? → A: **Overdub (layered)** — arm a track and record while previously-recorded/existing tracks play back in sync; recording captures one input stream at a time. Simultaneous multi-input hardware capture is out of scope this sprint.
- Q: Where does captured audio get saved? → A: **Either a pre-created named empty file (Sprint 9) or a newly-created file made on the fly** — the editor supports both destination modes; the captured media populates the chosen entry and a segment referencing it appears on the armed track.
- Q: During recording, what does the user hear / monitor? → A: **Existing tracks play back in sync; live input is not monitored by default** — the performer follows the playing arrangement, and the live input is not echoed to the speakers (avoiding feedback/latency echo). Live-input monitoring is not offered this sprint.
- Q: Where in time does a recorded take land, and how does it treat existing audio on the track? → A: **A new segment anchored at the record start position (the playhead) on the armed track, non-overwriting** — it snaps to the nearest legal position under the Sprint-17 no-overlap rule. Overwriting/punch-in is Sprint 20.
- Q: Is a completed recording undoable? → A: **The EDL placement of a kept take is undoable** (undo removes the recorded segment from the arrangement like any segment add/remove); the **kept take's saved media/catalog file persists** and is managed through normal catalog operations — editor undo does not delete durably-saved media. (See the keep/discard clarification below.)
- Q: What format is captured audio saved as? → A: **Uncompressed PCM WAV at the input device's sample rate** — first-class per the standard sample set and consistent with the "original bytes only, no transcode" rule; validated under the same import rules as any imported file.
- Q: How is a marker dropped during a take anchored in the EDL? → A: **Segment-relative** — a marker belongs to the recorded segment and travels with it; moving, splitting, or trimming the segment carries/adjusts its markers (not a fixed timeline position).
- Q: When a take stops, how is it committed, and what happens to a discarded/retake take? → A: **Keep or discard on stop** — only a **kept** take is saved durably to the catalog and placed as a segment; a **discarded** take writes nothing to the catalog (no file, no segment). *(Supersedes the earlier note that captured media persists after undo: a discarded take was never persisted; undoing a **kept** take still removes the placement while its already-saved media persists as a catalog artifact.)*
- Q: Is there a maximum length/size for a single recorded take? → A: **Bounded by the existing 2 GiB media limit** (Sprint 9) — a take may run until it would exceed the same limit imported files enforce; capture warns and stops as it approaches. No separate shorter cap this sprint.
- Q: How many tracks can be armed for recording at once? → A: **Exactly one at a time** — arming another track disarms the previous; capture is a single input stream (overdub only, simultaneous multi-input out of scope).
- Q: For a new-file recording (US3, no reservation), which folder does the auto-created file land in? → A: **A destination folder the user chooses when assigning the track's new-file destination** (before recording; write rights required); the reserved-file flow (US1) already carries its own folder.
- Q: What channel layout is captured audio saved with? → A: **Follow the input device** — mono input saves a mono file, stereo input saves a stereo file; no up/down-mixing (consistent with the "original bytes, no transcode" rule).
- Q: For a new-file recording (US3), how is the new file's name chosen? → A: **Auto-generated default name, no prompt** — a date/time-based name, auto-uniquified on collision (as import does); the user can rename later via the catalog (Sprint 8/10).
- Q: How does the user choose a recording's destination (reserved empty file vs new file)? → A: **Per-track destination assignment** — each track can be assigned a record destination (a reserved empty file, or "new file in a chosen folder") before recording; the armed track records into its assigned destination. *(The new-file folder is therefore chosen when assigning the track's destination, before recording.)*
- Q: How is the audio input device selected for recording? → A: **Browser/OS default device, with an optional in-editor device picker** for users with multiple inputs; no mandatory device-selection step.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Arm a track and record a take (Priority: P1)

An editor assigns a **pre-created named empty file** (reserved earlier via Sprint 9) as a track's **record destination**, **arms** that track (exactly one at a time), presses **Record**, speaks or plays into the input, and presses **Stop** — then **keeps or discards** the take. On keep, the captured audio is saved as the media of the assigned file, and a **new segment referencing that recording** appears on the armed track at the record position; on discard, nothing is written. Arming auto-engages capture on Record and auto-releases on Stop, so a take is a record → stop → keep/discard flow.

**Why this priority**: Recording onto a track is the headline capability of the sprint and the core requirement of the entire Web editing stream (real-time in-browser record is the constitution's go/no-go gate). It is the minimum viable slice — everything else this sprint layers on top of it. It is demoable on its own: arm an empty track → record a few seconds → stop → a segment appears and plays back the just-captured audio.

**Independent Test**: With the `Editor` flag on, a reserved named empty file (Sprint 9) assigned as a track's record destination, and input-device access granted, arm that track (confirm exactly one track can be armed — arming another disarms the first), press Record (confirm the track/transport shows a recording state and capture auto-engages), speak for a few seconds, and press Stop (confirm capture auto-releases) — then **keep** the take and confirm the captured audio is saved durably as the destination file's media, a new segment referencing it appears on the armed track anchored at the record start position, and playing back (Sprint 16) reproduces what was captured; separately **discard** a take and confirm nothing is written (no file, no segment). Confirm the recorded segment is a normal non-destructive segment (selectable, movable, editable per Sprint 17/18), that undo removes the placed (kept) segment while its saved catalog file persists, and that no existing source media was altered.

**Acceptance Scenarios**:

1. **Given** the `Editor` flag on, an armed empty track (exactly one armed at a time), a reserved named empty file assigned as its record destination, and input access granted, **When** the user presses Record, **Then** capture auto-engages on the armed track, the transport and armed track show a clear recording state, and audio begins capturing from the record start position (the playhead).
2. **Given** a recording in progress, **When** the user presses Stop and **keeps** the take, **Then** capture auto-releases, the captured audio is saved durably as the destination file's media (validated as a normal audio source), and a new segment referencing that source appears on the armed track anchored at the record start position, snapping to the nearest legal position under the Sprint-17 no-overlap rule.
3. **Given** a recording in progress, **When** the user presses Stop and **discards** the take, **Then** nothing is written — no catalog file is created and no segment is placed — and the arrangement is exactly as before the take.
4. **Given** a kept recording, **When** the user plays the track (Sprint 16), **Then** the recorded segment reproduces the captured audio gap-free, and the segment is a fully-normal segment (selectable/movable/splittable/trimmable per Sprints 17–18) referencing the new source.
5. **Given** a kept recording, **When** the user invokes undo (Sprint 16), **Then** the placed segment is removed from the arrangement (redo re-places it); the saved media/catalog file persists and is unaffected by editor undo.
6. **Given** any recording, **When** it completes, **Then** no pre-existing source media is modified — recording only creates a new source and places a segment referencing it (non-destructive, Principle IV).

---

### User Story 2 - Multitrack overdub: record while existing tracks play (Priority: P2)

An editor who has already recorded (or imported) audio on one track arms a **second, empty** track and records a new take **while the existing track plays back in sync**, so they can build a layered arrangement — a voice-over against a bed, a response against a prompt — take by take.

**Why this priority**: Layered overdub is what makes the editor a multitrack recorder rather than a single-take capture tool, and "2 tracks in sync" is the roadmap's explicit acceptance test. It builds directly on US1 (single-track record) plus Sprint 16 playback and Sprint 17 tracks, and is independently demoable: record track 2 against track 1 and confirm the two line up.

**Independent Test**: With one track already carrying audio, arm a second empty track and record a take — confirm the existing track(s) **play back in sync** during capture so the performer can follow along, that the live input is **not** echoed to the speakers, and that on Stop the newly-recorded segment on the second track **lines up in time** with the reference track within the agreed real-time latency budget (perceptually in sync). Confirm both tracks then play together correctly and that each per-track output level (Sprint 17) applies on the monitor playback.

**Acceptance Scenarios**:

1. **Given** a track carrying audio and a second armed empty track, **When** the user presses Record, **Then** the existing track(s) play back from the record start position while the second track captures, and the live input is not monitored through the speakers.
2. **Given** an overdub recording, **When** the user presses Stop, **Then** the new segment on the second track is anchored so it aligns in time with the reference playback within the agreed real-time latency threshold (perceptually in sync when played back together).
3. **Given** two recorded tracks, **When** the user plays the arrangement, **Then** both tracks play together in sync, each honoring its per-track output level (Sprint 17), with no perceptible drift.
4. **Given** an armed track with a non-zero per-track default input level (Sprint 17), **When** the user records onto it, **Then** the track's input level is applied to the captured signal.

---

### User Story 3 - Record into a newly-created file (Priority: P3)

An editor who has **not** reserved an empty file first can assign a track a **"new file" record destination** and have the editor **create a new catalog file on the fly** — picking the target folder when assigning; the file is auto-named — so a spontaneous take does not require a separate "create empty file" step beforehand.

**Why this priority**: Auto-creating a destination removes friction from the common "just start recording" case, complementing US1's reserved-file flow. It reuses the same capture and persistence path as US1 (only the destination differs), so it is prioritized after the core record loop while remaining independently valuable and demoable.

**Independent Test**: With no empty file reserved, assign a track a "new file" destination and pick a destination folder, arm it, record and stop, then **keep** — confirm a **new catalog file** is created in the chosen folder with an auto-generated (date/time) name, the captured audio as its media, that it appears in the catalog/browser like any file, and that a segment referencing it appears on the armed track exactly as in US1. Confirm the auto-name is uniquified on collision (no prompt) and that write rights on the chosen folder are required.

**Acceptance Scenarios**:

1. **Given** a track assigned a "new file" destination (no reserved empty file) with a chosen folder, **When** the user records, stops, and keeps, **Then** a new catalog file is created in the chosen folder with an auto-generated name and the captured audio as its media, validated under the standard import rules, and a segment referencing it appears on the armed track.
2. **Given** a new-file recording, **When** the auto-generated name collides with an existing name in the folder, **Then** it is auto-uniquified (as import does) without a prompt and without data loss.
3. **Given** the user lacks write rights on the chosen folder, **When** they attempt a new-file recording there, **Then** the operation is refused with clear, localized feedback and nothing is captured or created.

---

### User Story 4 - Drop markers while recording (Priority: P4)

An editor **drops a marker** at the current position during a take — for example the moment they fluff a line — so they can jump straight back to that spot after recording instead of hunting for it.

**Why this priority**: Markers make long takes reviewable and are the roadmap's explicit "arm → record → marker → stop" step, but they are an aid layered on top of the recording itself, so they are prioritized after the record loop and overdub while remaining in-scope and independently demoable.

**Independent Test**: While recording a take, drop one or more markers at chosen moments — confirm each marker is placed at the position it was dropped (anchored to the recorded segment, segment-relative), that after Stop (and keep) the markers are visible on the recorded segment and can be navigated to, that they **travel with the segment** when it is moved/split/trimmed (Sprints 17–18), that they persist with the saved edit (Sprint 15) and are undoable (Sprint 16), and that dropping a marker never interrupts or corrupts the capture.

**Acceptance Scenarios**:

1. **Given** a recording in progress, **When** the user drops a marker, **Then** a marker is placed at the current record position, anchored to the take being recorded (segment-relative), without interrupting the capture, and a running take can accumulate several markers.
2. **Given** a kept recording with markers, **When** recording stops, **Then** the markers are shown on the recorded segment at the positions they were dropped and the user can navigate the playhead to them.
3. **Given** markers on a recorded segment, **When** the user moves, splits, or trims that segment (Sprints 17–18), **Then** the markers travel with the segment (a split carries each marker to the half it falls in; a trim that excludes a marker's position drops it), staying anchored to the audio rather than to a fixed timeline position.
4. **Given** markers on a recorded take, **When** the user saves and reopens the edit (Sprint 15), **Then** the markers are preserved; adding/removing a marker is undoable (Sprint 16).

---

### User Story 5 - Preview the head and tail of a recording (Priority: P5)

An editor **auditions just the start and the end** of a take — its head and its tail — to confirm the recording began and ended cleanly (no clipped first word, no cut-off ending) without playing the whole thing.

**Why this priority**: Head/tail preview is a fast quality check that closes the record loop, and is the roadmap's explicit "head/tail preview" step. It builds on Sprint 16 playback/audition and is the lowest-priority slice because it is a convenience over normal playback; it is independently demoable on any recorded (or imported) segment.

**Independent Test**: With a recorded segment on a track, invoke head preview and confirm the editor plays a short window from the start of the take, and invoke tail preview and confirm it plays a short window at the end — each without playing the full segment, reusing Sprint 16 audition, and each keyboard-operable and screen-reader labeled.

**Acceptance Scenarios**:

1. **Given** a recorded segment, **When** the user previews the head, **Then** the editor plays a short window from the segment's start and stops.
2. **Given** a recorded segment, **When** the user previews the tail, **Then** the editor plays a short window ending at the segment's end and stops.
3. **Given** head/tail preview, **When** the user triggers it, **Then** playback reuses the Sprint-16 audition path, does not alter the edit, and the controls are keyboard-operable and screen-reader labeled.

---

### Edge Cases

- **Input-device access denied or unavailable**: if the user denies microphone/input access or no input device is present, recording is refused with clear, localized feedback; the editor stays fully usable for non-recording work and no partial capture is created.
- **Stop with no captured audio / zero-length take**: stopping immediately (or capturing silence of zero effective length) does not create a zero-length segment or a corrupt destination file; the outcome is a clearly-communicated no-op.
- **Discarding a take**: on Stop the user may discard rather than keep — nothing is written to the catalog (no file) and no segment is placed, so retakes never litter the catalog; the arrangement is exactly as before the take.
- **Take reaching the 2 GiB limit**: a long take is bounded by the same ≤ 2 GiB media limit as import (Sprint 9) — capture warns as it approaches and stops cleanly at the limit, keeping whatever was captured so far (offer keep/discard) rather than failing or corrupting the file.
- **Record onto an occupied position**: the recorded take lands as a new segment at the record start position and snaps to the nearest legal free position under the Sprint-17 no-overlap rule; it never overwrites existing audio (overwrite/punch-in is Sprint 20).
- **Record onto a locked segment's track / with a locked segment at the position**: recording never mutates a locked segment (Sprint 18 FR-013); the new take snaps clear of it under the no-overlap rule.
- **Recording while playback is running / already recording**: starting a record while transport is busy is handled deterministically (the current activity is stopped first or the request is ignored with feedback); a second Record while recording does not start a nested/overlapping capture.
- **No track armed / no destination assigned**: pressing Record with nothing armed, or with the armed track having no record destination assigned, prompts the user or is a guarded no-op with clear feedback — never a silent failure.
- **Recording into a file that already has media**: a destination that is not empty (already has audio) is not silently overwritten; the reserved-file flow targets empty files, and a non-empty target is refused or routed to new-file creation with clear feedback.
- **Persistence failure mid/after capture**: if saving the captured audio to the catalog fails, the user is told, the edit is left uncorrupted (no dangling segment referencing missing media), and they can retry.
- **Undo after recording**: undo removes the placed segment of a **kept** take from the arrangement (redo re-places it); the durably-saved media/catalog file is not deleted by editor undo and remains available/browsable. A discarded take was never persisted, so there is nothing to undo.
- **Overdub drift / latency**: the recorded overdub aligns with the reference within the agreed real-time latency budget; if the environment cannot meet it, the shortfall is surfaced rather than silently shipping an out-of-sync take (Principle V — threshold confirmed by the record/playback PoC gate/spike).
- **Marker during a very long take / many markers**: markers accumulate without interrupting capture and stay responsive at the sample-media tier.
- **Head/tail preview on a very short segment**: if the segment is shorter than the preview window, head/tail preview plays the whole (short) segment without error.
- **Flag off**: with the `Editor` flag off, no arm/record/marker/preview control or shortcut is reachable and no recording surface leaks into the shell; the Record control remains as it was pre-Sprint-19 (inert/hidden).

## Requirements *(mandatory)*

### Functional Requirements

**Arm & record onto a track (US1)**

- **FR-001**: Users MUST be able to **arm** a track for recording and see a clear, theme-token-driven indication of the armed track; **exactly one track may be armed at a time** — arming another track disarms the previous — and only the armed track captures audio. A track MUST be **assigned a record destination** (per FR-011/FR-012) before it can record; the armed track records into its assigned destination.
- **FR-002**: Users MUST be able to **start** a recording (the Record control, inert since Sprint 16, becomes live), which **auto-engages** capture on the armed track from the record start position (the playhead), and **stop** it, which **auto-releases** capture — so a take is a start/stop operation without a separate per-take record-enable step.
- **FR-003**: The system MUST show a clear, unambiguous **recording state** while capturing (on the transport and the armed track) and return to the idle state on stop.
- **FR-004**: On stop, the system MUST let the user **keep or discard** the take. On **keep**, it MUST save the captured audio (**uncompressed PCM WAV at the input device's sample rate and channel count** — mono in ⇒ mono, stereo in ⇒ stereo, no up/down-mixing) **durably** as the media of the chosen destination file (validated under the same audio rules and **≤ 2 GiB size limit** as import, Sprint 9) and place a **new segment referencing that source** on the armed track, anchored at the record start position, snapping to the nearest legal position under the Sprint-17 no-overlap rule — never overwriting existing audio. On **discard**, it MUST write nothing (no catalog file, no segment). Capture MUST warn and stop as it approaches the 2 GiB limit.
- **FR-005**: A recorded segment MUST be a normal non-destructive segment — selectable, movable, and editable by every Sprint-17/18 operation — referencing the newly-captured source with the same identity/offset model as an imported source.
- **FR-006**: Recording MUST be **non-destructive** (Principle IV): it creates a new source and places a referencing segment; it MUST NOT rewrite or mutate any pre-existing source media. Once captured, a recorded source is immutable like an imported source.

**Multitrack overdub (US2)**

- **FR-007**: Users MUST be able to record onto an armed track **while previously-recorded/existing tracks play back in sync** from the record start position (overdub); the live input MUST NOT be monitored through the speakers by default.
- **FR-008**: An overdub take MUST be anchored so it **aligns in time** with the reference playback within the agreed real-time latency threshold (perceptually in sync when the tracks are played back together), with no perceptible drift.
- **FR-009**: Simultaneous multi-input hardware capture (recording several input channels to several tracks in one pass) is **out of scope** this sprint; recording captures one input stream at a time (overdub only).
- **FR-010**: On capture, the armed track's **per-track default input level** (stored in Sprint 17) MUST be applied to the recorded signal; per-track output levels (Sprint 17) apply to the monitor/reference playback.

**Recording destination (US1 reserved file, US3 new file)**

- **FR-011**: Users MUST be able to assign a **pre-created named empty file** (reserved via Sprint 9) as a **track's record destination**; on keep the captured audio becomes that file's media and the file is no longer empty.
- **FR-012**: Users MUST be able to assign a **newly-created file** as a track's record destination (no prior reservation) — choosing a **destination folder** (write rights required) when assigning; on keep the system creates a new catalog file there with an **auto-generated (date/time) name, auto-uniquified on collision without a prompt**, and the captured audio as its media.
- **FR-013**: A destination that already has media MUST NOT be silently overwritten — the reserved-file assignment targets empty files; a non-empty target is refused or routed to new-file creation with clear, localized feedback.
- **FR-014**: If saving the captured audio fails, the system MUST report it, leave the edit uncorrupted (no segment referencing missing media), and allow retry.

**Markers while recording (US4)**

- **FR-015**: Users MUST be able to **drop markers** during a take at the current record position, anchored to the take being recorded (**segment-relative**), without interrupting or corrupting the capture; a take may accumulate several markers.
- **FR-016**: After stop (and keep), markers MUST be shown on the recorded segment at the positions they were dropped and the user MUST be able to navigate the playhead to them; markers are **segment-relative** and MUST **travel with their segment** when it is moved/split/trimmed (Sprints 17–18) — a split carries each marker to the half it falls in, and a trim that excludes a marker's position drops it. Markers MUST persist with the saved edit (Sprint 15) and adding/removing a marker MUST be undoable (Sprint 16).

**Head/tail preview (US5)**

- **FR-017**: Users MUST be able to **preview the head** (a short window from the start) and **the tail** (a short window ending at the end) of a recorded (or imported) segment, reusing Sprint-16 audition and without playing the full segment; on a segment shorter than the preview window the whole segment plays without error.

**Undo, non-destructive, containment, permissions, accessibility, documentation & performance**

- **FR-018**: Placing a **kept** recorded take on the timeline MUST be **undoable/redoable** to exact prior state (Sprint 16, Principle IV binding from Sprint 16); undo removes the placed segment (redo re-places it). The durably-saved captured media/catalog file is a catalog artifact and MUST NOT be deleted by editor undo (it is managed through normal catalog file operations). A **discarded** take was never persisted, so there is nothing to undo.
- **FR-019**: Recording MUST request input-device access with clear consent, and when access is denied or unavailable it MUST fail gracefully with localized feedback while the rest of the editor stays usable. Capture uses the **browser/OS default input device** by default, with an **optional in-editor device picker** for users with multiple inputs (no mandatory device-selection step).
- **FR-020**: All recording UI, controls, and shortcuts MUST sit behind the existing `Editor` feature flag; with the flag off no recording surface is reachable and the Record control stays in its pre-Sprint-19 (inert/hidden) state.
- **FR-021**: A fault in any recording operation MUST be contained to the Editor panel and MUST NOT block browse, import, metadata/status, or search, nor the already-shipped Sprint-15/16/17/18 bring-in, arrange, transport/audition, multitrack, selection/move, segment-editing, and save/load surfaces.
- **FR-022**: All new recording controls (arm, record/stop, marker, head/tail preview) MUST be keyboard-operable and screen-reader labeled (accessible name and, where provided, a discoverable shortcut), and any shortcuts MUST NOT activate when the `Editor` flag is off or focus is outside the editor.
- **FR-023**: All new user-facing labels, actions, and messages (arm, record, stop, recording state, marker, head/tail preview, destination selection, permission and error feedback) MUST be localized in English and Vietnamese.
- **FR-024**: Any new or changed request contract or persisted schema (e.g. attaching captured media to a reserved empty file, or recording-related EDL/marker data) MUST have its OpenAPI definition and/or database migration updated in the same change set, consistent with the project's API-first and living-documentation practices (Principles VI/VII).
- **FR-025**: The recording affordances — armed-track indicator, recording state, marker glyphs, and the recorded segment — MUST be rendered in the editor's established visual style shown in the approved editor mockup, using shared design-system theme tokens (not ad-hoc colors), crisp on high-DPI displays, and correct in both the dark (default) and light editor themes.
- **FR-026**: Real-time record/playback MUST meet the agreed latency threshold (Principle V — the in-browser record/playback PoC gate; where a quantitative threshold is not yet fixed it is set by a short spike before the feature is considered complete): a captured take plays back gap-free, and an overdub aligns with its reference within that threshold, on an arrangement of at least the Sprint-17 load target with no perceptible UI freeze or dropped samples.

### Key Entities *(include if data involved)*

- **Recording session (runtime)**: The transient state of an in-progress take — the single armed track (recording into its **assigned record destination**), the record start position, the elapsed capture, and the markers dropped so far. Runtime view state only (like Sprint 17 selection / Sprint 16 transport) — never persisted; on stop the user keeps or discards it, and a **kept** take resolves into a durable source + a placed segment (+ markers) while a **discarded** take resolves into nothing.
- **Track record destination**: A per-track assignment, set before recording, of where the armed track's take is saved — either a **reserved named empty file** (Sprint 9) or **"new file" in a chosen folder** (auto-named on keep). Determines the destination file below; the input device (browser/OS default, optional picker) is a separate capture setting.
- **Recorded source (media)**: The captured audio (uncompressed PCM WAV at the input device's sample rate and **channel count** — mono/stereo follows the device) saved durably as the media of a destination file — a **reserved named empty file** (Sprint 9) or a **newly-created file** — under the standard audio-source rules (format-validated, ≤ 2 GiB, immutable once saved). Behaves exactly like an imported source thereafter; referenced non-destructively by the EDL.
- **Segment (recorded)**: A normal EDL segment (Sprint 15 model, extended through Sprints 16–18) that references a recorded source. Created by a kept recording, editable by every prior-sprint operation, placed and undoable like any segment.
- **Marker**: A positioned cue point captured during a take (or added later), anchored to its recorded segment (**segment-relative** — travels with the segment on move/split/trim), shown on the segment, navigable, part of the persisted non-destructive edit (Sprint 15), and undoable (Sprint 16).
- **Destination file (catalog)**: The catalog file whose media the recording populates — either a reserved empty entry (Sprint 9) that becomes non-empty, or a new entry created on the fly in a **folder chosen when assigning the destination** with an **auto-generated, auto-uniquified name**; subject to the existing folder write-rights rules.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can arm a track (exactly one at a time), record a live take into a reserved named empty file, stop, and **keep** it — producing a durably-saved recording and a segment on the armed track that plays back what was captured, gap-free; a **discarded** take writes nothing (no file, no segment) — verified end-to-end against a recorded take.
- **SC-002**: A user can record a second track while the first plays back and confirm the two tracks are in sync on playback (within the agreed real-time latency threshold, no perceptible drift) — the roadmap's "2 tracks in sync" test, verified end-to-end.
- **SC-003**: A user can record into a newly-created file (no prior reservation) and confirm a new catalog file with the captured media appears and is referenced by a segment on the track, exactly as the reserved-file flow — verified end-to-end.
- **SC-004**: A user can drop markers during a take and, after stop, see them on the timeline at the dropped positions and navigate to them; markers survive save-and-reopen and are undoable — verified end-to-end.
- **SC-005**: A user can preview the head and the tail of a recorded segment, each playing only a short window without playing the whole segment, reusing the Sprint-16 audition path — verified end-to-end.
- **SC-006**: Recording is non-destructive and undoable: capturing a take never modifies any pre-existing source, undo removes the placed segment of a kept take (redo re-places it) while its saved catalog file persists, and a discarded take was never persisted — verified against the standard sample media.
- **SC-007**: When input-device access is denied or unavailable, recording fails gracefully with localized feedback and the rest of the editor stays fully usable — verified end-to-end.
- **SC-008**: Every new recording control (arm, record/stop, marker, head/tail preview) is keyboard-operable and screen-reader labeled, all new labels/messages are localized in English and Vietnamese, and any shortcuts do not fire with the flag off or focus outside the editor.
- **SC-009**: With the `Editor` flag off, no arm/record/marker/preview surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15/16/17/18 editor suites remain green (zero regression).
- **SC-010**: The armed-track indicator, recording state, marker glyphs, and recorded segment match the approved editor mockup's visual style, are theme-token-driven, crisp on high-DPI displays, and correct in both dark and light editor themes — confirmed by a design/visual review.
- **SC-011**: Real-time record/playback meets the agreed latency threshold (Principle V gate/spike) on at least the Sprint-17 load target — captured takes play back gap-free and overdubs align within threshold — with no perceptible UI freeze or dropped samples.

## Assumptions

- **Scope is arm-and-record onto a track (single-track and multitrack overdub), recording into a reserved or newly-created destination file, markers while recording, per-track input level on capture, and head/tail preview — nothing else.** Punch-in/out, pre-roll, sentence re-record, and edit-while-recording/playing are Sprint 20; simultaneous multi-input hardware capture is out of scope; fades/gain/normalize/time-stretch/pan are Sprint 21+; crossfade/merge, save-file/selection/segment, and virtual-EDL export/reopen are Sprint 22+. Tracks, selection, moving segments, per-track levels (Sprint 17) and all segment editing (Sprint 18) are reused, not re-specified.
- **This sprint builds on Sprints 15–18 and Sprint 9.** The EDL/segment model (S15), transport/playhead/undo-redo (S16), tracks/selection/per-track levels (S17), segment editing (S18), and the named-empty-file catalog destination + audio-format reading/storage (S9) are all consumed here. The per-track **input level** stored-but-unused in Sprint 17 is consumed by capture now.
- **Multitrack = overdub (clarified).** "Record multiple tracks" means recording one track at a time while previously-recorded/existing tracks play back in sync — not capturing multiple hardware inputs simultaneously. "2 tracks in sync" is achieved by recording track 2 against track 1's playback.
- **Destination = a per-track assignment: reserved empty file OR new file (clarified).** Each track is assigned a record destination before recording — a pre-created named empty file (Sprint 9) or "new file in a chosen folder"; the armed track records into its assignment, and on keep the captured audio becomes that file's media. A non-empty target is not silently overwritten. For a **new-file** destination the user **picks the folder when assigning** (write rights required) and the new file gets an **auto-generated (date/time) name, auto-uniquified on collision without a prompt** (rename later via the catalog, Sprint 8/10).
- **Input device (clarified): the browser/OS default input device is used**, with an optional in-editor device picker for multi-input setups; there is no mandatory device-selection step. Access is requested with consent and fails gracefully when denied/unavailable (FR-019).
- **Monitoring (clarified): existing tracks play back in sync during a take; the live input is not echoed to the speakers.** Live-input monitoring is not offered this sprint (avoids feedback/latency echo; assumes the performer uses the reference playback to stay in time).
- **Record position & overlap (clarified): a recorded take lands as a new segment at the record start position (the playhead) on the armed track and snaps to the nearest legal position under the Sprint-17 no-overlap rule; it never overwrites existing audio** (overwrite/punch-in is Sprint 20). A locked segment (Sprint 18) is never mutated by recording.
- **Take review (clarified): on Stop the user keeps or discards the take.** Only a **kept** take is saved durably to the catalog and placed as a segment; a **discarded** take writes nothing (no file, no segment), so retakes never litter the catalog.
- **Arming (clarified): exactly one track is armed at a time** — arming another disarms the previous — matching the single-input-stream (overdub) capture model.
- **Take size (clarified): a single take is bounded by the existing ≤ 2 GiB media limit** (Sprint 9); capture warns and stops as it approaches, with no separate shorter cap this sprint.
- **Undo semantics (clarified): the EDL placement of a KEPT recorded take is undoable/redoable to exact prior state (Sprint 16, Principle IV binding since Sprint 16); the durably-saved captured media/catalog file persists and is managed through normal catalog operations — editor undo does not delete saved media. A discarded take was never persisted, so there is nothing to undo.**
- **Captured format (clarified): uncompressed PCM WAV at the input device's sample rate and channel count** (mono in ⇒ mono, stereo in ⇒ stereo, no up/down-mixing), first-class per the standard sample set and consistent with the "original bytes only, no transcode" storage rule; validated under the same import rules as any imported file. The EDL stays sample-accurate (positions/offsets in sample frames, Sprints 15–17).
- **Recording is non-destructive (Principle IV)**: capturing a take creates a new source and a referencing segment; it never mutates existing media. This satisfies the principle's core mandate (media recoverable, edit state saveable/reopenable) and its undo clause (segment placement undoable).
- **Real-time latency is a hard acceptance gate (Principle V).** The in-browser record/playback PoC (S1–S3) is the go/no-go gate; where a quantitative latency/sync threshold is not yet fixed it is set by a short spike before the feature is considered complete, and recording is judged against it. This is the riskiest sprint and carries the constitution's high-risk buffer.
- **Persistence path may require a back-end change.** Attaching captured media to a **reserved existing empty file** is a new capability beyond Sprint 9's import (which creates new files); if a new/changed server contract or migration is needed, its OpenAPI definition and migration are delivered in the same change set (Principles VI/VII). The new-file destination can reuse the existing import path.
- **Markers are lightweight, segment-relative cue points (clarified)** captured during a take (or added later), anchored to their recorded segment so they travel with it on move/split/trim; part of the persisted non-destructive edit and undoable. A full marker-management surface (rename/reorder/regions) beyond drop/show/navigate is not in scope this sprint.
- **Head/tail preview reuses Sprint-16 audition**; the exact head/tail window length is a small fixed default (no per-preview control this sprint) and preview never alters the edit.
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint; recording verification additionally captures live input (a real or synthetic input stream in tests) and confirms the captured take against playback. Independent-test scenarios run against these.
- **`Editor` feature flag gates the whole surface**; a fault is contained to the Editor panel and never blocks the shipped browse/import/metadata/search or Sprint-15/16/17/18 editor surfaces (zero regression, Principle III).
