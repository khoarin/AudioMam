# Sprint Plan — Audio Editing Software (Web + Mobile)

> Module 3 — Audio Editing (EDITING). Each sprint = 1 week. Every feature must work and be independently testable.
> This plan focuses on goals, deliverables, and how to test; technology choices are left to the engineering team during implementation.
> "Needs further investigation" notes are placed at the relevant sprint — to be surveyed/clarified when that sprint is reached.
> **Note:** In-browser real-time multitrack recording, latency, and broadcast-format reading (BWF/MPEG1L2/PCM) were already validated in a prior PoC. This plan reuses those artifacts, so there is **no separate PoC phase**; the acceptable latency figure is treated as a known/documented value from that proof.

---

## 1. Assumptions & principles

- **Each sprint lasts 1 week.** Every sprint ends with something demoable and an independent test.
- **2 clients:** Web is the full-featured client (items 12–18), Mobile is lightweight (item 19).
- **Web is the main editing surface:** real-time record/playback and multitrack editing in the browser — already proven; this plan implements the production version, reusing the PoC artifacts.
- **UI foundation & theme are built early** (S2) so all later UI reuses shared components and theme, avoiding repeated rework.
- **Editor layout shell is built early, front-end-first** (S3A) — right after the folder tree. The audio-editor *layout* (window, toolbar/transport, timeline ruler, track lanes, waveform canvas, meters) is stood up as a **front-end-only shell with mock/empty state**, behind a feature flag, reusing the S2 editor-ready tokens (§XV.a). This validates the editor surface and its interaction design early, so the later editor sprints (S18+) **fill real components and the engine into an existing layout** instead of building layout and engine together. The shell has **no audio** and does **not** depend on S4; real waveforms/behavior arrive from S4 (decode) and S18+ (engine).
- **Small cross-functional team** (~4–6: backend, web/audio, mobile, AI, QA). Mobile and AI streams run in parallel with the Web stream, so calendar time is shorter than the total sprint count.
- **Build order: easy → hard.** File management and UI first; the editing engine (highest risk) in the middle; AI last.
- Use **feature flags**: unfinished features stay hidden and don't block what already works.
- Every feature is tested against a **fixed set of sample audio files** (PCM, BWF, MPEG1L2) as the standard input.
- **Scope to confirm:** the requirements file is "Module 3 — Editing" (items 12–19), implying other modules/items exist in a larger system. This plan covers the Editing module only; extend later if the broader system is in scope.

## 2. Shared "Definition of Done" for every sprint

A feature is complete when:
1. It runs end-to-end (UI → service → storage) on staging.
2. It has at least 1 automated test and 1 manual test scenario using sample files.
3. It does not break existing features (passes the regression test suite).
4. It has a documented independent-test note (sample input → expected result).
5. It is reviewed and merged to the main branch after automated tests pass.

> **Convention:** any sprint with a **"Needs further investigation"** note starts with a short spike (~0.5–1 day) to clarify that point before implementation.

## 3. Phase overview & release milestones

| Phase | Sprint | Main content | Milestone |
|---|---|---|---|
| R0 — Setup | S0 | Project infrastructure + non-functional/scope survey | **R0** |
| R1 — Platform + UI + File management + Search | S1–S17 | Backend, UI/theme foundation, file management (item 12), display (13,14), search (17), download (18) | **R1** |
| R2 — Core Editor | S18–S29 | Basic web audio editing (item 15 core) | **R2** |
| R3 — Advanced Editor + Clipbin | S30–S39 | Effects, advanced record/edit, Clipbin (item 15 adv, 16) | **R3** |
| Mobile (parallel, after R1) | M1–M5 | Lightweight mobile build (item 19) | **R4** |
| AI (parallel, after platform stable) | A1–A5 | Noise reduction, silence detection, Vietnamese speech-to-text | **R5** |
| Hardening & UAT | H1–H2 | Performance tuning, bug fixing, acceptance | **GA** |

Main stream (Web) ~**40 sprints**; Mobile **5 sprints** and AI **5 sprints** run in parallel. (The 3 former PoC sprints are removed — capability already proven.)

> **Editor layout shell (S3A)** is inserted into R1 as a **front-end-only** deliverable (mock/empty state, behind a feature flag) right after the folder tree. It builds the editor *layout* early; the editor *engine* still lands in R2 (S18+), now filling an existing shell. S3A is a thin FE slice and does not extend the overall sprint count materially.

