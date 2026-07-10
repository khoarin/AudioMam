# Feature Specification: Editor Transport & Audition

**Feature Branch**: `024-editor-transport-audition`

**Created**: 2026-07-09

**Input**: User description: "do sprint 16" — Sprint 16 of the master roadmap: *Transport & audition: Play / Seek / Zoom / Undo / Scrub / Play-around-selection — transport + seek speed; zoom in/out/all; undo/redo; scrub (drag to audition); play 2s before/after/start/end of selection; expand edited track + shrink others + reset; detect & fix phase inversion (marker). Test: seek 2 speeds; 5 actions undo/redo; scrub follows pointer; 4 play-around modes; expand → others shrink → reset; phase file detect+fix. Dep: Sprint 15 (editor framework & EDL model).*

## Overview

Sprint 16 makes the editor **audible and navigable**. Building directly on Sprint 15's non-destructive EDL/segment model and waveform display, this sprint lets an editor **play the edit** they have assembled, move around it, and audition it precisely — the first time the editor produces sound. A user can start/stop playback and watch a **playhead** track the audio in real time; **seek** to any point (and at two shuttle speeds); **zoom** in, out, and to fit the whole edit; **scrub** (drag to hear the audio under the pointer); and **audition a selection** by playing a couple of seconds around its start or end. It also adds the two supporting tools the roadmap groups here: **undo/redo** over edit operations — restoring exact prior state — and small view/quality aids: **focusing a track** (expand the edited track, shrink the others, reset), and **detecting and non-destructively fixing phase-inverted audio** with a marker.

Everything remains **non-destructive**: transport and audition only *read* the referenced sources, and the phase fix is a reversible flag on the model, never a rewrite of the source media. The editor stays behind the existing `Editor` feature flag; a fault in transport/audition is contained to the Editor panel and never blocks browse, import, metadata, search, or the already-shipped Sprint-15 bring-in/arrange/save/load surfaces.

Sprint 16 deliberately delivers **playback, navigation, audition, and undo/redo** — not multiple-track management or segment selection/lasso (Sprint 17), not cut/copy/paste/trim/split (Sprint 18), not recording (Sprint 19+), not level/time processing or effects (Sprint 21+).

## Clarifications

### Session 2026-07-09

- Q: What should the "two seek speeds" do? → A: They are two **playback rates** — normal (1×) and fast (2×); the edit can be played at either rate. Seeking (jumping to a point) is a separate ruler interaction. There is no distinct audible-shuttle or jump-by-interval seek gesture this sprint.
- Q: On Stop, where does the playhead return? → A: To the position where playback last **started** (the play-start point). Pause halts in place; Stop returns to the play-start point.
- Q: What counts as "phase inversion" for detect-and-fix? → A: **Stereo left/right inter-channel polarity inversion** (negative L/R correlation) in a stereo source; the fix inverts one channel's polarity. Whole-file/mono absolute-polarity detection is out of scope (not reliably detectable without a reference).
- Q: How deep is the undo/redo history? → A: **Unlimited within the session** — every edit operation since the edit was created or loaded is undoable; history resets on New edit or on loading a saved edit. Not persisted across sessions.
- Q: What happens on playback when the edit contains an unresolved segment (Sprint-15 missing/moved/withheld source)? → A: **Playback is blocked** — the editor disables play and surfaces a clear localized message until the unresolved source is resolved or the segment is removed; if playback is already underway it hard-stops when it reaches the unresolved segment's position.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Play and seek the edit (Priority: P1)

An editor presses play and hears the edit they assembled in Sprint 15 — segments sounding at their timeline positions — with a playhead moving across the time ruler in sync, and can start, pause, stop, and jump to any point (including at two shuttle speeds) so they can review their work by ear.

**Why this priority**: Playback is the reason "transport" exists — before this sprint the editor was silent. Hearing the arrangement and locating positions by ear is the minimum viable audition surface and everything else in this sprint (zoom, scrub, play-around, phase fix) builds on it. It is demoable on its own: bring a file in (S15) → press play → hear it, playhead moves.

**Independent Test**: With the `Editor` flag on, build an edit of a couple of segments (S15), press play and confirm the correct audio is heard with the playhead advancing in sync; pause and confirm it halts in place; stop and confirm the playhead returns to where playback started; click a point on the ruler to seek and confirm playback resumes from there; switch playback speed to 2× and confirm the edit plays back faster. Verified for the standard sample formats (PCM WAV, BWF, MPEG-1 Layer II).

