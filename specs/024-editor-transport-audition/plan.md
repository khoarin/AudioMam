# Implementation Plan: Editor Transport & Audition

**Branch**: `feat/024-editor-transport-audition` (spec directory `024-editor-transport-audition`) | **Date**: 2026-07-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/024-editor-transport-audition/spec.md`

## Summary

Sprint 16 makes the Sprint-15 editor **audible and navigable**. It delivers, across five prioritized stories: **(US1) transport playback** — play/pause/stop the current EDL as a real Web-Audio arrangement (segments scheduled at their sample-accurate timeline positions, honoring source in/out), a **playhead** synced to the audio clock, click-to-seek on the ruler, and two **playback speeds** (1× / 2×); **(US2) zoom & scrub** — zoom in/out/fit-all (making the currently-fixed `EDITOR_PX_PER_SECOND` a zoom-driven value) with anchor preservation, plus drag-to-audition scrub; **(US3) undo/redo** — unlimited-within-session history over the EDL-mutating operations, restoring exact prior state (this is the sprint that makes Constitution Principle IV's undo/redo clause binding); **(US4) audition a selection** — a sample-accurate in/out selection and the four play-around modes (≈2 s before/after, from start, to end); **(US5) track focus & phase fix** — expand the active track / shrink others / reset (a view concern), and detect stereo **left/right phase inversion** and apply a **reversible, non-destructive polarity fix** persisted in the EDL.

Technical approach — **reuse the proven decode path; build a client-side Web-Audio playback engine; keep the EDL pure and testable.** Playback reuses Sprint-15's `decodeToChannels` (native `decodeAudioData` for PCM WAV/BWF, `mpg123-decoder` WASM for MP2) to produce cached `AudioBuffer`s, then a new **pure schedule computer** (`engine/playbackSchedule.ts`) maps `(Edl, startFrames, rate) → schedule entries`, which a thin **Web-Audio engine** (`engine/playbackEngine.ts`) turns into scheduled `AudioBufferSourceNode`s with a playhead clock driven by `AudioContext.currentTime`. Every hard-to-test concern is isolated as a **pure, unit-tested module** — schedule/seek/clamp, play-around ranges, zoom math, stereo phase detection (L/R correlation), and the undo/redo history — so only the Web-Audio glue (untestable without an audio device) is left to the **performance spike + manual quickstart**. The EDL model is bumped to **envelope v2**, adding an optional per-segment `polarityInverted` flag (the only persisted addition); `parse` upgrades v1 documents transparently. **This is a front-end-only sprint**: no database migration, no new/changed HTTP endpoint, no Domain/Application/Infrastructure change — the server continues to store the EDL as an opaque, size-capped JSON envelope (Search/Workspaces pattern), so `/api/editor/edits` and its OpenAPI contract are unchanged. All work sits behind the existing `Editor` flag and stays fault-contained to the Editor panel; a reopened edit with an unresolved Sprint-15 source **blocks playback** with a localized message until resolved.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. **No back-end change this sprint.** Unchanged from features 002–023.

**Primary Dependencies**: Existing only — the **Web Audio API** + **`mpg123-decoder`** (already used by the Sprint-9 preview engine and the Sprint-15 waveform decode), Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react. **No new application dependency.** Undo/redo uses a hand-rolled pure history (not `zundo`/`immer`); waveform/playhead/selection render on the existing DPR-aware `<canvas>` / DOM overlays.

**Storage**: **No schema change.** The EDL is persisted exactly as in Sprint 15 — a client-owned, validated, size-capped (`EditDocument`, 32 KB) opaque `jsonb` envelope in `editor.edits` (V10). The envelope evolves to **v2** (adds optional per-segment `polarityInverted`); the server never parses it, so the 32 KB cap and the `/api/editor/edits` contract are untouched. Transport/zoom/selection/track-height/playhead state is **runtime-only** and never persisted (data-model §5).

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** pure modules first — `playbackSchedule` (segment→schedule entries, seek offset, gap→silence, rate scaling, play-around before/after/start/end + bounds clamp), `phaseAnalysis` (L/R correlation on synthetic stereo buffers: in-phase→no flag, inverted→flag), `history` (push/undo/redo, unlimited, reset on New/load, exact-state restore), `zoom` (px-per-second, fit-all, anchor preservation), and the `edlModel` v2 changes (polarity transition, v1→v2 upgrade, round-trip). Then component tests (RTL, Web-Audio engine mocked): transport buttons drive play/pause/stop + playhead + speed; unresolved-segment blocks play; zoom rescales & preserves anchor; scrub follows pointer; selection + 4 play-around modes; undo/redo toolbar; track expand/shrink/reset; phase marker + fix + undo; flag-off. **Back end:** unchanged — no new tests; the existing suites (incl. `EditorEndpointTests`, architecture test) must stay green (zero regression).

**Target Platform**: Evergreen browsers (Web Audio API + Web Worker + Canvas). Unchanged.

**Project Type**: Web application monorepo — this sprint touches **`apps/web/` only** (plus `docs/architecture/` and this feature's specs). No `src/`, `infrastructure/`, `tests/`, or `docs/api/` change.

**Performance Goals**: SC-009 — playback starts and stays in real-time sync, and scrub/zoom respond, within the agreed latency budget at the sample tier with no perceptible UI freeze. This is the sprint's principal risk and the Principle V gate: decode-to-buffer runs off the main thread (reusing the worker path); the schedule computer is O(segments); the playhead clock reads `AudioContext.currentTime` via `requestAnimationFrame`. The **quantitative latency threshold is set by a spike** (research §7) against the standard samples + the long-duration file + the MP2 path before "done".

**Constraints**: Non-destructive (Principle IV) — transport, scrub, and audition only *read* decoded buffers; the phase fix is a reversible flag, never a byte rewrite (FR-006/FR-013/FR-019). Undo/redo restores exact prior EDL state incl. the polarity flag (FR-010). Sample-accurate throughout — playhead, seek, and selection in/out are in sample frames (FR-014). 2× speed is via `AudioBufferSourceNode.playbackRate` (pitch shifts up; pitch-preserving time-stretch is S21). Unresolved source ⇒ playback blocked (FR-025). Behind the `Editor` flag; faults contained (FR-020/FR-021). Visual fidelity to the approved mockup, theme-token-driven, DPR-crisp, dark+light (FR-024).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MPEG1L2) + a phase-inverted **stereo** sample + a long-duration file for the spike; edits of a handful of segments, single track this sprint; playback of the whole arrangement; ≥10 concurrent users unaffected (client-side feature).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 play; US2 zoom/scrub; US3 undo/redo; US4 play-around; US5 track focus + phase) end-to-end in the panel; quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Playback/audition verified against the fixed sample set (PCM/BWF/MP2); the MP2 playback path is an acceptance criterion (SC-001); the spike adds the long file; phase detect/fix uses a phase-inverted **stereo** sample fixture (SC-008) | PASS |
| III | Feature Flags & Zero Regression | Reuses the existing `Editor` flag; no editor surface leaks when off (FR-020); faults contained to the panel and never block browse/import/metadata/search or the shipped S15 bring-in/arrange/save-load (FR-021); no back-end change ⇒ existing suites stay green by construction | PASS |
| IV | Non-Destructive Editing by Default | **This is the sprint that makes the undo/redo clause binding.** The spec carries explicit undo/redo acceptance criteria (US3, FR-010/FR-011, SC-005) — exact-prior-state restore, unlimited within session, resets on New/load. Playback/scrub/phase-fix are read-only/reversible (FR-006/FR-013/FR-019). Auto-save/crash-recovery clause stays deferred to S24 (no in-progress-session-loss capability introduced) | PASS |
| V | Performance Budgets | SC-009 acceptance-tested at the sample tier; a **spike proves real-time playback + scrub + zoom** for the standard samples incl. the long file and MP2, and **sets the latency threshold**, before "done"; decode off-thread, schedule O(n), playhead via rAF | PASS |
| VI | Repository Architecture & API-First | **No HTTP/API change** — the `/api/editor/edits` contract and `docs/api/audiomam-api.openapi.yaml` are unchanged (envelope stays opaque). The EDL **envelope v2** schema is documented in data-model + `contracts/edl-envelope-v2.md`. All code under `apps/`; no `src/`/`infrastructure/` change | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for transport/playback + envelope v2; manual UI checklist before done; explicit "no OpenAPI change" note recorded | PASS |
| VIII | Test-First | Pure modules (schedule, phase, history, zoom, edlModel v2) and component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: **No back-end code changes this sprint.** The persisted contract is unchanged: the `Edit` aggregate still holds an opaque, size-capped `EditDocument`; the server never parses segments, so adding a client-side `polarityInverted` flag inside the envelope needs no Domain/Application/Infrastructure/SQL change and no new test. The architecture test and `EditorEndpointTests` remain green unchanged (zero regression). **No violation.**

**Front-end (constitution-frontend.md + §XV)**: The editor continues to **fill the existing `EditorPanel`**, wiring the inert Sprint-15 `TransportBar` placeholders to a real transport controller and adding a Pause control, a playhead overlay, zoom controls, a selection overlay with play-around actions, undo/redo controls, track-focus controls, and a phase marker/fix affordance — all reusing shared editor blocks and design-system **theme tokens** (no ad-hoc hex), DPR-crisp, correct in dark (default) + light (FR-024). New heavy logic lives in **pure, framework-free engine modules** (`features/editor/engine/`) unit-tested without a DOM; runtime view state (playback/zoom/selection/track-height) lives in a small **Zustand** store (`transportStore`) separate from the edit+history store; the Web-Audio engine is the only side-effecting glue and is injectable/mockable for component tests. Keyboard-operable transport, accessible labels on canvas/controls, en+vi i18n for all new labels. **No violations.**

**Result**: No violations pre-design. Deliberate design choices (client-side Web-Audio playback with no server render; hand-rolled undo history over a library; 2× as pitch-shifting `playbackRate`) are recorded in Complexity Tracking, consistent with research §1 (decode-in-browser) and §10 (extend the pure engine).

## Project Structure

### Documentation (this feature)

```text
specs/024-editor-transport-audition/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (EDL envelope v2 + runtime view state)
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── edl-envelope-v2.md             # Client-owned EDL envelope v2 schema + v1→v2 upgrade (no HTTP change)
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits. **All under `apps/web/`** — no `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change this sprint.

```text
apps/web/src/features/editor/
├── engine/playbackSchedule.ts        # NEW pure TS: (Edl, startFrames, rate) → ScheduleEntry[]
│                                      #   {sourceFileId, whenSeconds, offsetSeconds, durationSeconds};
│                                      #   seek offset, gap→silence, rate scaling, edit-end clamp;
│                                      #   play-around range math (before/after/start/end + clamp)
├── engine/playbackEngine.ts          # NEW Web-Audio glue (side-effecting, injectable): decode+cache
│                                      #   AudioBuffers (reuse decodeToChannels), schedule sources,
│                                      #   playhead clock via AudioContext.currentTime + rAF, seek,
│                                      #   playbackRate 1×/2×, one-channel polarity invert for flagged
│                                      #   segments, stop-at-unresolved; play/pause/stop/scrub handles
├── engine/phaseAnalysis.ts           # NEW pure TS: stereo L/R correlation → isInverted (FR-018)
├── engine/history.ts                 # NEW pure TS: unlimited past/future snapshot stack; push/
│                                      #   undo/redo/reset; exact-state restore (FR-010/011/012)
├── engine/edlModel.ts                # EDIT: EDL_VERSION 1→2; optional Segment.polarityInverted;
│                                      #   setSegmentPolarity transition; parse upgrades v1→v2
├── editorSchemas.ts                  # EDIT: Zod envelope v2 (optional polarityInverted); accept v1
├── editorStore.ts                    # EDIT: wire history (snapshot on each EDL-mutating action;
│                                      #   undo/redo actions); setSegmentPolarity; keep dirty/flags
├── transportStore.ts                 # NEW Zustand: runtime view state — playback status, playhead
│                                      #   frames, rate (1×/2×), selection in/out, zoom pxPerSecond,
│                                      #   expandedTrackIndex; NOT persisted (data-model §5)
├── TransportBar.tsx                  # EDIT: wire Play/Pause/Stop + seek + 1×/2× speed to the engine/
│                                      #   store (add Pause control; Record stays inert → S19)
├── EditTimeline.tsx                  # EDIT: pxPerSecond from zoom store; click-to-seek; scrub gesture;
│                                      #   host Playhead + SelectionOverlay; expanded-track heights
├── EditorRuler.tsx                   # EDIT: variable pxPerSecond; click/drag to seek + set selection
├── SegmentBlock.tsx                  # EDIT: pxPerSecond from zoom (drop the fixed const default);
│                                      #   phase marker badge + polarity-applied indicator
├── Playhead.tsx                      # NEW: DPR-crisp playhead line overlay tracking playheadFrames
├── SelectionOverlay.tsx              # NEW: selection region highlight + play-around action buttons
├── ZoomControls.tsx                  # NEW: zoom in / out / fit-all (anchor-preserving)
├── UndoRedoControls.tsx              # NEW: undo / redo buttons (or folded into EditToolbar.tsx)
├── TrackFocusControls.tsx            # NEW: expand active track / reset heights
└── PhaseFixAction.tsx                # NEW: phase marker affordance + apply/undo polarity fix

