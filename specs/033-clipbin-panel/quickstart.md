# Quickstart & Manual Validation: Editor Clipbin Panel

**Feature**: 033-clipbin-panel | **Date**: 2026-07-14

Validates the Clipbin end-to-end (UI → API → storage) per story. Assumes the standard PCM/BWF/MPEG-1 Layer II sample set (incl. a Vietnamese-named file for the search path). References `contracts/` and `data-model.md` rather than repeating them.

## Prerequisites

- API + web running (dev or staging); Postgres migrated through **V14** (`editor.clipbin` present — apply pending migrations before restarting the API, or endpoints 500).
- Feature flags **`Clipbin` = true** and **`Editor` = true** (`appsettings.json` → `FeatureManagement`; verify via `GET /api/features`).
- Signed in; the standard sample folder is browsable and searchable.

## Automated tests (run first — must be red before implementation, green after)

```bash
# Front end (pure model, schema, preview, flows)
cd apps/web && npm test -- clipbin

# Back end (domain VO/aggregate, handlers, contract)
dotnet test --filter "FullyQualifiedName~Clipbin"
```

Expected coverage: `clipbinModel` (bin/clip ops + default-bin invariant + single-lane capture + `clipToNewSegment`), `clipbinSchema` round-trip, `previewClip` (single active, transport-independent), collect/insert/bins/store flows; `ClipbinDocument` VO (256 KB, well-formed), `Get/SaveClipbin` handlers, `GET/PUT /api/editor/clipbin` contract (404 flag-off, 200 empty→persist, oversize, owner isolation).

---

## US1 — Collect clips from editor, folder, and search (P1)

1. Open the Folder panel: below the tree, the **Clipbin** section is visible (flag on) with a default bin.
2. In the editor, select a segment → **Add to Clipbin**. A clip appears in the active bin, named + colored, marked *from segment*.
3. In the folder tree/browser, open a file's actions → **Add to Clipbin**. A *from file* clip appears.
4. Open search, find the Vietnamese-named file, on its result → **Add to Clipbin**. A *from search* clip appears.
5. **Expected**: three distinct clips in the active bin; the source files and the current edit are unchanged (no bytes copied). Adding a file you cannot read is refused with a clear message and creates no clip. *(SC-001, SC-006)*

## US2 — Drag a clip into a track (P1)

1. With a clip in the bin and an editor open, **drag the clip onto empty space** on a track.
2. **Expected**: a new segment appears at the drop position (frame-accurate) and plays the clip's audio; **undo** removes it (one step); redo restores it — no source bytes change.
3. Drag a clip onto **existing content** → the **Crossfade / Overwrite** chooser appears; pick one → applied as one undo step.
4. Drag onto a **locked** segment/track → refused with clear feedback; nothing changes.
5. Delete a clip's source file, then drag that clip → refused (missing source), nothing inserted. *(SC-002, SC-007)*

## US3 — Preview a clip (P2)

1. Start timeline playback, then press **play** on a clip in the Clipbin.
2. **Expected**: the clip auditions; the **timeline playhead does not move** and timeline transport is unaffected; a stop control ends it.
3. Press play on a **second** clip → the first stops, the second plays (single active).
4. Preview a clip whose source was deleted → the missing source is reported clearly (no silent failure). *(SC-003)*

## US4 — Bins (accordion) + collapse (P2)

1. **Create** a bin, **rename** it ("Jingles"), **reorder** bins, add a clip to it, switch the active bin.
2. **Expected**: each bin is its own **accordion sub-section** (openable independently); new clips land in the active bin; a **default bin always remains** (deleting the last recreates one); deleting a bin with clips **warns** before discarding.
3. **Collapse** the whole Clipbin section via its header → bins/clips hide, the folder tree above keeps its place; **expand** restores them. *(SC-004)*

## US5 — Manage + persist per user (P3)

1. **Rename / recolor / reorder / remove** clips.
2. **Reload** the app (and log out/in) → the same bins, clips, active bin, and **collapsed/expanded** state return.
3. Sign in as a **different user** → their Clipbin is separate (your clips are not shown).
4. **Expected**: removing a clip leaves its source file and any already-inserted timeline segment untouched; a clip whose source is now missing loads as **unavailable** without blocking the rest of the bin. *(SC-005, SC-006, SC-007)*

---

## Cross-cutting checks

- **Flag off**: set `Clipbin=false` → the Folder panel shows the tree exactly as before (no Clipbin section) and `GET/PUT /api/editor/clipbin` return 404; existing browse/import/metadata/search + editor 15–32 suites stay green. *(SC-009, Principle III)*
- **Retired dock panel**: no standalone "Clipbin" panel appears in the View menu / dock; a workspace saved before this change (that referenced the old placeholder) still opens without error. *(research §7)*
- **Preview latency** (Principle V / SC-011): first preview of a fresh source starts within the audition budget (no perceptible delay after decode warm-up); with a large bin the lists stay responsive and drag-insert does not freeze the Editor — check on the ≥8-track load target.
- **Accessibility / i18n** (SC-008): every control is keyboard-operable (incl. a non-drag menu/keyboard **insert into track** and an accessible **collapse/expand** toggle exposing its state); all labels/messages appear in English and Vietnamese.
- **Visuals** (SC-010): the section/bins/clips/preview controls use the folder-panel item styling and existing clip color tokens; correct in dark (default) and light themes; crisp on high-DPI.

## Definition of Done (feature)

Test-first evidence (red→green); all stories demoed above; regression suites green with the flag off and on; OpenAPI (`docs/api/audiomam-api.openapi.yaml`) + `docs/architecture/overview.md` updated; migration V14 applied on staging; manual UI checklist generated (`/speckit-checklist`); reviewed and merged.
