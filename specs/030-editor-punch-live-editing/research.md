# Phase 0 Research: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Feature**: 030-editor-punch-live-editing | **Date**: 2026-07-12 | **Spec**: [spec.md](spec.md)

This feature has one genuinely new engine capability — **capturing live input while the arrangement plays as reference, aligned tightly enough to splice into a region** — plus a set of reuse decisions. Spec 028 deliberately removed live overdub (the shipped recorder is a blocking modal, capture-only, separate audio graph), so the capture↔playback bridge is greenfield; almost everything else (2 s roll math, split/marker partitioning, no-overlap placement, WAV encode, import path, folder APIs) already exists. The sections below pin each decision.

---

## §1. Capture + reference playback on one shared `AudioContext` (Principle V spike)

**Decision**: Build a new glue module `engine/punchSession.ts` that runs **reference playback and capture on the same `AudioContext`**. Playback schedules the pure punch program (§2) exactly as `playbackEngine` does (per-entry `AudioBufferSourceNode` → per-track `GainNode`); capture reuses `createRecordingSession` handed **that same context** (a small, backward-compatible parameter — the 028 `RecordFlow` keeps its own context as today). The session runs the punch state machine: `idle → preroll → recording → postroll → review`.

**Alignment model**: one context ⇒ one clock (`AudioContext.currentTime`). The session notes `tIn` (the context time at which the schedule reaches the in-point) and timestamps captured `ScriptProcessorNode` blocks against the same clock. The kept take is **trimmed to the region** by dropping frames before `tIn + inputLatency` and after `tOut + inputLatency`, where `inputLatency` is the measured capture latency (see spike). Auto-punch-out fires when the playhead clock crosses the out-point (`recording → postroll`); a manual Stop during `recording` releases early (span = in→stop); a Stop during `postroll` just ends the roll. Device loss mid-punch (`ended` track / `InputAccessException`) aborts to a clean error state with the arrangement untouched (FR-016, SC-008).

