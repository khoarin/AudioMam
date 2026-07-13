# Feature Specification: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Feature Branch**: `026-editor-segment-editing`

**Created**: 2026-07-10

**Status**: Draft

**Input**: User description: "do sprint 18" — Sprint 18 of the master roadmap: *Segment editing: Cut / Copy / Paste & advanced ops — cut/paste/copy; move to drop position; trim silence; split/lock; rename/recolor. Test: cut → paste → content/length correct; trim; split into two; lock blocks edit. Dep: Sprint 17 (tracks, segment selection, lasso & track levels).*

## Overview

Sprint 18 turns the multitrack workspace built in Sprint 17 into a workspace where segments can be **edited in place**. Sprint 15 gave the editor a non-destructive EDL/segment model; Sprint 16 added transport, playhead, and undo/redo; Sprint 17 added multiple tracks, segment selection (single / multi / lasso), moving segments across tracks, and per-track levels. This sprint adds the everyday **segment-editing operations** that ride on top of that selection-and-move foundation: **cut, copy, and paste** selected segments (pasting at the drop position); **delete** selected segments outright (without touching the clipboard); **split** a segment into two at the playhead; **trim silence** from a segment's head and tail; **lock** a segment so it can't be accidentally changed; and **rename** and **recolor** segments so an editor can label and visually organize a busy arrangement.

Everything remains **non-destructive**: cut/copy/paste, split, trim-silence, lock, rename, and recolor only change the EDL/segment model — never the referenced source media (trim-silence adjusts a segment's in/out offsets, it does not rewrite bytes; split divides one segment's offsets into two segments over the same source). Every edit-mutating action is captured by Sprint 16's undo/redo so it restores exact prior state. The clipboard is transient runtime state — like Sprint 17's selection — and is never persisted and never on the undo stack (only the cut and paste *mutations* are undoable). The editor stays behind the existing `Editor` feature flag; a fault in any editing operation is contained to the Editor panel and never blocks browse, import, metadata, search, or the already-shipped Sprint-15/16/17 bring-in, arrange, transport, multitrack, and save/load surfaces.

Sprint 18 deliberately delivers **cut/copy/paste/delete, split, trim-silence, lock, and rename/recolor of segments** — not recording into tracks (Sprint 19+), not punch-in/out or sentence re-record (Sprint 20), not fades/gain/normalize/time-stretch/pan (Sprint 21+), and not crossfade/merge/save-file/virtual-EDL export (Sprint 22+). Track add/delete, selection/lasso, moving segments, and per-track levels were delivered in Sprint 17 and are reused here, not re-specified.

## Clarifications

### Session 2026-07-10