apps/web/src/i18n/locales/{en,vi}.json # EDIT: transport (play/pause/stop/seek/speed), zoom, scrub,
                                       #   selection + play-around, undo/redo, track focus, phase
                                       #   detect/fix, "playback blocked — unresolved source" message

apps/web/tests/editor/
├── playbackSchedule.test.ts          # NEW: schedule entries, seek, gap→silence, rate, play-around+clamp
├── phaseAnalysis.test.ts             # NEW: in-phase→no flag; inverted→flag (synthetic stereo buffers)
├── history.test.ts                   # NEW: 5+ ops undo→exact prior; redo→final; unlimited; reset
├── zoom.test.ts                      # NEW: pxPerSecond, fit-all, anchor preservation
├── edlModelV2.test.ts                # NEW: polarity transition; v1→v2 upgrade; serialize/parse round-trip
├── transport.test.tsx               # NEW: play/pause/stop + playhead + 1×/2×; unresolved blocks play
├── zoomScrub.test.tsx               # NEW: zoom rescales/preserves anchor; scrub follows pointer
├── undoRedo.test.tsx                # NEW: toolbar undo/redo across bring-in/move/remove/New/phase
└── trackFocusPhase.test.tsx         # NEW: expand→others shrink→reset; detect+mark; fix; undo fix