**Feasibility / go-no-go (Principle V, SC-012)**: a spike extends the Sprint-19 harness (`specs/027-editor-recording/spike-latency-harness.html`) to the punch round-trip: play a reference click track, capture it through the shared-context session, trim with the measured offset, and measure residual misalignment at the splice points. The spike **sets the quantitative threshold** (the constitution's "set by spike before done" clause) and must show: seamless pre-roll→in transition, splice misalignment within threshold, and **no drift** over a long take on the ≥8-track load target. Candidate latency inputs: `AudioContext.baseLatency`/`outputLatency`, `MediaStreamTrack.getSettings().latency`, and an empirical loopback measurement in the harness — the spike decides which combination is reliable cross-browser.

**Alternatives considered**: (a) **two contexts + clock correlation** (`performance.now()` mapping between the playback and capture contexts) — rejected: two hardware clocks can drift over a long take, which is precisely what SC-012 forbids; a shared context removes the drift axis structurally. (b) **capture-only with no reference playback** (like 028) — rejected: violates the clarified monitoring decision (other tracks are the timing reference). (c) **AudioWorklet capture** — not required: the existing `ScriptProcessorNode` session is what ships today and its 4096-frame block granularity is far finer than any audible splice threshold; a worklet swap remains a drop-in behind the same session API if the spike says otherwise.

**Spike record (T001, 2026-07-12)**: harness authored at [spike-punch-harness.html](spike-punch-harness.html), extending the (never-executed) Sprint-19 harness to the shared-context punch round-trip — E1 reads the offset candidates (`baseLatency`, `outputLatency`, `MediaStreamTrack.getSettings().latency`), E2 plays a reference click schedule on the shared context, captures it through a same-context `ScriptProcessorNode` graph, and reports the **median offset** (→ the trim compensation), the **p95 residual misalignment after compensation** (→ judged against the splice budget), **drift over the take** (must be ~0 on one clock), and **dropped blocks under an 8-lane load**. **Decisions wired into the code now**: the trim offset is an injectable `latencyOffsetSeconds` on `punchSession`, defaulting to the platform-exposed lower bound `context.baseLatency + context.outputLatency` (E1) until the operator-run E2 refines it; the provisional splice budget is **`PUNCH_SPLICE_BUDGET_MS = 20`** (carried from the 027 target — a voice splice gap/overlap above ~20 ms is audible). **Status**: the harness requires a real input device + loopback, so the operator run happens at T033 (the SC-012 re-check on the finished build); the go/no-go criteria are printed in the harness (p95 residual ≤ budget, drift ≈ 0, 0 dropped blocks at ≥8 lanes). The injectable-offset seam means a refined E2 number lands as a constant/config change, not a design change.

---

## §2. Pure punch program — reuse the 2 s roll math, mute-by-omission

**Decision**: New pure `engine/punchSchedule.ts`: `punchProgram(edl, armedTrackIndex, region, sampleRate)` returns `{prerollStartFrames, inFrames, outFrames, postrollEndFrames, entries}` where:

- `prerollStartFrames = max(0, in − 2 s)` and `postrollEndFrames = min-clamped` against content the same way `playAroundRange` clamps (reusing **`PLAY_AROUND_ROLL_SECONDS = 2`** — the constant the spec's "~2 s" maps onto; pre-roll and post-roll clamp gracefully when <2 s of material exists, FR-002 / edge cases).
- `entries` = `buildSchedule(edl, prerollStartFrames, 1)` with **armed-track segments trimmed/excluded inside `[in, out)`**: a segment straddling the in-point plays up to the in-point (front-of-region audio is pre-roll reference), is silent inside the region, and its tail past the out-point plays again in post-roll. Other tracks are untouched.

**Rationale**: "armed track silent inside the region, everything else plays" (clarified monitoring) is a schedule property, so it belongs in a pure function with exhaustive unit tests, not in imperative gain automation. `playbackEngine` is reused untouched for actually sounding the entries. **Alternative considered**: ramping the armed track's `GainNode` to 0 at the in-point — rejected (render-thread timing, untestable without audio, duplicate handling of straddling segments the schedule trim already solves).

---

## §3. The re-splice — pure `replaceRegionWithRecording` on EDL v5

**Decision**: One new pure operation in `edlModel.ts`:

`replaceRegionWithRecording(edl, trackIndex, {inFrames, endFrames}, take {id, sourceFileId, lengthFrames})` →

1. **Refuse** when any **locked** segment on the track overlaps `[in, end)` (`regionHasLockedSegment` helper; FR-006 — checked again at keep in case the EDL changed during capture).
2. **Split** any segment straddling `in` and any straddling `end` (reusing `splitSegment`, which already partitions **source-relative markers** to the correct half — markers inside the replaced span leave with the removed middle, recoverable by undo).
3. **Remove** all armed-track segments now fully inside `[in, end)`.
4. **Place** one new segment `{sourceFileId, sourceIn: 0, sourceOut: lengthFrames, positionFrames: in}` across the actually-recorded span (`end` = out-point, or the early-stop position — FR-007; a region extending beyond content simply lands in empty timeline, honouring the no-overlap invariant which now holds trivially inside the cleared span).

`editorStore.keepPunch(...)` wraps this in a **single `commit`** — one whole-EDL history snapshot ⇒ one undo step to the exact pre-punch arrangement (FR-005/FR-014). Head/tail segments keep their original `sourceFileId` + offsets, so audio outside the region is byte-identical (SC-001). **The envelope stays v5** — every emitted segment is a plain segment; no schema/Zod/migration change.

**Alternatives considered**: composing the splice from existing store actions (`splitAtPlayhead` ×2 + delete + add) — rejected: each is its own history push (undo would take 4+ steps, violating FR-005) and `splitAtPlayhead` is playhead-coupled; a dedicated pure op is one snapshot and directly testable. Tagging punched segments / bumping to v6 — rejected (no consumer of such data; plan Complexity table).

---

## §4. Punch destination — client find-or-create "Recordings", existing import endpoint, zero back-end delta

**Decision**: On **keep**, the trimmed take is encoded with the pure `wavEncoder.encodeWav` (uncompressed PCM WAV at the capture sample rate/channel count — same rules as 027/028) and saved through the **existing** streamed import endpoint `POST /api/folders/{id}/files/import` — exactly the path the 028 recorder uses (`recordingApi.recordIntoNewFile`). The target folder is the clarified **"Recordings" folder**: `findOrCreateRecordingsFolder()` lists root folders via the existing folder API and creates a root folder named `Recordings` when absent (existing `POST /api/folders`, owner-scoped, write rights server-enforced). The file name is a generated date/time name; the server's import path already auto-uniquifies on collision (FR-004). On success the folder-contents query is invalidated (browser panel refresh) and **only then** is the EDL re-splice committed — a failed save therefore leaves **no half-splice** (FR-015: report, edit uncorrupted, retry allowed). Undo after keep removes the placement; the catalog file persists (managed via normal catalog operations), matching the spec's undo semantics.

**Ordering note**: import-then-commit also means a *discard* or an error writes nothing — the take only ever exists client-side until keep succeeds.

**Folder-convention caveats (documented behavior)**: if the user renames or deletes "Recordings", the next punch simply re-creates it; if creation/import fails (rights, quota), the keep fails cleanly per FR-015. Localization: the folder *name* is a stable, unlocalized system name (`Recordings`) so find-or-create is deterministic across locale switches; all UI labels referring to it are localized.

**Alternatives considered**: (a) a server-side system-folder concept + dedicated endpoint/migration — rejected: new contract + migration for what an owner-scoped client convention achieves (no system-folder concept exists anywhere in the catalog today); (b) reviving the dormant Sprint-19 reserved-file attach endpoint (`POST /api/files/{id}/media`) — rejected: the clarification explicitly removed destination assignment from punching (auto-create only); the endpoint stays dormant.

---

## §5. Punch state is transport-level runtime state (off the undo stack)

**Decision**: Extend `transportStore` with `armedTrackIndex: number | null` (**exactly-one** — arming disarms the previous, FR-001/FR-012), `punchRegion: {inFrames, outFrames} | null`, and `punchStatus: 'idle' | 'preroll' | 'recording' | 'postroll' | 'review'`. `setPunchIn()` / `setPunchOut()` drop the point at the current `playheadFrames` (usable while playing or stopped — the playhead is live in both), re-setting on re-invoke and normalizing so the earlier point is the in-point; `armPunch()` requires both points, a non-zero span, and no locked overlap (pre-check; re-checked at keep, §3). This mirrors how selection/lasso/transport state already live outside the undo history — the punch region is view state; the only undoable artifact is the keep commit.

**US2 (sentence re-record)**: a `SelectionControls`/`SegmentActions` action derives `punchRegion` from the current selection — a selected segment's `[position, position+length)` or the transport range selection — **auto-arms the selection's track** (clarified; disarming any other), and starts the punch immediately. Disabled with localized feedback when there is no selection or a zero-length one (FR-009).

---

## §6. Non-blocking capture — non-modal surface + a pure capture guard

**Decision**: The punch surface is **non-modal** (controls beside the transport + a region overlay on the track); the app shell, panels, browse/search, save, and all non-armed-track editing stay fully interactive during `preroll/recording/postroll` (FR-010). The 028 modal `RecordFlow` (capture-to-library) is untouched and coexists — different job, different surface. A new pure `engine/captureGuard.ts` decides what is refused while capturing: **mutations touching the armed track** (delete/move/trim/split/paste onto it, drops onto it via `EditDropZone`/`dnd`) → refused/deferred with localized feedback (FR-011/FR-012); everything else (copy anywhere, edits on other tracks, save, search, drag-in onto non-armed tracks) → allowed. Save during capture naturally saves the committed EDL only — the in-flight take is not in the EDL until keep (edge case honored by construction). Undo/redo during capture operate on committed history and cannot reach the in-flight take.

**Rationale**: a guard *predicate* is pure and unit-testable; wiring it at the few mutation entry points (store actions that take a track index + the drop zone) is a small, mechanical edit. **Alternative considered**: locking the whole EDL during capture — rejected: directly violates FR-010/FR-011 (the roadmap's own acceptance test drags a file in during recording).

---

## §7. Insert-while-playing — verify-and-test, anchored inserts only

**Decision**: US4 is delivered as **guarantee + tests**, not new machinery: drag-in (`EditDropZone` → `addSource(source, trackIndex)` at the drop position) and paste-at-selection are already **anchored** operations (the clarified "explicit anchor — never the moving playhead"), and EDL mutations do not stop the transport today (the playing schedule is a snapshot; `playbackEngine` keeps rolling). The work is: confirm no code path stops/restarts playback on insert, keep the anchor semantics identical to the stopped case (no-overlap/snap per Sprint 17), and pin it all with `insertWhilePlaying.test.tsx` (FR-013, SC-007). Newly inserted audio becoming *audible mid-play* is **not** required by the spec (playback continues; the segment lands) — no live reschedule is added.

**Alternative considered**: live-rescheduling the playing graph on every EDL change — rejected: significant engine complexity for a behavior the spec does not ask for.

---

## §8. Keep/discard review + take trimming

**Decision**: After `postroll` the session enters `review`: a compact keep/discard bar (non-modal, focus-managed, keyboard-operable) presents the decision (same commit model as Sprint 19's stop→keep/discard, arriving after the clarified post-roll). **Keep** runs §4 then §3 (import → splice → single commit). **Discard** drops the in-memory take and returns to `idle` — nothing written, region and points retained for an immediate retry. The captured take is **trimmed to the recorded span** in `punchSession` (§1) before encode: `[in, out)` for a full punch, `[in, stop)` for an early stop — so the saved file contains exactly the audio that replaces the region (`sourceIn: 0, sourceOut: lengthFrames` in the placed segment, §3). The 2 GiB cap applies via the existing `exceedsTakeLimit` during capture (warn-and-stop, Sprint-19 rule).

---

## §9. Accessibility, i18n, theming, flag containment

**Decision**: All new controls (arm toggle, Set In/Set Out, Arm punch, Record/Stop in punch mode, Keep/Discard, Re-record sentence) are shared shadcn/ui primitives with accessible names + discoverable shortcuts registered in `useEditorShortcuts` (flag+focus guarded — inert when `Editor` is off or focus is outside the editor, FR-019). Region highlight, in/out marker glyphs (visually distinct from Sprint-19 segment markers), and punch/recording states use design-system theme tokens, correct in dark/light, crisp on high-DPI (FR-022, §XV). All labels/messages land in `en.json` + `vi.json` (FR-020) under the existing editor namespace; the i18n label-guard test covers them. The entire surface mounts inside the Editor panel behind the existing `Editor` flag (`useFeatureFlag('Editor')`); faults are contained by the panel's existing error boundary (FR-017/FR-018).
