# Sprint Plan v2.1 — Audio Editing Software (Web + Mobile)
## Layout-first / Workspace-first re-prioritization — consolidated

> Module 3 — Audio Editing (EDITING). Each sprint = 1 week. Every feature must work and be independently testable.
> This version re-orders the original plan so the **application shell, the panel system (resize / drag-dock / float / tab, VS Code-style), and the Workspace feature are built first** — the whole UI in the mockups is a customizable panel shell, so everything else plugs into it.
> **v2.1:** small same-theme sprints from v2 were merged into larger ones (S8 onward); S0–S7 are already delivered and kept unchanged.
> Technology choices are left to the engineering team. "Needs further investigation (NFI)" notes sit at the relevant sprint.
> In-browser real-time multitrack recording, latency, and broadcast-format reading were already proven in a prior PoC; this plan **reuses those artifacts** (no separate PoC phase).

---

## 1. Core idea of this re-plan

1. **Layout first.** Build the two-tier header, status bar, and a dockable panel area early, with every panel present as an empty **placeholder**. The app *looks and arranges* like the final mockup from the start.
2. **Workspace first.** Right after the panel system, build Workspace = save/restore the entire layout. From then on, every new feature is just "filling a panel" inside a stable, customizable shell.
3. **Fill panels progressively** behind feature flags: file management → search → editor → effects/mixer/clipbin → AI.

### The panel system (VS Code-style) — what it must do
- **Resize** every panel via splitters (drag borders), with min/max sizes; collapse/expand.
- **Show / hide** any panel.
- **Tab** — group multiple panels into one tabbed container.
- **Drag-dock** — drag a panel by its header and drop it into another region (left / right / bottom / center) with a drop preview.
- **Float** — detach a panel into a movable, resizable floating window; re-dock it later. Auto-hide optional.

### What a Workspace stores (= layout only)
Panel placement (which region), sizes, tab grouping, float positions/sizes, which panels are visible, toolbar customization, and theme. A workspace does **not** own folders/files (confirmed earlier: workspace = UI layout, Adobe-style).

### Registered panels (placeholders in R1, filled later)
Folder tree · File browser · Search · Clipbin · Editor (multitrack) · Effects rack · Mixer · Info/AM form · Status bar.

> **Risk note:** a full VS Code-style docking/float/resize layout manager is the heaviest front-end piece in this plan. De-risk it in R1 on the empty panel set before any real content exists; keep a fallback (dock left/right + tab + show/hide) if free-floating drag proves too costly, and treat full float as an upgrade.

## 2. Assumptions & principles
- Each sprint = 1 week, ends demoable + independently testable.
- 2 clients: Web full-featured (items 12–18); Mobile lightweight (item 19).
- Web is the main editing surface (proven in PoC; reused here).
- Feature flags hide unfinished panels/features without blocking what works.
- Every feature tested against the fixed sample-file set (PCM, BWF, MPEG1L2).
- Scope to confirm: requirements file is "Module 3 — Editing" (items 12–19); this plan covers the Editing module only.

## 3. Definition of Done (every sprint)
1. Runs end-to-end (UI → service → storage) on staging.
2. ≥1 automated test + 1 manual scenario using sample files.
3. No regression (passes the suite).
4. Documented independent-test note (sample input → expected result).
5. Reviewed and merged after automated tests pass.

## 4. Phase overview

| Phase | Sprint | Main content | Milestone |
|---|---|---|---|
| R0 — Setup | S0 | Infrastructure + survey; reuse proven PoC artifacts; sample fixtures | **R0** |
| R1 — Shell, Panel System & Workspace | S1–S7 | Theme, app shell, resize/tab/dock/float panels, toolbar, Workspace (items 13, 14) | **R1 — customizable shell** |
| R2 — Platform & File management | S8–S12 | Data model, folder tree, file browser (detail/mosaic/snippet), import+formats, file ops, AM form, status, watch folder, download (items 12, 13, 18) | **R2a** |
| R3 — Search | S13–S14 | Vietnamese full-text, advanced, profiles/history (item 17) | **R2** |
| R4 — Audio Editor + Effects + Mixer + Clipbin | S15–S26 | Multitrack editing engine, effects, mixer, clipbin (items 15, 16) | **R3** |
| Mobile (parallel, after R2) | M1–M2 | Lightweight mobile (item 19) | **R4** |
| AI (parallel, after platform) | A1–A4 | Noise reduction, silence detection, Vietnamese STT | **R5** |
| Hardening & UAT | H1–H2 | Performance, bugs, acceptance | **GA** |

