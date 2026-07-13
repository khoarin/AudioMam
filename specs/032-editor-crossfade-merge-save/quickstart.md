# Quickstart: Editor Crossfade & Merge, Save File & Virtual EDL (Sprint 22, spec 032)

Manual validation scenarios proving each story end-to-end, plus the Principle-V join check. Run after
implementation; each scenario maps to the spec's acceptance scenarios and the roadmap's Sprint-22
tests ("3 crossfade types; merge → 1 file; save selection; EDL reopen continues").

## Prerequisites

- API + web running (per repo README / feature 001 quickstart), **Flyway migrations through V13
  applied** (`infrastructure/postgres/migration/` — V12 edit assets, V13 file kinds + EDL; apply
  before starting the API or endpoints 500).
- `Editor`, `Media`, `Metadata`, `Search` feature flags **on**; FFmpeg on the API host (existing
  feature-019/029 requirement — needed for the BWF save path).
- Signed in; the standard sample set (PCM WAV, BWF, MPEG-1 L2) imported into a writable folder.
- Automated suites green first: `apps/web` → `npx vitest run tests/editor tests/catalog`;
  back end → `dotnet test tests/AudioMam.Tests` (Testcontainers requires Docker).

Setup for all scenarios: open the editor, bring two sample files onto **track 1** so segment B abuts
segment A (drag file 2 in, then move B to A's end), and put a third segment on **track 2** overlapping
their span. Save the edit as "S22 demo" (private save — toolbar Save) so reopen checks are possible.

## US1 — Crossfade with duration + 3 curves (P1)

1. Select segment B (the later one) → **Crossfade** action. A and B were abutting, so the editor
   pulls B earlier by the default duration — the join renders an overlap with a crossfade shape.
2. Play across the join: A ramps out while B ramps in — **no click, no level dip** (default curve is
   sinusoidal/equal-power).
3. In the crossfade controls, switch curve **linear → logarithmic → sinusoidal**: the drawn shape and
   the audible ramp change each time; linear shows a slight mid-dip on correlated material,
   sinusoidal does not. *(roadmap: "3 crossfade types")*
4. Drag the crossfade duration (or edit the field): the overlap widens/narrows, clamped to the
   shorter segment. Undo steps back each change exactly; redo re-applies.
5. Set a plain fade-out on the track-2 segment, then change its **fade curve** — same three shapes
   apply to plain fades.
6. Lock A (Sprint 18) → attempting to create/change the crossfade is refused with localized feedback.
7. Save → reopen "S22 demo": crossfade, duration (overlap), and curves are intact. Reopen a
   pre-Sprint-22 edit: hard cuts + linear fades, no errors (v6→v7 upgrade).

## US5 — Overwrite via the inline chooser (P3, pairs with US1)

1. Drag the track-2 segment so it lands on top of A's tail → the **inline chooser** appears at the
   drop point: **Crossfade / Overwrite / cancel** (keyboard: arrows + Enter, Esc = cancel).
2. Choose **Overwrite**: A's covered tail is trimmed away; the arrangement is non-overlapping; one
   undo restores it.
3. Drop a short segment fully **inside** a longer one → chooser (Crossfade disabled — interior
   overlap) → Overwrite splits the long segment and removes the covered middle.
4. Cancel path: Esc reverts the drop; timeline unchanged. Locked underlying segment → Overwrite
   refused with feedback.

## US2 — Merge to one segment (P1)

1. Select A + B (with their crossfade) → **Merge**. A brief progress state runs (render + upload),
   then the two become **one segment**; playback of the span is audibly identical.
2. **Undo** restores A, B, and the crossfade exactly. Redo re-merges (no second upload needed if
   re-rendered — either is acceptable; the timeline result is what's asserted).
3. Select the whole **track 1** → Merge → one segment spanning the same extent. *(roadmap: "merge →
   1 file")*
4. Lasso segments on **tracks 1 + 2** → Merge → a single mixed-down segment (per-track levels
   applied) lands on **track 1** (topmost involved); track 2 keeps its unselected segments and is
   **not** deleted even if emptied.
5. Refusals: merging one segment / an empty selection is unavailable; a locked member blocks with
   feedback; a merge whose extent would overlap an unselected segment on the target track is refused.
6. Save → reopen: the merged segment plays (its asset streams from `/api/editor/assets/{id}/media`).
   Check the DB: `editor.edit_assets` has one row; **no new row in `catalog.files`** (internal
   asset, not a catalog file).

## US3 — Save edit / selection / segment into the catalog (P2)

1. **Whole edit**: File ▸ Save to catalog… → pick a folder (folder picker), name "S22 render",
   format **BWF** → Save. The file appears in the folder tree/browser; open/preview it — audibly
   identical to editor playback; File ▸ History on it shows a **Created** event (actor + time);
   search finds it by name.
2. **Selection**: make a time-range selection crossing tracks 1+2 → Save to catalog (format **PCM
   WAV**) → the new file spans exactly the range and contains the **all-tracks mixdown** (both
   tracks audible). *(roadmap: "save selection")*
3. **Segment**: select one processed segment → Save to catalog → the file contains that segment
   with its gain/fade/pan/stretch baked in.
4. Refusals: a folder without Write permission is refused up front (no partial file); a >2 GiB
   render is refused before upload with a clear reason.
5. The editor stays interactive during a long save; progress shows; Cancel leaves no file.

## US4 — Virtual EDL file: save, reopen, re-save, delete-constraint (P2)

1. File ▸ Save as virtual EDL… → folder + name "S22 project" → Save. The browser/tree shows the file
   with a **virtual badge**; preview/download are absent; History shows **Created**; search finds it
   by name (duration/format filters exclude it — expected: no media).
2. Close the editor (or load another edit) → open "S22 project" from the browser → the **exact
   edit** returns: tracks, segments, crossfade + curves, processing, merged segment. Continue
   editing; undo/redo work. *(roadmap: "EDL reopen continues")*
3. Edit something → **Save**: the same file updates in place (no duplicate in the folder; History
   gains an **EdlUpdated** event). **Save as new** creates a second virtual file.
4. Delete-constraint: in the browser, trash one of the source files the EDL references → a warning
   lists "S22 project"; cancel leaves everything; confirm proceeds with the trash. Reopen the EDL →
   the missing source is **reported** (unresolved-source notice), the rest of the edit loads.
5. Reopen after restoring the source from trash → the edit resolves fully again.

## Cross-cutting checks

- **Flag off**: turn `Editor` off → no crossfade/merge/save/virtual-EDL surface anywhere (browser
  hides "Open in editor"; virtual files still list, inert); prior suites (browse/import/metadata/
  search + editor 15–21) stay green.
- **Zero regression**: run the full FE + BE suites — the overlap-invariant change must not disturb
  any existing test (no-crossfade documents behave byte-identically to v6).
- **A11y/i18n**: chooser + dialogs keyboard-operable and screen-reader labeled; switch to Tiếng Việt —
  all new labels/messages localized.
- **Visuals**: crossfade shapes, curved fades, virtual badge, dialogs use theme tokens; check dark
  (default) and light editor themes; high-DPI rendering crisp.

## Performance gate (Principle V)

- Build an edit at the Sprint-17 load target (≥8 tracks) with several crossfades (each curve
  represented). Play across every join: **no perceptible glitch, dropout, or level bump** at any
  join; transport stays responsive. (Curve automation is precomputed-table `setValueCurveAtTime` —
  same cost class as shipped fades; no new DSP.)
- Merge and save of a typical broadcast-length edit complete within the **≤ 10 s** budget carried
  from spec 029; anything longer shows progress and remains cancellable, editor interactive
  throughout.

## Contract references

- Envelope: [contracts/edl-envelope-v7.md](contracts/edl-envelope-v7.md)
- Endpoints: [contracts/catalog-save-and-edl.openapi.yaml](contracts/catalog-save-and-edl.openapi.yaml)
  (merged into `docs/api/audiomam-api.openapi.yaml` with the implementation)
- Entities/migrations: [data-model.md](data-model.md) (V12, V13 — remember `CatalogApiFactory`)
