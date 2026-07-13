# Feature Specification: Editor Level & Time Processing — Fade, Gain, Normalize, Time-stretch & Pan/Volume

**Feature Branch**: `031-editor-level-time-processing`

**Created**: 2026-07-13

**Status**: Draft

**Input**: User description: "do sprint 21" — Sprint 21 of the master roadmap: *Level & time processing: Fade / Gain / Normalize / Time-stretch / Pan-Volume — fade in/out (segment & track); gain at point/selection/segment/track; normalize; time-stretch (length); segment pan/volume. Test: fade out end; +6dB segment → amplitude; normalize peak; stretch length; pan L/R. Dep: Sprint 18.*

## Overview

Sprint 21 gives the editor its first **level and time processing** — the everyday "shape the sound" operations an editor reaches for after the arrangement is assembled: **fade in/out**, **gain (level) adjustment**, **normalize**, **time-stretch (change length)**, and **per-segment pan & volume**. Sprint 15 gave the editor a non-destructive EDL/segment model; Sprint 16 added transport, playhead, undo/redo and audition; Sprint 17 added multiple tracks, segment selection, lasso and **per-track output/input levels** (dB); Sprint 18 added segment editing (cut/copy/paste/delete, split, trim-silence, lock, rename/recolor); Sprints 19–20 added recording, punch-in and edit-while-recording. Until now the editor could **arrange and cut** audio but could not **change its level or timing** at all — a segment played back at exactly the source's amplitude and duration. This sprint delivers the processing layer.

Every operation this sprint is **non-destructive** (Principle IV, which names "fade, gain, effects" explicitly): each is expressed as **EDL/segment state** — a level in dB, a fade length, a pan position, a stretch ratio — that is saved, reopened, continued, and undone/redone to exact prior state. **No source media bytes are ever mutated.** A gain of +6 dB does not rewrite the file; it records that the segment plays 6 dB louder, and playback (and any later render/export — Sprint 22/spec 029) applies it. This is the firm architectural default: the entire editor is non-destructive, and the constitution binds fade/gain to the EDL model from the first processing sprint.

The sprint delivers, granularity by granularity:

- **Gain / level (US1)** — raise or lower the level of a **segment**, a **multi-segment selection** (Sprint 17), or a **track** (reusing the Sprint-17 per-track output level) by a dB amount, so an editor can set "+6 dB on this segment" and hear and see the amplitude change. Applying gain to a **sub-range** of a segment (a selection range that does not cover the whole segment) splits the segment at the range bounds so the gain lands on exactly that span — consistent with the editor's split-based model.
- **Fade in / fade out (US2)** — add a **fade-in** to a segment's head and/or a **fade-out** to its tail, with an adjustable duration, so levels ramp smoothly in and out; a **track-level** fade fades the track's leading content in and its trailing content out. Fades are linear this sprint (curve selection ships with **crossfades** in Sprint 22).
- **Normalize (US3)** — analyse the **peak** level of a segment (or selection) and apply the exact gain that brings its loudest sample to the target ceiling (default 0 dBFS), so quiet material is brought to a consistent level in one gesture. Normalize is not a new attribute — it computes and applies the segment's **gain** (US1), so it is fully non-destructive and undoable.
- **Segment pan & volume (US4)** — a per-segment **pan** (stereo placement, L↔R) and **volume** (the same gain attribute as US1, surfaced as an inline per-segment control), so an editor can place a segment left or right and trim its level from the segment itself.
- **Time-stretch (US5)** — change a segment's **timeline length** (stretch or compress it) while **preserving pitch** and referencing the same source window, so a segment can be fitted to a duration; playback and render apply the stretch. This is the highest-DSP-risk item and carries the constitution's real-time buffer.

