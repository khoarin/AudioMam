# Implementation Plan: Editor Segment Editing — Cut / Copy / Paste & Advanced Ops

**Branch**: `026-editor-segment-editing` (spec directory `026-editor-segment-editing`) | **Date**: 2026-07-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/026-editor-segment-editing/spec.md`

## Summary

Sprint 18 gives the Sprint-15/16/17 editor its **everyday segment-editing operations**. Across five prioritized stories: **(US1) cut / copy / paste / delete** — copy the segment selection to a runtime clipboard, cut (copy + remove) as one undoable op, **delete** (remove without touching the clipboard), and paste the clipboard as new segments anchored in **time at the playhead** while **preserving each segment's original track index** (rigid group, whole-group snap); **(US2) split** — divide the segment under the playhead on the active track into two adjacent segments over the same source with divided in/out offsets, seamless and undoable; **(US3) trim-silence** — tighten each selected segment to its audible content by adjusting its in/out offsets, treating audio below a **fixed −60 dBFS** threshold as silence (leading/trailing only); **(US4) lock** — lock/unlock the current selection (batch) so a locked segment is protected from move/cut/delete/split/trim/rename/recolor, enforced in the pure model; **(US5) rename & recolor** — a single-segment custom **name** and a batch **color** from a fixed design-system palette. Every EDL-mutating op is undoable to exact prior state (Sprint-16 history, Principle IV) and non-destructive (source bytes never change).

Technical approach — **evolve the pure EDL engine to envelope v4; add pure segment-editing operations and a pure silence scanner; keep the clipboard runtime; reuse Sprint-16 history and playback untouched.** `edlModel.ts` bumps to **envelope v4** (each `Segment` gains optional `name`, `color`, `locked`) and grows pure ops — `splitSegment`, `removeSegments` (batch, skip locked), `pasteSegments` (new ids, original tracks, playhead anchor, whole-group snap), `applyTrimSilence`/`setSegmentBounds`, `setSegmentName`, `setSegmentColor` (batch), `setSegmentLocked` (batch) — with a **lock guard** so mutating ops refuse/skip locked segments. Silence detection is a new pure **`engine/silence.ts`** (`scanSilenceBounds(samples, thresholdDb)` → first/last audible frame) fed the already-decoded channel data by the store, so the amplitude math is unit-tested without a DOM. The runtime **clipboard** lives in a new small **`clipboardStore`** (Zustand, view-only — never persisted, never on the undo stack), exactly like Sprint-17's `selectionStore`. Every EDL-mutating operation routes through the existing `editorStore` `commit()` so it lands on **Sprint-16 undo/redo** (exact-prior-state restore, Principle IV). **Playback is unchanged this sprint**: `name`/`color`/`locked` are non-audio, and split/paste/delete only change which segments exist — `buildSchedule` already iterates every segment, so no schedule/engine change is needed. **This is a front-end-only sprint**: no database migration, no new/changed HTTP endpoint, no Domain/Application/Infrastructure change — the server continues to store the EDL as an opaque, size-capped JSON envelope, so `editor.edits` (V10), `/api/editor/edits`, and its OpenAPI contract are unchanged. All work sits behind the existing `Editor` flag and stays fault-contained to the Editor panel.

## Technical Context

**Language/Version**: Front end React 19 + TypeScript (Vite) under `apps/web`. **No back-end change this sprint.** Unchanged from features 002–025.

**Primary Dependencies**: Existing only — the **Web Audio API** + **`mpg123-decoder`** (Sprint-9 preview / Sprint-15 waveform / Sprint-16 playback) for the decoded channel data that trim-silence scans, Zustand, TanStack Query, Zod, react-i18next, shadcn/ui, lucide-react. **No new application dependency.** Segment-editing ops, the silence scanner, and clipboard placement are hand-rolled pure TS; undo/redo reuses the Sprint-16 pure `history.ts`.

**Storage**: **No schema change.** The EDL persists exactly as in Sprint 15–17 — a client-owned, validated, size-capped (`EditDocument`, 32 KB) opaque `jsonb` envelope in `editor.edits` (V10). The envelope evolves to **v4** (each `Segment` gains optional `name`, `color`, `locked`); the server never parses it, so the 32 KB cap and the `/api/editor/edits` contract are untouched. A realistic multi-segment, multi-track edit stays far under 32 KB. Segment selection, the lasso rectangle (S17), the clipboard, and all transport/zoom/track-height state remain **runtime-only** and are never persisted.

**Testing**: Test-first (Principle VIII). **Front end (Vitest/RTL):** pure modules first — `edlModel` v4 (`splitSegment` divide + guards + locked-blocked; `removeSegments` batch + skip-locked; `pasteSegments` new ids + original tracks + playhead anchor + whole-group snap + name/color carried + locked=false; `setSegmentName`/`setSegmentColor`/`setSegmentLocked` batch; lock guard on move/trim/split; `applyTrimSilence`; v3→v4 upgrade; round-trip) and `silence` (`scanSilenceBounds`: leading/trailing trim at −60 dBFS, all-silent, already-tight, stereo). Then component tests (RTL, Web-Audio engine mocked): cut/copy/paste + delete-keeps-clipboard + undo; split at playhead + seamless + undo; trim-silence over a selection with mocked samples + source unchanged + undo; lock blocks each op + batch lock + persist + undo; rename single + recolor batch + palette tokens + persist + undo; shortcuts (cut/copy/paste/delete/split) + flag-off/focus guard. **Back end:** unchanged — no new tests; existing suites (incl. `EditorEndpointTests`, architecture test) stay green (zero regression).

**Target Platform**: Evergreen browsers (Web Audio API + Web Worker + Canvas/DOM). Unchanged.

**Project Type**: Web application monorepo — this sprint touches **`apps/web/` only** (plus `docs/architecture/` and this feature's specs). No `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change.