---

## Phase R0 — Setup

### Sprint 0 — Project framework & infrastructure
- **Goal:** Build the foundation every later sprint plugs into.
- **Work:** Initialize repo and workflow; dev/staging environments; CI pipeline with automated tests; minimal login (1 user); basic logging & error handling; set up the shared sample-file fixtures (PCM, BWF, MPEG1L2). Carry over reusable artifacts from the prior PoC (in-browser decode/playback/recording).
- **Deliverable:** Minimal end-to-end system, login works, automated build/test pipeline in place, sample fixtures ready.
- **Independent test:** Successful login → call one sample function returning a valid result.
- **Needs further investigation:** Non-functional requirements that drive architecture & estimates — concurrent users, storage/file volume, on-premise vs cloud, security & login (SSO needed?). Confirm scope: Editing module only or the broader system.
- **Depends on:** None. **→ Milestone R0.**

---

## Phase R1 — Platform + UI + File management + Search (items 12, 13, 14, 17, 18)

### Sprint 1 — Data model & folder management (Platform)
- **Goal:** Data foundation for the whole system.
- **Work:** Data model (file, folder, metadata, user, group, category, status); file storage; create/delete/open/browse folder functions; basic permissions.
- **Deliverable:** Create/delete/open/browse folders works.
- **Independent test:** Create a folder tree → read it back with correct structure.
- **Depends on:** S0.

### Sprint 2 — UI foundation & Theme (item 13 — dark/light)
- **Goal:** Unify the Web UI from the start so later sprints reuse it.
- **Work:** Design system (color palette, typography, spacing, layout grid); shared component library (buttons, panels, lists, forms, dialogs, notifications, icons); dark/light mode (item 13).
- **Deliverable:** Component library + dark/light theme + 1 sample screen built from components.
- **Independent test:** Toggle dark/light applies uniformly across all components; build a sample screen using only shared components.
- **Depends on:** S0.

### Sprint 3 — Folder tree on Web (item 12)
- **Goal:** Create/delete/open folders from the UI.
- **Work:** Folder tree UI (using shared components); create root tree, create personal folder, delete, open.
- **Deliverable:** Users manage folders directly on the Web.
- **Independent test:** Create → rename → delete folder, reload still correct.
- **Depends on:** S1, S2.

### Sprint 3A — Editor layout shell (Web, front-end only)
- **Goal:** Stand up the audio-editor **layout** early — before the engine — so its design and interaction model are validated, and later editor sprints fill components/engine into an existing shell rather than building layout and engine together.
- **Work:** Build the editor window/shell **only from the S2 shared components + editor-ready tokens** (§XV.a): top toolbar / **transport bar** (play/stop/record placeholders), **timeline ruler**, **track lane area** (add/track-header placeholders), **waveform-canvas placeholder**, **level meters**, and **clip blocks** — all in **mock/empty state** with no audio. Dark-by-default editor surfaces; theme-aware; keyboard-accessible. Gated behind a **feature flag** so it stays hidden until populated.
- **Deliverable:** A navigable, theme-aware editor **layout** (no audio) reachable behind a flag, composed 100% from shared components/tokens.
- **Independent test:** Open the editor shell → every region (toolbar/transport, ruler, tracks, waveform area, meters) renders from shared components/tokens in **light and dark**; fully keyboard-navigable; no audio behavior is expected or present.
- **Front-end only:** No back-end, no decode/playback, no recording, no EDL. Real waveforms arrive after **S4** (import/decode); playback/seek/zoom and the EDL model fill the shell from **S18+**.
- **Needs further investigation:** Confirm the target editor layout regions and arrangement (single-window now; dockable/float/tab panels are **S13**, multiple editor windows are **S37**) so the shell's structure matches what later sprints will populate.
- **Depends on:** S2 (tokens + component library), S3 (app shell / navigation). **Not** S4.

