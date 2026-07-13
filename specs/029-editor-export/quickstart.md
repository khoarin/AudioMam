# Quickstart: Editor Export — Render the Current Edit to a Deliverable Audio File

**Feature**: 029-editor-export | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Manual validation scenarios that prove the feature end-to-end (Principle I). One scenario per user story; each is independently demoable. Use the **standard sample set** (PCM / BWF / MPEG-1 Layer II) as sources (Principle II), including a Vietnamese-named edit.

## Prerequisites

- API running with the `Editor` feature flag **on** and FFmpeg on PATH (feature 019 requirement; `Ffmpeg:Path`).
- For US2: `Export:DropFolder` configured and writable (feature 019 config), and migration **V11** applied.
- Web client running (`apps/web`); signed in.
- An edit open on the timeline built from sample media: **≥2 tracks**, several segments, at least one **per-track level change**, one **phase-fixed** stereo segment, and a **gap** (so leading/inter-segment silence is exercised). Save it once (so US2 audit has a target); also keep an **unsaved** variant for the best-effort-audit check.

## US1 — Download the current edit as a finished file (P1, MVP)

1. Click the **Export button** in the editor toolbar (next to Save), or **File ▸ Export** (now live) → the Export dialog opens. (Both entry points open the same dialog; the toolbar button is disabled when the edit is empty.)
2. Choose **Format = MP3**, **Destination = Download** → Export.
3. **Expect**: a progress indication, then a browser download named after the edit with a `.mp3` extension; it **plays end-to-end** in an external player at the edit's **full timeline duration** (leading silence included), and **sounds identical** to editor playback (levels, phase-fix, gaps as silence).
4. Repeat with **Format = Broadcast WAV** → a `.wav` file downloads and plays identically (uncompressed).
5. **Vietnamese name**: rename the edit to include diacritics, export → the download filename carries the name safely (no corruption, filesystem-safe).
6. **Empty edit** (remove all segments) → Export is disabled / refused with a clear reason; nothing is produced.
7. **Unavailable source** (an edit referencing a source you can't read / whose media is missing) → export fails cleanly with a specific message; no partial file.

**Automated coverage**: `renderEdit.test.ts` (mix/layout/clip/silence/size-cap), `exportDialog.test.tsx` (format matrix, save name/ext, empty/unavailable), `ExportEditDownloadTests` (transcode PcmWav→Mp3/BWF, filename), `ExportEditEndpointTests` (multipart 200, 404 flag-off, 422).

## US2 — Export the current edit to the watch folder (P2)

1. **File ▸ Export** → choose **Format = Broadcast WAV**, **Destination = Watch folder** → Export.
2. **Expect**: a success toast naming the written base name; the **drop-folder** receives a complete, **uniquely-named** media + XML pair that plays end-to-end at the expected duration; re-exporting writes a **second** pair (never overwrites).
3. **Audit**: the saved edit's history shows an **Exported** event with the acting user, time, format, and destination; the edit and all sources are **unchanged**.
4. **Full matrix**: repeat with **Format = MP3** → an `.mp3` artifact is written to the drop-folder (MP3→watch-folder is allowed).
5. **Unsaved edit** → the artifact is still written correctly; no audit event is required (best-effort), and the export does **not** fail.
6. **Sink unavailable** (point `Export:DropFolder` at an unwritable path) → export fails fast with a clear message **before** transcoding; **nothing partial** is left in the drop-folder; no audit event.

**Automated coverage**: `ExportEditToWatchFolderTests` (fail-fast 503, atomic pair, unique name, audit append/skip, transcode 422), `EditHistoryEntryTests` + `EditHistoryRepository` (append/list, owner scope, V11), `ExportEditEndpointTests` (200/404/422/503), `exportDialog.test.tsx` (watch-folder toast).

## US3 — Understand and control a long-running export (P3)

1. Open a **long** edit (render not instantaneous). **File ▸ Export** → Export.
2. **Expect**: a clear working/progress indication; the editor **stays interactive** (you can still scroll/click the timeline).
3. **Cancel** mid-export → the operation stops promptly; **no file downloads** and **no partial artifact** appears in the drop-folder; the edit is unchanged.
4. Re-run to completion → the full file is produced correctly.
5. **Failure partway** (kill FFmpeg / make the sink fail during) → a clear error; no partial/corrupt artifact delivered or left behind.

**Automated coverage**: `exportEdit.test.ts` (stages, `AbortController` cancel, error mapping), `exportDialog.test.tsx` (progress + cancel leaves no artifact).

## Performance gate (Principle V, SC-005)

- A **typical broadcast-length** edit exports (render + transcode + deliver) in **≤ 10 s** under normal conditions; longer exports show progress and stay cancellable. Confirm against the render-feasibility spike result (research §1); verify memory stays bounded near the **2 GiB** cap and that an over-2-GiB edit is **refused up front** (FR-014).

## Non-regression

- With the `Editor` flag **off**, File ▸ Export is hidden and both endpoints return 404.
- Existing `/api/editor/edits`, catalog import, and feature-019 download/export behavior are unchanged; existing suites stay green.
- After any number of exports (incl. cancelled/failed), the edit, its segments/markers, and every source file are **byte-for-byte unchanged** (SC-006).

## Contracts & model

- Endpoints: [contracts/editor-exports.openapi.yaml](contracts/editor-exports.openapi.yaml) (merged into `docs/api/audiomam-api.openapi.yaml`).
- Entities & migration: [data-model.md](data-model.md).