Main stream ~**27 sprints** (v2.1 consolidation — same-theme sprints merged); Mobile and AI run in parallel.

---

## Phase R0 — Setup

### Sprint 0 — Project framework & infrastructure
- **Goal:** Foundation everything plugs into.
- **Work:** Repo/workflow; dev/staging; CI + automated tests; minimal login (1 user, auth layer abstracted); logging/errors; set up sample fixtures (PCM/BWF/MP2); carry over reusable PoC artifacts (in-browser decode/playback/recording).
- **Deliverable:** Minimal end-to-end app + pipeline + fixtures.
- **Test:** Login → call a sample function → valid result.
- **NFI:** Non-functional reqs (concurrent users, storage, on-prem/cloud, SSO); confirm scope.
- **Dep:** none. **→ R0.**

---

## Phase R1 — App Shell, Panel System & Workspace  (LAYOUT-FIRST)

### Sprint 1 — Design system & Theme (item 13 dark/light)
- **Goal:** One visual language reused everywhere.
- **Work:** Tokens (color/typography/spacing/grid); shared component library (buttons, panels, lists, forms, dialogs, notifications, icons); dark/light theme.
- **Deliverable:** Component library + dark/light + 1 sample screen from components.
- **Test:** Toggle theme applies uniformly; sample screen uses only shared components.
- **Dep:** S0.

### Sprint 2 — App shell & dock regions
- **Goal:** The skeleton layout from the mockup.
- **Work:** Two-tier header (app bar: logo, menu, session title, workspace selector, account; toolbar row); status bar; main area with named dock regions (left / center / right / bottom); register all panels as **empty placeholders**.
- **Deliverable:** Full shell on screen with placeholder panels in their default regions.
- **Test:** Each placeholder panel renders in its region; header + status bar present.
- **Dep:** S1.

### Sprint 3 — Panel resize & show/hide
- **Goal:** VS Code-style sizing.
- **Work:** Splitters to resize panels/regions (drag borders) with min/max; collapse/expand; show/hide each panel from a menu.
- **Deliverable:** Resize + show/hide working on placeholders.
- **Test:** Drag splitter resizes; hide → region reflows; reopen restores.
- **Dep:** S2.

### Sprint 4 — Panel tabs & drag-to-dock
- **Goal:** Re-arrange panels.
- **Work:** Group panels into a tabbed container; drag a panel header to move it between regions with a drop preview/highlight.
- **Deliverable:** Tabs + drag-dock between left/right/bottom/center.
- **Test:** Drag a panel from right→bottom; group two panels into tabs; switch tabs.
- **Dep:** S3.

### Sprint 5 — Float & auto-hide panels
- **Goal:** Detach panels.
- **Work:** Float a panel into a movable, resizable window; re-dock; optional auto-hide.
- **Deliverable:** Float + re-dock + drag-move a floating panel.
- **Test:** Float the Effects panel → move/resize → re-dock to right.
- **NFI:** How far to take free-floating drag on web (cost vs value); fallback scope.
- **Dep:** S4.

### Sprint 6 — Toolbar & menu customization (item 13 toolbar)
- **Goal:** Customizable command surface.
- **Work:** Main menu bar; add / hide / reorder toolbar icons; **change/replace the icon image** of a toolbar button; transport + tool placeholders.
- **Deliverable:** Configurable toolbar + menu (incl. custom icon image).
- **Test:** Hide an icon → persists; reorder → persists; replace an icon image → shows new image.
- **Dep:** S2.