Sprint 21 deliberately delivers **fade in/out, gain/level adjustment, peak normalize, per-segment pan & volume, and pitch-preserving time-stretch — all as non-destructive, undoable EDL/segment state** — not **crossfade or merge** and not **save-file / virtual-EDL export** (Sprint 22; render-to-deliverable export is pulled forward as spec 029), not the **effects rack** (Delay/Echo/Reverb/Noise-reduction — Sprint 23), not **automation envelopes** (drag-node pan/volume over time — Sprint 24; this sprint's pan/volume/gain are **static per segment**, not time-varying), and not the **Mixer panel** with per-track faders/meters and a master strip (Sprint 24; track pan is part of the mixer and is out of scope — only **track gain** and **track fade** ship here). The EDL/segment model, save/load, transport, undo/redo, tracks, selection, per-track levels, and all segment editing (Sprints 15–18) are reused here, not re-specified.

## Clarifications

### Session 2026-07-13

- Q: What dB range should the per-segment gain/volume attribute use (normalize writes the same attribute, so it must be able to reach the 0 dBFS ceiling for quiet material)? → A: **−60 … +24 dB** — one shared range for manual gain, per-segment volume, and normalize; ~24 dB of positive headroom lets normalize lift most quiet material to the ceiling, and normalize clamps its computed gain to +24 dB. This is **wider than the Sprint-17 per-track output level range (−60 … +6 dB)**, which remains a mixing trim.
- Q: What time-stretch ratio range should a segment support (length change with pitch preserved)? → A: **0.5× … 2×** (half-to-double length, ±1 octave of duration) — the broadcast-safe range where pitch-preserving stretch stays artifact-controlled; ratios beyond it clamp with feedback.
- Q: When a time-stretch would lengthen a segment into the following segment on its track, what happens? → A: **Prevent with clear, localized feedback** — the user makes room (move/trim the neighbour) first; there is no clamp-to-gap and no automatic ripple of following segments this sprint (matches the editor's existing no-overlap/no-ripple model).
- Q: What does a TRACK-level fade mean this sprint (roadmap lists "fade in/out (segment & track)")? → A: **Fade the first/last segment** — a track fade-in sets a fade-in on the track's earliest segment and a track fade-out sets a fade-out on its latest segment, reusing the per-segment fade attribute; no separate track-wide fade region/attribute is introduced this sprint.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Adjust the level (gain) of a segment, selection, or track (Priority: P1)

An editor finds one segment too quiet against the rest of the mix. They select it and raise its level by **+6 dB** (or type/nudge an exact dB value); the segment immediately plays louder and its waveform shows the increased amplitude, while every other segment is untouched. The same control raises or lowers a **multi-segment selection** together, or a **whole track**. Nothing is written to the source file — the change is a level on the segment, saved with the edit and fully undoable.

**Why this priority**: Level adjustment is the single most-used processing operation and the foundation the others build on (normalize computes a gain; per-segment volume is the same attribute). It is the minimum viable slice and is demoable on its own: select a segment → +6 dB → hear it louder and see the taller waveform. It is the roadmap's explicit acceptance test ("+6 dB segment → amplitude").

**Independent Test**: With the `Editor` flag on and a segment carrying audio, apply a **+6 dB** gain — confirm the segment plays back louder (measurable amplitude increase, ~2× at +6 dB), the waveform re-renders to reflect the new level, **no source media bytes changed** (Principle IV), the change is a single **undo/redo** step, and it persists across save/reopen (Sprint 15). Confirm the same control adjusts a multi-segment **selection** (each member changes) and a **track** (via the Sprint-17 per-track output level), that levels are **clamped** to the valid range, and that a **locked** segment (Sprint 18) refuses the change.

**Acceptance Scenarios**:

1. **Given** the `Editor` flag on and a segment carrying audio, **When** the user raises its gain by +6 dB, **Then** the segment plays back louder, its waveform re-renders to the new amplitude, no source bytes are mutated, and the change is a single undoable step that persists across save/reopen.
2. **Given** a multi-segment selection (Sprint 17), **When** the user applies a gain change, **Then** every selected (unlocked) segment's level changes by the same amount as one undoable step; a locked member is skipped with clear feedback.
3. **Given** a selection **range** that covers only part of a segment, **When** the user applies gain to it, **Then** the segment is split at the range bounds and the gain lands on exactly that span, leaving the rest of the segment unchanged.
4. **Given** a track, **When** the user adjusts the track gain, **Then** the whole lane's contribution to playback scales (reusing the Sprint-17 per-track output level) and the value is clamped to the valid range.
5. **Given** a **locked** segment, **When** the user tries to change its gain, **Then** the change is refused with clear, localized feedback and no level changes.

---

### User Story 2 - Fade a segment (or track) in and out (Priority: P1)

An editor wants a segment to **fade out** at its end instead of stopping abruptly. They add a fade-out and drag/enter its duration (say 1.5 s); the segment's tail now ramps smoothly to silence, shown as a fade curve on the segment. A **fade-in** ramps the head up from silence. Applied to a **track**, the fade fades the track's leading content in and its trailing content out. The fades are non-destructive level ramps stored on the segment, saved and undoable.

**Why this priority**: Fades are the second most-used processing operation and the roadmap's headline fade test ("fade out end"); an abrupt cut is a defect in broadcast delivery. It is independently demoable: add a fade-out → hear the tail ramp to silence → see the fade curve. It builds only on the Sprint-15 segment model and Sprint-16 playback.

**Independent Test**: With a segment carrying audio, add a **fade-out** of a chosen duration to its tail — confirm playback ramps the tail smoothly to silence over that duration, the segment renders a fade curve, no source bytes changed, and it is a single undoable step persisted across save/reopen. Confirm a **fade-in** ramps the head up from silence, that a fade **longer than the segment** is clamped to the segment length, that a fade-in and fade-out on a short segment do not overlap (they are clamped to meet at most in the middle), that a **track** fade fades the leading/trailing content, and that a **locked** segment refuses fades.

**Acceptance Scenarios**:

1. **Given** a segment carrying audio, **When** the user adds a fade-out of duration D to its tail, **Then** the last D of the segment ramps smoothly to silence on playback, the segment renders a fade curve, no source bytes change, and it is a single undoable step persisted across save/reopen.
2. **Given** a segment, **When** the user adds a fade-in of duration D to its head, **Then** the first D ramps up from silence and behaves as (1) for save/undo.
3. **Given** a fade duration longer than the segment (or a fade-in + fade-out that would overlap on a short segment), **When** it is applied, **Then** the fade length is clamped so it never exceeds the segment and the two fades meet at most at a single point — never producing negative or overlapping ramps.
4. **Given** a track, **When** the user applies a track fade in/out, **Then** the track's leading content fades in and its trailing content fades out, as one undoable step.
5. **Given** a **locked** segment, **When** the user tries to add or change a fade, **Then** it is refused with clear, localized feedback and no fade changes.

---

### User Story 3 - Normalize a segment or selection to a peak target (Priority: P2)

An editor has a quiet segment (or a selection of mismatched-level segments) and wants them at a consistent, full level without hand-tuning dB. They invoke **Normalize**; the editor analyses each target's **peak** and applies the exact gain that lifts its loudest sample to the target ceiling (default 0 dBFS). The segments are now normalized, the change expressed as their gain (US1) so it is non-destructive and undoable.

**Why this priority**: Normalize is a one-gesture convenience over manual gain and a standard finishing step, but it sits on top of US1 (it computes a gain) so it is P2, not P1. It is independently demoable: select a quiet segment → Normalize → its peak now reaches the ceiling. It is the roadmap's "normalize peak" test.

**Independent Test**: With a segment whose peak is below the target, invoke **Normalize** — confirm its peak is raised to the target ceiling (default 0 dBFS) by applying a computed gain, that the result is expressed as the segment's **gain attribute** (US1, non-destructive, undoable, saved), that normalizing a **selection** normalizes each member to the target, that a **silent** segment (no measurable peak) is left unchanged (no infinite/undefined gain), that a segment **already at the ceiling** gets ~0 dB gain (no change), and that a **locked** segment is skipped with feedback.

**Acceptance Scenarios**:

1. **Given** a segment whose peak is below the target, **When** the user normalizes it, **Then** its peak is raised to the target ceiling by a computed gain applied as the segment's level, non-destructively, as a single undoable step.
2. **Given** a multi-segment selection, **When** the user normalizes it, **Then** each (unlocked) member is normalized to the target independently, as one undoable step; locked members are skipped with feedback.
3. **Given** a silent segment, **When** the user normalizes it, **Then** it is left unchanged (no gain applied — no division by a zero peak) with clear feedback.
4. **Given** a segment already at (or above) the ceiling, **When** the user normalizes it, **Then** the applied gain is ~0 dB (no audible change) — normalize never pushes a peak past the ceiling.

---

### User Story 4 - Pan and set the volume of a segment (Priority: P2)

An editor wants a segment placed to the **left** of the stereo field and slightly quieter. From the segment's inline controls they set **pan** toward L and trim its **volume**; the segment now plays panned left at the reduced level. Pan and volume are per-segment, static, non-destructive, saved and undoable. (Volume is the same level attribute as US1's gain, surfaced as a per-segment control; pan is new.)

**Why this priority**: Per-segment pan/volume is a common placement task and the roadmap's "pan L/R" test, but it reuses US1's level attribute and adds only pan, so it is P2. It is independently demoable: pan a segment hard-left → hear it in the left channel only. It builds on the Sprint-15 segment model and Sprint-16 stereo playback.

**Independent Test**: With a segment carrying audio, set its **pan** toward L (and hard-L) — confirm playback places it in the left channel (right channel attenuated toward silence at hard-L), that **pan is centered by default**, that setting **volume** changes level identically to US1 gain (same attribute), that a **mono** source is still placed in the stereo field by pan, that pan/volume are single undoable steps persisted across save/reopen, and that a **locked** segment refuses both.

**Acceptance Scenarios**:

1. **Given** a segment carrying audio, **When** the user pans it toward L, **Then** playback shifts the segment into the left channel (hard-L silences the right), with center as the default, as a single undoable step persisted across save/reopen.
2. **Given** a segment, **When** the user sets its volume from the inline control, **Then** its level changes exactly as a US1 gain change (same underlying attribute), non-destructively and undoably.
3. **Given** a **mono** source segment, **When** the user pans it, **Then** it is placed in the stereo field per the pan position (equal-power placement), not left silent.
4. **Given** a **locked** segment, **When** the user tries to pan it or change its volume, **Then** it is refused with clear, localized feedback and nothing changes.

---

### User Story 5 - Time-stretch a segment to a new length (Priority: P3)

An editor needs a segment to fit a specific duration. They **time-stretch** it — dragging its edge or entering a target length / stretch factor — and the segment becomes longer or shorter on the timeline **while its pitch is preserved** and it still references the same source window. Playback (and any later render) applies the stretch. The change is non-destructive EDL state, saved and undoable.

**Why this priority**: Time-stretch is the least-used and highest-risk of the five (it needs real-time pitch-preserving DSP, the constitution's biggest risk area) and depends on no other US here, so it is P3 — valuable but deferrable within the sprint. It is independently demoable: stretch a segment to 1.5× → it is 50% longer, same pitch. It carries the Principle-V latency buffer.

**Independent Test**: With a segment carrying audio, time-stretch it to a target length (e.g. 1.5× longer and 0.75× shorter) — confirm the segment's **timeline length changes** to the target, its **pitch is preserved** (not resampled/chipmunked), it still references the same source window (no source bytes changed), the stretched playback meets the latency/quality gate (Principle V, threshold set by a short spike if not yet fixed), the change is a single undoable step persisted across save/reopen, that an **extreme** ratio is clamped to a supported range with feedback, that a stretch which would **overlap the following segment** is prevented with feedback (no automatic ripple this sprint), and that a **locked** segment refuses the stretch.

**Acceptance Scenarios**:

1. **Given** a segment carrying audio, **When** the user time-stretches it to a target length (longer or shorter), **Then** its timeline length changes to the target with pitch preserved, referencing the same source window (no source bytes changed), as a single undoable step persisted across save/reopen.
2. **Given** a stretch that would make the segment **overlap the next segment** on its track, **When** it is applied, **Then** it is prevented with clear, localized feedback (the user makes room first) — there is no automatic ripple of following segments this sprint.
3. **Given** an **extreme** stretch ratio (beyond the supported quality range), **When** the user requests it, **Then** the ratio is clamped to the supported range with clear feedback.
4. **Given** a **locked** segment, **When** the user tries to time-stretch it, **Then** it is refused with clear, localized feedback and its length is unchanged.

---

### Edge Cases

- **Gain/normalize on a sub-range**: a selection range covering only part of a segment splits the segment at the range bounds so the operation lands on exactly that span; the rest of the segment keeps its prior level.
- **Level clamped to range**: segment gain, volume, and normalize clamp to **−60…+24 dB**; **track** level clamps to the Sprint-17 **−60…+6 dB** trim range; a request beyond the range clamps with feedback rather than erroring.
- **Fade longer than the segment**: the fade length is clamped to the segment length; a fade-in plus fade-out that together exceed the segment are clamped so they meet at most at a single point (never overlapping or negative).
- **Zero-length or empty selection**: a level/fade/normalize/pan/stretch invoked with no valid target is unavailable/disabled with clear feedback (nothing changes).
- **Normalize a silent segment**: no measurable peak ⇒ no gain is applied (no division by zero); the segment is left unchanged with feedback.
- **Normalize a segment already at/above the ceiling**: the computed gain is ≤ 0 dB so the peak is never pushed past the ceiling.
- **Pan a mono source**: the mono signal is placed in the stereo field by pan position (equal-power), not silenced.
- **Time-stretch that would overlap the next segment**: prevented with feedback — no automatic ripple this sprint; the user makes room (move/trim) first.
- **Extreme time-stretch ratio**: clamped to the supported **0.5×…2×** range with feedback.
- **Locked segment (Sprint 18)**: refuses every processing operation (gain, fade, normalize, pan, volume, stretch) with localized feedback; a locked member of a multi-selection is skipped while the rest proceed.
- **Combined processing on one segment**: gain + fade + pan + stretch can all coexist on the same segment; each is an independent attribute and each change is its own undoable step; playback applies them together predictably.
- **Split/trim/move a processed segment (Sprint 18)**: fades, gain, pan, and stretch travel with the segment; a split partitions the geometry sanely (e.g. a fade-in stays on the head, a fade-out on the tail) and never produces an invalid fade/stretch.
- **Undo/redo**: every processing change restores exact prior state (Principle IV, binding since Sprint 16); redo re-applies it.
- **Reopen a pre-Sprint-21 saved edit**: an older EDL with no processing attributes reopens cleanly with unity gain / no fade / center pan / no stretch (backward-compatible envelope upgrade).

## Requirements *(mandatory)*

### Functional Requirements

**Gain / level (US1)**

- **FR-001**: Users MUST be able to adjust the **level (gain)** in dB of a **segment**, of a **multi-segment selection** (Sprint 17) as one operation, and of a **track** (reusing the Sprint-17 per-track output level), by a relative nudge (e.g. +6 dB) and/or an explicit value. **Segment gain/volume is clamped to −60 … +24 dB** (0 dB = unity); this is deliberately wider than the Sprint-17 **per-track** output-level range (−60 … +6 dB, a mixing trim), so that normalize (FR-007) can lift quiet material to the ceiling. The change MUST be **non-destructive** (a level on the EDL/segment, never a source-byte edit — Principle IV) and reflected in playback and in the segment's rendered amplitude.
- **FR-002**: Applying gain to a **selection range** that covers only part of a segment MUST **split** the segment at the range bounds so the gain applies to exactly that span (consistent with Sprint-18 split), leaving the remainder unchanged.
- **FR-003**: A gain change MUST be a **single undoable/redoable** step restoring exact prior state (Sprint 16), and MUST be **saved with the edit and reopened** unchanged (Sprint 15). A **locked** segment (Sprint 18) MUST refuse the change with clear, localized feedback; a locked member of a multi-selection MUST be skipped while unlocked members proceed.

**Fade in / fade out (US2)**

- **FR-004**: Users MUST be able to add and adjust a **fade-in** on a segment's head and a **fade-out** on its tail, each with an **adjustable duration**, and a **track-level** fade that reuses the per-segment fade attribute: a track fade-in sets a fade-in on the track's **earliest** segment and a track fade-out sets a fade-out on its **latest** segment (no separate track-wide fade region this sprint). Fades MUST be **non-destructive** level ramps stored as EDL/segment state and MUST be rendered as a fade curve on the segment in the editor's visual style.
- **FR-005**: A fade duration MUST be **clamped** so it never exceeds the segment length, and a fade-in plus fade-out on the same segment MUST be clamped so they meet at most at a single point (never overlapping or negative). Fades this sprint are **linear**; curve-shape selection ships with crossfades in Sprint 22.
- **FR-006**: Each fade change MUST be a **single undoable/redoable** step (Sprint 16), **saved and reopened** unchanged (Sprint 15); a **locked** segment MUST refuse fades with clear, localized feedback.

**Normalize (US3)**

- **FR-007**: Users MUST be able to **normalize** a segment or a selection to a **peak** target (default ceiling 0 dBFS): the editor analyses each target's peak and applies the exact gain that brings its loudest sample to the target, expressing the result as the segment's **gain** (FR-001) — non-destructive and undoable. Normalize MUST **never push a peak past the ceiling** (an already-loud segment gets ≤ 0 dB). The computed gain is **clamped to the segment-gain maximum (+24 dB)**; material so quiet that reaching the ceiling would need more than +24 dB is lifted by the full +24 dB (its peak stops short of the ceiling) rather than erroring.
- **FR-008**: Normalizing a **silent** segment (no measurable peak) MUST leave it unchanged (no division by a zero peak) with clear feedback; a **locked** segment MUST be skipped with feedback. Normalizing a selection MUST normalize each unlocked member independently as **one undoable step**.

**Segment pan & volume (US4)**

- **FR-009**: Users MUST be able to set a per-segment **pan** (stereo placement, L↔R, centered by default) and **volume** from the segment's inline controls; **volume MUST be the same level attribute as the US1 gain** (one source of truth, surfaced two ways), and **pan** MUST be a new non-destructive per-segment attribute applied on playback (equal-power placement, so a **mono** source is placed in the field rather than silenced). Pan and volume are **static per segment** — time-varying automation envelopes are Sprint 24 and out of scope.
- **FR-010**: Each pan/volume change MUST be a **single undoable/redoable** step (Sprint 16), **saved and reopened** unchanged (Sprint 15); a **locked** segment MUST refuse both with clear, localized feedback.

**Time-stretch (US5)**

- **FR-011**: Users MUST be able to **time-stretch** a segment to a target **timeline length** (or stretch factor), changing its length while **preserving pitch** and continuing to reference the **same source window** (non-destructive — no source bytes changed). Playback MUST apply the stretch; a **render/export** (Sprint 22 / spec 029) MUST apply it consistently.
- **FR-012**: The supported stretch range is **0.5× … 2×** (half-to-double the segment's length); a ratio beyond this range MUST be **clamped** to it with clear feedback. A time-stretch that would make the segment **overlap the following segment** on its track MUST be **prevented** with clear, localized feedback (the user makes room first — no clamp-to-gap and no automatic ripple of following segments this sprint). A **locked** segment MUST refuse the stretch with feedback.
- **FR-013**: Each time-stretch change MUST be a **single undoable/redoable** step (Sprint 16), **saved and reopened** unchanged (Sprint 15), and MUST meet the agreed **latency/quality gate** (Principle V; where a quantitative threshold is not yet fixed it is set by a short spike before the feature is considered complete).

**Non-destructive, persistence, containment, accessibility, localization, visuals, documentation & performance**

- **FR-014**: Every processing operation this sprint (gain, fade, normalize, pan, volume, time-stretch, and their track-level forms) MUST be **non-destructive**: expressed as saveable/reopenable/continuable EDL/segment state that **never mutates original source media** and is **fully recoverable via undo/redo** (Principle IV, and its undo clause binding since Sprint 16). Each user gesture is a single undoable step.
- **FR-015**: The persisted **EDL envelope** MUST be extended to carry the new per-segment processing attributes (segment gain/level, pan, fade-in/out lengths, time-stretch ratio/target length) **backward-compatibly**: an older saved edit with none of these attributes MUST reopen cleanly with the defaults (unity gain, center pan, no fade, no stretch) and become the new version on next save (mirroring the Sprint 17/18/19 envelope upgrades). Any new/changed request contract or persisted schema MUST have its **OpenAPI definition and/or database migration updated in the same change set** (Principles VI/VII).
- **FR-016**: All Sprint-21 UI, controls, and shortcuts MUST sit behind the existing `Editor` **feature flag**; with the flag off no fade/gain/normalize/pan/volume/time-stretch surface is reachable and prior-sprint editor surfaces stay in their prior state (Principle III, zero regression).
- **FR-017**: A fault in any processing operation MUST be **contained to the Editor panel** and MUST NOT block browse, import, metadata/status, or search, nor any already-shipped Sprint-15–20 editor surface.
- **FR-018**: All new controls (fade handles/fields, gain/level input, normalize action, pan/volume controls, time-stretch handle/field) MUST be **keyboard-operable and screen-reader labeled** (accessible name and, where provided, a discoverable shortcut), and any shortcuts MUST NOT activate when the `Editor` flag is off or focus is outside the editor.
- **FR-019**: All new user-facing labels, actions, values, and messages (fade in/out, gain/level in dB, normalize, pan L/C/R, volume, time-stretch/length, clamp/refusal/lock feedback) MUST be **localized in English and Vietnamese**.
- **FR-020**: The new affordances — fade curves, adjusted-amplitude waveforms, pan/volume controls, and stretched-segment rendering — MUST be drawn in the editor's established visual style using shared design-system **theme tokens** (never ad-hoc colors), crisp on high-DPI displays, and correct in both the dark (default) and light editor themes.
- **FR-021**: Real-time playback with processing applied MUST meet the agreed **latency/quality threshold** (Principle V gate; set by a short spike where not yet fixed): applying gain/fade/pan/normalize causes **no perceptible glitch or dropout**, time-stretched playback is **artifact-controlled within threshold**, and the editor stays responsive under at least the Sprint-17 load target.

### Key Entities *(include if feature involves data)*

- **Segment level (gain)**: A per-segment amplitude in dB (0 dB = unity by default), non-destructive; the single source of truth for both the US1 "gain" operation and the US4 per-segment "volume" control, and the value Normalize computes and writes. Clamped to **−60 … +24 dB** — wider than the Sprint-17 per-track trim range (−60 … +6 dB) so normalize can reach the ceiling. Persisted on the segment (envelope upgrade).
- **Segment pan**: A per-segment stereo placement (L↔C↔R; center by default), non-destructive, applied on playback with equal-power law (a mono source is placed in the field, not silenced). Static per segment (not a time-varying automation envelope — that is Sprint 24). Persisted on the segment.
- **Segment fade**: A per-segment fade-in length and fade-out length (in sample frames; absent ⇒ no fade), non-destructive, clamped to the segment length and mutually clamped so the two ramps never overlap. Linear this sprint. Rendered as a fade curve. Persisted on the segment.
- **Segment time-stretch**: A per-segment stretch ratio (or target timeline length; 1.0 ⇒ no stretch) that maps the same source window onto a different timeline length while preserving pitch, non-destructive. Clamped to **0.5×…2×**; refused (not clamped or rippled) when it would overlap the following segment. Persisted on the segment.
- **Track level & track fade**: The Sprint-17 per-track output level (dB, −60…+6), reused as "track gain". A "track fade" is **not** a separate attribute — it reuses the per-segment fade on the track's earliest segment (fade-in) and latest segment (fade-out). Track pan and a track-wide fade region are out of scope (Mixer, Sprint 24).
- **Normalize (operation)**: Not a stored attribute — a one-gesture operation that analyses a target's peak and writes the computed gain into the segment level (above). Non-destructive and undoable by virtue of writing the level attribute.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can raise a segment by +6 dB and hear/measure the amplitude increase, with the waveform re-rendered, no source bytes changed, as a single undo/redo step that survives save/reopen — verified end-to-end (the roadmap's "+6 dB segment → amplitude" test). The same control adjusts a multi-segment selection and a track.
- **SC-002**: A user can add a fade-out to a segment's tail (and a fade-in to its head) of a chosen duration; playback ramps smoothly to/from silence over that duration, the fade curve is drawn, a track fade fades the leading/trailing content, and each is a single undoable step surviving save/reopen — verified end-to-end (the roadmap's "fade out end" test).
- **SC-003**: A user can normalize a quiet segment (or selection) so its peak reaches the target ceiling (default 0 dBFS) via a computed gain expressed as the segment level; a silent segment is left unchanged and an already-loud segment gets ≤ 0 dB — verified end-to-end (the roadmap's "normalize peak" test).
- **SC-004**: A user can pan a segment L/R (playback shifts the segment into the chosen channel; hard-L silences the right; mono sources are placed, not silenced) and set its volume via the same level attribute — each a single undoable step surviving save/reopen — verified end-to-end (the roadmap's "pan L/R" test).
- **SC-005**: A user can time-stretch a segment to a target length with pitch preserved and the same source window referenced; an overlap-causing stretch is prevented with feedback and an extreme ratio is clamped; the change is a single undoable step surviving save/reopen and meets the latency/quality gate — verified end-to-end (the roadmap's "stretch length" test).
- **SC-006**: Every processing operation is non-destructive — no original source media is ever mutated, all operations are saveable/reopenable/continuable EDL state, and each restores exact prior state on undo (redo re-applies) — verified against the standard sample media (Principle IV).
- **SC-007**: A **locked** segment refuses every processing operation with localized feedback, and a locked member of a multi-selection is skipped while unlocked members proceed — verified end-to-end.
- **SC-008**: An older (pre-Sprint-21) saved edit reopens cleanly with unity gain, center pan, no fade, and no stretch, and becomes the new envelope version on next save with no data loss — verified end-to-end.
- **SC-009**: Every new control (fade, gain/level, normalize, pan/volume, time-stretch) is keyboard-operable and screen-reader labeled, all new labels/values/messages are localized in English and Vietnamese, and shortcuts do not fire with the flag off or focus outside the editor — verified.
- **SC-010**: With the `Editor` flag off, no processing surface is reachable, and the existing browse/import/metadata/search suites plus the Sprint-15–20 editor suites remain green (zero regression, Principle III).
- **SC-011**: The fade curves, adjusted-amplitude waveforms, pan/volume controls, and stretched-segment rendering match the editor's established visual style, are theme-token-driven, crisp on high-DPI displays, and correct in both dark and light editor themes — confirmed by a design/visual review.
- **SC-012**: Real-time playback with processing applied meets the agreed latency/quality threshold (Principle V gate/spike) on at least the Sprint-17 load target — gain/fade/pan/normalize cause no perceptible glitch or dropout, and time-stretched playback is artifact-controlled within threshold.

## Assumptions

- **Scope is fade in/out, gain/level, peak normalize, per-segment pan & volume, and pitch-preserving time-stretch — all non-destructive EDL/segment state — and nothing else.** Crossfade/merge and save-file/virtual-EDL export are Sprint 22 (render-to-deliverable export is pulled forward as spec 029); the effects rack (Delay/Echo/Reverb/Noise-reduction/etc.) is Sprint 23; automation envelopes (time-varying pan/volume with draggable nodes), auto-save/crash-recovery, and the Mixer panel with per-track faders/meters and a master strip are Sprint 24; **track pan** is part of the mixer and is out of scope (only **track gain** — reusing Sprint-17 per-track output level — and **track fade** ship here).
- **This sprint builds on Sprints 15–18 and reuses their model.** The EDL/segment model with save/load (S15), transport/playhead/undo-redo (S16), tracks/selection/lasso and per-track output/input levels in dB (S17), and segment editing incl. lock/split/trim (S18) are all consumed here, not re-specified. Recording/punch (S19/20) are unaffected.
- **All processing is non-destructive by firm default (Principle IV, which names fade/gain/effects).** Every operation is an EDL/segment attribute (a dB level, a fade length, a pan position, a stretch ratio) applied on playback and render; original source bytes are never mutated and the prior state is fully recoverable by undo/redo. This is not a choice to be re-litigated — the whole editor is non-destructive.
- **"Volume" and "gain" are one attribute.** The US1 gain operation and the US4 per-segment volume control read/write the same per-segment level (dB); Normalize computes and writes that same level. This avoids two conflicting level notions. Pan is a separate new attribute.
- **Gain granularity "point/selection/segment/track" maps to: segment level, multi-selection (each member), track level (Sprint-17), and sub-range (split at bounds, apply to the span).** A "point" gain change is realized as a sub-range/selection operation that splits the segment so the gain lands on exactly the chosen span — consistent with the editor's split-based non-destructive model. No time-varying gain automation this sprint (that is Sprint 24).
- **Segment level bounds are −60 dB … +24 dB (0 dB = unity, clamped); track level keeps the Sprint-17 −60 … +6 dB trim.** Segment gain, per-segment volume, and normalize's computed gain clamp to −60…+24 dB (the wider positive headroom lets normalize reach the 0 dBFS ceiling for quiet material); the per-track output level keeps its Sprint-17 −60…+6 dB range. A request beyond either range clamps with feedback rather than erroring.
- **Fades are linear this sprint; curve-shape selection ships with crossfades (Sprint 22).** A fade is a per-segment fade-in and/or fade-out length in sample frames, clamped to the segment length and mutually clamped so the two ramps never overlap. A **track fade reuses this per-segment attribute** — a track fade-in sets a fade-in on the track's earliest segment and a track fade-out sets a fade-out on its latest segment; there is no separate track-wide fade region this sprint.
- **Normalize is PEAK normalization to a default 0 dBFS ceiling (roadmap: "normalize peak").** It analyses the peak and applies the computed gain via the segment level; loudness/LUFS normalization is not in scope. A silent segment gets no gain (no divide-by-zero); an already-at/above-ceiling segment gets ≤ 0 dB (never pushed past the ceiling). The ceiling is a fixed default this sprint (a configurable target can come later).
- **Time-stretch preserves pitch (the standard meaning of "time-stretch").** Changing a segment's length keeps its pitch (not a varispeed/resample); it references the same source window. The supported range is **0.5×…2×** (extreme ratios clamp to it with feedback). A stretch that would overlap the following segment is **prevented** with feedback — the user makes room first; there is no clamp-to-gap and no automatic ripple this sprint. Time-stretch is the highest-risk item (real-time pitch-preserving DSP) and carries the constitution's latency buffer (Principle V) — its quantitative quality/latency threshold is set by a short spike before the feature is considered complete.
- **Pan uses an equal-power law and applies to mono and stereo sources.** A mono source is placed in the stereo field by the pan position rather than being left silent; a stereo source is repositioned. Pan is static per segment (automation is Sprint 24).
- **The EDL envelope is upgraded backward-compatibly (like S17/S18/S19).** New optional per-segment fields (segment level/gain, pan, fade-in/out lengths, stretch ratio/target length) default to unity/center/none; older saved edits reopen cleanly and become the new version on next save. If a new/changed server contract or migration is needed for persistence, its OpenAPI definition and migration ship in the same change set (Principles VI/VII).
- **The EDL stays sample-accurate** (positions/offsets/fade lengths in sample frames, Sprints 15–17); processing attributes are computed in sample frames so fades and stretches align without gap/overlap within the latency threshold.
- **Sample fixtures are the standard PCM/BWF/MPEG-1 Layer II set** used by every prior sprint; processing verification measures amplitude (gain/normalize), channel balance (pan), ramp shape (fade), and length/pitch (stretch) against playback. Independent-test scenarios run against these.
- **`Editor` feature flag gates the whole surface** (Principle III); a fault is contained to the Editor panel and never blocks the shipped browse/import/metadata/search or Sprint-15–20 editor surfaces (zero regression).