**Performance Goals**: SC-010 / FR-025 — every editing operation stays responsive on a **≥8-populated-track** edit (the Sprint-17 load target) at the sample-media tier with no perceptible UI freeze. Model ops are O(segments); the silence scan is O(frames) over one segment's window; clipboard placement is O(clipboard × segments-on-target-track). No new playback load (engine unchanged).

**Constraints**: Non-destructive (Principle IV) — cut/paste/delete, split, trim-silence, lock, rename, recolor only change EDL state; nothing rewrites source bytes (FR-010/FR-017/FR-018). New EDL-mutating ops are undoable to exact prior state via Sprint-16 history (FR-018); the clipboard is runtime and never on the undo stack (FR-005). Sample-accurate throughout — split points and trim bounds stay in sample frames. Overlap on paste/split snaps to nearest legal position (Sprint-17 rule). Trim silence threshold fixed at −60 dBFS. Behind the `Editor` flag; faults contained (FR-019/FR-020). Visual fidelity to the approved mockup, theme-token-driven (segment label + fixed color palette + locked indicator), DPR-crisp, dark+light (FR-024).

**Scale/Scope**: Small tier carried forward — standard sample set (PCM/BWF/MPEG1L2), including a take with leading/trailing silence for the trim check, arranged across **≥8 tracks** for the editing/lock/perf checks; edits of a handful of segments per track; ≥10 concurrent users unaffected (client-side feature).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Five prioritized stories, each demoable alone (US1 cut/copy/paste/delete; US2 split; US3 trim-silence; US4 lock; US5 rename/recolor) end-to-end in the panel; quickstart documents a manual scenario per story | PASS |
| II | Standard Sample Media | Editing, lock, and rename/recolor verified against the fixed sample set (PCM/BWF/MP2); trim-silence uses a standard take with leading/trailing silence; cut→paste content/length verified against the samples (SC-001–004) | PASS |
| III | Feature Flags & Zero Regression | Reuses the existing `Editor` flag; no editing surface leaks when off (FR-019); faults contained to the panel and never block browse/import/metadata/search or the shipped S15/S16/S17 surfaces (FR-020); no back-end change ⇒ existing suites stay green by construction (SC-008) | PASS |
| IV | Non-Destructive Editing by Default | Core mandate honored — cut/paste/delete/split/trim/lock/rename/recolor live in the EDL, media untouched (FR-010/FR-017/FR-018); trim-silence adjusts offsets only, split divides offsets over the same source. The **undo/redo clause is binding (since Sprint 16)**: every new EDL-mutating op routes through Sprint-16 history for exact-prior-state restore (FR-018, SC-001/003/004/005/006); copy/clipboard/selection excluded from the stack (FR-005). Auto-save/crash-recovery clause stays deferred to S24 | PASS |
| V | Performance Budgets | SC-010 re-tested against the **≥8-track** Sprint-17 load target; model ops O(segments), silence scan O(frames/segment); **no new playback load** (engine unchanged) | PASS |
| VI | Repository Architecture & API-First | **No HTTP/API change** — `/api/editor/edits` and `docs/api/*.openapi.yaml` unchanged (envelope stays opaque). The EDL **envelope v4** schema is documented in data-model + `contracts/edl-envelope-v4.md`. All code under `apps/`; no `src/`/`infrastructure/` change | PASS |
| VII | Living Documentation | research/data-model/quickstart produced; `docs/architecture/overview.md` updated for segment editing + envelope v4; manual UI checklist before done; explicit "no OpenAPI/schema change" note recorded | PASS |
| VIII | Test-First | Pure modules (edlModel v4, silence) and component tests written red before implementation, ordered per story | PASS |