### Sprint 7 — Workspaces (item 14)
- **Goal:** Save & restore the whole layout.
- **Work:** Capture full layout state (panel placement, sizes, tab groups, float positions, visibility, toolbar, theme); create/save/delete multiple workspaces; open saved workspace; default workspace at login.
- **Deliverable:** Full workspace management driving the shell.
- **Test:** Arrange layout → save as "Mix" → switch to "Edit" → back to "Mix" restores exactly; log out/in → default workspace loads.
- **Dep:** S5, S6. **→ R1 (customizable shell usable).**

---

## Phase R2 — Platform & File Management (items 12, 13 browser, 18)

### Sprint 8 — Data model, storage & Folder tree panel (item 12)
- **Goal:** The platform's data backbone plus the first filled panel.
- **Work:** Model (file, folder, metadata, user, group, category, status); storage; permissions. Fill the Folder panel: create/rename/delete/open/browse folders.
- **Deliverable:** Folder tree managed end-to-end (UI → API → storage).
- **Test:** create → rename → delete in UI → reload → tree reads back correct.
- **Note:** data model + folder tree were largely pulled forward and delivered early (specs 002 & 004); this sprint closes remaining gaps (permissions, categories, status model).
- **Dep:** S0, S2.
- *(merges v2 S8 + S9)*

### Sprint 9 — File browser panel, Import, Preview & Format reading (items 12, 13)
- **Goal:** See and get files into the system.
- **Work:** Fill the Browser panel with 3 display modes (detail / mosaic / snippet); drag-drop import (upload); decode BWF/MPEG1L2/PCM (reuse proven PoC); preview/play; **create a named empty file to record into later** (recording flow continues in S19).
- **Deliverable:** Browse in 3 modes; import a sample (incl. BWF/MP2) → preview; create a named empty file.
- **Test:** 3 modes render correctly; import → appears in browser → preview matches source.
- **NFI:** exact codec list + transcode; Dalet/Netia depth; "drag from Explorer" interpretation + upload limits.
- **Dep:** S8.
- *(merges v2 S10 + S11)*

### Sprint 10 — File operations: Rename / Move / Copy / Link / Trash (item 12)
- **Goal:** Full day-to-day file management.
- **Work:** rename title; move between folders; copy (metadata+media / metadata only); link to another folder; multi-delete to trash; delete constraints; restore.
- **Test:** rename → move → verify; copy plays; link resolves root; multi-delete → blocked item → restore.
- **Dep:** S9.
- *(merges v2 S12 + S13 + S14)*

### Sprint 11 — AM form / Metadata, File status & History (item 12)
- **Goal:** Describe and track every file.
- **Work:** fill the Info panel: AM form fields; open/edit/save; manual + migration-based status change; history & actor.
- **NFI:** state machine & migration rules.
- **Test:** edit field → save → reopen shows value; change status → history records actor; move → auto status.
- **Dep:** S9, S10.
- *(merges v2 S15 + S16)*

### Sprint 12 — Multi-mode open, Watch folder export & MP3 download (items 12, 18)
- **Goal:** Get files out of the system.
- **Work:** open in metadata/production/onair/preview modes; export to watch folder (media + Dalet XML); download as MP3 (transcode if needed).
- **NFI:** Dalet integration depth; XML structure; watch folder.
- **Test:** each mode UI; export → valid media+XML; download → external player plays.
- **Dep:** S9, S11. **→ R2a (file management complete).**
- *(merges v2 S17 + S18)*

---

## Phase R3 — Search (item 17)

### Sprint 13 — Full-text search (Vietnamese)
- **Work:** fill Search panel: indexing; Vietnamese (Unicode) full-text; quick search.
- **Test:** diacritic keyword → correct file.
- **Dep:** S8.

### Sprint 14 — Advanced search, Profiles, History & Result customization
- **Work:** boolean AND/OR; filter by title/duration/name/date; search profiles; history (today/7d/month); customize & sort result columns.
- **Test:** "A AND B" + date filter; save profile → reuse; history buckets; sort columns.
- **Dep:** S13. **→ R2 (browse + search complete).**
- *(merges v2 S20 + S21)*

---

## Phase R4 — Audio Editor + Effects + Mixer + Clipbin (items 15, 16)

