# Phase 0 Research: Editor Export — Render the Current Edit to a Deliverable Audio File

**Feature**: 029-editor-export | **Date**: 2026-07-11 | **Spec**: [spec.md](spec.md)

This feature has one genuinely new capability — **flattening the editor's EDL into a single audio file and delivering it** — but almost all of the delivery machinery already exists (feature 019). The research below resolves the plan's open feasibility/HOW items the clarification sessions deferred, and pins how to reuse the existing playback and delivery code so the increment stays DRY.

---

## §1. Client-side EDL render via OfflineAudioContext (Principle V spike)

**Decision**: Render the flattened master **in the browser** with an `OfflineAudioContext`, replicating the Sprint-16 playback node graph exactly, then encode to 16-bit PCM WAV with the existing pure `wavEncoder.encodeWav`. The render reuses the **pure** schedule (`playbackSchedule.buildSchedule` / `trackOutputGains`) so the mixdown is identical to what the transport plays (FR-002, SC-002).

**How the render mirrors playback** (from `engine/playbackEngine.ts`): per segment → `AudioBufferSourceNode(buffer, offset, duration)` at `playbackRate = 1` → **per-track `GainNode(dbToGain(track.outputLevelDb))`** → destination; lanes sum at the destination with **no master gain/limiter/compressor**. Phase-fix is baked at buffer-build time (`toAudioBuffer` inverts the RIGHT channel only when `polarityInverted && channels.length >= 2`). The offline render module reuses this recipe verbatim, substituting `OfflineAudioContext` for the live `AudioContext` and dropping the rAF playhead clock (not needed offline).

- **Length**: `OfflineAudioContext` length (frames) = `editEndFrames(edl)` (end of the last segment across all tracks), at `edl.timeline.sampleRate`. Leading silence before the first segment is included automatically because each segment's `whenSeconds > 0` (span = **frame 0 → end of last segment**, per the clarified leading-silence decision); no trailing silence is added.
- **Determinism**: `startRendering()` returns the full `AudioBuffer`; channels are copied out and handed to `encodeWav`. Because the schedule is pure and rendering is offline, the output is deterministic and byte-reproducible for a given EDL + sources — testable against the standard sample set (Principle II).

**Rationale**: OfflineAudioContext renders faster-than-real-time and reuses the *exact* mix path, so "audibly identical to playback" is structural, not approximated. No new DSP or encoder is introduced.

**Feasibility / go-no-go (Principle V)**: a spike (T0xx) must confirm in-browser render of a representative broadcast-length edit (multiple tracks, the standard sample set) completes well within the **≤10 s** budget (SC-005) and that memory stays bounded near the **2 GiB** cap (§9). If a full-timeline single `OfflineAudioContext` proves too memory-heavy at the cap, the fallback is **chunked rendering** (render fixed windows, stream-append to the WAV) — an implementation detail behind the same module boundary. **Alternatives considered**: (a) server-side render of the EDL — rejected: the server deliberately never parses the EDL envelope (`EditDocument` is opaque, `MaxBytes = 32 KB`) and has no decode/mix stack; moving mix to the server would duplicate the entire playback engine. (b) real-time capture of playback — rejected: slow (1× realtime) and device-bound.

---

## §2. Rendered master → server transcode (why both formats round-trip)

**Decision**: The browser always produces an intermediate **PCM WAV master**; the **server** produces the final rendition for *every* format and destination by reusing `IAudioTranscoder` (`FfmpegAudioTranscoder`). The client uploads the master (multipart); the server transcodes to the chosen `TranscodeFormat` and either streams it back (download) or writes it to the drop-folder (watch folder).

**Rationale**:
- **MP3** requires an encoder the browser doesn't have → must reach FFmpeg regardless.
- **Broadcast WAV** in this platform is specifically `pcm_s16le -write_bext 1` (a BWF with a `bext` chunk), which `wavEncoder` does **not** produce (it writes a plain 44-byte RIFF/PCM header). Routing the WAV master through FFmpeg yields the *same* canonical Broadcast WAV feature 019 defines — one definition, one code path.
- Fully DRY: adding a future format = one `TranscodeFormat` value + FFmpeg args (FR-006, SC-007), zero new client encoders.