### Sprint 4 — Import, Preview/playback & Format reading (item 12)
- **Goal:** Bring files into the system, decode them, and play them.
- **Work:** Import file (drag-drop); read/decode BWF/MPEG1L2/PCM (reusing the proven PoC for in-browser decode/playback); create file name (allow recording into a pre-created name); preview and play file content.
- **Deliverable:** Import a sample file, decode the broadcast formats, preview it on the Web.
- **Independent test:** Import sample file (incl. BWF/MPEG1L2) → appears in folder → preview matches content.
- **Needs further investigation:** (1) Interpretation of "drag-drop directly from Windows Explorer" for the web (becomes drag-drop upload) — user expectations and limits (file count, size per batch). (2) Confirm the exact format/codec list to support (e.g., Dalet Galaxy PCM 16bit/48KHz/1.536Mbps, Netia BWF MPEG1L2 48KHz/256Kbps, Dalet5.1) and whether transcoding is needed; Dalet/Netia integration depth (real integration vs format + XML compatibility).
- **Depends on:** S3.

### Sprint 5 — Rename / Move file (item 12)
- **Goal:** Basic file operations.
- **Work:** Rename file/title; move file between folders.
- **Deliverable:** Rename and move work; metadata updates correctly.
- **Independent test:** Rename → move to another folder → verify location & new name.
- **Depends on:** S4.

### Sprint 6 — Copy & Create link to file (item 12)
- **Goal:** Duplicate and link files.
- **Work:** Copy file (metadata + media / metadata only); create link to another folder (locate folder, identify root folder).
- **Deliverable:** Copy and link work.
- **Independent test:** Copy with media → both copies playable; create link → resolves to correct root folder.
- **Depends on:** S5.

### Sprint 7 — Trash (item 12)
- **Goal:** Safe deletion with restore.
- **Work:** Delete/drag multiple files to trash simultaneously; check constraints; restore from trash.
- **Deliverable:** Multi-file delete to trash and restore.
- **Independent test:** Select multiple files → delete → constrained file is blocked → restore works.
- **Depends on:** S5.

### Sprint 8 — Download file (MP3) on Web (item 18)
- **Goal:** Allow downloading audio files from the Web.
- **Work:** Download audio file as MP3 from the Web UI (transcode if needed).
- **Deliverable:** MP3 download button on Web works.
- **Independent test:** Download a file → open in external player → plays correct content.
- **Depends on:** S4.

### Sprint 9 — AM form / Metadata (item 12)
- **Goal:** Manage metadata via a form.
- **Work:** Open AM form; create metadata fields (file name, user, group, category, status, title…); open/edit/save content.
- **Deliverable:** View and edit file metadata via AM form.
- **Independent test:** Open AM form → edit one field → save → reopen shows new value.
- **Depends on:** S4.

### Sprint 10 — File status & History (item 12)
- **Goal:** Manage the file status lifecycle.
- **Work:** Manual status change; automatic change via migration when added to another folder; store change history & actor.
- **Deliverable:** Auto/manual file status + change log.
- **Independent test:** Change status manually → check history; move file → status auto-changes per migration.
- **Needs further investigation:** Define the **state machine**: list of states, transition conditions, folder-based migration rules.
- **Depends on:** S9, S5.

### Sprint 11 — Multi-mode open & Watch folder export (item 12)
- **Goal:** Open files in multiple contexts and export out.
- **Work:** Open file in metadata / production / onair / preview mode; export file to watch folder with media + Dalet-standard XML.
- **Deliverable:** Open file in modes; export to watch folder in correct format.
- **Independent test:** Open each mode with correct UI; export → verify valid media + XML in watch folder.
- **Needs further investigation:** Dalet/Netia integration depth (real integration vs format compatibility); the standard XML structure and specific watch-folder conventions.
- **Depends on:** S10. **→ File management complete (item 12).**

### Sprint 12 — File list display (item 13)
- **Goal:** Multiple ways to display files (dark/light theme done in S2).
- **Work:** Display files as detail / mosaic / snippet.
- **Deliverable:** Switch file list display modes.
- **Independent test:** Switch the 3 display modes → layout correct.
- **Depends on:** S3, S2.

### Sprint 13 — Customizable Panels & Toolbar (item 13)
- **Goal:** Flexible UI arrangement.
- **Work:** Panel hide/resize; float/docking/tab modes; add/hide/edit toolbar icons.
- **Deliverable:** Drag-drop and customize panels + toolbar.
- **Independent test:** Switch panel to float/dock/tab; hide/show icon → state persists.
- **Needs further investigation:** Interpretation of "float/docking/tab panels" (originally desktop-style) for the web — what scope and expectation is sufficient.
- **Depends on:** S12.

### Sprint 14 — Workspaces (item 14)
- **Goal:** Save and load work spaces.
- **Work:** Create/save/delete multiple workspaces; open a saved workspace; configure the default workspace at login.
- **Deliverable:** Full workspace management.
- **Independent test:** Create workspace → log out/in → opens correct default workspace.
- **Depends on:** S13.

