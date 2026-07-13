# Phase 0 Research: Editor Framework & EDL Model

**Feature**: 023-editor-framework-edl | **Date**: 2026-07-09

All spec `[NEEDS CLARIFICATION]` were resolved in the two `/speckit-clarify` sessions (spec §Clarifications). This document records the technical decisions the plan rests on.

---

## §1 — In-browser decode & waveform peaks (reuse the Sprint-9 engine)

**Decision**: Decode source audio entirely in the browser and compute waveform peaks client-side; **no server waveform/peaks endpoint** this sprint (spec clarification Q4).
- **PCM WAV / BWF** → `AudioContext.decodeAudioData` on the ArrayBuffer fetched from the existing Range-capable `GET /api/files/{id}/media` (browsers read BWF as ordinary WAV).
- **MPEG-1 Layer II** → `mpg123-decoder` (WASM, already a dependency, chunked/bounded memory) as proven in `features/catalog/browser/audio/previewEngine.ts`.
- **Peaks** → reduce decoded `Float32Array` channels to **min/max pairs per pixel bucket** at a base resolution; render buckets to the `WaveformCanvas`. Progressive/summarized for long files.

**Rationale**: The decode-in-browser path is already shipped and proven for preview (Sprint 9). Reusing it keeps the sprint dependency-free and honours the constitution's "Web is the primary editing surface / in-browser PoC" mandate. Peaks-in-browser removes a whole server surface (no new endpoint, storage, or cache to design) and keeps the read side a pure client concern.

**Alternatives rejected**: (a) Server-generated peaks endpoint + cached peak files — more to build (API contract + storage + invalidation), premature until server-side render/export (S22/S26); (b) `<audio>`-element sampling — cannot produce accurate amplitude peaks for a waveform.

**Risk / Principle V**: decode + peak-compute + first paint must meet SC-006 (~2 s, no freeze). Mitigation: run decode + peak reduction in a **Web Worker** (`waveformWorker.ts`) so the main thread never blocks; render progressively. **Spike gate** — measure the standard samples plus a long-duration file (all three formats) before "done".

---

## §2 — Sample-accurate time model