**Acceptance Scenarios**:

1. **Given** an edit with one or more segments and the Editor flag on, **When** the user presses play, **Then** the edit's audio is played back reflecting each segment's timeline position and in/out offsets, and the playhead advances across the time ruler in real-time sync with the audio.
2. **Given** playback is running, **When** the user presses pause and then play, **Then** playback halts at the current position and resumes from that same position; **When** the user presses stop, **Then** playback ends and the playhead returns to the position where playback last started.
3. **Given** the edit (playing or stopped), **When** the user clicks or positions on the time ruler, **Then** the playhead moves to that point and playback starts/continues from there.
4. **Given** playback, **When** the user selects the 2× playback speed, **Then** the edit plays back at double the normal rate; **When** the user selects 1×, **Then** it plays back at normal rate.
5. **Given** an edit that contains a gap between two segments, **When** playback crosses the gap, **Then** the gap is heard as silence and timing/position stay accurate on both sides.
6. **Given** an edit that contains an unresolved segment (a flagged missing/moved/withheld source), **When** the user tries to play, **Then** playback is blocked with a clear localized message until the source is resolved or the segment is removed; playback already running hard-stops when it reaches the unresolved segment.

---

### User Story 2 - Zoom in for detail and scrub to audition (Priority: P2)

An editor zooms the timeline in to see fine detail, out to see more, and to fit the whole edit on screen, and drags across the waveform to *hear* the audio under the pointer (scrub), so they can find an exact spot by eye and ear.

**Why this priority**: Once the edit is audible (US1), the next need is to navigate it precisely. Zoom makes the waveform usable at any length, and scrub is the fastest way to locate a moment audibly. Both build on US1's timeline/playhead but deliver clear standalone value.

**Independent Test**: With an edit loaded, zoom in and confirm the waveform, ruler, segments and playhead show finer time resolution; zoom out and zoom-to-fit-all and confirm the whole edit fits; while zoomed, drag across the timeline and confirm audio follows the pointer (audible scrub) and the edit is unchanged afterward.

**Acceptance Scenarios**:

1. **Given** an edit loaded, **When** the user zooms in, out, or zoom-to-fit-all, **Then** the horizontal time resolution changes accordingly and the waveform, time ruler, segment blocks and playhead all stay mutually consistent at the new zoom level.
2. **Given** a zoom action, **When** the view rescales, **Then** a stable anchor (the playhead or pointer position) is preserved so the user does not lose their place.
3. **Given** an edit loaded, **When** the user drags (scrubs) along the timeline, **Then** the audio under the pointer is auditioned and follows the pointer with no perceptible lag, and releasing leaves the edit's segments/positions unchanged.
4. **Given** a very long edit, **When** the user zooms to fit all, **Then** the entire edit is summarized on screen without freezing the UI.

---

### User Story 3 - Undo and redo edit operations (Priority: P3)

An editor undoes recent edit operations to recover an earlier state and redoes them to move forward again, confident that undo restores exactly the state they were in, so they can experiment without fear of losing work.

**Why this priority**: Undo/redo is the safety net that makes every editing action reversible, and this is the sprint that introduces it — the project constitution (Principle IV) requires it to restore exact prior state from the sprint it ships. It depends on there being edit operations to reverse (the Sprint-15 add/arrange operations) and is independently testable, so it sits below the core play/navigate stories while remaining in-scope this sprint.

**Independent Test**: Perform at least five sequential edit operations (e.g., bring in / move / remove segments, New edit, apply/undo a phase fix), undo them one at a time and confirm each step restores the exact prior arrangement, then redo them and confirm the final state returns identically; confirm referenced source files remain unchanged throughout.

**Acceptance Scenarios**:

1. **Given** a sequence of at least five edit operations, **When** the user undoes them one at a time, **Then** each undo restores the exact EDL state (segments, references, in/out offsets, positions, and any non-destructive flags) that existed before that operation.
2. **Given** operations have been undone, **When** the user redoes them, **Then** each redo re-applies the operation and the edit returns to the state it held before undoing.
3. **Given** a working edit with history, **When** the user starts a New edit or loads a saved edit, **Then** the undo/redo history is reset for the newly loaded edit (no cross-edit undo bleed).
4. **Given** any undo/redo sequence, **When** the user inspects the referenced source files, **Then** their bytes and metadata are identical to before (undo/redo operates only on EDL state, never on media).
5. **Given** transport activity (play, pause, seek, zoom, scrub, selection changes), **When** the user invokes undo, **Then** these navigation/view actions are not treated as edit operations and are not placed on the undo stack.

