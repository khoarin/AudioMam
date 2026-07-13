# Implementation Plan: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Branch**: `026-editor-segment-editing` (spec directory `030-editor-punch-live-editing`) | **Date**: 2026-07-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/030-editor-punch-live-editing/spec.md`

## Summary

Make the editor **record over an existing region** and **stay interactive while it records or plays**. Across four prioritized stories: **(US1 / P1) punch in/out** — set-in/set-out at the playhead on the armed track, arm the punch, record with a ~2 s pre-roll, capture engages at the in-point (armed track's old region muted, other tracks playing as reference), auto-releases at the out-point, ~2 s post-roll, then keep/discard — a **kept** punch replaces exactly the in→out span via a non-destructive EDL re-splice, as **one undo step**; **(US2 / P2) sentence re-record** — the same punch driven from the current selection (region = selection start→end), auto-arming the selection's track; **(US3 / P2) edit-while-recording** — while a punch take captures, the user can copy on other tracks, save the edit, use the Search panel, and drag catalog files onto **non-armed** tracks (armed-track edits/drops refused with feedback); **(US4 / P3) search-and-insert while playing** — an insert at an explicit anchor (drop position / selection) lands while the transport keeps playing. Every kept punch **auto-creates a new catalog file in a dedicated "Recordings" folder** (auto date/time name, no prompt) — no Sprint-19 destination assignment. Non-destructive throughout (Principle IV): original source media is never mutated; a discarded punch writes nothing.

Technical approach — **front-end only; zero new endpoints, zero migrations.** The one genuinely new engine capability is **bridging the currently-separate capture and playback audio graphs** (spec 028 deliberately removed overdub; `recordingSession` and `playbackEngine` run separate `AudioContext`s today): a new `engine/punchSession.ts` glue module runs both on **one shared `AudioContext`** and drives the pre-roll → capture → auto-out → post-roll state machine, trimming the captured take to the region with a measured capture-latency offset (**Principle V spike**, extending the Sprint-19 latency harness). The reference playback during a punch comes from a new **pure** `engine/punchSchedule.ts` that reuses `buildSchedule` + `PLAY_AROUND_ROLL_SECONDS = 2` (the Sprint-24 play-around math) and **excludes the armed track's segments inside the region** (mute-by-omission). The keep path revives the latent Sprint-19 placement seam: a new pure `edlModel.replaceRegionWithRecording` re-splice (split at in/out bounds → drop covered spans → place the take segment; **refused when a locked segment overlaps**) commits as a single history push; the take itself is saved with the **existing** import endpoint (`POST /api/folders/{id}/files/import`, as the 028 recorder does) into a client-side **find-or-create "Recordings" folder** using existing catalog APIs — no server system-folder concept needed. Punch UI is a **non-modal** transport-level surface (region overlay + set-in/set-out/arm/keep-discard controls), unlike 028's blocking modal (which stays as-is for capture-to-library); non-blocking US3 falls out of that plus a small pure `captureGuard` that refuses armed-track mutations during capture. EDL envelope stays **v5** — the spliced segments are plain segments. Behind the `Editor` flag; faults contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web` — this feature is **entirely front-end**. Back end C# / .NET 10 untouched (no new endpoints, handlers, or migrations); only `docs/architecture` updates. Unchanged stack from features 002–029.

**Primary Dependencies**: Existing only — **no new dependency.** Web Audio API (`AudioContext`, `AudioBufferSourceNode`, `GainNode`, `ScriptProcessorNode` via the existing `recordingSession`), `getUserMedia` via the existing `platform.ts`, the pure `playbackSchedule` (`buildSchedule`, `PLAY_AROUND_ROLL_SECONDS`, `editEndFrames`), the pure `wavEncoder.encodeWav`, the latent `edlModel` placement primitives (`nearestFreePosition`, `splitSegment` marker partitioning), Zustand (`transportStore`/`editorStore`/`selectionStore`), TanStack Query (folder-contents invalidation), Zod, react-i18next, shadcn/ui, lucide-react.

**Storage**: **None new.** The EDL envelope stays **v5** — a kept punch produces ordinary segments (split head/tail keep their original `sourceFileId`/offsets; the take segment references the new file), so no schema/version bump, no Zod change beyond none, no migration. The punch take is persisted as a normal catalog file via the **existing** import path into a find-or-create **"Recordings"** folder (existing folder-create/list APIs). `editor.edits`, all catalog tables, and every server contract are untouched.

**Testing**: Test-first (Principle VIII), all Vitest/RTL under `apps/web/tests/editor/`. **Pure modules first**: `punchSchedule` (pre/post-roll window math incl. <2 s clamps; armed-track region excluded from entries; other tracks untouched; early-stop end), `edlModel.replaceRegionWithRecording` (splice exactly in→out; head/tail keep source+offsets; multi-segment/gap regions; beyond-content append; early-stop partial span; locked-overlap refusal; marker partitioning at bounds; single-snapshot undo), `captureGuard` (armed-track ops blocked during capture, others allowed). **Glue/state**: `punchSession` state machine against injected fake `AudioContext`/session (pre-roll→engage→auto-out→post-roll→review; early Stop; discard; device-loss mid-punch). **Component/flow**: `punchFlow.test.tsx` (set-in/set-out at playhead incl. re-set + normalization + zero-length disable; arm requires both points; record→keep re-splices + one undo restores; discard leaves EDL untouched; locked refusal feedback; Recordings-folder save failure → clean error, no splice), sentence re-record (region from selection; auto-arm switches armed track; no/zero-length selection disabled), edit-while-recording (copy on other track, save, drag onto non-armed track OK; drop/edits on armed track refused with feedback), insert-while-playing (transport keeps playing through an insert at drop/selection anchor), shortcuts (flag/focus guards), i18n label guard. Back-end suites unchanged and stay green (zero regression).

**Target Platform**: Evergreen browsers (Web Audio + `getUserMedia`), same as 027/028. No back-end target change.

**Project Type**: Web application monorepo — this feature touches **`apps/web/` only** (editor engine + stores + UI + tests) plus **`docs/architecture/`**. `docs/api/` unchanged (no contract delta — see contracts/README).

**Performance Goals**: SC-012 / Principle V — the **punch alignment spike** (research §1) is the go/no-go gate: pre-roll→in-point transition seamless (no gap/click), the kept take aligns at both splice points within the spike-set threshold (no perceptible gap/overlap/drift), capture does not drift against reference playback over a long take, on at least the Sprint-17 ≥8-track load target; copy/save/search/drag-in during capture or playback cause no perceptible UI freeze or dropped samples (rAF-coalesced UI, capture on the audio graph). Extends the Sprint-19 spike harness (`specs/027-editor-recording/spike-latency-harness.html`).

**Constraints**: Non-destructive re-splice only (Principle IV) — original sources never mutated, kept punch = one undoable EDL snapshot, discarded punch writes nothing (FR-003–FR-005). Both points required to arm; auto-punch-out at the out-point; early Stop replaces in→stop only (FR-001/FR-002/FR-007). Locked overlap ⇒ whole punch refused (FR-006). Armed track muted inside the region during capture; live input never monitored; other tracks are the reference (FR-002). Keep ⇒ auto-created file in "Recordings" (no prompt, FR-004); save failure ⇒ clean error, no half-splice (FR-015). Capture is one input stream onto exactly one armed track; armed-track in-flight edits refused (FR-012). Behind the `Editor` flag; faults contained (FR-017/FR-018). en+vi i18n; keyboard-operable; theme-token-driven region/marker/punch-state visuals (FR-019/FR-020/FR-022, front-end constitution §XV).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MP2) as timeline sources; live input real or synthetic in tests; ≥8-track Sprint-17 load target for the spike; single punch at a time (one armed track, one input stream); punch takes bounded by the existing 2 GiB cap.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Four prioritized stories, each demoable alone (US1 punch; US2 sentence re-record; US3 edit-while-recording; US4 insert-while-playing); quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Punch regions are marked over timelines built from the fixed PCM/BWF/MP2 set; splice fidelity (outside-region byte-identical) verified against those sources; capture verified with a real/synthetic input stream; Vietnamese labels exercised | PASS |
| III | Feature Flags & Zero Regression | Whole surface behind the existing `Editor` flag (FR-017); **no server change at all** — existing suites (editor 15–19, browse/import/metadata/search, 028 recorder, 029 export) stay green; faults contained to the panel (FR-018) | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — "overwrite" is an EDL re-splice; sources immutable; kept punch is **one** undo/redo step to exact prior state (FR-003–FR-005, FR-014); discarded punch never persisted; in-flight take resolved by keep/discard, not undo; auto-save/crash-recovery stays deferred to S24 | PASS |
| V | Performance Budgets | **Gated.** SC-012 + research §1 spike: capture/playback bridge alignment (pre-roll seamless, splices within threshold, no drift) proven on the ≥8-track load target BEFORE the feature is done; threshold set by the spike where not yet fixed, extending the Sprint-19 harness | PASS (gate carried; spike scheduled) |
| VI | Repository Architecture & API-First | **No new/changed HTTP API** (reuses import + folder + edits endpoints as-is) ⇒ no OpenAPI delta (contracts/README records this); **no migration**; all code under `apps/`; docs under `docs/` | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated (punch pipeline: shared-context capture+reference playback → trim → import → re-splice; Recordings folder convention); manual UI checklist before done | PASS |
| VIII | Test-First | Pure `punchSchedule` / `replaceRegionWithRecording` / `captureGuard` tests, then `punchSession` state-machine tests, then flow/component tests — written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: **No back-end change.** The punch take rides the existing `POST /api/folders/{id}/files/import` streamed-multipart path (same as the 028 recorder), the Recordings folder uses the existing folder create/list endpoints (owner-scoped, write-right enforced server-side), and the edit save path is untouched. The dormant Sprint-19 attach endpoint (`POST /api/files/{id}/media`) stays dormant — punch never targets reserved files (clarified: auto-create only). Nothing to check beyond zero-regression.

**Front-end (constitution-frontend.md + §XV)**: Punch is a **non-modal, transport-level** surface: an **arm toggle** on each track header (`TrackControls`, exactly-one semantics in `transportStore`), **Set In / Set Out / Arm punch** controls + shortcuts (`useEditorShortcuts`, flag+focus guarded), a **region overlay** with in/out markers on the armed track (`PunchRegionOverlay`, theme tokens, distinct from Sprint-19 segment markers), punch/recording state on the transport, and a compact **keep/discard bar** after post-roll — all shared shadcn/ui primitives, keyboard-operable, screen-reader labeled, en+vi. Engine work is split **pure vs glue** per the established pattern (`punchSchedule` pure; `punchSession` the one new side-effecting module, injected `AudioContext` for tests); runtime punch state lives in `transportStore` (off the undo stack, like selection/transport); the EDL mutation is one `editorStore.commit`. **No violations.**

**Result**: No violations pre-design. Deliberate choices (shared-context capture/playback bridge; mute-by-omission punch schedule; client-side find-or-create Recordings folder; non-modal punch surface coexisting with the 028 modal recorder; plain-v5 re-splice) are recorded in Complexity Tracking, consistent with research §1–§9.

## Project Structure

### Documentation (this feature)

```text
specs/030-editor-punch-live-editing/
├── plan.md              # This file
├── research.md          # Phase 0 output (capture/playback bridge + spike, punch schedule, re-splice, Recordings folder, guards)
├── data-model.md        # Phase 1 output (punch region/take runtime state, re-splice result, no envelope change)
├── quickstart.md        # Phase 1 output (manual validation per story + performance gate)
├── contracts/
│   └── README.md        # No API delta — existing endpoints reused as-is (recorded per Principle VI)
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify, clarified ×9)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits.