### Sprint 15 — Full-text search (item 17)
- **Goal:** Fast system-wide search.
- **Work:** Content indexing; full-text with Vietnamese support (Unicode); quick search.
- **Deliverable:** Vietnamese full-text search on Web.
- **Independent test:** Search a Vietnamese keyword with diacritics → returns the correct sample file.
- **Depends on:** S1.

### Sprint 16 — Advanced search (item 17)
- **Goal:** Precise filtering.
- **Work:** Boolean operators (AND, OR); search by title, duration, file name, date.
- **Deliverable:** Advanced filters work.
- **Independent test:** Query "A AND B", filter by date/duration → correct results.
- **Depends on:** S15.

### Sprint 17 — Profile, History, Result customization (item 17)
- **Goal:** Finalize the search experience.
- **Work:** Create/delete search profiles; save history (today / last 7 days / last month); customize & sort result columns by metadata.
- **Deliverable:** Profiles + history + column customization.
- **Independent test:** Save profile → reuse; view history by time buckets; sort columns correctly.
- **Depends on:** S16. **→ Milestone R1.**

---

## Phase R2 — Core Audio Editor (item 15)

### Sprint 18 — Editor framework & EDL model
- **Goal:** Non-destructive editing foundation — wire the **engine into the editor layout shell already built in S3A**.
- **Work:** Populate the S3A shell with real behavior: draw the editor **waveform** from a decoded file; non-destructive **EDL/segment** model; drag-drop file in. The editor window/layout itself already exists (S3A) — this sprint replaces its mock/empty state with the live engine. Reuse the proven PoC (in-browser multitrack/waveform).
- **Deliverable:** Open a file into the (existing) editor layout, show segments per the EDL model.
- **Independent test:** Open sample file → segments display correctly in the shell → EDL state saves/loads correctly.
- **Note:** Since the standalone feasibility gate was removed, keep extra buffer here — this is the first sprint exercising the real engine at production level. The layout being pre-built (S3A) reduces UI risk so this sprint focuses on the engine.
- **Depends on:** S3A (editor layout shell), S4 (import/decode).

### Sprint 19 — Play/Seek/Zoom/Undo
- **Goal:** Basic controls.
- **Work:** Play/stop/rewind/forward + seek speed; zoom in/out/zoom all; undo/redo.
- **Deliverable:** Playback controls and undo/redo.
- **Independent test:** Seek at 2 speeds; zoom; perform 5 actions then undo/redo back to correct state.
- **Depends on:** S18.

### Sprint 20 — Play around selection & Expand/shrink track (item 15)
- **Goal:** Support audition and track layout while editing.
- **Work:** Play before/after/within the selection (2s before, 2s after, 2s start, 2s end of selection); expand the track being edited & shrink the others + reset to default.
- **Deliverable:** Play around selection + expand/shrink track.
- **Independent test:** Select a range → play the 4 correct 2s modes; expand one track → others shrink → reset to default.
- **Depends on:** S19.

### Sprint 21 — Tracks & Segment selection
- **Goal:** Track management and selection.
- **Work:** Add/delete track; move & select segments; show different color for selected segment; keyboard shortcuts.
- **Deliverable:** Track and segment operations.
- **Independent test:** Add track → drag segment → select multiple segments shown in correct color.
- **Depends on:** S19.

### Sprint 22 — Cut / Paste / Copy Segment
- **Goal:** Cut-and-splice editing.
- **Work:** Cut/paste segment & selection; copy multiple segments; move to drop position.
- **Deliverable:** Cut/paste/copy works non-destructively.
- **Independent test:** Cut a section → paste elsewhere → content & length correct.
- **Depends on:** S21.

### Sprint 23 — Single-track recording (integrated)
- **Goal:** Bring recording into the real editor.
- **Work:** Record on 1 track (reuse proven PoC recording); Arm track auto-engages/releases on record/stop; add/remove markers while recording.
- **Deliverable:** Record directly into editor + markers.
- **Independent test:** Arm → record → insert marker → stop (button auto-releases) → recorded segment appears correctly.
- **Depends on:** S22.