> Fills the Editor / Effects / Mixer / Clipbin panels. Editor sprints are the heaviest — add 15–20% buffer.

### Sprint 15 — Editor framework & EDL model
- **Work:** fill Editor panel: open file, draw waveform, non-destructive EDL/segment model, drag file in (reuse proven PoC). **Note:** first real production use of the engine — keep buffer.
- **Test:** open sample → segments → EDL save/load.
- **Dep:** S9.

### Sprint 16 — Transport & audition: Play / Seek / Zoom / Undo / Scrub / Play-around-selection
- **Work:** transport + seek speed; zoom in/out/all; undo/redo; scrub (drag to audition); play 2s before/after/start/end of selection; expand edited track + shrink others + reset; detect & fix phase inversion (marker).
- **Test:** seek 2 speeds; 5 actions undo/redo; scrub follows pointer; 4 play-around modes; expand → others shrink → reset; phase file detect+fix.
- **Dep:** S15.
- *(merges v2 S23 + S33 + S39)*

### Sprint 17 — Tracks, Segment selection, Lasso & Track signal levels
- **Work:** add/delete track; move/select segments; selected color; shortcuts; lasso-select across tracks; set default input/output levels per track.
- **Test:** add track → drag → multi-select color; lasso multi; set defaults applied.
- **Dep:** S16.
- *(merges v2 S24 + S36)*

### Sprint 18 — Segment editing: Cut / Copy / Paste & advanced ops
- **Work:** cut/paste/copy; move to drop position; trim silence; split/lock; rename/recolor.
- **Test:** cut → paste → content/length correct; trim; split into two; lock blocks edit.
- **Dep:** S17.
- *(merges v2 S25 + S30)*

### Sprint 19 — Recording: single-track & multitrack + Preview (integrated)
- **Work:** record on 1 track (reuse proven PoC); **record into a pre-created named file (from S9)**; arm auto-engage/release; markers while recording; record multiple tracks; preview head/tail.
- **Test:** arm → record → marker → stop; record into a named empty file; 2 tracks in sync; head/tail preview.
- **Dep:** S18, S9.
- *(merges v2 S26 + S27)*

### Sprint 20 — Punch in/out, Sentence re-record & Edit-while-recording/playing
- **Work:** punch in/out (2s pre-roll); re-record a sentence in a segment; copy/save during record; open search/clipbin during record; search+insert while playing.
- **Test:** select → punch → 2s preview → overwrite region; during record drag a file into another track.
- **Dep:** S19.
- *(merges v2 S34 + S35)*

### Sprint 21 — Level & time processing: Fade / Gain / Normalize / Time-stretch / Pan-Volume
- **Work:** fade in/out (segment & track); gain at point/selection/segment/track; normalize; time-stretch (length); segment pan/volume.
- **Test:** fade out end; +6dB segment → amplitude; normalize peak; stretch length; pan L/R.
- **Dep:** S18.
- *(merges v2 S29 + S31)*

### Sprint 22 — Crossfade & Merge, Save file & Virtual EDL
- **Work:** crossfade (duration + linear/log/sinus); overwrite; merge track/segments; save file/selection/segment; save virtual EDL + reopen.
- **Test:** 3 crossfade types; merge → 1 file; save selection; EDL reopen continues.
- **Dep:** S21, S19.
- *(merges v2 S32 + S28)*

