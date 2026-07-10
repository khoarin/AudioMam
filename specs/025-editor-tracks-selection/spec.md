# Feature Specification: Editor Tracks & Segment Selection

**Feature Branch**: `025-editor-tracks-selection`

**Created**: 2026-07-10

**Status**: Draft

**Input**: User description: "do sprint 17" — Sprint 17 of the master roadmap: *Tracks, Segment selection, Lasso & Track signal levels — add/delete track; move/select segments; selected color; shortcuts; lasso-select across tracks; set default input/output levels per track. Test: add track → drag → multi-select color; lasso multi; set defaults applied. Dep: Sprint 16 (transport & audition).*

## Overview

Sprint 17 turns the editor from a **single-lane** arrangement into a **true multitrack workspace** and gives the editor precise, direct manipulation of the segments on it. Building on Sprint 15's multitrack-ready EDL/segment model and Sprint 16's transport, playhead, and audition, this sprint lets an editor **add and delete tracks**, **select segments** — one, several, or a rubber-band **lasso** spanning multiple tracks — with the selected segments shown in a distinct **selected color**, **move** those segments freely within a track and across tracks, drive all of it from the **keyboard**, and **set per-track default input and output signal levels** that ride along with the non-destructive edit.

Everything remains **non-destructive**: adding/deleting tracks, moving segments, and setting track levels only change the EDL/segment model — never the referenced source media — and every edit-mutating action is captured by Sprint 16's undo/redo so it restores exact prior state. Selection and lasso are transient runtime view state and never mutate the edit. The editor stays behind the existing `Editor` feature flag; a fault in track/selection handling is contained to the Editor panel and never blocks browse, import, metadata, search, or the already-shipped Sprint-15/16 bring-in, arrange, transport, and save/load surfaces.

Sprint 17 deliberately delivers **track management, segment selection (single / multi / lasso), moving segments across tracks, keyboard operation, and per-track level defaults** — not cut/copy/paste, trim-silence, split/lock, or rename/recolor of segments (Sprint 18), not recording into tracks (Sprint 19+), and not fades/gain/normalize/time-stretch/pan or crossfade/merge processing (Sprint 21+).

## Clarifications

### Session 2026-07-10

- Q: What unit/scale should per-track input/output level defaults use? → A: **Decibels (dB)**, 0 dB = unity gain, clamped to a defined range (default −60…+6 dB; the minimum bound is effectively silent).
- Q: When a drag/nudge would overlap an existing segment, how is it resolved? → A: **Snap to nearest legal position** — the moved segment butts up against the adjacent segment's edge (no overlap, minimal displacement), honoring the Sprint-15 no-overlap rule.
- Q: Is track reordering (rearranging lane order) in scope this sprint? → A: **No** — add appends a track and delete removes; tracks keep insertion order. Reordering is deferred to a later sprint.
- Q: How does a multi-segment selection move relative to itself? → A: **Rigid group** — all selected segments shift by the same time (and track) delta, preserving their relative arrangement; the group snaps as a whole so no member overlaps.
- Q: What is the keyboard nudge increment for moving a selection? → A: **Fixed increments** — fine nudge ≈10 ms per press; coarse nudge (modifier held) ≈1 s. Positions stay sample-accurate underneath.
- Q: How many populated tracks must stay responsive (perf-gate load target)? → A: **≥8 populated tracks** at the sample-media tier; this is the load parameter for the performance spike (Principle V).
- Q: Which track do keyboard add/delete and non-drag bring-in target? → A: The **active (focused) track** — runtime view state set by clicking a lane, its header, or a segment on it; a newly added track becomes active; deleting the active track moves focus to the nearest remaining lane (at least one track is always active).
- Q: How does a brought-in file choose its target track? → A: **Dragging** a file onto a lane targets that lane; the catalog **"Open in editor"** (non-drag) bring-in targets the **active track**. New segments still snap to the earliest legal position on the target lane.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add and delete tracks (Priority: P1)

An editor adds a new empty track to the edit and places segments on it, building a multitrack arrangement, and deletes a track they no longer need (removing its segments with it), so they can lay out audio on separate lanes instead of one.