---

### User Story 4 - Audition a selection (Priority: P4)

An editor marks a region of the timeline (a selection) and quickly auditions it by playing a couple of seconds before it, after it, from its start, or up to its end, so they can check an edit point by ear without manual seeking.

**Why this priority**: Play-around-selection is a headline audition tool named in the sprint, but it depends on both playback (US1) and precise navigation (US2) being in place, so it is prioritized after them. It delivers focused value: verifying an in/out point without hunting for it.

**Independent Test**: Define a selection (in/out points) on the timeline, then invoke each of the four play-around modes and confirm each plays the correct audio range — approximately two seconds before the selection start, approximately two seconds after the selection end, from the selection start, and up to/ending at the selection end — with the edit unchanged afterward.

**Acceptance Scenarios**:

1. **Given** an edit loaded, **When** the user marks a selection with in and out points on the timeline, **Then** the selected range is shown on the ruler and its bounds are sample-accurate.
2. **Given** a selection, **When** the user invokes "play before", **Then** playback covers approximately two seconds up to the selection's start; **When** "play after", **Then** playback covers approximately two seconds from the selection's end; **When** "play from start", **Then** playback begins at the selection start; **When** "play to end", **Then** playback ends at the selection end.
3. **Given** any play-around action, **When** it completes, **Then** the edit's segments, positions and offsets are unchanged (audition is non-destructive).
4. **Given** a selection near the very start or end of the edit, **When** a play-around mode would run past the edit's bounds, **Then** it is clamped to the available audio without error.

---

### User Story 5 - Focus a track and fix phase inversion (Priority: P5)

An editor expands the track they are working on so it fills more vertical space while the other tracks shrink (and can reset the layout), and — when a stereo source has its left/right channels out of phase — sees it flagged with a marker and applies a one-click, reversible fix so it sounds correct on playback.

**Why this priority**: These are the supporting view/quality aids the roadmap groups into this sprint. They round out audition (a clearer working lane; correct polarity when auditioning) but are the least central of the five stories and depend on playback/undo being present, so they are prioritized last while still in-scope.

**Independent Test**: With the edit loaded, expand the edited track and confirm it grows taller while the other track(s) shrink, then reset and confirm all tracks return to their default heights. Separately, bring in a stereo sample whose left/right channels are out of phase, confirm the editor detects and marks it, apply the non-destructive phase fix, confirm it now auditions correctly (channels in phase), and confirm the fix is reversible via undo and leaves the source bytes unchanged.

**Acceptance Scenarios**:

1. **Given** an edit with at least one track, **When** the user expands the edited/active track, **Then** that track grows taller and the remaining track(s) shrink to make room, without changing any segment data.
2. **Given** an expanded layout, **When** the user invokes reset, **Then** all tracks return to their default heights.
3. **Given** a stereo source whose left/right channels are out of phase is brought in or present, **When** the editor analyzes it, **Then** the out-of-phase content is flagged with a marker on the timeline; a source with in-phase channels produces no marker.
4. **Given** a marked out-of-phase segment, **When** the user applies the phase fix, **Then** one channel's polarity is inverted so the channels audition/play in phase, the fix is represented non-destructively (a reversible flag on the model, not a rewrite of the source), and it can be undone (US3).

---

### Edge Cases