**Decision**: The EDL is **sample-accurate** — segment `timelinePositionFrames`, `sourceInFrames`, `sourceOutFrames` are integer **sample frames** (spec clarification Q7). The edit envelope carries a `timeline.sampleRate` (the project rate; default = first brought-in source's `sampleRateHz`). Source offsets are expressed in the **source's own** frames; the UI converts to seconds via each source's `MediaInfo.sampleRateHz` (already on the wire) for display and ruler math.

**Rationale**: Sample frames avoid cumulative rounding drift and prevent a data-model rewrite when trimming (S18) and time/level processing (S21) arrive, where sample accuracy is required. `MediaInfo.sampleRateHz` is already available per source, so no new data is needed.

**Mixed sample rates**: sources with differing rates coexist. This sprint places whole-file segments, so no resampling is required; the timeline ruler renders each segment by converting its own-rate frames to seconds. Actual resampling/rendering across rates is an S16+/S22 concern and is explicitly out of scope here.

**Alternatives rejected**: milliseconds (lossy, needs remodel for sample-accurate editing); a single global sample rate forced on all sources (would require resampling on bring-in — out of scope).

---

## §3 — EDL persistence: client-owned envelope, mirror Workspaces/Search

**Decision**: Persist the EDL as a **client-owned, validated opaque JSON envelope** (`EditDocument` = `document jsonb`) in a new owner-scoped `Editor` bounded context, modelled exactly on the shipped `WorkspaceSnapshot` (V3) and `SearchDefinition` (V9). The Domain guarantees only: well-formed JSON, within a size cap, name unique per owner (→ upsert), per-user cap. The server **never parses segments**.

**Rationale**: Nothing server-side consumes the segment structure this sprint (save/reopen only round-trips it). This is the identical pattern already used twice, keeping one persistence idiom across the codebase and this sprint scoped to *framework + model*. Segment invariants live in the front-end engine where they are unit-tested cheaply.

**Alternatives rejected**: relational `editor.tracks`/`editor.segments` schema now — unused by any server logic until export/virtual-EDL (S22/S26), and would freeze a model that S16–S24 will repeatedly extend. Introduce it later behind the same repository port when the server must interpret the EDL. (Recorded in plan Complexity Tracking.)

---

## §4 — Source references, resolution & permissions (open-time)

**Decision**: A segment references a source by **`catalog.files` id**. The EDL stores only ids (+ frame offsets). On **reopen**, the client resolves each referenced file through the **existing permission-scoped file endpoints**; a source that is deleted, or that the caller may not see, simply **fails to resolve** and its segment is **flagged unresolved** (FR-015) while resolvable segments load normally.

**Rationale**: File ids are stable across rename/move (a rename keeps the same id, so its reference still resolves — no special handling). Resolving at open time (not at save) means permission scoping (FR-019) is enforced by the endpoints already guarding file reads — the editor inherits it for free and the opaque envelope never needs server-side reference validation.

**Alternatives rejected**: validating references at save time (server would have to parse the envelope, breaking §3; and a source can vanish *after* save anyway, so open-time resolution is required regardless).

---

## §5 — Bring-in entry points, append semantics & "New edit"

**Decision**: Every bring-in **appends** a segment; there is no replace-on-open (spec clarification Q5). Entry points reuse existing catalog surfaces — an **"Open in editor / Add to edit"** action on the folder tree, file browser, and search rows, plus **drag-and-drop** of a catalog file onto the editor panel. A new segment lands at **time 0**, snapping forward to the earliest non-overlapping position (Q6). Starting over is an explicit **"New edit"**; loading a saved edit replaces the working edit. No unsaved-changes prompt this sprint (kept minimal).

**Rationale**: A single append rule is simpler to reason about and test than dual open-replaces / add-appends semantics, and matches the roadmap sequencing (precise drop-position placement is S18). Reusing existing row actions/DnD avoids a new selection surface.

**Alternatives rejected**: open-replaces-current (creates a confusing two-mode model); drop-at-pointer (brings S18 positioning forward prematurely).

**Investigation note**: confirm during implementation whether a reusable catalog file drag payload already exists (spec 020 folder-tree file actions); if so, the editor drop zone consumes it, otherwise a minimal DnD payload is added.

---

## §6 — Editor surface: fill the existing panel, reuse shared blocks

**Decision**: Fill the existing **`EditorPanel`** (dock region), replacing the Sprint-3A mock content behind the `Editor` flag, and reuse the shared editor blocks (`WaveformCanvas`, `TrackLane`, `TimelineRuler`, and the `TransportBar` shell). Working-edit state lives in a small **Zustand** store; saved-edit server state via **TanStack Query** hooks with a **Zod**-validated client — mirroring the Search/Workspaces front-end.

**Rationale**: The roadmap says "fill Editor panel"; the shells already exist from Sprint 3A/2. This keeps the UI consistent with the design system (constitution §XV) and reuses tested primitives. Transport controls stay inert this sprint (Sprint 16 owns Play/Seek/Zoom/Undo/Scrub).

**Alternatives rejected**: building the immersive `EditorApp` route first (dock panel is the roadmap target; `EditorApp` can share the same components later); a bespoke waveform component (the `WaveformCanvas` shell already exists for this).

---

## §7 — Feature flag & fault containment

**Decision**: Reuse the existing **`Editor`** flag (already registered in `appsettings.json`, currently on). All `/api/editor/edits` endpoints sit behind the same flag filter as `SearchEndpoints` (**404 when off**). The front-end panel already gates on the `Editor` flag. Editor faults (decode, peaks, add, arrange, save, load) are caught within the panel and surfaced as localized messages, never bubbling to browse/import/metadata/search (FR-018).

**Rationale**: The flag exists and the containment pattern is established; zero new configuration and zero-regression by construction.

---

## §8 — Testing strategy (test-first, Principle VIII)

**Decision**:
- **Pure engine unit tests (Vitest, no DOM)** — `edlModel.test.ts` (append@0 + snap-forward, no-overlap, degenerate/zero-length rejection, frame↔time conversion, mixed sample rates, serialize/parse round-trip) and `waveform.test.ts` (deterministic min/max buckets from a synthetic `Float32Array`). These are the cheapest, highest-value tests and are written red first.
- **Component tests (RTL + MSW)** — bring-in appends & draws, unsupported-format non-destructive error, New-edit clears, drag-in appends, drag-move enforces no-overlap, save→list→reopen restores, missing-source flagged, flag-off.
- **Back-end** — Domain (`EditName`, `EditDocument`, `Edit`), Application use cases, `/api/editor/edits` contract tests (Testcontainers PostgreSQL via the existing API factory), and the architecture assertion extension.

**Rationale**: Pushing invariants into the pure engine makes red-green cycles fast (constitution VIII rationale). The contract tests reuse the established Testcontainers factory; no new test infrastructure.

---

## §9 — Waveform rendering: bespoke canvas + mockup visual fidelity

**Decision**: Render the waveform ourselves on a **device-pixel-ratio-aware `<canvas>`** (`WaveformView.tsx`) driven by the engine's peaks — **no waveform UI library**. Reproduce the approved mockup's look (`docs/mockup/edit-page.html`): a **mirrored min/max amplitude waveform** (thin bars around a horizontal center line) inside a **rounded, tinted segment block** (`.clip` — `border-radius`, colored left/accent edge, translucent tint) with a **name label** bottom-left. All colors come from the shared editor **theme tokens** (`--waveform`, `--clip`/`--clip-selected`, `--editor-surface-*`, `--track`) — never the hardcoded hex the static mockup uses — so it is correct in the **dark (default) and light** editor themes (FR-022, SC-008).

**How the mockup achieves the look** (for reference): `wvOne` draws bars at ~2.6 px pitch, ~1.5 px width, mirrored to `±h*0.36` around the mid-line, fill = accent @ 0.8 alpha, on a DPR-scaled canvas (`cv.width = w*dpr; ctx.scale(dpr,dpr)`); the `.clip` block is `border-radius:6px; overflow:hidden; border-left:3px solid <accent>` over a `rgba(accent,0.10)` tint. Our version keeps the geometry but replaces the **synthetic sine** with **real min/max peak buckets** (§1) and the **hex** with **`oklch` tokens**.

**Rationale**: The popular waveform libraries (wavesurfer.js, Peaks.js) are single-file-centric and want to own decode + playback, which collides with the multi-segment EDL model and the separately-owned engine/transport (S16). A ~100-line token-driven canvas renderer gives full control over the mockup aesthetic and the S16–S18 interactions (zoom, playhead, selection, drag) that are tightly coupled to the sample-accurate engine, and keeps the "no new application dependency" line honest.

**Alternatives rejected**: wavesurfer.js / Peaks.js (single-file model, own playback — wrong shape, §1 already owns decode); BBC `waveform-data` (only a peaks structure — trivial min/max bucketing makes it marginal). Hardcoding the mockup's hex (violates §XV theming; breaks dark/light).

**Performance note**: for the long-file/many-segment path, draw via **`OffscreenCanvas`** transferred to the waveform worker so even rasterization stays off the main thread (supports SC-006). WebGL (PixiJS/regl) is deferred unless S17/S18 profiling shows canvas is the bottleneck — not adopted now.

**Accent per segment**: the mockup gives each track a categorical hue. This sprint is single-track, so segments use the `--clip`/`--waveform` tokens; a categorical accent per track arrives with multitrack (S17) and is display-only (not persisted in the EDL envelope).

## §10 — EDL model: bespoke pure-TypeScript (no timeline library)

**Decision**: Model the EDL as **own pure-TypeScript types + transition functions** in `engine/edlModel.ts` — there is no suitable EDL/timeline library. Validate the persisted envelope with **Zod** (already in the stack); hold the working edit in **Zustand** (already in the stack).

**Rationale**: The model is domain-specific (sample-accurate integer frames, source-id references, no-overlap + snap invariants, versioned envelope) and the constitution wants Domain/Application-style logic framework-free for fast TDD; a pure module unit-tests without a DOM. It will be extended every subsequent editor sprint, so full control beats bending a library.

**Alternatives rejected**: video-editor timeline UI libs (`@xzdarcy/react-timeline-editor`, `animation-timeline-js`, `dnd-timeline`) — impose their own data model + DOM (same mismatch as wavesurfer); interval-tree libs — only pay off at hundreds of segments (premature; linear scan is simpler and faster to reason about now).

**Forward note**: keep S15 updates as plain pure `(edl, action) => edl` functions (no new dependency). When **undo/redo** lands in **Sprint 16**, that is the moment to consider **Immer** (immutable edits) + **zundo** (Zustand temporal middleware); the pure-transition shape makes dropping them in free.

## Summary of decisions

| # | Area | Decision |
|---|------|----------|
| 1 | Decode & peaks | In-browser, reuse Sprint-9 path; peaks in a Web Worker; no server endpoint |
| 2 | Time model | Sample-accurate (frames); project `sampleRate` in envelope; per-source rate for display |
| 3 | Persistence | Client-owned opaque JSON envelope; new `Editor` context mirroring Workspaces/Search |
| 4 | References | By `catalog.files` id; resolve at open time through permission-scoped endpoints; flag unresolved |
| 5 | Bring-in | Always appends; reuse row actions + DnD; segment at time 0 snap-forward; explicit "New edit" |
| 6 | Surface | Fill existing `EditorPanel`; reuse shared blocks; Zustand + TanStack Query + Zod |
| 7 | Flag | Reuse existing `Editor` flag; 404 off; faults contained to the panel |
| 8 | Testing | Pure-engine unit tests first; RTL+MSW components; Testcontainers contract; architecture test |
| 9 | Waveform render | Bespoke DPR-aware canvas; mirrored min/max bars in a rounded tinted block; theme tokens (dark+light); matches mockup (FR-022/SC-008); no waveform lib |
| 10 | EDL model | Bespoke pure-TS types + transitions; Zod validate, Zustand hold; no timeline lib; Immer/zundo deferred to S16 |