```text
apps/web/src/features/editor/
├── engine/punchSchedule.ts           # NEW pure: punchProgram(edl, armedTrackIndex, region, rate) →
│                                      #   {prerollStartFrames, inFrames, outFrames, postrollEndFrames,
│                                      #   entries} — reuses buildSchedule + PLAY_AROUND_ROLL_SECONDS (2 s),
│                                      #   clamps rolls at content edges, EXCLUDES armed-track segments
│                                      #   overlapping [in,out) (mute-by-omission; pre-roll span untouched)
├── engine/punchSession.ts            # NEW glue: one shared AudioContext for reference playback + capture;
│                                      #   state machine idle→preroll→recording→postroll→review; engages
│                                      #   capture at in-point, auto-releases at out-point (early Stop ⇒
│                                      #   in→stop), trims take to region with measured latency offset;
│                                      #   injected ctx/session factories for tests
├── engine/edlModel.ts                # EDIT: pure replaceRegionWithRecording(edl, trackIndex, region, take)
│                                      #   — split at in/out bounds (marker partitioning reused), drop covered
│                                      #   spans, place take segment across the actually-recorded span;
│                                      #   + regionHasLockedSegment(edl, trackIndex, region). Version stays 5
├── engine/captureGuard.ts            # NEW pure: which EDL ops / drops are refused while capturing
│                                      #   (armed-track mutations + drops onto armed track), rest allowed
├── engine/recordingSession.ts        # EDIT: accept an optional existing AudioContext (shared-graph bridge);
│                                      #   default behavior unchanged for the 028 RecordFlow
├── editorStore.ts                    # EDIT: keepPunch(takeSourceId, trackIndex, region, recordedFrames)
│                                      #   → one commit via replaceRegionWithRecording (single undo step)
├── transportStore.ts                 # EDIT: armedTrackIndex (exactly-one), punchRegion
│                                      #   {inFrames,outFrames}|null, punchStatus; setIn/setOut at playhead
│                                      #   (re-set + normalize), armPunch guard (both points, no locked overlap)
├── PunchControls.tsx                 # NEW: Set In / Set Out / Arm punch / Record-Stop + punch state +
│                                      #   keep/discard bar (non-modal, transport-adjacent); a11y, en+vi
├── PunchRegionOverlay.tsx            # NEW: in/out markers + region highlight on the armed track
│                                      #   (theme tokens; distinct glyphs from Sprint-19 segment markers)
├── TrackControls.tsx                 # EDIT: per-track Arm toggle (exactly-one; disarms previous)
├── SelectionControls.tsx / SegmentActions.tsx  # EDIT: "Re-record sentence" action — derives region from
│                                      #   selection, auto-arms the selection's track, starts the punch
├── useEditorShortcuts.ts             # EDIT: set-in / set-out / arm-punch / re-record shortcuts (flag+focus)
├── dnd.ts / EditDropZone.tsx         # EDIT: refuse drops onto the armed track during capture (localized
│                                      #   feedback); non-armed tracks accept as today
├── recording/recordingApi.ts         # EDIT: findOrCreateRecordingsFolder() via existing folder list/create
│                                      #   APIs; savePunchTake(blob, name) → import into that folder
│                                      #   (reuses recordIntoNewFile; date/time name, server auto-uniquifies)
└── EditorApp.tsx / TransportBar.tsx  # EDIT: mount PunchControls/overlay; punch/recording state indication

apps/web/src/i18n/locales/{en,vi}.json # EDIT: set-in/out, arm, punch state, pre/post-roll, keep/discard,
                                       #   re-record sentence, armed-track-busy, locked-refusal, save-failure

apps/web/tests/editor/
├── punchSchedule.test.ts             # NEW: roll windows + clamps; armed-region excluded; early-stop end
├── edlModelReplaceRegion.test.ts     # NEW: exact-span splice; head/tail source+offsets; multi-segment/gap;
│                                      #   beyond-content; partial (early stop); locked refusal; markers; undo
├── captureGuard.test.ts              # NEW: blocked vs allowed ops during capture
├── punchSession.test.ts              # NEW: state machine w/ injected fakes; engage/auto-out/early-stop;
│                                      #   trim+latency offset; device-loss mid-punch
├── punchFlow.test.tsx                # NEW: US1 end-to-end component flow (see Testing above)
├── sentenceRerecord.test.tsx         # NEW: US2 — selection-derived region; auto-arm; disabled states
├── editWhileRecording.test.tsx       # NEW: US3 — copy/save/search/drag-in during capture; armed refusals
└── insertWhilePlaying.test.tsx       # NEW: US4 — insert at drop/selection anchor; transport keeps playing

docs/architecture/overview.md          # EDIT: punch pipeline (shared-ctx bridge → trim → import → re-splice);
                                       #   Recordings folder convention; non-modal punch vs modal recorder
```