### Sprint 24 — Multitrack recording & Preview
- **Goal:** Simultaneous recording and audition.
- **Work:** Record on multiple tracks simultaneously; audition file head/tail content.
- **Deliverable:** Multitrack recording; head/tail preview.
- **Independent test:** Record 2 tracks in sync; preview plays correct head and tail.
- **Depends on:** S23.

### Sprint 25 — Save file & Virtual EDL
- **Goal:** Persist editing results.
- **Work:** Save file / save a selection / save a segment; save a virtual EDL file and reopen to continue editing.
- **Deliverable:** Save variants + virtual EDL.
- **Independent test:** Save selection as a file; save EDL → reopen → continue editing correctly.
- **Depends on:** S24.

### Sprint 26 — Fade & Gain
- **Goal:** Basic level processing.
- **Work:** Fade in/out (segment & whole track); Gain at a point; Gain on selection/segment/whole track.
- **Deliverable:** Fade and Gain at all levels.
- **Independent test:** Apply fade out at track end; gain +6dB on a segment → verify amplitude change.
- **Depends on:** S22.

### Sprint 27 — Advanced Segment operations
- **Goal:** Fine-tune segments.
- **Work:** Trim silence; split/lock segment; rename/recolor segment.
- **Deliverable:** Trim, split, lock, rename/recolor.
- **Independent test:** Trim silence; split one segment into two; lock → cannot edit.
- **Depends on:** S22.

### Sprint 28 — Normalize / Time-stretch / Pan-Volume
- **Goal:** Segment transforms.
- **Work:** Normalize segment; time-stretch segment (change length); adjust segment pan/volume.
- **Deliverable:** Normalize, stretch, pan/volume.
- **Independent test:** Normalize → standard peak; stretch → length changes; pan left/right → audibly correct.
- **Depends on:** S26.

### Sprint 29 — Crossfade & Merge
- **Goal:** Join and export merged output.
- **Work:** Crossfade (duration + type linear/logarithmic/sinus); overwrite file; merge track / merge segments (multitrack → 1 file).
- **Deliverable:** Crossfade, overwrite, merge.
- **Independent test:** Crossfade 2 segments with 3 types; merge multitrack → 1 file plays correctly.
- **Depends on:** S28. **→ Milestone R2.**

---

## Phase R3 — Advanced Editor + Clipbin (item 15 advanced, 16)

### Sprint 30 — Edit-while-recording / Edit-while-playing
- **Goal:** Concurrent operations.
- **Work:** While recording, copy a section to another track / save a selection; while recording, open search/Clipbin; while playing, search and insert a file into a track.
- **Deliverable:** Concurrent workflows.
- **Independent test:** While recording → drag a file from search into another track without interruption.
- **Depends on:** S24.

### Sprint 31 — Punch in/out & Sentence re-record
- **Goal:** In-place fixes during recording.
- **Work:** Punch in/out within selection (play 2s before, then record); re-record a sentence at a stumble point within a segment.
- **Deliverable:** Punch in/out + sentence re-record.
- **Independent test:** Select range → punch → 2s preview then overwrite-record the correct region.
- **Depends on:** S23.

### Sprint 32 — Lasso & Track signal levels
- **Goal:** Fast selection and signal management.
- **Work:** Lasso-select multiple segments across tracks; adjust & set default input/output signal levels per track.
- **Deliverable:** Lasso + track signal levels.
- **Independent test:** Lasso-select segments across tracks; set default input/output → applied correctly.
- **Depends on:** S21.

### Sprint 33 — Effects group 1
- **Goal:** Basic effects.
- **Work:** Delay, Echo, Reverberation.
- **Deliverable:** 3 effects applied to a segment.
- **Independent test:** Apply each effect to a sample segment → clearly audible difference; bypass restores original.
- **Depends on:** S18.

### Sprint 34 — Effects group 2
- **Goal:** Noise reduction & voice-over.
- **Work:** Noise Reduction, Hiss Reduction, Voice over.
- **Deliverable:** 3 voice-processing effects.
- **Independent test:** Apply Noise/Hiss Reduction to a sample noisy file → audible noise reduction.
- **Depends on:** S33.

### Sprint 35 — Scrub & Phase inversion
- **Goal:** Quality check and fix.
- **Work:** Scrub (drag/move mouse to audition); detect & fix phase inversion (show marker).
- **Deliverable:** Scrub + phase-inversion tool.
- **Independent test:** Scrub follows mouse; open a file with a known out-of-phase section → detect & fix.
- **Depends on:** S19.