docs/architecture/overview.md          # EDIT: editor transport/playback engine + EDL envelope v2 note;
                                       #   explicit "no OpenAPI/schema change this sprint"
```

**Structure Decision**: One seam, on the front end. **Playback, audition, undo/redo, zoom, selection, and phase logic are all client-side**, isolated as **pure engine modules** (schedule, phase, history, zoom) that unit-test without a DOM, plus one thin **Web-Audio glue** module that is the only side-effecting, injectable/mockable piece. Runtime view state (playback/zoom/selection/track height) lives in a **`transportStore`** distinct from the edit+history state in `editorStore`, so view churn never dirties the edit. This matches research §1 (decode-in-browser, reuse the proven path) and §10 (extend the pure engine rather than adopt a library). Because nothing on the server interprets the EDL, adding the persisted `polarityInverted` flag is a **client-only envelope v2** change — **no migration, no endpoint, no Domain/back-end code, no OpenAPI change** — which is why the whole sprint lands under `apps/web/`.

## Complexity Tracking

> Three deliberate design choices, each consistent with the shipped decode-in-browser decision (research §1) and the pure-engine mandate (§10).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Client-side Web-Audio playback engine** (schedule + play the EDL in the browser), no server-side audio render. | The editor is browser-first (constitution: Web is the primary editing surface); the decoded buffers already exist from the Sprint-9/15 decode path, and only the client knows the runtime arrangement/selection/rate. A server render would duplicate decode, add an endpoint + streaming, and still not lower the interaction latency. | A server "render the EDL to a stream" endpoint would add a whole API/streaming surface unused until export (S22/S26), and could not make scrub/seek feel real-time. It is the right move only when the server must produce the audio (export), and can be added then without touching the front-end engine. |
| **Hand-rolled pure undo/redo history** (snapshot past/future of the editable EDL), not `zundo`/`immer`. | The EDL is already immutable (each transition returns a new `Edl` with structural sharing), so a ~40-line pure past/future stack gives exact-state restore, unlimited depth, and reset-on-load, fully unit-tested — and keeps the "no new application dependency" line. | `zundo` (Zustand temporal middleware) + `immer` add two dependencies and a middleware layer to reproduce what the pure immutable model already enables; harder to unit-test the exact-restore guarantee (Principle IV) in isolation. Reconsider only if temporal features (grouping, throttling) are later needed. |
| **2× playback via `AudioBufferSourceNode.playbackRate`** (pitch shifts up), not pitch-preserving time-stretch. | "Play at 2×" for review only needs faster playback; `playbackRate` is a built-in, zero-cost, sample-accurate way to do it and keeps the schedule math trivial (scale `when`/`duration`). | Pitch-preserving time-stretch is a DSP feature explicitly scheduled for **S21** (time-stretch/level processing); pulling it in now would add real DSP complexity for a review-speed control that does not need it. |