- **Empty edit**: pressing play, zoom-to-fit, or defining a selection on an edit with no segments behaves predictably (nothing to play / an empty ruler) without error.
- **Play past the end**: playback and play-around modes clamp to the edit's bounds and stop cleanly at the end rather than running into silence indefinitely.
- **Gaps in the timeline**: silence between segments plays as silence and is scrubbed/sought accurately.
- **Unresolved segment on playback**: an edit containing a flagged missing/moved/permission-withheld source blocks playback with a clear message (play disabled; running playback hard-stops at the unresolved segment) until the source is resolved or the segment removed — the rest of the editor stays usable.
- **Very long / dense edit**: zoom-to-fit and scrubbing over a long edit stay responsive (summarized rendering acceptable) and within the performance budget at the sample tier.
- **Mixed sample rates**: segments whose sources differ in sample rate play back and audition at correct pitch/timing; sample-accurate seek/selection stays drift-free across the timeline.
- **Scrub while playing**: starting a scrub during playback hands control to the pointer without a stuck or runaway playhead.
- **Undo across a save**: undo/redo history behavior around saving/reopening an edit is predictable (history resets on load of a saved edit; saving does not corrupt in-memory history).
- **Undo of a non-destructive flag**: undoing the phase fix cleanly removes the flag/marker and restores prior audition behavior.
- **Selection collapses to a point**: a zero-length selection (in == out) is handled — play-around modes degrade gracefully (e.g., play from that point) without error.
- **Single track this sprint**: track expand/shrink operates correctly with the one track available now and remains correct when multiple tracks arrive (Sprint 17).
- **Phase detection false/absent**: a stereo source with in-phase channels — and any mono source — produces no marker and no fix offer; detection never blocks bring-in or playback.
- **Flag off**: with the `Editor` flag off, no transport, playhead, zoom, scrub, selection, undo, or track-view control is reachable, and no such surface leaks into the shell.

## Requirements *(mandatory)*

### Functional Requirements

**Transport & playback (US1)**

- **FR-001**: The system MUST play back the current edit as an arrangement of its segments — each sounding at its timeline position and honoring its in/out offsets — audible through the browser, reusing the proven in-browser decode/playback path (native decode for PCM WAV/BWF, client-side decode for MPEG-1 Layer II). Gaps between segments MUST play as silence.
- **FR-002**: The system MUST display a playhead on the shared time ruler that advances in real time during playback and stays synchronized with the audible audio.
- **FR-003**: Users MUST be able to start, pause (halting in place and resuming from the same position), and stop (returning the playhead to the position where playback last started) playback.
- **FR-004**: Users MUST be able to seek to any point in the edit by interacting with the time ruler/waveform; playback then starts or continues from the sought position and the playhead moves there.
- **FR-005**: The system MUST provide at least two selectable playback speeds — normal (1×) and fast (2×) — so the user can review the edit at normal or doubled speed. (Speed selection is distinct from seeking, which is done via the ruler per FR-004; there is no separate audible-shuttle or jump-by-interval seek gesture this sprint.)
- **FR-006**: Transport and playback MUST be non-destructive — they only read referenced sources and MUST NOT alter, re-encode, or delete any source's bytes or metadata.
- **FR-025**: When the current edit contains an unresolved segment (a Sprint-15 missing/moved/permission-withheld source, shown flagged), the system MUST block playback — disabling play and surfacing a clear, localized message until the source is resolved or the segment removed; playback already underway MUST hard-stop when it reaches the unresolved segment's timeline position. (Audition of a fully resolved edit is unaffected.)

**Zoom & scrub (US2)**

- **FR-007**: Users MUST be able to zoom in, zoom out, and zoom-to-fit-all on the timeline; at every zoom level the waveform, time ruler, segment blocks, playhead, and selection MUST remain mutually consistent.
- **FR-008**: A zoom action MUST preserve a stable anchor (the playhead or pointer position) so the user does not lose their place.
- **FR-009**: Users MUST be able to scrub — dragging along the timeline auditions the audio under the pointer, following the pointer in real time — and scrubbing MUST NOT alter the edit's segments, positions, or offsets.

**Undo / redo (US3)**