**Back-end (constitution-csharp-backend.md)**: **No back-end code changes this sprint.** The persisted contract is unchanged: the `Edit` aggregate still holds an opaque, size-capped `EditDocument`; the server never parses segments, so adding client-side per-segment `name`/`color`/`locked` inside the envelope needs no Domain/Application/Infrastructure/SQL change and no new test. The architecture test and `EditorEndpointTests` remain green unchanged (zero regression). **No violation.**

**Front-end (constitution-frontend.md + §XV)**: The editor continues to **fill the existing `EditorPanel`**, extending the Sprint-15/16/17 timeline with a per-segment editing surface (context actions / inline controls for cut/copy/paste/delete/split/trim/lock/rename/recolor), a **segment label**, a **fixed segment-color palette** (theme tokens — no ad-hoc hex, §XV), and a **locked indicator** — all reusing shared editor blocks and design-system theme tokens, DPR-crisp, correct in dark (default) + light (FR-024). New logic lives in **pure, framework-free engine modules** (`features/editor/engine/`) unit-tested without a DOM; the runtime clipboard lives in a small **Zustand** `clipboardStore` separate from the edit+history store, the Sprint-17 `selectionStore`, and the Sprint-16 `transportStore`. Keyboard-operable editing actions, accessible labels, en+vi i18n for all new labels. **No violations.**

**Result**: No violations pre-design. Deliberate design choices (lock enforced in the pure model; trim-silence split into a pure scanner + pure offset-apply; paste preserves original tracks with a whole-group snap) are recorded in Complexity Tracking, consistent with research §1–§4.

## Project Structure

### Documentation (this feature)

```text
specs/026-editor-segment-editing/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (EDL envelope v4 + runtime clipboard state)
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── edl-envelope-v4.md             # Client-owned EDL envelope v4 schema + v3→v4 upgrade (no HTTP change)
├── checklists/
│   └── requirements.md                # Spec quality checklist (from /speckit-specify, clarified)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

**Bold** = new; the rest are edits. **All under `apps/web/`** — no `src/`, `infrastructure/`, `tests/` (back-end), or `docs/api/` change this sprint.

```text
apps/web/src/features/editor/
├── engine/edlModel.ts                # EDIT: EDL_VERSION 3→4; Segment.name/color/locked (optional);
│                                      #   splitSegment (divide offsets; guards; locked-blocked);
│                                      #   removeSegments (batch, skip locked); pasteSegments (new ids,
│                                      #   original tracks, playhead anchor, whole-group snap, name/color
│                                      #   carried, locked=false); applyTrimSilence/setSegmentBounds;
│                                      #   setSegmentName; setSegmentColor (batch); setSegmentLocked (batch);
│                                      #   lock guard on move/split/trim/delete/rename/recolor; parse v1/2/3 → v4
├── engine/silence.ts                 # NEW pure TS: scanSilenceBounds(samples, thresholdDb=-60) →
│                                      #   { firstAudibleFrame, lastAudibleFrame }; all-silent / already-tight handling
├── engine/clipboard.ts               # NEW pure TS: toClipboard(edl, refs) → normalized payload (relative
│                                      #   time + original trackIndex, name/color carried); placePaste(...) helper
├── editorSchemas.ts                  # EDIT: segmentSchema + optional name (≤120)/color (palette token)/locked;
│                                      #   version union 1|2|3|4 (accept v1/v2/v3 stored docs)
├── editorStore.ts                    # EDIT: wire history-committed actions — copySelection, cutSelection,
│                                      #   deleteSelection, paste, splitAtPlayhead, trimSilenceSelection,
│                                      #   renameSegment, recolorSelection, setSelectionLocked; prune selection after
├── clipboardStore.ts                 # NEW Zustand: runtime clipboard payload; copy(edl,refs)/clear/hasContent;
│                                      #   never persisted, never on the undo stack; reset on New/load
├── useEditorShortcuts.ts             # EDIT: add cut/copy/paste/delete/split shortcuts; Editor-flag + focus guarded
├── EditTimeline.tsx                  # EDIT: wire clipboard/split/trim/lock/rename/recolor gestures; paste + split
│                                      #   at the playhead on the active track
├── SegmentBlock.tsx                  # EDIT: render segment name label, custom color (theme token), locked
│                                      #   indicator; host the per-segment editing actions
├── SegmentActions.tsx                # NEW: per-segment/selection action surface (context menu / inline) —
│                                      #   cut, copy, delete, split, trim-silence, lock/unlock, rename, recolor
├── SegmentColorPicker.tsx            # NEW: fixed design-system segment-color palette swatches (no free-form hex)
└── SegmentRenameField.tsx            # NEW: single-segment rename input (label edit)

apps/web/src/i18n/locales/{en,vi}.json # EDIT: cut/copy/paste/delete, split, trim silence, lock/unlock,
                                       #   rename, recolor, palette color names, locked-feedback, shortcut hints