### Sprint 36 — Automation envelopes & Auto-save
- **Goal:** Fine control and data safety.
- **Work:** Draw Pan/Volume envelopes by dragging on a segment; auto-save & recover after a crash.
- **Deliverable:** Pan/volume envelopes + auto-recover.
- **Independent test:** Draw envelope → volume varies correctly; abrupt close → reopen recovers the session.
- **Depends on:** S28.

### Sprint 37 — Multiple windows & Import/Export
- **Goal:** Multiple windows and file exchange.
- **Work:** Open multiple editor windows to record/edit in parallel; import from machine and export out (WAV/BWF/MP3); support save formats PCM/BWF.
- **Deliverable:** Multiple windows + multi-format import/export.
- **Independent test:** Open 2 editor windows; export to WAV/BWF/MP3 → reopen plays correctly.
- **Needs further investigation:** Interpretation of "open multiple Audio OneCut windows" (desktop-style) for the web — how much multi-tab/multi-panel is sufficient.
- **Depends on:** S29.

### Sprint 38 — Clipbin (item 16)
- **Goal:** Clip-gathering area.
- **Work:** Create Clipbin + tabs; insert selection/segment/file (from editor, folder, search); preview clip/segment in Clipbin.
- **Deliverable:** Full Clipbin.
- **Independent test:** Insert a section from editor and a file from search into Clipbin → preview correct.
- **Depends on:** S22, S16.

### Sprint 39 — Action log & Editor optimization (item 18)
- **Goal:** Finalize & stabilize the Web editor.
- **Work:** Log user actions on Web; optimize performance (long files, many tracks); clear remaining bugs.
- **Deliverable:** Stable Web editor + action log.
- **Independent test:** Perform an action sequence → complete log; edit a long/multitrack file without lag.
- **Depends on:** S37, S38. **→ Milestone R3.**

---

## Mobile stream (parallel, starts after R1) — item 19

### Sprint M1 — Mobile framework & Folder tree
- **Goal:** Mobile app foundation.
- **Work:** Initialize app; login; open folder tree.
- **Deliverable:** App opens, browses folders.
- **Independent test:** Login → browse folder tree same as Web.
- **Needs further investigation:** Formally confirm Mobile **does not need editing** (only browse/search/listen/download/record per item 19); if editing is needed, scope grows significantly.
- **Depends on:** R1 (S1–S11).

### Sprint M2 — Search on Mobile
- **Goal:** Fast search on phone.
- **Work:** Search files; filter results by metadata.
- **Deliverable:** Mobile search works.
- **Independent test:** Search keyword → filter by metadata → correct results.
- **Depends on:** M1, S15.

### Sprint M3 — Preview / Listen to file
- **Goal:** Audition on mobile.
- **Work:** Preview/play file content.
- **Deliverable:** Preview on the app.
- **Independent test:** Open sample file → preview matches.
- **Depends on:** M1.

### Sprint M4 — Download MP3 file
- **Goal:** Get a file onto the device.
- **Work:** Download file to phone as MP3.
- **Deliverable:** MP3 download to device.
- **Independent test:** Download file → open in system player → plays correctly.
- **Depends on:** M3.

### Sprint M5 — Recording on Mobile
- **Goal:** Basic recording.
- **Work:** Record audio file; upload to system.
- **Deliverable:** Record and add to system.
- **Independent test:** Record 30s → upload → appears in folder on Web.
- **Depends on:** M4. **→ Milestone R4.**

---

## AI stream (parallel, after platform stable) — AI features

### Sprint A1 — AI service infrastructure
- **Goal:** A standalone AI service.
- **Work:** Build AI service + interface; asynchronous processing (job queue); standardize media input/output.
- **Deliverable:** AI service accepts jobs and returns sample results.
- **Independent test:** Submit a dummy job → receive returned result.
- **Depends on:** S1.

### Sprint A2 — Noise reduction
- **Goal:** AI-based noise reduction.
- **Work:** Integrate noise-reduction capability; process a file & return the cleaned version.
- **Deliverable:** Noise reduction via the service.
- **Independent test:** Sample noisy file → returned version has clearly reduced noise, no voice distortion.
- **Needs further investigation:** Set **acceptance quality criteria** for noise reduction (noise-reduction level / no distortion) on the sample set.
- **Depends on:** A1.