- **FR-010**: The system MUST provide undo and redo over edit operations. Undo MUST restore the exact prior EDL state (segments, source references, in/out offsets, timeline positions, and any non-destructive flags) and redo MUST re-apply the operation to return to the later state. *(Satisfies Constitution Principle IV's undo/redo clause, which binds from this sprint.)*
- **FR-011**: Undo/redo MUST cover the edit-mutating operations available so far — bring-in/add segment, move/arrange segment, remove segment, New edit, and this sprint's phase-fix toggle. History is **unlimited within the session** (every operation since the edit was created or loaded is undoable) and is not persisted across sessions.
- **FR-012**: The undo/redo history MUST be scoped to the current working edit and MUST reset when a New edit is started or a saved edit is loaded (no cross-edit undo bleed).
- **FR-013**: Undo/redo MUST operate only on EDL state and MUST NOT modify any referenced source's bytes or metadata; navigation/view actions (play, pause, seek, zoom, scrub, selection changes) MUST NOT be placed on the undo stack.

**Audition a selection (US4)**

- **FR-014**: Users MUST be able to define a timeline selection with in and out points; the selection's bounds MUST be sample-accurate (expressed in sample frames, consistent with the Sprint-15 model) and shown on the ruler.
- **FR-015**: The system MUST provide four play-around-selection modes: play approximately two seconds before the selection start, approximately two seconds after the selection end, from the selection start, and up to/ending at the selection end.
- **FR-016**: Play-around modes MUST be non-destructive (audition only) and MUST clamp to the edit's bounds when a range would run past the start or end of the edit, without error.

**Track focus & phase fix (US5)**

- **FR-017**: Users MUST be able to expand the edited/active track so it grows taller while the other track(s) shrink, and to reset all tracks to their default heights; this is a view-only operation that MUST NOT change any segment data.
- **FR-018**: The system MUST detect **stereo left/right inter-channel phase inversion** (negative L/R correlation) in a source/segment and flag it with a marker on the timeline; a source with in-phase channels (or a mono source) produces no marker, and detection MUST NOT block bring-in or playback. (Whole-file/mono absolute-polarity detection is out of scope — it is not reliably detectable without a reference.)
- **FR-019**: Users MUST be able to apply a phase (polarity) fix to flagged content — inverting one channel's polarity so the left/right channels play in phase; the fix MUST be represented non-destructively (a reversible flag on the model, never a rewrite of source bytes) and MUST be undoable (FR-010).

**Containment, scope, accessibility & documentation**

- **FR-020**: All new transport, zoom, scrub, selection, undo/redo, and track-view UI and actions MUST sit behind the existing `Editor` feature flag; with the flag off no such surface is reachable and none leaks into the shell.
- **FR-021**: A fault in transport/audition/undo/track-view MUST be contained to the Editor panel and MUST NOT block browse, import, metadata/status, or search, nor the already-shipped Sprint-15 bring-in/arrange/save/load surfaces.
- **FR-022**: All new user-facing labels, actions, and messages MUST be localized in English and Vietnamese; transport and audition controls MUST be keyboard-operable and screen-reader labeled.
- **FR-023**: Any new or changed request contracts and affected documentation MUST be updated in the same change set, consistent with the project's living-documentation and API-first practices. *(This sprint's playback/audition is expected to be client-side over the existing media stream; if any server contract changes, its OpenAPI definition is updated with the implementation.)*
- **FR-024**: The playhead, selection, zoom, scrub cursor, expanded-track layout, and phase marker MUST be rendered in the editor's established visual style shown in the approved editor mockup, using the shared design-system theme tokens (not ad-hoc colors), rendered crisply on high-DPI displays, and correct in both the dark (default) and light editor themes.

### Key Entities *(include if feature involves data)*

- **Transport / playhead position**: The current playback position on the edit's timeline, sample-accurate; drives the moving playhead and where seek/play resume. Runtime state, not persisted edit data.
- **Playback selection**: A time range on the timeline defined by sample-accurate in/out points, used for play-around auditioning and as a visual highlight. Runtime state.
- **View state (zoom & track heights)**: The current horizontal zoom/viewport and per-track expanded/normal heights. View concern; does not alter the EDL.
- **Edit operation / history**: A record of a reversible edit-mutating action (add/move/remove segment, New edit, phase-fix toggle) forming the undo/redo stack for the current working edit; captures enough prior state to restore it exactly.
- **Phase marker & polarity flag**: A non-destructive annotation on a stereo segment/source indicating detected left/right inter-channel phase inversion and whether the reversible polarity fix (one channel inverted) is applied; part of the EDL model, reversible via undo, never a rewrite of source media.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can play an edit built from the standard sample formats (PCM WAV, BWF, MPEG-1 Layer II) and hear the arrangement, with the playhead staying visually synchronized with the audio — verified for all three formats.
- **SC-002**: A user can start/pause/stop (Stop returns the playhead to the play-start point), seek by interacting with the ruler, and switch between the two playback speeds (1× and 2×), with the edit playing back at the selected rate and playback resuming correctly from the sought position.
- **SC-003**: A user can zoom in, out, and to fit-all; at every zoom level the waveform, ruler, playhead, segments and selection stay consistent and the anchored position is preserved.
- **SC-004**: Scrubbing auditions audio that follows the pointer with no perceptible lag at the sample-media tier, and leaves the edit unchanged.
- **SC-005**: Performing at least five sequential edit operations and then undoing them all restores the edit to its exact original state, and redoing them all restores the final state identically; referenced sources remain byte-for-byte and metadata identical throughout. *(Verifies Constitution Principle IV undo/redo clause.)*
- **SC-006**: All four play-around-selection modes play the correct audio range (≈2 s before start, ≈2 s after end, from start, to end), clamp at the edit's bounds, and leave the edit unchanged — verified with 100% of the modes.
- **SC-007**: Expanding the edited track shrinks the other track(s) and reset returns all tracks to default heights, with zero change to the EDL.
- **SC-008**: A stereo sample with out-of-phase left/right channels is detected and marked, and applying the non-destructive polarity fix brings the channels in phase audibly while leaving the source bytes unchanged; the fix is reversible via undo.
- **SC-009**: Playback starts and stays in real-time sync, and scrub and zoom respond, within the agreed latency budget at the sample-media tier with no perceptible UI freeze. The quantitative latency threshold is fixed by a short spike before the sprint is considered done (Constitution Principle V).
- **SC-010**: With the `Editor` flag off, no transport, audition, undo, or track-view surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15 editor suites remain green.
- **SC-011**: The playhead, selection, zoom, scrub cursor, expanded-track layout, and phase marker match the approved editor mockup's visual style, are theme-token-driven, visually crisp on high-DPI displays, and render correctly in both the dark and light editor themes — confirmed by a design/visual review.
- **SC-012**: An edit containing an unresolved segment blocks playback with a clear localized message (and hard-stops running playback at the unresolved segment), while the rest of the editor remains usable; once the source is resolved or the segment removed, playback works normally.