- Q: Where should a paste land (the roadmap's "move to drop position")? → A: **Playhead on the active track** — the clipboard's earliest segment anchors at the playhead, snapping to the nearest legal position; a multi-segment clipboard pastes as a rigid group preserving its relative arrangement.
- Q: How does trim-silence decide what counts as silence? → A: **Fixed −60 dBFS threshold** — audio below −60 dBFS is treated as silence; leading/trailing only (matches the −60 dB floor already used for track levels). No per-trim UI control this sprint.
- Q: How is a segment's custom color chosen (recolor)? → A: **A fixed design-system segment-color palette** (theme tokens) — a small fixed set, not a free-form color picker (satisfies front-end constitution §XV, guarantees dark/light correctness).
- Q: What happens when deleting a track (Sprint 17) that contains locked segments? → A: **Require explicit confirmation** before removing them (still a single undoable operation).
- Q: What is the scope/lifetime of the editor clipboard (cut/copy buffer)? → A: **Session-only** — lives only for the current editor session, never persisted, never shared across separate edits (mirrors Sprint 17's runtime-only selection/lasso).
- Q: When the clipboard spans multiple tracks, where do those segments land on paste? → A: **Preserve original tracks** — pasted segments return to the same lane indices they were copied from, shifted in time so the earliest starts at the playhead; the active track supplies the time anchor, not the target lane.
- Q: Which segment(s) does a split act on? → A: **The segment under the playhead on the active track only** (Sprint 17 FR-025); a no-op if no segment is under the playhead on the active track.
- Q: Which segment(s) does trim-silence act on? → A: **The current selection** — every selected segment is trimmed (one or many, locked members skipped), consistent with the selection-based cut/copy/delete model; split remains the playhead-based exception.
- Q: Do lock/unlock and recolor apply to the whole current selection or a single segment? → A: **The whole current selection** (batch, one undoable op each), matching cut/copy/delete/move; **rename remains single-segment** (one name per segment).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cut, copy, paste & delete segments (Priority: P1)

An editor selects one or more segments, **copies** them, **cuts** them (removing them from the arrangement to the clipboard), **deletes** them (removing them without touching the clipboard), and **pastes** the clipboard at a chosen position — on the same track or another track — so they can duplicate, remove, and relocate audio without re-importing or hand-rebuilding the arrangement.

**Why this priority**: Cut/copy/paste/delete is the headline capability of this sprint and the reason it exists — it is the single most-used editing loop in any audio editor and the direct extension of Sprint 17's select-and-move. It is demoable on its own: copy a segment → paste it later on the timeline → two identical segments referencing the same source; or select a segment → delete it → it is gone (and undo brings it back).

**Independent Test**: With the `Editor` flag on and a multitrack edit (Sprint 17), select a segment, copy it, position the playhead later on a target track, and paste — confirm a new segment with identical content and length appears at the drop position referencing the same source; cut a segment and confirm it is removed from the arrangement and, after positioning the playhead, pastes back with identical content/length; delete a segment and confirm it is removed **without** changing the clipboard (a prior copy still pastes); confirm cut, delete, and paste are each undoable to exact prior state and that copy alone changes nothing; confirm source media is byte-for-byte unchanged.

**Acceptance Scenarios**:

1. **Given** a multitrack edit and a selection of one or more segments, **When** the user copies the selection, **Then** the selected segments are captured to the editor clipboard and the edit itself is unchanged (copy places nothing on the undo stack).
2. **Given** a selection, **When** the user cuts it, **Then** the selected segments are removed from the arrangement and captured to the clipboard as a single undoable operation; undo restores them exactly.
3. **Given** a selection, **When** the user deletes it, **Then** the selected segments are removed from the arrangement as a single undoable operation **without** modifying the clipboard (a previously copied/cut clipboard still pastes unchanged); undo restores the deleted segments exactly.
4. **Given** a non-empty clipboard, **When** the user pastes, **Then** the clipboard's segments are placed with their earliest segment anchored at the playhead in time and each segment on its original track index, as new segments referencing the same source(s) with identical in/out offsets and length, snapping to the nearest legal position under the same no-overlap rule as Sprint 17; a multi-segment clipboard is pasted as a rigid group preserving its relative time-and-track arrangement.
5. **Given** a paste, **When** it completes, **Then** the pasted segments have distinct identities from any originals (pasting twice yields two independent copies) while referencing the same unchanged source media, and the paste is undoable/redoable to exact prior state.
6. **Given** any cut/copy/delete/paste, **When** it completes, **Then** the referenced source media is byte-for-byte unchanged, and the clipboard is transient runtime state that is never persisted and never placed on the undo stack.

---

### User Story 2 - Split a segment (Priority: P2)

An editor positions the playhead inside a segment and **splits** it into two independent adjacent segments at that point, so they can treat the two halves separately — move, delete, cut, trim, or recolor one without the other.

**Why this priority**: Splitting is the second-most-fundamental editing operation and the prerequisite for most fine-grained arrangement work (isolating a phrase, dropping a section, re-ordering within a take). It builds directly on the playhead (Sprint 16) and segment model (Sprint 15) and is independently valuable and demoable: one segment becomes two at the cut point with no audible change.

**Independent Test**: With a segment on the timeline, position the playhead strictly inside it and split — confirm the one segment becomes two adjacent segments that together cover exactly the original time span and source range with no gap and no overlap, that playback across the split point is seamless (no audible change), that each half is now independently selectable/movable, and that the split is undoable to the single original segment; confirm source media is unchanged.

**Acceptance Scenarios**:

1. **Given** a segment and the playhead positioned strictly inside it, **When** the user splits, **Then** the segment is replaced by two adjacent segments meeting at the split point — the left keeps the original start and the right ends at the original end — with no gap and no overlap, both referencing the same source with in/out offsets divided at the split, sample-accurately.
2. **Given** a split has occurred, **When** the user plays across the boundary, **Then** the audio is identical to before the split (splitting is non-destructive and introduces no gap, overlap, or artifact).
3. **Given** two halves produced by a split, **When** the user selects/moves/cuts/recolors one, **Then** it behaves as a fully independent segment and the other is unaffected.
4. **Given** a split, **When** the user invokes undo (Sprint 16), **Then** the single original segment is restored exactly; redo re-applies the split.
5. **Given** the playhead at a segment's exact edge or outside any segment, **When** the user attempts a split, **Then** no zero-length segment is created (the operation is a no-op or is disabled at those positions).

---

### User Story 3 - Trim silence from a segment (Priority: P3)

An editor **trims the silence** from the head and tail of a segment, tightening it to its audible content, so recorded or imported takes with leading/trailing dead air line up cleanly — without editing the underlying media.

**Why this priority**: Trimming leading/trailing silence is a high-frequency cleanup step, especially ahead of recording (Sprint 19). It reuses the segment's in/out-offset model (Sprint 15) and is independently valuable and demoable: a segment padded with silence becomes a tight segment covering only its audible content. It is prioritized below cut/paste and split because those are the structural primitives it complements.

**Independent Test**: With a segment whose source has silence at the start and/or end (standard sample media), invoke trim-silence — confirm the segment's start and end move inward to the first and last audible audio (its in/out offsets adjust) so leading/trailing silence is excluded, that the source media is untouched, that trimming is undoable to the untrimmed segment, and that a fully-silent or already-tight segment is handled predictably without error; with several such segments selected, confirm one invocation trims them all as a single undoable operation.

**Acceptance Scenarios**:

1. **Given** a segment with silence at its head and/or tail, **When** the user invokes trim-silence, **Then** the segment's in/out source offsets adjust so its bounds start at the first audible sample and end at the last audible sample (audio below the fixed −60 dBFS threshold is treated as silence), excluding the leading/trailing silence, sample-accurately and non-destructively.
2. **Given** a trim-silence operation, **When** it completes, **Then** the referenced source bytes and metadata are unchanged — only the segment's offsets change — and the operation is undoable/redoable to the exact untrimmed segment.
3. **Given** a segment with no leading/trailing silence, **When** the user invokes trim-silence, **Then** the segment is left unchanged (a no-op that adds nothing meaningful to the undo stack) without error.
4. **Given** a fully-silent segment, **When** the user invokes trim-silence, **Then** the editor handles it predictably (no zero/negative-length segment, no crash) and communicates the outcome.
5. **Given** a multi-segment selection, **When** the user invokes trim-silence, **Then** every selected segment is trimmed as a single undoable operation and any locked members are left untouched.

---

### User Story 4 - Lock a segment against editing (Priority: P4)

An editor **locks** a segment so it cannot be accidentally moved, cut, split, trimmed, deleted, renamed, or recolored, and **unlocks** it when they want to edit it again, so finished or reference material stays put while the rest of the arrangement is worked on.

**Why this priority**: Locking protects work as an arrangement grows busy and is a natural safety layer over every operation in this sprint and Sprint 17's move. It layers on top of the other operations (it constrains them), so it is prioritized after them while remaining in-scope and independently verifiable.

**Independent Test**: With a segment on the timeline, lock it — confirm it is visually indicated as locked and that attempts to move (Sprint 17), cut, split, trim, delete, rename, or recolor it have no effect (are blocked or ignored with clear feedback); unlock it and confirm those operations work again; confirm lock and unlock are each undoable and persist with the saved edit.

**Acceptance Scenarios**:

1. **Given** a segment or a multi-segment selection, **When** the user locks it, **Then** each targeted segment is shown as locked (a clear visual indication using theme tokens) and its locked state is part of the non-destructive edit; a multi-segment lock/unlock is a single undoable operation.
2. **Given** a locked segment, **When** the user attempts to move, cut, split, trim-silence, delete, rename, or recolor it, **Then** the operation does not change the segment and the user is given clear feedback that it is locked; a group operation over a mixed selection leaves locked members untouched.
3. **Given** a locked segment, **When** the user unlocks it, **Then** all editing operations apply to it again as normal.
4. **Given** a lock or unlock, **When** the user invokes undo (Sprint 16), **Then** the prior locked/unlocked state is restored exactly; the state is preserved on save and reopen (Sprint 15).

---

### User Story 5 - Rename and recolor segments (Priority: P5)

An editor gives a segment a **custom name** and a **custom color**, so a dense multitrack arrangement is readable at a glance — labeled sections and color-coded groups instead of anonymous blocks.

**Why this priority**: Naming and coloring are organizational polish that make the sprint's editing operations easier to work with but are not prerequisites for them, so they are prioritized last while remaining in-scope. They are independently demoable: a plain segment gains a visible label and a chosen color.

**Independent Test**: With a segment on the timeline, rename it and confirm the label is shown on the block; recolor it from the segment-color palette and confirm the block adopts that color (correct in dark and light themes, theme-token-driven, DPR-crisp); save and reopen the edit (Sprint 15) and confirm both the name and color persist; confirm renaming and recoloring are each undoable and leave source media unchanged.

**Acceptance Scenarios**:

1. **Given** a segment, **When** the user renames it, **Then** the segment shows the new label on its block and the name is stored as part of the non-destructive edit.
2. **Given** a segment or a multi-segment selection, **When** the user sets a color from the segment-color palette, **Then** every targeted block adopts that color using shared design-system theme tokens (not an ad-hoc hex), rendered correctly in both dark (default) and light editor themes and crisp on high-DPI displays; a multi-segment recolor is a single undoable operation, while rename stays single-segment.
3. **Given** a name and/or color have been set, **When** the user saves and later reopens the edit (Sprint 15), **Then** the segment name and color are preserved.
4. **Given** a rename or recolor, **When** the user invokes undo (Sprint 16), **Then** the prior name/color is restored exactly; the change never modifies referenced source bytes or metadata.

---

### Edge Cases

- **Paste onto a full/occupied position**: pasting where a segment already exists snaps the pasted segment(s) to the nearest legal position under the Sprint-17 no-overlap rule; a multi-segment clipboard snaps as a whole group so no member overlaps.
- **Paste with an empty clipboard**: paste with nothing on the clipboard is a no-op (disabled/ignored, no error).
- **Delete vs. cut**: delete removes the selected segments but leaves the clipboard untouched — a copy made earlier still pastes after a delete; deleting an empty selection is a no-op.
- **Paste after the source of a cut/copied segment is gone**: a pasted segment references a source by identity; if that source is no longer resolvable, the paste fails gracefully with clear feedback rather than corrupting the edit. *(All standard-sample workflows keep the source available; this is a defensive boundary.)*
- **Pasted-copy attributes**: a pasted copy carries the original segment's **name and color** but comes in **unlocked** (a fresh, editable copy) regardless of whether the original was locked; copying a locked segment is allowed (copy reads, it does not mutate).
- **Split at an edge / outside a segment / on empty timeline**: never produces a zero-length segment — the split is a no-op or disabled at those positions.
- **Split a multi-selection / overlapping playhead across tracks**: split applies to the segment(s) under the playhead on the active track per the defined rule; behavior is deterministic and documented.
- **Split attribute inheritance**: splitting a named/colored segment leaves **both halves inheriting the parent's name and color**; a **locked** segment cannot be split (the attempt is blocked, per FR-013 — unlock first).
- **Trim-silence on an already-tight or fully-silent segment**: handled predictably — no change (or a clearly-communicated no-op) and never a zero/negative-length segment.
- **Editing a locked segment**: any move/cut/split/trim/delete/rename/recolor targeting a locked segment is blocked with clear feedback; a group operation skips locked members; deleting a *track* (Sprint 17) that contains locked segments requires explicit confirmation before removing them.
- **Undo/redo across the new operations**: cut, delete, paste, split, trim-silence, lock/unlock, rename, and recolor are all reversible to exact prior state; copy and clipboard changes alone are not on the undo stack, and selection/highlight changes remain excluded (Sprint 17).
- **Selection coherence after a mutating op**: after cut/delete/split/paste, the selection stays coherent — cut and delete clear the removed segments from the selection; a split leaves a sensible selection; paste selects the newly-pasted segments — and never references a segment that no longer exists.
- **Rename to empty / very long / duplicate name**: segment names are labels, not identifiers — empty is allowed (falls back to a default display), overly long names are truncated in display, and duplicates are permitted.
- **Dense arrangement / many segments**: cut/copy/paste/delete, split, trim-silence, lock, rename, and recolor stay responsive on an arrangement with at least 8 populated tracks at the sample-media tier within the performance budget.
- **Flag off**: with the `Editor` flag off, no cut/copy/paste/delete, split, trim, lock, rename, or recolor control or shortcut is reachable, and no such surface leaks into the shell.

## Requirements *(mandatory)*

### Functional Requirements

**Cut / copy / paste / delete (US1)**

- **FR-001**: Users MUST be able to **copy** the current segment selection (one or more segments, from Sprint 17) to an editor clipboard without changing the edit; copy MUST NOT place anything on the undo stack.
- **FR-002**: Users MUST be able to **cut** the current selection — capturing it to the clipboard and removing the selected segments from the arrangement as a single undoable operation.
- **FR-003**: Users MUST be able to **paste** the clipboard's contents at the drop position — the earliest captured segment's start anchored at the **playhead** in time (the active track, Sprint 17 FR-025, supplies the time anchor), with each segment **retaining its original track index** (preserving the clipboard's relative time-and-track arrangement, rigid group) — placing them as **new** segments that reference the same source(s) with identical in/out offsets and length; pasted segments MUST snap to the nearest legal position on their target track under the Sprint-17 no-overlap rule, the group snapping as a whole so no member overlaps.
- **FR-004**: Pasted segments MUST have distinct identities from their originals (pasting the same clipboard twice yields independent copies) while referencing the same, unchanged source media.
- **FR-005**: The editor clipboard MUST be transient runtime state — never persisted and never placed on the undo stack; only the **cut**, **delete**, and **paste** mutations are undoable/redoable to exact prior state.
- **FR-026**: Users MUST be able to **delete** the current segment selection — removing the selected segments from the arrangement as a single undoable operation **without** capturing them to or otherwise altering the clipboard (a previously copied/cut clipboard remains intact and pastable). Deleting an empty selection is a no-op; locked segments in a mixed selection are skipped (FR-013).

**Split (US2)**

- **FR-006**: Users MUST be able to **split** the segment under the playhead **on the active track** (Sprint 17 FR-025) into two adjacent segments at the playhead — the left retaining the original start, the right ending at the original end — with no gap and no overlap, both referencing the same source with in/out offsets divided at the split point, sample-accurately. Split is a no-op when no segment lies under the playhead on the active track.
- **FR-007**: Splitting MUST be non-destructive and audibly seamless — playback across the split boundary MUST be identical to before the split — and MUST be undoable/redoable to the single original segment.
- **FR-008**: A split MUST NOT create a zero-length segment — at a segment's exact edge, outside any segment, or on empty timeline the operation is a no-op or disabled.

**Trim silence (US3)**

- **FR-009**: Users MUST be able to **trim silence** from the **current selection** — each selected segment (one or many; locked members skipped) has its in/out source offsets adjusted so its bounds start at the first audible sample and end at the last audible sample (audio below a **fixed −60 dBFS** threshold is treated as silence), excluding leading and trailing silence only, sample-accurately. A multi-segment trim is a single undoable operation. There is no per-trim threshold control this sprint.
- **FR-010**: Trim-silence MUST be non-destructive (only the segment's offsets change; source bytes and metadata are untouched) and undoable/redoable to the exact untrimmed segment.
- **FR-011**: Trim-silence MUST handle a segment with no leading/trailing silence (no-op) and a fully-silent segment (predictable outcome, never a zero/negative-length segment) without error and with clear feedback.

**Lock (US4)**

- **FR-012**: Users MUST be able to **lock** and **unlock** segments — applied to the **whole current selection** at once (batch, a single undoable operation) or a single segment; the locked state MUST be part of the non-destructive edit and clearly indicated visually using shared theme tokens.
- **FR-013**: A locked segment MUST be protected from move (Sprint 17), cut, delete, split, trim-silence, rename, and recolor — such attempts leave it unchanged with clear feedback; a group operation over a mixed selection MUST leave locked members untouched, and deleting a **track** (Sprint 17) that contains locked segments MUST require explicit confirmation.
- **FR-014**: Lock and unlock MUST each be undoable/redoable (Sprint 16) and the locked state MUST be preserved on save and reopen (Sprint 15).

**Rename & recolor (US5)**

- **FR-015**: Users MUST be able to set a custom **name/label** on a segment; rename is a **single-segment** action (one name per segment). The label MUST be shown on the segment's block and stored as part of the non-destructive edit; empty, long, and duplicate names are handled gracefully (default display, truncation, duplicates allowed).
- **FR-016**: Users MUST be able to set a custom **color** on the **whole current selection** at once (batch, a single undoable operation) or a single segment, chosen from the shared design-system segment-color palette (theme tokens, not ad-hoc hex), rendered correctly in both dark (default) and light editor themes and crisp on high-DPI displays.
- **FR-017**: Segment name and color MUST be part of the non-destructive edit, preserved on save and reopen (Sprint 15), and each undoable/redoable (Sprint 16); neither MUST modify referenced source bytes or metadata.

**Non-destructive, containment, scope, accessibility, documentation & performance**

- **FR-018**: All new edit-mutating operations this sprint — cut, delete, paste, split, trim-silence, lock/unlock, rename, recolor — MUST be non-destructive (EDL-only) and MUST be undoable/redoable to exact prior state per Sprint 16's undo/redo (Constitution Principle IV, binding from Sprint 16 onward); the clipboard, selection, and highlight changes are excluded from the undo stack.
- **FR-019**: All new editing UI, actions, and shortcuts MUST sit behind the existing `Editor` feature flag; with the flag off no such surface is reachable and none leaks into the shell.
- **FR-020**: A fault in any editing operation MUST be contained to the Editor panel and MUST NOT block browse, import, metadata/status, or search, nor the already-shipped Sprint-15/16/17 bring-in, arrange, transport/audition, multitrack, selection/move, and save/load surfaces.
- **FR-021**: The system MUST provide documented keyboard shortcuts for the core editing actions (cut, copy, paste, delete, split), each performing the identical action to its pointer/menu equivalent; all new editing controls and their shortcuts MUST be keyboard-operable and screen-reader labeled (accessible name and discoverable shortcut), and shortcuts MUST NOT activate when the `Editor` flag is off or focus is outside the editor.
- **FR-022**: All new user-facing labels, actions, and messages (cut/copy/paste/delete, split, trim-silence, lock/unlock, rename, recolor, and their feedback) MUST be localized in English and Vietnamese.
- **FR-023**: Any new or changed request contracts and affected documentation MUST be updated in the same change set, consistent with the project's living-documentation and API-first practices. *(Segment name, color, and locked state are expected to persist within the existing per-user EDL envelope pattern; if any server contract or persisted schema changes, its OpenAPI definition / migration is updated with the implementation.)*
- **FR-024**: The segment-editing affordances — clipboard/paste placement, split marker, trim result, locked indicator, segment label, and segment color — MUST be rendered in the editor's established visual style shown in the approved editor mockup, using shared design-system theme tokens (not ad-hoc colors), rendered crisply on high-DPI displays, and correct in both the dark (default) and light editor themes.
- **FR-025**: With at least **8 populated tracks** (the Sprint-17 load target), all editing operations — cut, copy, paste, delete, split, trim-silence, lock, rename, recolor — MUST remain responsive within the agreed performance budget at the sample-media tier, with no perceptible UI freeze.

### Key Entities *(include if feature involves data)*

- **Segment (extended)**: A placed reference to a source region on a track (Sprint 15: source reference, in/out offsets, position; Sprint 16: polarity). This sprint adds an optional **name/label**, an optional **color** (from the design-system palette), and an optional **locked** flag. All are part of the persisted non-destructive EDL model; setting any of them is an undoable edit operation. Split divides one segment into two over the same source; cut and delete remove segments (cut also captures them to the clipboard, delete does not); paste creates new segments with distinct identities over the same source(s); trim-silence adjusts a segment's in/out offsets.
- **Editor clipboard**: The transient runtime buffer holding the segments captured by the last cut/copy, used as the source for paste. **Delete does not touch it.** Preserves the relative arrangement of a multi-segment capture (for rigid-group paste). Runtime view state only — never persisted, never on the undo stack; copy alone does not mutate the edit.
- **Edit operation / history (extended)**: This sprint adds cut, delete, paste, split, trim-silence, lock/unlock, rename, and recolor as reversible edit-mutating operations on Sprint 16's undo/redo stack; copy, clipboard changes, and selection/highlight changes are excluded from the stack.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can copy a segment and paste it at a chosen position on the same or another track, producing an independent segment with identical content and length referencing the same source; the paste is undoable and redoable to exact prior state — verified end-to-end.
- **SC-002**: A user can cut a selection (removing it from the arrangement) and paste it back with identical content and length, and can delete a selection (removing it **without** altering the clipboard, so a prior copy still pastes); cut, delete, and paste are each undoable, and copy alone leaves the edit unchanged — verified end-to-end.
- **SC-003**: A user can split a segment at the playhead into two adjacent segments that together cover exactly the original span with no gap/overlap and no audible change; each half is independently editable and the split is undoable to the single original — verified against the standard sample media.
- **SC-004**: A user can trim leading/trailing silence from a segment so it tightens to its audible content by adjusting its offsets; the source media is byte-for-byte unchanged, the trim is undoable, and an already-tight or fully-silent segment is handled without error — verified against the standard sample media.
- **SC-005**: A user can lock a segment and confirm that move, cut, split, trim, delete, rename, and recolor are all prevented with clear feedback, then unlock it and confirm they work again; lock/unlock is undoable and survives save-and-reopen.
- **SC-006**: A user can rename and recolor a segment; the label and color are shown on the block using theme tokens (correct in dark and light, crisp on high-DPI), survive save-and-reopen, and each change is undoable.
- **SC-007**: Every documented editing shortcut (cut, copy, paste, delete, split) performs its action identically to the pointer/menu equivalent, all new editing controls are keyboard-operable and screen-reader labeled, and shortcuts do not fire with the flag off or focus outside the editor.
- **SC-008**: With the `Editor` flag off, no cut/copy/paste/delete, split, trim, lock, rename, or recolor surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15/16/17 editor suites remain green (zero regression).
- **SC-009**: The clipboard/paste placement, split marker, trim result, locked indicator, segment label, and segment color match the approved editor mockup's visual style, are theme-token-driven, visually crisp on high-DPI displays, and render correctly in both the dark and light editor themes — confirmed by a design/visual review.
- **SC-010**: With at least 8 populated tracks, every editing operation stays responsive within the agreed latency budget at the sample-media tier with no perceptible UI freeze — confirmed against the Sprint-17 performance target.

## Assumptions

- **Scope is cut/copy/paste/delete, split, trim-silence, lock, and rename/recolor of segments — nothing else.** Recording into tracks is Sprint 19+; punch-in/out and sentence re-record are Sprint 20; fades/gain/normalize/time-stretch/pan are Sprint 21+; crossfade/merge, save-file/selection/segment, and virtual-EDL export/reopen are Sprint 22+. Track add/delete, selection/lasso, moving segments across tracks, and per-track levels shipped in Sprint 17 and are reused, not re-specified.
- **This sprint builds on Sprint 17** (tracks, segment selection, lasso & per-track levels), which builds on Sprint 16 (transport & audition) and Sprint 15 (editor framework & EDL model). Selection (single/multi/lasso), the active/focused track, moving segments, the no-overlap/snap rule, the playhead, and undo/redo are all Sprint 15–17 capabilities consumed here.
- **Paste target ("move to drop position")**: paste anchors in **time** at the **playhead** (the active track, Sprint 17 FR-025, supplies the time cursor) and in **track** each segment **keeps its original lane index** (clarified — "preserve original tracks", not re-base to the active track), snapping to the nearest legal position; a multi-segment clipboard preserves its relative time-and-track arrangement (rigid group) and the group snaps as a whole so no member overlaps.
- **Copy vs. cut vs. delete vs. paste on the undo stack**: cut, delete, and paste are undoable mutations; **copy** and clipboard state are transient runtime state (mirroring how Sprint 17's selection/lasso are runtime, not on the undo stack). The clipboard lives for the editor session and is not shared across separate edits or persisted; cross-edit/cross-session clipboard is out of scope.
- **Delete vs. cut**: both remove the selected segments as a single undoable operation, but **cut** captures them to the clipboard (replacing its contents) while **delete** leaves the clipboard untouched — so a segment copied earlier can still be pasted after an unrelated delete. Delete is the removal counterpart of Sprint 17's add; it targets the current selection (skipping locked members).
- **Split rule**: split applies at the playhead to the segment under it on the **active track**; it produces two segments over the same source with divided in/out offsets and never a zero-length segment. Selecting which segment splits when several overlap the playhead across tracks follows the active-track rule.
- **Trim-silence definition & target**: trims **leading and trailing** silence only (audio below a **fixed −60 dBFS** threshold — clarified; matches the −60 dB floor already used for track levels), by adjusting the segment's in/out offsets; it does not collapse internal silence and does not split a segment on internal silence gaps (those are out of scope this sprint). The threshold is fixed this sprint — no per-trim control. Trim acts on the **current selection** (clarified) — every selected segment is trimmed in one undoable operation (locked members skipped), consistent with cut/copy/delete; split remains the playhead-based exception.
- **Lock semantics & target**: a locked segment is protected from all segment-level edits (move, cut, delete, split, trim, rename, recolor); group operations skip locked members; deleting a whole track that contains locked segments **requires explicit confirmation** (clarified) before removing them, as a single undoable operation. Lock is per-segment (not per-track) this sprint, but **lock/unlock applies to the whole current selection at once** (clarified — batch, one undoable op) as well as a single segment.
- **Recolor palette & target**: segment colors are chosen from a **fixed design-system segment-color palette** (theme tokens) — clarified — not a free-form color picker, to satisfy the front-end constitution's no-ad-hoc-color rule (§XV) and stay correct across dark/light themes. **Recolor applies to the whole current selection at once** (clarified — batch, one undoable op) or a single segment; **rename is single-segment** (one name per segment).
- **Segment name is a display label, not an identifier**: empty names fall back to a default display, long names are truncated in display, and duplicate names are allowed; the segment's stable identity remains its EDL id.
- **Segment name, color, and locked state persist within the existing per-user, private, name-unique EDL envelope pattern** delivered in Sprint 15 and extended through Sprint 17 (mirroring Workspaces / Search-profiles persistence). This sprint is expected to be front-end-centric; if the persisted EDL envelope or any server contract must change to carry these attributes, the OpenAPI contract and/or migration is updated in the same change set (Principle VI/VII).
- **Undo/redo covers the new EDL-mutating operations** (cut, paste, split, trim-silence, lock/unlock, rename, recolor) and restores exact prior state (Constitution Principle IV, binding from Sprint 16); copy, clipboard, selection, lasso, and highlight changes are transient view state and are not on the undo stack.
- **The EDL stays sample-accurate** (positions and offsets in sample frames, consistent with Sprint 15–17), so paste placement, split points, and trim bounds are drift-free across mixed sample rates.
- **Non-destructive is a hard constraint** (Constitution Principle IV): cut/copy/paste, split, trim-silence, lock, rename, and recolor never mutate stored media; all state lives in the non-destructive EDL or in transient runtime view state (the clipboard).
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint — including a take with leading/trailing silence for the trim check — arranged across multiple tracks for the editing, lock, and performance checks; independent-test scenarios run against them.