### Sprint 23 — Effects rack panel + Effects Groups 1 & 2
- **Work:** fill Effects panel (rack, on/off, reorder); Delay, Echo, Reverberation; Noise Reduction, Hiss Reduction, Voice over; **Intro/Outro insertion** (item 18, row 59).
- **Test:** each effect audible; bypass restores; noise/hiss reduce on sample noisy file; insert intro/outro.
- **NFI:** clarify "intro/outro" — a dedicated effect vs inserting intro/outro audio clips (then it's covered by insert S20 / Clipbin S25).
- **Dep:** S15.
- *(merges v2 S37 + S38)*

### Sprint 24 — Automation envelopes, Auto-save & Mixer panel
- **Work:** pan/volume envelopes (drag nodes); auto-save & crash recovery; fill Mixer panel: per-track fader/meter/pan + master strip.
- **Test:** envelope varies volume; abrupt close → recover; fader changes level; meters move; master sums.
- **Dep:** S21.
- *(merges v2 S40 + S41)*

### Sprint 25 — Clipbin panel (item 16)
- **Work:** fill Clipbin panel: tabs; insert selection/segment/file (from editor/folder/search); preview; drag clip into track.
- **Test:** insert from editor + from search → preview → drag to track inserts.
- **Dep:** S18, S14.

### Sprint 26 — Multiple windows, Import/Export, Action log & Optimization (item 18)
- **Work:** multiple editor windows (leverages float panels); import from machine; export WAV/BWF/MP3; save formats PCM/BWF; log user actions; optimize (long files, many tracks); clear bugs.
- **NFI:** "multiple OneCut windows" interpretation on web.
- **Test:** 2 editor windows; export 3 formats → reopen plays; action sequence → full log; long/multitrack file no lag.
- **Dep:** S22, S25. **→ R3 (full editor).**
- *(merges v2 S43 + S44)*

---

## Mobile stream (parallel, after R2 file management) — item 19
- **M1 — Framework, Folder tree, Search & Preview/Listen** (login, browse, filter by metadata, listen). NFI: confirm Mobile has no editing. Dep: R2 (S8–S12), S14. *(merges v2 M1 + M2 + M3)*
- **M2 — Download MP3 + Recording & upload.** Dep: M1. **→ R4.** *(merges v2 M4 + M5)*

## AI stream (parallel, after platform stable)
- **A1 — AI service infra** (async job queue, media I/O). Dep: S8.
- **A2 — Noise reduction & Silence detection.** NFI: quality criteria. Dep: A1. *(merges v2 A2 + A3)*
- **A3 — Vietnamese STT** (transcript → search index). NFI: accuracy threshold; other AI features. Dep: A1, S13.
- **A4 — Integrate AI into Web & Mobile.** Dep: A2, A3, S26. **→ R5.**

## Hardening & Acceptance
- **H1 — Optimization & stabilization** (perf, load test, security/permissions). Dep: R3, R4, R5.
- **H2 — UAT & Release** (acceptance per item 12–19; docs; deploy). Dep: H1. **→ GA.**

---

## Notes on sequencing
- **R1 delivers the visible, customizable layout early** — the mockup's shell, with empty panels that dock/float/resize and a working Workspace. This is the user's priority.
- **Panels are filled in place** (R2 → R3 → R4) behind feature flags, so the layout never regresses.
- **Workspace = layout only** (panels/sizes/tabs/float/toolbar/theme), not folder/search context — consistent with the Adobe-style definition agreed earlier.
- **Float panels pay off later** at Sprint 26 (multiple editor windows) — the framework is reused, not rebuilt.
- **Critical path:** R0 → R1 → R2 → R3 → R4. Mobile starts after R2; AI after S8; both parallel.
- The editor block (S15–S26) and the panel framework (S3–S5) are the two heaviest areas — buffer both.

## Appendix — NFI items by sprint
| Sprint | Clarify |
|---|---|
| S0 | NFRs (users/storage/on-prem/SSO); scope |
| S5 | Extent of free-floating panel drag on web; fallback scope |
| S9 | Codec list + transcode; Dalet/Netia depth; Explorer-drag interpretation + upload limits |
| S11 | State machine & migration rules |
| S12 | Dalet/Netia real integration vs format compat; XML & watch folder |
| S23 | Meaning of "intro/outro" — dedicated effect vs inserted intro/outro clip |
| Web (R4) | Confirm Web editor = full OneCut, or a reduced subset implied by row 59 |
| S26 | "Multiple OneCut windows" on web |
| M1 | Confirm Mobile has no editing |
| A2 | Noise-reduction quality criteria |
| A3 | Vietnamese STT accuracy; other AI search features |

> Resolved by prior PoC: in-browser real-time latency feasibility and broadcast-format readability — record the measured latency as the documented baseline.