**Alternatives considered**: short-circuit the **WAV download** entirely client-side (serve the plain PCM WAV the browser already holds, no server round-trip). Rejected as the default because it **forks the "Broadcast WAV" definition** (plain PCM vs bext-BWF) and duplicates a WAV writer; the up+down round-trip is acceptable within the typical-edit budget, and the 2 GiB worst case is a bounded edge, not the common path. This optimization can be revisited post-spike if large-master round-trips threaten the budget — it does not change the contract.

---

## §3. Channel layout & clipping fidelity (match playback)

**Decision (channel layout, FR-013)**: The master is **stereo** iff any contributing source is stereo **or** any placed segment carries a phase-fix; otherwise **mono**. Determined by inspecting the decoded sources + segment `polarityInverted` flags before creating the `OfflineAudioContext` with that channel count. Mono sources feeding a stereo master use Web Audio's default mono→stereo up-mix (identical copy to L and R = "duplicate to both"), matching playback. A mono master occurs only when every source is mono and no phase-fix exists, so no down-mix ever happens (consistent with feature 027's "no needless up/down-mix").

**Decision (clipping, FR-002)**: The mix **sums straight and hard-clips at full scale** — exactly the engine's behavior, realized by `encodeWav`'s `toInt16` clamp to [-1, 1]. No normalization/limiting/loudness processing (out of scope, feature 021+). Avoiding clipping is the user's responsibility via per-track levels.

**Rationale**: Both choices fall out of "faithful to playback"; they add no DSP and keep SC-002 a straightforward equality check against the transport.

---

## §4. Delivery reuse — endpoints, transcoder, watch-folder store

**Decision**: Add **two new Editor-flag-gated endpoints** under the existing `/api/editor` group (`EditorEndpoints.cs`, same `Guard`/`OwnerId(ctx, users)` pattern), each accepting the uploaded master as a streamed multipart part:

1. `POST /api/editor/exports/download` — multipart (`master` WAV, `format` = `mp3|bwf`, `name`). Transcodes `source = master stream`, `sourceFormat = MediaFormat.PcmWav`, `target = Mp3|BroadcastWav`; returns the rendition stream (`Results.Stream`, `enableRangeProcessing` off) with `Content-Disposition: attachment; filename*=UTF-8''<encoded>` using the existing filesystem-safe base-name sanitizer (extracted from `DownloadFile.SafeBaseName`). **Not audited.**
2. `POST /api/editor/exports/watch-folder` — multipart (`master` WAV, `format`, `name`, optional `editId`). Fail-fast `IWatchFolderExportStore.EnsureWritableAsync` **before** transcoding; transcode; `WritePairAsync(baseName, rendition.Content, rendition.FileExtension, xml, ct)` (atomic staging→promote, media-first/XML-last, unique base name via the existing UTC-timestamp scheme); returns a **new** `EditExportResultDto(exportedAs, format)` (contract schema `EditExportResult`). This is **not** feature 019's `ExportResultDto` — that DTO's `format` enum is `[bwf, pcm_wav]`, whereas editor export needs `[mp3, bwf]`, so a distinct DTO/schema is required. **Audited** (§5) when `editId` resolves to an edit the actor owns.

**Reused as-is** (no change): `IAudioTranscoder`/`FfmpegAudioTranscoder` (incl. the currently-dormant `Mp3` branch, now activated), `IWatchFolderExportStore`/`FileSystemWatchFolderExportStore` (atomicity, unique naming, probe), `TranscodeFailedException`→422 / `ExportSinkUnavailableException`→503 problem mapping, `TranscodeOptions`/`WatchFolderOptions`/`ExportSettings` config, DI singletons in `Program.cs`.

**Flag choice**: gate the new endpoints behind **`Editor`** (they are an editor capability). The transcoder and watch-folder store are always-registered services, so no `Delivery`-flag dependency is introduced; a watch-folder export simply fails cleanly (503) when the drop-folder is unconfigured/unwritable — which also covers the "watch folder disabled" case without a flag coupling.

