# Quickstart & Validation: Editor Framework & EDL Model

**Feature**: 023-editor-framework-edl | **Date**: 2026-07-09

Runnable validation for each user story, over the **standard sample media** (PCM WAV, BWF, MPEG-1 Layer II) plus a long-duration file for the performance spike. See [spec.md](spec.md) for FR/SC references, [data-model.md](data-model.md) for the EDL envelope, and [contracts/editor-edl.openapi.yaml](contracts/editor-edl.openapi.yaml) for the API.

## Prerequisites

1. **Apply migrations before restarting the API** (V10 adds the `editor` schema; a stale DB will 500 the new endpoints). From repo root: `docker compose up -d postgres` then run the Flyway migrate step, then start the API. Confirm `editor.edits` exists.
2. **`Editor` feature flag on** — already `true` in `src/AudioMam.Api/appsettings.json`. (Toggling it off is used by the flag-off checks below.)
3. Standard sample files imported into a folder the test user can see; a long-duration sample available for the spike; a Vietnamese-named sample for the i18n round-trip.
4. Sign in as the standard test user.

## Build & test

```text
# Back end (Domain + Application + contract + architecture tests)
dotnet test

# Front end (pure engine, waveform, component tests)
cd apps/web && pnpm test
```

All new tests are written **red first** (Principle VIII) and must fail before their implementation exists.

---

## US1 — Bring a file in and see its waveform (P1)

**Automated**: `apps/web/tests/editor/editorBringIn.test.tsx` + `apps/web/tests/editor/waveform.test.ts`.

**Manual**:
1. Open the Editor panel (flag on). It shows an empty edit state.
2. From the folder tree / file browser / search, use **"Open in editor"** on the **PCM WAV** sample.
   - ✅ It is added as the first segment at time 0; a waveform for the whole file draws on a time ruler whose extent equals the file's duration (**SC-001**, FR-002).
3. Repeat with the **BWF** and **MPEG-1 Layer II** samples (each into a New edit).
   - ✅ A correct waveform renders for each; the MP2 file decodes in-browser and renders like the others (FR-003).
4. Invoke **New edit**.
   - ✅ The editor returns to empty with no stale waveform (FR-004).
5. Try **"Open in editor"** on a non-audio / undecodable file.
   - ✅ A clear localized message appears and the current edit is untouched (FR-005).
6. **Visual fidelity** — compare the rendered segment to `docs/mockup/edit-page.html`.
   - ✅ Mirrored amplitude waveform inside a rounded, tinted segment block with an accent edge + name label; colors come from the editor theme tokens (`--waveform`/`--clip`/`--editor-surface-*`), not hardcoded hex; crisp on a high-DPI display (zoom the browser / retina — no blur); switch the editor between **dark and light** themes and confirm both look correct (**SC-008**, FR-022).

---

## US2 — Build a non-destructive edit from segments (P2)

**Automated**: `apps/web/tests/editor/edlModel.test.ts` + `apps/web/tests/editor/editorArrange.test.tsx`.

**Manual**:
1. With one segment already present, **drag** a second catalog file onto the editor panel.
   - ✅ A new segment referencing it is added, defaulting to time 0 and snapping forward to the first non-overlapping position; its waveform draws (FR-008).
2. Drag a segment to a new start position on the ruler.
   - ✅ Gaps are allowed; the app prevents it from overlapping another segment on the track (FR-009).
3. Note the sources on disk before/after the above.
   - ✅ Referenced source files are byte-for-byte and metadata identical — nothing was mutated (**SC-003**, FR-007).
4. (Model check) Build an edit of **≥3 segments from 2+ sources** (**SC-002**).

**Engine unit checks (no UI)**: append@0 + snap-forward; no-overlap; zero/negative-length rejection; frame↔time conversion; mixed sample rates; `serialize(parse(x)) === x`.

---

## US3 — Save an edit and reopen it later (P3)

**Automated**: `apps/web/tests/editor/editorSaveReopen.test.tsx` + `tests/AudioMam.Tests/Catalog/EditorEndpointTests.cs`.

**Manual**:
1. With a multi-segment edit, **Save** it as `My Edit`.
   - ✅ It appears in the saved-edits list (FR-012, FR-014).
2. **New edit**, then **Open** `My Edit`.
   - ✅ Every segment, source reference, in/out offsets, and timeline position are restored identically (**SC-004**, FR-013).
3. **Save** again under the same name after a change.
   - ✅ It **upserts** (no duplicate appears in the list) (FR-012).
4. Delete a source file referenced by `My Edit`, then reopen it.
   - ✅ Resolvable segments load; the unresolved segment is clearly flagged; the load does not fail wholesale (**SC-005**, FR-015).
5. Sign in as a **different** user.
   - ✅ `My Edit` is not visible or openable (FR-016) — verified by `EditorEndpointTests` per-user isolation.
6. Save an edit whose **name contains Vietnamese** characters; reopen.
   - ✅ Name round-trips correctly (FR-020).

**API smoke** (matches the contract):
```text
GET    /api/editor/edits            → 200 [summaries], newest first
POST   /api/editor/edits            → 200 {edit}  (re-POST same name → 200 upsert, not a duplicate)
GET    /api/editor/edits/{id}       → 200 {edit with document}
PUT    /api/editor/edits/{id}       → 200 {renamed}   (name clash with another → 409 editor.edit.name_conflict)
DELETE /api/editor/edits/{id}       → 204 (idempotent)
# with Editor flag OFF → every route 404 (FR-017)
```

---

## Performance spike (Principle V — gate before "done")

Measure **decode + peak-compute + first waveform paint** for each format and the long-duration file:
- ✅ Completes within **~2 s** at the sample tier with **no perceptible UI freeze** (**SC-006**) — decode/peaks run in the Web Worker; the main thread stays responsive during the long-file render.
- Record the measured numbers in the PR / architecture note.

## Zero-regression & flag-off (FR-017 / FR-018)

- ✅ With the `Editor` flag off: the Editor panel is a placeholder, no editor markup/actions/persistence are reachable, and the existing browse/import/metadata/search suites stay green.
- ✅ Force a decode/save error: it is contained to the Editor panel; browse/import/metadata/search continue to work.

## Definition of Done checklist (per constitution)

- [ ] All automated tests green (engine, component, Domain, use-case, contract, architecture).
- [ ] Perf spike recorded and within budget.
- [ ] Waveform visual review against the mockup passed in dark **and** light (SC-008/FR-022).
- [ ] OpenAPI merged into `docs/api/audiomam-api.openapi.yaml`; architecture overview updated.
- [ ] Manual UI test checklist produced (`/speckit-checklist`).
- [ ] Reviewed and merged; migration applied on staging.