apps/web/tests/editor/
├── edlModelV4.test.ts                # NEW: split divide + guards + locked-blocked; removeSegments batch + skip
│                                      #   locked; pasteSegments (ids/tracks/anchor/snap/attrs/unlock); setSegmentName
│                                      #   /Color/Locked batch; lock guard on move/trim; v3→v4 upgrade; round-trip
├── silence.test.ts                   # NEW: scanSilenceBounds — leading/trailing trim at −60 dBFS; all-silent;
│                                      #   already-tight; stereo peak
├── clipboard.test.tsx                # NEW: cut/copy/paste + delete-keeps-clipboard + undo; paste anchors at
│                                      #   playhead, preserves original tracks, snaps
├── split.test.tsx                    # NEW: split at playhead → two adjacent segments; seamless; independent; undo
├── trimSilence.test.tsx              # NEW: trim over a selection (mocked samples); source unchanged; batch; undo
├── lock.test.tsx                     # NEW: locked blocks move/cut/split/trim/delete/rename/recolor; batch lock;
│                                      #   persist + undo
├── renameRecolor.test.tsx            # NEW: rename single; recolor batch (palette token); persist; undo
└── shortcuts.test.tsx                # NEW: cut/copy/paste/delete/split shortcuts fire store actions; flag-off/focus guard

docs/architecture/overview.md          # EDIT: editor segment editing (cut/copy/paste/delete, split, trim, lock,
                                       #   rename/recolor) + envelope v4 note; explicit "no OpenAPI/schema change"
```

**Structure Decision**: One seam, on the front end — the same seam as Sprint 16/17. **All segment-editing logic is client-side**, isolated as **pure engine modules** (`edlModel` v4 ops, `silence` scanner, `clipboard` placement) that unit-test without a DOM, plus edits to the existing timeline/segment components for the editing surface. The runtime **clipboard** lives in a new **`clipboardStore`** distinct from the edit+history (`editorStore`), the selection (`selectionStore`), and the transport/view (`transportStore`) stores, so clipboard churn never dirties the edit or touches the undo stack. Because nothing on the server interprets the EDL, adding per-segment `name`/`color`/`locked` is a **client-only envelope v4** change — **no migration, no endpoint, no Domain/back-end code, no OpenAPI change** — which is why the whole sprint lands under `apps/web/`. **The Sprint-16 playback engine is untouched**: the new attributes are non-audio and split/paste/delete only change the segment set the schedule already iterates.

## Complexity Tracking

> Four deliberate design choices, each consistent with the clarified spec and the pure-engine mandate (research §1–§4).

| Choice | Why | Simpler / Alternative Rejected Because |
|--------|-----|-------------------------------------|
| **Lock enforced in the pure model** (mutating ops skip/refuse locked segments; batch ops filter locked members) rather than guarded only in the UI. | The spec makes "locked blocks edit" a hard, testable invariant (FR-013, SC-005). Enforcing it in `edlModel` means the guarantee can't be bypassed by any caller and is unit-tested without a DOM. | UI-only guards leave the invariant unprovable in the engine tests and duplicable across every call site; a locked segment could still be mutated by a code path that forgets the check. |
| **Trim-silence split into a pure scanner (`silence.ts`) + a pure offset-apply (`edlModel`)**, with the store feeding decoded samples. | Silence detection is amplitude math over the already-decoded channel data; isolating it as `scanSilenceBounds(samples, thresholdDb)` makes the −60 dBFS/edge/all-silent logic unit-testable with synthetic buffers (Principle VIII), while `applyTrimSilence` stays a pure frame op. | Analyzing inside the component ties the DSP to the DOM and the Web-Audio decode (untestable); baking the scan into `edlModel` would force the pure model to depend on decoded audio buffers, breaking its frame-only purity. |
| **Paste preserves each segment's original track index** (time-anchored at the playhead), with a **whole-group snap**. | Clarified paste semantics: segments return to the lanes they came from, shifted in time to the playhead; the group snaps as a unit so no member overlaps (predictable, needs no track creation). | Re-basing to the active track needs track-creation logic and surprises users; flattening onto one lane loses the multi-track arrangement; per-segment independent snapping can deform the pasted group's spacing. |
| **Clipboard as a separate runtime `clipboardStore`** (not persisted, not on undo). | Mirrors Sprint-17's `selectionStore`: cut/paste mutate the edit (undoable) but the clipboard buffer itself is transient view state, so copy never dirties the edit and delete leaves the clipboard intact (FR-005, clarified). | Putting the clipboard in the EDL churns the document and pollutes undo; putting it in `editorStore` couples buffer churn to the edit's dirty/undo state; reusing `selectionStore` conflates "what's selected" with "what's on the clipboard". |