**Source rights (FR-010)**: the export endpoints receive an **already-rendered master**, not source ids, so they intentionally do **not** re-verify per-source folder read rights. Enforcement happens **at client decode**: `openEdit`/the editor store resolve each source through the permission-scoped `getFile` (403/404 ⇒ flagged in `unresolvedSourceIds`), so the browser can only render sources the user may read. Consequently the **export orchestration MUST refuse before rendering when the edit has any unresolved/forbidden source** (`unresolvedSourceIds` non-empty) — an inaccessible source yields a clean refusal, never a silently-silent render or exposed content. This satisfies FR-010 by construction while keeping the server endpoints a thin transcode/deliver seam.

**Rationale**: Mirrors feature 019 exactly at the delivery seam while keeping the surface an editor concern. **Alternative considered**: reuse 019's `/files/{id}/export` — rejected: it is bound to a stored `FileEntry` (loads media by file id, builds the sidecar from catalog metadata); an edit has neither a media row nor catalog metadata.

---

## §5. Audit surface — new Editor-context edit history (migration V11)

**Decision**: FR-008 records watch-folder exports **on the saved edit's own history**. Saved edits (`Edit` aggregate, `editor.edits` V10) currently have **no history surface** — save is an in-place UPSERT with only `created_at`/`updated_at`. So this feature **adds** one, mirroring the catalog's append-only `FileHistoryEntry` pattern inside the Editor bounded context:

