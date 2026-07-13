# Manual UI Test Checklist: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Purpose**: Step-by-step manual validation of spec 030 in the real UI (constitution Development Workflow — required before done)
**Created**: 2026-07-12
**Feature**: [spec.md](../spec.md) · run against the staging build with the `Editor` flag ON, a microphone connected, and a timeline built from the standard PCM/BWF/MP2 sample set (≥2 tracks, one **locked** segment, a gap, one segment long enough to punch inside). No "Recordings" folder should exist yet.

## Arming & region marking (US1 / FR-001)

- [ ] CHK001 Click the circle **Arm** toggle on a track header → the toggle shows the armed (record-red) state
- [ ] CHK002 Arm a second track → the first disarms automatically (exactly one armed)
- [ ] CHK003 Click the armed track's Arm toggle again → it disarms and any pending in/out points clear
- [ ] CHK004 With NO track armed → **Set punch in / Set punch out** are disabled
- [ ] CHK005 Arm a track, position the playhead, press **Set punch in** (or `I`) → a dashed record-red in-marker appears at the playhead
- [ ] CHK006 Move the playhead, press **Set punch out** (or `O`) → the out-marker appears and the region between them highlights
- [ ] CHK007 Press Set punch in again at a new playhead position → the in-point re-sets (moves)
- [ ] CHK008 Set the points reversed (out before in) → the highlighted region still spans earlier→later (normalized)
- [ ] CHK009 Set both points at the same position → **Arm punch** stays disabled (zero-length region)
- [ ] CHK010 Mark a region overlapping the **locked** segment, press **Arm punch** → refused with the localized locked message; nothing changes

## The punch ride (US1 / FR-002–FR-007)

- [ ] CHK011 Mark a valid region, press **Arm punch** (or `P`) → status shows "Punch armed"; press **Start punch recording** (or `Shift+R`)
- [ ] CHK012 ~2 s **pre-roll** plays before the in-point — everything audible, including the armed track
- [ ] CHK013 From the **in-point**: the armed track's old region audio is silent, other tracks keep playing, your live voice is NOT echoed; the transport + status show the recording state
- [ ] CHK014 At the **out-point** capture releases by itself (auto punch-out); ~2 s **post-roll** plays the exit transition; then the **Keep take / Discard take** bar appears
- [ ] CHK015 **Discard** → timeline exactly as before, no new file anywhere, the points remain → press Start punch recording again immediately (retry works)
- [ ] CHK016 Record again and **Keep** → a **"Recordings"** folder appears at the catalog root containing a new `punch-<date>-<time>.wav` file; only the region plays the new take; audio before/after the points is unchanged
- [ ] CHK017 Zoom in on the splice: the original segment is split at the bounds; head and tail are intact; the transitions play without an audible gap or overlap
- [ ] CHK018 Press **Ctrl+Z once** → the exact pre-punch arrangement returns; the Recordings file still exists in the catalog; **Ctrl+Y/Redo** re-applies the punch
- [ ] CHK019 Punch again but press **Stop punch** mid-region → only in→stop is replaced; the rest of the original region survives; no post-roll plays
- [ ] CHK020 Set the in-point at frame 0 → the pre-roll plays whatever exists without error; mark a region past the end of content → the take records into empty timeline
- [ ] CHK021 Revoke mic permission (or unplug), start a punch → a clear localized error; the arrangement is untouched; the editor stays fully usable

## Sentence re-record (US2 / FR-008–FR-009)

- [ ] CHK022 Select a segment on an UNARMED track, click **Re-record sentence** → that track auto-arms (any other disarms) and the ride starts immediately with the region = the segment's span
- [ ] CHK023 Drag a range selection inside a segment, click Re-record sentence in the selection controls → the region = the selected range on the active track
- [ ] CHK024 With no selection → no Re-record action is offered; with a zero-length (point) selection → the action is disabled
- [ ] CHK025 With a locked segment selected → Re-record sentence is disabled

## Live monitoring during a punch (FR-024–FR-026)

- [ ] CHK025a Arm a track → a **mic/device picker** appears on the punch controls, defaulting to "Default device"; pick a specific input → the take records from it; the picker is **disabled while capturing/reviewing**, re-enabled after keep/discard
- [ ] CHK025b From the in-point, the punch region shows a **live scrolling waveform** of the capture that grows as you speak; it stays through post-roll and review, and disappears on keep/discard
- [ ] CHK025c On **Keep**, the new spliced segment shows its **waveform immediately** (no need to save/reopen the edit)
- [ ] CHK025d The **meter bridge** (right of the timeline) shows **live L/R input levels** for the whole ride (pre-roll → post-roll), then returns to silence
- [ ] CHK025e Press **Play** with no punch → the meter bridge shows **live master-output levels** that move with the mix (raise/lower a track's output fader → the meters follow); Stop → meters fall to silence

## Edit-while-recording (US3 / FR-010–FR-012)

- [ ] CHK026 Start a punch over a generous region; while it records: **copy** a segment on another track → works
- [ ] CHK027 While recording: **save** the edit → succeeds; reopening later shows the committed arrangement only (no in-flight take)
- [ ] CHK028 While recording: open the **Search** panel and run a search → works; no modal blocks the app
- [ ] CHK029 While recording: **drag a catalog file onto a NON-armed track** → it lands as a normal segment and is undoable; the take keeps recording
- [ ] CHK030 While recording: drop a file onto the ARMED track / try to delete or move an armed-track segment → refused with the localized "wait" notice; capture unharmed
- [ ] CHK031 After Stop/Keep: the punch splice AND every side edit from CHK026–029 are present, each undoable

## Insert-while-playing (US4 / FR-013)

- [ ] CHK032 Start playback; search and **drag a result onto a track** → it lands (at the lane's free position), playback continues with no stop/restart, one undo removes it
- [ ] CHK033 While playing with a range selection set, **paste** a copied clip → it lands anchored at the selection start (not wherever the moving playhead is); playback continues

## Cross-cutting (FR-017–FR-022, SC-009–SC-012)

- [ ] CHK034 Turn the `Editor` flag OFF → no arm/set-in/set-out/punch/re-record surface anywhere; `I`/`O`/`P`/`Shift+R` do nothing
- [ ] CHK035 Tab through every new control (arm, set in/out, arm punch, record/stop, keep/discard, re-record) → all reachable and operable by keyboard; hover each → tooltip with label (+ shortcut where bound)
- [ ] CHK036 Switch the app language to **Tiếng Việt** and repeat CHK011–CHK016 → every punch label/status/error is Vietnamese
- [ ] CHK037 Check dark AND light editor themes → region highlight, in/out markers (visually distinct from segment cue markers), armed indication, and recording states are correct in both; crisp on a high-DPI display
- [ ] CHK038 Serve `specs/030-editor-punch-live-editing/spike-punch-harness.html` over localhost with a wired loopback → E1 latencies read; E2 reports median offset, p95 residual ≤ 20 ms (`PUNCH_SPLICE_BUDGET_MS`), drift ≈ 0 ms/min, 0 dropped blocks with 8 load lanes → record the numbers in [research.md](../research.md) §1 (SC-012 gate)
- [ ] CHK039 On a ≥8-track arrangement: punch while scrolling/clicking the timeline and searching → no perceptible UI freeze, dropped audio, or capture drift

## Notes

- Check items off as completed: `[x]`; note findings inline.
- CHK038 is the Principle V go/no-go gate (T033) — the feature is not done until its numbers are recorded.