**Structure Decision**: One new side-effecting module and everything else pure or thin. **Engine**: `punchSession.ts` is the only new glue — it owns the shared-`AudioContext` bridge (reference playback scheduled from the pure `punchSchedule`, capture via the existing `recordingSession` handed that same context) and the punch state machine; `punchSchedule.ts` (window math + mute-by-omission) and `edlModel.replaceRegionWithRecording` (the re-splice) are pure and carry the correctness burden under unit tests. **State**: punch region/arm/status live in `transportStore` (runtime view state, off undo, like selection); the *only* undoable artifact is the single `editorStore.commit` on keep. **Persistence**: the take is a plain catalog import into a client find-or-create "Recordings" folder — the entire feature ships with zero server delta, so US1's MVP risk is concentrated exactly where it belongs: the Principle-V alignment spike.

## Complexity Tracking

> Five deliberate design choices, each consistent with the clarified spec and the existing engine (research §1–§9).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Bridge capture + reference playback on one shared `AudioContext`** (`punchSession`), trimming the take to the region with a measured latency offset. | The spec requires other tracks playing as reference while capturing (FR-002) and splice alignment within threshold (FR-023/SC-012); one context gives one clock — alignment becomes an offset measurement, not cross-clock drift correction. 028 removed overdub, so this seam does not exist today and must be built. | Two contexts with clock mapping (`performance.now()` correlation) — rejected: two hardware clocks can drift over a long take, exactly what SC-012 forbids; the spike would have to prove drift-freedom that a shared context gives structurally. |
| **Mute-by-omission punch schedule** — a pure `punchSchedule` that reuses `buildSchedule` and simply excludes armed-track segments overlapping the region. | "Armed track silent inside the region, everything else plays" (clarified) is a *schedule* property; expressing it purely makes it unit-testable and keeps `playbackEngine` untouched. | Live-muting the armed track's `GainNode` at the in-point — rejected: imperative timing on the render thread, untestable without audio, and wrong for segments straddling the in-point (they must play *until* the in-point, which the schedule trim already handles). |
| **Client-side find-or-create "Recordings" folder + existing import endpoint; zero back-end delta.** | The clarified destination (auto-created file, well-known folder, no prompt) maps exactly onto existing owner-scoped folder/create + streamed import APIs the 028 recorder already uses; no server "system folder" concept exists and none is needed. | A server-side system folder + dedicated endpoint/migration — rejected: new contract + migration for what a client convention achieves; if the user renames/deletes the folder it is simply re-created on the next punch (documented, research §4). |
| **Non-modal punch surface coexisting with the 028 modal recorder** (both remain). | US3's non-blocking guarantees are impossible from inside a blocking modal; punch is a *timeline* operation (region on a track) while the 028 flow is capture-to-library — different jobs, different surfaces. | Extending the modal `RecordFlow` with a punch mode — rejected: the modal's focus trap and capture-owns-the-app model directly contradict FR-010/FR-011 (copy/save/search/drag-in during capture). |
| **Re-splice emits plain v5 segments — no envelope change.** | Split head/tail keep original source+offsets; the take segment is an ordinary segment referencing the new file; undo = the existing whole-EDL snapshot. Nothing about a punched segment needs new schema. | Tagging punched segments (e.g. `punchedAt`) or bumping to v6 — rejected: no requirement reads that data; schema churn without a consumer violates the "no speculative fields" discipline. |