## Assumptions

- **Scope is transport, navigation, audition, and undo/redo — not selection of segments, multiple tracks, editing, or recording.** Add/delete track, segment selection and lasso are Sprint 17; cut/copy/paste/trim/split are Sprint 18; recording is Sprint 19+; level/time processing and effects are Sprint 21+. This sprint delivers: play/pause/stop + playhead + seek (two speeds) + zoom in/out/fit-all + scrub + play-around-selection + undo/redo + track expand/shrink/reset + phase-inversion detect & non-destructive fix.
- **"Selection" here means a timeline time range** (sample-accurate in/out points on the ruler) used for auditioning — the standard DAW meaning — distinct from the *segment* selection introduced in Sprint 17.
- **Playback reuses the proven in-browser decode/playback path** already used for preview and for Sprint-15 waveform decoding (native decode for PCM WAV/BWF, client-side WASM decode for MPEG-1 Layer II), reading source bytes over the existing media stream. No new server-side audio-rendering endpoint is assumed this sprint; playback/mixing of the arrangement happens client-side.
- **"Expand edited track + shrink others + reset" is a view/layout concern** that operates on whatever tracks exist — one this sprint, more when Sprint 17 adds multitrack — and never mutates the EDL. It reads well even with a single track (it grows to fill the lane area and reset restores the default).
- **"Two seek speeds" means two playback rates** — normal (1×) and fast (2×) — per the clarification session; the edit can be played at either rate. Seeking (jumping to a point) is done via the ruler and is not itself speed-controlled this sprint.
- **Play-around pre/post-roll defaults to ~2 seconds**, matching the roadmap; the value may be exposed as a setting later but a sensible fixed default satisfies this sprint.
- **Phase-inversion detection targets stereo left/right inter-channel polarity inversion** (negative L/R correlation) per the clarification session, and marks it; the fix inverts one channel's polarity as a reversible flag on the model. Whole-file/mono absolute-polarity detection is out of scope. A quantitative correlation threshold, if needed, is set by spike against the sample set (Constitution Principle V) before done, using a phase-inverted stereo sample fixture.
- **Undo/redo covers the EDL-mutating operations that exist through this sprint** (bring-in/add, move/arrange, remove, New edit, phase-fix toggle); it restores exact prior state (Constitution Principle IV). History is **unlimited within the session** (all operations since the edit was created/loaded) and resets when a New edit is started or a saved edit is loaded. Undo/redo persistence across sessions is out of scope this sprint.
- **The EDL stays sample-accurate** (positions, offsets, and now selection in/out expressed in sample frames), consistent with the Sprint-15 model, so seek, selection, and play-around are drift-free across mixed sample rates.
- **Non-destructive is a hard constraint** (project constitution Principle IV): transport, audition, scrub, and the phase fix never mutate stored media; all state lives in runtime view state or the non-destructive EDL.
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint, extended with a phase-inverted **stereo** sample and a long-duration file for the audition/perf checks; independent-test scenarios run against them.