### Sprint A3 — Silence detection
- **Goal:** Auto-mark silence.
- **Work:** Silence-detection capability; return a list of timestamps.
- **Deliverable:** Silence-detection function.
- **Independent test:** Sample file with known silence → returns correct positions.
- **Depends on:** A1.

### Sprint A4 — Vietnamese speech-to-text (STT)
- **Goal:** Convert speech to text for search.
- **Work:** Integrate Vietnamese speech-recognition capability; generate transcript; load transcript into the search index.
- **Deliverable:** Vietnamese STT + search by spoken content.
- **Independent test:** Sample Vietnamese speech file → acceptable transcript → search by a word in the content returns the correct file.
- **Needs further investigation:** Set the **accuracy threshold** for Vietnamese STT; clarify "AI-assisted fast, accurate search (speech to text…)" — the "…" suggests other AI features to be listed.
- **Depends on:** A1, S15.

### Sprint A5 — Integrate AI into Web & Mobile
- **Goal:** Bring AI to users.
- **Work:** Wire noise reduction + silence detection into the Web editor and Mobile; search by spoken content; tuning.
- **Deliverable:** AI features usable in editor and search.
- **Independent test:** In editor: one-click noise reduction on a segment; search by spoken content returns correct results.
- **Depends on:** A2, A3, A4, S39. **→ Milestone R5.**

---

## Hardening & Acceptance

### Sprint H1 — Optimization & stabilization
- **Goal:** Release quality.
- **Work:** Performance tuning (load, latency, large files); load testing; clear remaining bugs; review security & permissions.
- **Deliverable:** Stable build meeting performance thresholds.
- **Independent test:** Full regression suite passes; load test meets targets.
- **Depends on:** R3, R4, R5.

### Sprint H2 — UAT & Release (GA)
- **Goal:** Acceptance with real users.
- **Work:** UAT per requirement item (12–19); collect feedback; prepare docs & deployment.
- **Deliverable:** Accepted system, put into use.
- **Independent test:** Acceptance checklist per requirement item all pass.
- **Depends on:** H1. **→ GA.**

---

## Notes on dependencies & parallelism

- **No separate PoC phase.** In-browser real-time multitrack recording, latency, and broadcast-format reading were already proven; the plan reuses those artifacts. Because the standalone go/no-go gate is gone, the editor framework sprint (**S18**) carries the first real production exercise of the engine — keep extra buffer there.
- **UI foundation & theme (S2)** built early so all later UI reuses it; it is a precondition for the UI sprints (from S3 on).
- **Editor layout shell (S3A)** is built front-end-first, right after the folder tree, reusing the S2 editor tokens. It is **decoupled from the engine**: no audio, no S4 dependency. The engine sprints (S18+) then fill this existing shell, so editor *layout* risk is retired in R1 and R2 focuses on the *engine*. (Trade-off: a small amount of R1 capacity moves to the shell, and some layout rework is possible once real waveform-rendering constraints appear at S18.)
- **The Web stream is the critical path:** R1 → R2 → R3 in sequence.
- **Mobile (M1–M5)** can start right after R1; runs in parallel with R2/R3.
- **AI (A1–A4)** is an independent stream, can start in parallel once the platform is stable (after ~S1); only the final integration (A5) needs the editor (S39) ready.
- **Total:** main stream ~40 sprints; with a parallel Mobile team and AI team, real calendar time is shorter than the cumulative sprint count.

> Note: the audio engine sprints (S18–S39) are the heaviest and riskiest — add a 15–20% buffer for this group.

---

## Appendix — Consolidated "Needs further investigation" items by sprint

| Sprint | Point to clarify |
|---|---|
| S0 | Non-functional requirements (concurrent users, storage, on-prem/cloud, SSO); scope (Editing module only?) |
| S4 | "Drag-drop from Windows Explorer" interpretation + upload limits; exact format/codec list + transcoding?; Dalet/Netia integration depth |
| S10 | State machine definition & migration rules |
| S11 | Real Dalet/Netia integration vs format compatibility; XML structure & watch folder |
| S13 | Interpretation of float/docking/tab panels for web |
| S37 | Interpretation of "multiple Audio OneCut windows" for web |
| M1 | Confirm Mobile does not need editing |
| A2 | Noise-reduction quality criteria |
| A4 | Vietnamese STT accuracy threshold; list other AI search features |

> Resolved by the prior PoC (no longer open): in-browser real-time latency feasibility and broadcast-format readability. Record the measured latency figure from that proof as the documented baseline.