**Why this priority**: Multitrack is the reason this sprint exists — until now the edit was a single track (Sprint 15/16). Adding and deleting tracks is the foundational capability every other story in this sprint builds on (you cannot move segments *across* tracks, lasso *across* tracks, or set *per-track* levels without more than one track). It is demoable on its own: add a track → drag a file onto it (Sprint-15 bring-in) → two lanes arranged.

**Independent Test**: With the `Editor` flag on, open an edit with one track (Sprint 15), add a second (and third) track and confirm each appears as its own lane on the timeline sharing the same time ruler and playhead; bring a file onto a specific track and confirm the segment lands on that track; delete a track and confirm it and its segments are removed while the other tracks are unchanged; undo the delete (Sprint 16) and confirm the track and its segments return exactly.

**Acceptance Scenarios**:

1. **Given** an edit with at least one track and the Editor flag on, **When** the user adds a track, **Then** a new empty track appears as an additional lane aligned to the shared time ruler and playhead, and the EDL now holds that track.
2. **Given** a multitrack edit, **When** the user drags a file onto a specific lane (or uses "Open in editor", which targets the active track), **Then** the segment is placed on that track at the earliest legal position (honoring the same no-overlap rule as Sprint 15) and the other tracks are unaffected.
3. **Given** a track that holds segments, **When** the user deletes it, **Then** the track and all of its segments are removed from the edit and the remaining tracks keep their segments and order unchanged.
4. **Given** a track add or delete, **When** the user invokes undo (Sprint 16), **Then** the exact prior set of tracks and segments is restored; redo re-applies it.
5. **Given** playback (Sprint 16), **When** an edit has multiple tracks, **Then** the tracks are mixed together on playback so overlapping-in-time segments on different tracks sound simultaneously and the playhead stays synchronized across all lanes.

---

### User Story 2 - Select and move segments (Priority: P2)

An editor clicks a segment to select it (seeing it highlighted in a distinct selected color), adds or removes more segments from the selection, and drags the selection to a new position — within its track or onto another track — so they can rearrange the edit directly by hand.

**Why this priority**: Selecting and moving is the core direct-manipulation loop of multitrack editing and the prerequisite for every editing operation in Sprint 18. It depends on there being tracks to move between (US1) but delivers clear standalone value: visibly pick segments and rearrange them.

**Independent Test**: With a multitrack edit, click a segment and confirm it is shown in the selected color while others are not; add a second segment to the selection (modifier-click) and confirm both are selected; click empty timeline and confirm the selection clears; drag a selected segment to a later position on the same track and confirm it moves sample-accurately without overlapping others; drag it onto a different track and confirm it relocates there; confirm each move is undoable and leaves source media unchanged.

**Acceptance Scenarios**:

1. **Given** a multitrack edit, **When** the user clicks a segment, **Then** that segment becomes the selection and is rendered in the distinct selected color; other segments are not selected.
2. **Given** a selection, **When** the user modifier-clicks additional segments, **Then** those segments are added to (or toggled out of) the selection; **When** the user clicks empty timeline (or presses the clear shortcut), **Then** the selection is cleared.
3. **Given** one or more selected segments, **When** the user drags them, **Then** their timeline start positions update sample-accurately; a multi-segment selection moves as a rigid group preserving relative spacing/track offsets, and the no-overlap rule is honored (a move that would overlap snaps to the nearest legal position; a group snaps as a whole so no member overlaps).
4. **Given** a selected segment, **When** the user drags it onto a different track, **Then** the segment is moved to that track at the dropped position (honoring the target track's no-overlap rule) and removed from its previous track.
5. **Given** any select or move, **When** it completes, **Then** the referenced source media is unchanged and the move is captured by undo/redo (Sprint 16); selection/highlight changes alone are view state and are NOT placed on the undo stack.

---

### User Story 3 - Lasso-select across tracks (Priority: P3)

An editor drags a rubber-band rectangle across the timeline that spans several tracks, selecting every segment the rectangle intersects, so they can grab a group of segments across lanes in one gesture instead of clicking each.

**Why this priority**: Lasso is the fast multi-select tool named in the roadmap and the natural extension of US2's selection once multiple tracks exist (US1). It builds on both but is independently valuable: one drag to select a region of the arrangement across tracks.

**Independent Test**: With a multitrack edit containing segments on two or more tracks, drag a lasso rectangle over part of the timeline spanning those tracks and confirm exactly the segments intersecting the rectangle become selected (shown in the selected color) and no others; confirm a lasso over empty timeline selects nothing and clears any prior selection; confirm the lasso is a transient overlay that leaves the edit unchanged.

**Acceptance Scenarios**:

1. **Given** a multitrack edit, **When** the user drags a lasso rectangle over the timeline, **Then** a rubber-band selection overlay follows the pointer and, on release, exactly the segments intersecting the rectangle (across all spanned tracks) are selected.
2. **Given** a lasso in progress, **When** the rectangle spans two or more tracks, **Then** segments on every spanned track that the rectangle touches are included in the resulting selection.
3. **Given** a completed lasso, **When** the user then modifier-clicks or lassoes again, **Then** the selection composes/replaces per the same rules as US2, and clicking empty timeline clears it.
4. **Given** any lasso, **When** it completes, **Then** the edit's tracks, segments, positions and offsets are unchanged (lasso is selection-only, view state, not on the undo stack).

---

### User Story 4 - Operate selection and tracks from the keyboard (Priority: P4)

An editor uses keyboard shortcuts to add/delete a track, select all / clear selection, and nudge or move selected segments, so they can work quickly and the surface is fully operable without a mouse.

**Why this priority**: Keyboard shortcuts make the sprint's operations fast for power users and satisfy the constitution's accessibility requirement (keyboard-operable, screen-reader labeled). They layer on top of the operations defined in US1–US3, so they come after them while still being in-scope and independently verifiable.

**Independent Test**: With a multitrack edit, verify each documented shortcut performs its action — e.g., add track, delete the focused/selected track, select all segments, clear selection, and move/nudge the current selection — using only the keyboard; confirm actions are announced/labeled for screen readers and that shortcuts do not fire when the flag is off or focus is outside the editor.

**Acceptance Scenarios**:

1. **Given** the editor focused and the Editor flag on, **When** the user presses the documented shortcut for a track or selection action (add track, delete the active track, select all, clear selection, move/nudge selection), **Then** the corresponding action from US1–US3 occurs identically to its pointer-driven equivalent.
2. **Given** a selection, **When** the user nudges it with the keyboard, **Then** the selected segments move by the fixed increment (fine ≈10 ms per press; coarse ≈1 s with the modifier held), positions stay sample-accurate, the no-overlap rule is honored, and the move is undoable.
3. **Given** any of these controls, **When** navigated by keyboard and read by a screen reader, **Then** each has an accessible name and its shortcut is discoverable; **When** the Editor flag is off or focus is outside the editor, **Then** the shortcuts do not activate.

---

### User Story 5 - Set per-track default input and output levels (Priority: P5)

An editor sets a default output (playback) level and a default input (record) level on each track, so the arrangement plays back at balanced levels per lane and future recording into a track starts at the intended level — with the settings saved as part of the non-destructive edit.

**Why this priority**: Per-track level defaults round out multitrack setup and prepare the tracks for recording (Sprint 19) and mixing. They depend on tracks existing (US1) and on playback (Sprint 16) to be audible, so they are prioritized last while remaining in-scope this sprint.

**Independent Test**: With a multitrack edit, set a track's default output level and confirm that track plays back (Sprint 16) at the adjusted level relative to the others; set a track's default input level and confirm the value is stored on the track as its default; save and reopen the edit (Sprint 15) and confirm both level defaults are preserved; confirm changing a level is non-destructive and undoable and leaves source media unchanged.

**Acceptance Scenarios**:

1. **Given** a multitrack edit, **When** the user sets a track's default output level, **Then** that track's contribution to playback (Sprint 16) reflects the level relative to the other tracks, without altering any source media.
2. **Given** a track, **When** the user sets its default input level, **Then** the value is stored on the track as its default (to be applied when recording arrives in Sprint 19) and is shown as the track's current default.
3. **Given** track level defaults have been set, **When** the user saves the edit and later reopens it (Sprint 15), **Then** the per-track input and output level defaults are preserved as part of the non-destructive edit.
4. **Given** a level change, **When** the user invokes undo (Sprint 16), **Then** the prior level is restored exactly; the change never modifies referenced source bytes or metadata.

---

### Edge Cases

- **Last remaining track**: deleting the final track (or an empty edit) is handled predictably — the editor never ends up with an invalid zero-track state that blocks bring-in; adding/removing behaves sensibly at the boundary.
- **Delete a track with segments**: deleting a populated track removes its segments as one undoable operation; undo restores both the track and its segments.
- **Move that would overlap**: dragging (or nudging) a segment to a position/track where it would overlap an existing segment snaps to the nearest legal position (butting against the adjacent segment's edge) per the Sprint-15 no-overlap rule, without error or data loss.
- **Move across tracks with mixed sample rates / stereo/mono**: relocating a segment to another track preserves its source reference, in/out offsets, and sample-accurate position; playback stays drift-free.
- **Empty lasso / lasso on empty area**: a lasso over empty timeline selects nothing and clears any prior selection; a zero-size lasso (click-drag with no movement) behaves like a plain click.
- **Selection after a mutating op**: after moving, adding, or deleting, the selection state stays coherent (e.g., a deleted segment leaves the selection; a moved segment stays selected) and never references a segment that no longer exists.
- **Undo/redo across track ops**: add-track, delete-track, move (within/across track), and level changes are all reversible to exact prior state; selection/lasso/level *display* changes are not on the undo stack.
- **Level at extremes**: setting a track's output level to its minimum (effectively silent) or maximum is honored on playback and clamped to the valid range without error; input-level defaults are stored even though recording is a later sprint.
- **Many tracks / dense arrangement**: a multitrack edit with at least 8 populated tracks stays responsive on scroll, zoom, selection, and playback within the performance budget at the sample-media tier (summarized rendering acceptable).
- **Flag off**: with the `Editor` flag off, no track-management, selection, lasso, shortcut, or level control is reachable, and no such surface leaks into the shell.

## Requirements *(mandatory)*

### Functional Requirements

**Track management (US1)**

- **FR-001**: Users MUST be able to add a track to the current edit; the new track appears as an additional lane aligned to the shared time ruler and playhead and becomes part of the persisted EDL/segment model.
- **FR-002**: Users MUST be able to place/arrange a segment onto a specific track — the **drop-target lane** when a file is dragged onto it, or the **active track** (FR-025) for a non-drag catalog "Open in editor" bring-in — snapping to the earliest legal position on that lane (existing same-track no-overlap rule) without affecting other tracks.
- **FR-003**: Users MUST be able to delete a track — via its per-lane delete control, or the keyboard shortcut targeting the **active track** (FR-025); the track and all segments on it are removed as a single operation, and the remaining tracks retain their segments and order.
- **FR-004**: With multiple tracks, playback (Sprint 16) MUST mix the tracks together so segments overlapping in time on different tracks sound simultaneously, with the playhead synchronized across all lanes.
- **FR-025**: The editor MUST maintain an **active (focused) track** — runtime view state (never persisted, never on the undo stack) designating the target lane for keyboard add/delete (FR-013) and for non-drag "Open in editor" bring-in (FR-002). Clicking a lane, its header, or a segment on it sets the active track; a newly added track becomes active; deleting the active track moves focus to the nearest remaining lane. At least one track is always active (never-zero invariant).

**Segment selection & move (US2)**

- **FR-005**: Users MUST be able to select a single segment by clicking it; the selected segment MUST be rendered in a distinct selected color drawn from the shared design-system theme (not an ad-hoc color).
- **FR-006**: Users MUST be able to build a multi-segment selection (e.g., modifier-click to add/toggle) and to clear the selection (clicking empty timeline or the clear shortcut).
- **FR-007**: Users MUST be able to move one or more selected segments by dragging; timeline positions update sample-accurately. A multi-segment selection moves as a **rigid group** — every selected segment shifts by the same time (and track) delta, preserving its relative arrangement. The no-overlap rule is honored — a move that would overlap an existing segment snaps to the nearest legal position (butting against the adjacent segment's edge, minimal displacement), and a group snaps as a whole so no member overlaps.
- **FR-008**: Users MUST be able to move a selected segment onto a different track; the segment relocates to the target track at the dropped position — snapping to the nearest legal position if it would overlap on the target track — preserving its source reference and in/out offsets.
- **FR-009**: Moving segments (within or across tracks) MUST be captured by undo/redo (Sprint 16) and MUST restore exact prior state; selection/highlight changes alone MUST NOT be placed on the undo stack.
- **FR-010**: Selecting, multi-selecting, and moving MUST be non-destructive — they only change EDL/segment state (or transient selection state) and MUST NOT alter, re-encode, or delete any source's bytes or metadata.

**Lasso selection (US3)**

- **FR-011**: Users MUST be able to lasso-select — dragging a rubber-band rectangle over the timeline shows a selection overlay and, on release, selects exactly the segments the rectangle intersects, across every track the rectangle spans.
- **FR-012**: Lasso selection MUST be transient view state only (no change to tracks, segments, positions, or offsets) and MUST compose/clear consistently with the US2 selection rules.

**Keyboard operation (US4)**

- **FR-013**: The system MUST provide documented keyboard shortcuts for the sprint's core actions — add track, delete track (the **active track**, FR-025), select all, clear selection, and move/nudge the current selection — each performing the identical action to its pointer equivalent. Nudge uses fixed increments (fine ≈10 ms per press; coarse ≈1 s with the modifier held), positions stay sample-accurate, the no-overlap rule is honored (a nudge that would overlap snaps to the nearest legal position), and moves are undoable.
- **FR-014**: All track/selection controls and their shortcuts MUST be keyboard-operable and screen-reader labeled (accessible name and discoverable shortcut); shortcuts MUST NOT activate when the `Editor` flag is off or focus is outside the editor.

**Per-track level defaults (US5)**

- **FR-015**: Users MUST be able to set a per-track default output (playback) level in **decibels** (0 dB = unity gain), clamped to the defined range (default −60…+6 dB, minimum = effectively silent); the level MUST affect that track's contribution to playback (Sprint 16) relative to the other tracks, without altering source media.
- **FR-016**: Users MUST be able to set a per-track default input (record) level in **decibels** (same 0 dB = unity scale and clamped range as FR-015), stored on the track as its default for use when recording arrives (Sprint 19) and shown as the track's current default.
- **FR-017**: Per-track input and output level defaults MUST be part of the non-destructive edit and MUST be preserved when the edit is saved and reopened (Sprint 15); changing a level MUST be undoable (Sprint 16) and never modify source bytes or metadata.

**Non-destructive, containment, scope, accessibility & documentation**

- **FR-018**: All new edit-mutating operations this sprint — add track, delete track, move segment (within/across track), and set track level — MUST be non-destructive (EDL-only) and MUST be undoable/redoable to exact prior state per Sprint 16's undo/redo (Constitution Principle IV, which binds from Sprint 16 onward).
- **FR-019**: All new track, selection, lasso, shortcut, and level UI and actions MUST sit behind the existing `Editor` feature flag; with the flag off no such surface is reachable and none leaks into the shell.
- **FR-020**: A fault in track/selection/lasso/level handling MUST be contained to the Editor panel and MUST NOT block browse, import, metadata/status, or search, nor the already-shipped Sprint-15/16 bring-in, arrange, transport/audition, and save/load surfaces.
- **FR-021**: All new user-facing labels, actions, and messages MUST be localized in English and Vietnamese.
- **FR-022**: Any new or changed request contracts and affected documentation MUST be updated in the same change set, consistent with the project's living-documentation and API-first practices. *(Track structure and level defaults are expected to persist within the existing per-user EDL envelope pattern; if any server contract or persisted schema changes, its OpenAPI definition / migration is updated with the implementation.)*
- **FR-023**: The tracks/lanes, selected-segment color, lasso overlay, drag/move affordance, and per-track level controls MUST be rendered in the editor's established visual style shown in the approved editor mockup, using shared design-system theme tokens (not ad-hoc colors), rendered crisply on high-DPI displays, and correct in both the dark (default) and light editor themes.
- **FR-024**: A multitrack edit with at least **8 populated tracks** MUST remain responsive on selection, lasso, move, scroll, zoom, and playback within the agreed performance budget at the sample-media tier; the quantitative latency threshold, if not already fixed, is set by a short spike (using ≥8 tracks as the load target) before the sprint is considered done (Constitution Principle V).

### Key Entities *(include if feature involves data)*

- **Track (extended)**: A lane in the EDL on which segments are placed. Sprint 15 established a single track; this sprint makes tracks a first-class collection (add appends, delete removes; **insertion order is preserved — reordering is out of scope this sprint**) and adds per-track **default input level** and **default output level**. Part of the persisted non-destructive EDL model; adding/deleting a track is an undoable edit operation.
- **Active track (focused lane)**: Runtime view state naming the lane targeted by keyboard add/delete and non-drag "Open in editor" bring-in (FR-025). Set by clicking a lane, its header, or a segment on it; not persisted, not on the undo stack; always references an existing lane.
- **Segment selection**: The set of segments currently selected (single, multi, or lasso-derived), rendered in the distinct selected color. Transient runtime view state — not persisted and not on the undo stack.
- **Lasso region**: The transient rubber-band rectangle drawn during a lasso gesture, used to compute which segments are selected. Runtime overlay only; leaves the edit unchanged.
- **Track level defaults**: Per-track default input (record) and output (playback) levels expressed in **decibels** (0 dB = unity gain), clamped to the defined range (default −60…+6 dB, minimum = silent). Part of the non-destructive EDL; output affects playback now, input is a stored default consumed by recording (Sprint 19); both persist on save/reopen and are undoable.
- **Edit operation / history (extended)**: This sprint adds add-track, delete-track (with its segments), move-segment (within/across track), and set-track-level as reversible edit-mutating operations on Sprint 16's undo/redo stack; selection/lasso/highlight changes are excluded from the stack.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can add a second (and third) track, place segments on specific tracks to build a multitrack arrangement, and delete a track (removing its segments); every add/delete is undoable and redoable to the exact prior state — verified end-to-end.
- **SC-002**: A user can select a single segment (shown in the distinct selected color while others are not) and build a multi-segment selection, with selection state accurate and visually clear.
- **SC-003**: A user can move selected segments within a track and across tracks; positions update sample-accurately, the no-overlap rule is honored, source references/offsets are preserved, and each move is undoable — with source media byte-for-byte unchanged.
- **SC-004**: A lasso dragged across two or more tracks selects exactly the segments the rectangle intersects and no others; an empty lasso selects nothing and clears prior selection; the edit is unchanged by lassoing.
- **SC-005**: Every documented keyboard shortcut (add track, delete track, select all, clear selection, move/nudge selection) performs its action identically to the pointer equivalent, the surface is fully keyboard-operable and screen-reader labeled, and shortcuts do not fire with the flag off or focus outside the editor.
- **SC-006**: Setting a track's default output level audibly changes that track's level on playback relative to others; setting a default input level stores it on the track; both defaults survive save-and-reopen and are undoable — verified against the standard sample media.
- **SC-007**: With multiple tracks, playback mixes the tracks so time-overlapping segments on different tracks sound simultaneously and the playhead stays synchronized across all lanes.
- **SC-008**: With the `Editor` flag off, no track-management, selection, lasso, shortcut, or level surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15/16 editor suites remain green.
- **SC-009**: The tracks/lanes, selected-segment color, lasso overlay, and per-track level controls match the approved editor mockup's visual style, are theme-token-driven, visually crisp on high-DPI displays, and render correctly in both the dark and light editor themes — confirmed by a design/visual review.
- **SC-010**: A multitrack edit with at least 8 populated tracks stays responsive on selection, lasso, move, scroll, zoom, and playback within the agreed latency budget at the sample-media tier with no perceptible UI freeze; the quantitative threshold is fixed by a short spike (≥8-track load target) before the sprint is considered done (Constitution Principle V).

## Assumptions

- **Scope is multitrack management, segment selection (single / multi / lasso), moving segments within and across tracks, keyboard operation, and per-track level defaults — not segment editing, recording, or processing.** Cut/copy/paste, move-to-drop, trim-silence, split/lock, and rename/recolor are Sprint 18; recording into tracks is Sprint 19+; fades/gain/normalize/time-stretch/pan and crossfade/merge are Sprint 21+. **Track reordering (rearranging lane order) is out of scope this sprint** — add appends and delete removes, preserving insertion order.
- **This sprint builds on Sprint 16 (transport & audition), which builds on Sprint 15 (editor framework & EDL model).** Sprint 15's model was explicitly designed so multiple tracks could be added in Sprint 17 without reshaping the EDL; this sprint realizes that. Playback mixing of multiple tracks and per-track output level reuse Sprint 16's client-side decode/playback path.
- **"Selection" here means the *segment* selection** (which placed segments are chosen for moving), distinct from Sprint 16's timeline *time-range* selection used for play-around auditioning; both can coexist in the editor.
- **Selection interaction defaults**: click selects a single segment (and sets the active track); modifier-click (Ctrl/Cmd) adds/toggles; clicking empty timeline clears; lasso is a rubber-band drag selecting intersected segments across spanned tracks. These are sensible DAW defaults; exact modifier keys are settled during planning/implementation and reflected in the shortcut documentation. The keyboard nudge increment is fixed: fine ≈10 ms per press, coarse ≈1 s with the modifier held (positions remain sample-accurate).
- **Active-track targeting**: keyboard add/delete and non-drag "Open in editor" bring-in target the **active (focused) track** (FR-025) — set by clicking a lane, its header, or a segment on it; a new track becomes active, and deleting the active track focuses the nearest remaining lane. Dragging a file onto a specific lane targets that lane directly.
- **Moving honors the Sprint-15 no-overlap rule**: segments on the same track MUST NOT overlap; a move (drag or nudge, within or across tracks) that would overlap snaps to the nearest legal position — the moved segment butts up against the adjacent segment's edge with minimal displacement. Gaps between segments remain allowed.
- **Deleting a track removes its segments** as a single undoable operation; the editor never enters an invalid zero-track state (bring-in remains possible on an empty edit).
- **Per-track levels are non-destructive EDL data.** Output level applies to playback now; input level is a stored per-track default consumed when recording lands in Sprint 19. Levels are expressed in **decibels** (0 dB = unity gain) and clamped to the defined range (default −60…+6 dB); a track at the minimum bound is effectively silent on playback. The default level for a new track is 0 dB (unity).
- **Track structure and level defaults persist within the existing per-user, private, name-unique EDL envelope pattern** delivered in Sprint 15 (mirroring Workspaces / Search-profiles persistence). This sprint is expected to be front-end-centric; if the persisted EDL envelope or any server contract must change to carry multiple tracks or level defaults, the OpenAPI contract and/or migration is updated in the same change set (Principle VI/VII).
- **Undo/redo covers the new EDL-mutating operations** (add track, delete track, move within/across track, set track level) and restores exact prior state (Constitution Principle IV, binding from Sprint 16); selection, lasso, and highlight changes are transient view state and are not placed on the undo stack.
- **The EDL stays sample-accurate** (positions and offsets in sample frames, consistent with Sprint 15/16), so moves, nudges, and cross-track relocation are drift-free across mixed sample rates.
- **Non-destructive is a hard constraint** (Constitution Principle IV): track add/delete, segment moves, and level changes never mutate stored media; all state lives in the non-destructive EDL or in transient runtime view state.
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint, arranged across multiple tracks for the multitrack, selection, lasso, and level checks; independent-test scenarios run against them.