- **Domain**: `EditHistoryEntry` (immutable; `EditId`, `UserId actor`, `DateTimeOffset at`, `EditHistoryKind kind` with an `Exported` member, opaque detail `{ exportedAs, format, destination }`) + `IEditHistoryRepository.AppendAsync/ListAsync`.
- **Infrastructure**: Dapper `EditHistoryRepository`; **migration `V11__editor_edit_history.sql`** — table `editor.edit_history` (id, edit_id FK→`editor.edits`, actor_id, kind, detail `jsonb`, created_at), owner-scoped reads.
- **Wiring**: the watch-folder handler appends an `Exported` entry **after** `WritePairAsync` succeeds (pair-first, audit-after — same ordering as 019, so a watcher never sees a pair that failed to audit and an audit never claims a pair that wasn't written), guarded by `editId` present + edit owned by the actor; absent/unsaved ⇒ best-effort skip, export still succeeds (FR-008).

**Scope note**: this surface is needed **only for US2 (watch-folder, P2)**. The **US1 download MVP requires no backend history at all** — it is purely transcode-and-stream. This keeps the P1 slice free of any migration.

**Rationale**: DDD-consistent, minimal, and honors the clarified decision that the export's subject is the edit (not its source files). **Alternatives considered**: (a) log against each source `FileEntry`'s history — rejected by clarification (semantically wrong, noisy); (b) no audit — rejected, violates FR-008.

---

## §6. XML sidecar for edit exports (minimal, edit-derived)

**Decision**: `WritePairAsync` requires a sidecar, and 019's `DaletSidecarWriter` needs a `FileEntry` (title/author/category/…) an edit lacks. Generate a **minimal edit sidecar** — a small `<DaletFile>` with `Name` (the edit name) and a `<Technical>` block (format wire, durationMs, sampleRateHz, channels) read from the rendered master — via a new tiny `EditExportSidecarWriter` (Application/Editor/Mapping), reusing the same `Utf8StringWriter`/`XDocument` escaping approach.

**Rationale**: keeps the atomic media+XML pair mechanism intact (no change to the store) while acknowledging an edit has no catalog metadata. Documented as an intentional, downstream-validated interpretation (like 019's sidecar). The drop-folder is already non-format-uniform per the full-matrix clarification, so downstream consumers must already tolerate both MP3 and BWF and a leaner sidecar.

---

## §7. Progress & cancellation (US3 / FR-011)

**Decision**: Model the export as staged with user-visible state: **decode sources → render (OfflineAudioContext) → upload+transcode → deliver**. Progress is reported per-stage (decode is per-source countable; render is a short indeterminate "Rendering…"; upload uses `fetch` upload progress where available). **Cancel** aborts via an `AbortController` around the fetch and discards the rendered buffer; because a full-edit render is fast and cancellation lands before/around the network round-trip, no partial artifact is delivered (download) or promoted (the watch-folder store stages then promotes atomically, so an aborted request never leaves a consumable pair). The Editor surface stays interactive (render + encode run without blocking input; heavy loops may move to a worker if the spike shows main-thread jank).

**Rationale**: satisfies FR-011/US3 with the tools at hand. `OfflineAudioContext.startRendering()` is not itself mid-cancellable, but it is short; the cancellable cost is the network round-trip. **Alternative**: chunked render with per-chunk cancel — adopt only if the spike shows single-shot render jank at scale.

---

## §8. Feature flag, fault isolation & i18n

**Decision**: Front end behind the existing **`Editor`** flag (`useFeatureFlag('Editor')`, `EditorPanel`); the File ▸ Export menu item (currently `onSelect={noop}` in `EditorMenuBar.tsx`) becomes live and opens the Export dialog. Faults are contained to the Editor panel (existing `EditorErrorBoundary`); a failed export surfaces a clear message and never disturbs browse/import/metadata/search/playback (FR-012). All new strings in `en.json` + `vi.json` (front-end constitution). Back-end endpoints 404 when `Editor` is disabled (existing endpoint filter).

**Rationale**: reuses the established gating and isolation; no new flag.

---

## §9. Size cap enforcement (FR-014)

**Decision**: Before rendering, compute the master size with the existing `wavByteLength(editEndFrames, numChannels)` and **refuse up front** (clear reason, no render, no upload) when it exceeds **2 GiB** (`MAX_TAKE_BYTES`, reused from `engine/recorder.ts`). This is a pure, unit-testable guard identical in spirit to the recording take-limit check.

**Rationale**: consistent with import/record caps; prevents a mid-render out-of-memory failure. The server also enforces a multipart body-size limit as defense-in-depth.

---

## §10. Testing strategy (Principle VIII, test-first)

- **Front end (Vitest/RTL), pure first**:
  - `renderEdit` mix math against a fake/OfflineAudioContext double — schedule reuse, per-track gain applied, phase-fix inverts right only, leading-silence span, mono-vs-stereo layout selection, gap→silence, hard-clip on sum overflow, size-cap refusal (`wavByteLength` > 2 GiB).
  - Component tests (Web Audio + `fetch` mocked): Export dialog format×destination matrix; download triggers a save with correct name/extension; watch-folder shows the result toast; empty-edit disabled/refused; unavailable-source failure; progress + cancel (no artifact); flag-off hides Export.
- **Back end (xUnit/FluentAssertions/NSubstitute + Testcontainers)**, mirroring `ExportFileTests`/`FfmpegTranscoderTests`/`DeliveryDoubles`:
  - Download handler: transcode invoked with `PcmWav`→`Mp3`/`BroadcastWav`; stream + content-type/extension; safe filename (Vietnamese).
  - Watch-folder handler: `EnsureWritableAsync` fail-fast → 503; `WritePairAsync` atomic pair; unique naming; `Exported` audit appended when edit owned, skipped when `editId` absent/foreign; transcode failure → 422; sink failure → 503.
  - `EditHistoryEntry` domain + repository (append/list, owner scope); migration V11 applies.
  - WebApplicationFactory contract tests for both endpoints: multipart happy path, 404 flag-off, 422 transcode-failed, 503 sink-unavailable; architecture test stays green.
- **Sample media (Principle II)**: exported mixdown of an edit built from the standard PCM/BWF/MP2 set plays end-to-end and matches playback; Vietnamese-named edit exports with a safe filename.

---

## Resolved unknowns (from spec "Deferred to planning")

| Deferred item | Resolution |
|---|---|
| MP3 bitrate default | Reuse `Download:Mp3BitrateKbps` (192 kbps CBR) via `TranscodeOptions` — no new config. |
| Editor-flag menu placement | File ▸ Export in `EditorMenuBar` becomes live (was `noop`), opening the Export dialog. |
| Client-side OfflineAudioContext feasibility at 2 GiB | §1 spike; chunked-render fallback behind the same module boundary. |
| Handing the rendered blob to the server transcoder | §2/§4 — multipart upload of the PCM master to two new `/api/editor/exports/*` endpoints; `IAudioTranscoder` reused unchanged. |
| Concurrency (2nd export mid-run) | One export at a time — Export action disabled while an export is in flight (dialog owns the in-flight state); no server coupling. |
