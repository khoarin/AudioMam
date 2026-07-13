# Quickstart & Manual Validation: Editor Recording (Sprint 19)

Runnable validation for each user story. Prerequisites: the `Editor` **and** `Media` feature flags
on; an authenticated session; a **secure context** (HTTPS or `localhost`) and an available audio
input device (a real mic, or a virtual/loopback device); the standard sample media imported for the
existing/reference tracks. Details of the EDL v5 shape and the attach endpoint live in
[data-model.md](data-model.md) and [contracts/](contracts/) — not duplicated here.

## Automated tests (run first — test-first, Principle VIII)

```bash
# Front end (pure modules, then component)
cd apps/web
pnpm test editor/wavEncoder editor/edlModelV5          # pure: WAV bytes + marker geometry
pnpm test editor/record editor/overdub editor/recordDestination editor/markers editor/headTailPreview

# Back end (domain → application → contract)
cd ../..
dotnet test --filter "FullyQualifiedName~FileEntryRecording|AttachRecording"
dotnet test   # full suite: zero regression (import/edits/architecture stay green)
```

Expected: red before implementation, green after; the full back-end suite stays green (SC-009).

## US1 — Arm & record into a reserved empty file (P1)

1. Create a named **empty file** (Sprint 9) in a writable folder, e.g. `voiceover-take`.
2. In the editor, on an empty track, **assign** its record destination = that empty file
   (`RecordDestinationControl`), then **arm** the track (confirm only one track can be armed —
   arming another disarms the first).
3. Press **Record** → grant mic access → confirm the transport + armed track show a recording state
   and capture auto-engages from the playhead. Speak a few seconds. Press **Stop**.
4. In the **keep/discard** review, choose **Keep**.
   - ✅ A new segment appears on the armed track at the record position; playing it back (Space,
     Sprint 16) reproduces what you captured, gap-free (SC-001, FR-004).
   - ✅ `voiceover-take` now has media (browse/preview it — Sprint 9) with its original name kept.
5. **Undo** (Sprint 16) → the segment is removed; the captured file persists in the catalog (FR-018).
   Record again and choose **Discard** → nothing is written (no file change, no segment) (SC-006).

## US2 — Multitrack overdub, 2 tracks in sync (P2)

1. With one track carrying audio (imported or recorded), assign+arm a **second** empty track.
2. Press **Record** → confirm the **existing track plays back in sync** while you record, and your
   live input is **not** echoed to the speakers. Stop and **Keep**.
   - ✅ Play the arrangement: both tracks play together in sync within the latency budget, no
     perceptible drift (SC-002, FR-007/FR-008).
3. Set the armed track's **input level** (Sprint 17) to a non-zero dB, record again, keep.
   - ✅ The captured signal reflects the input level (FR-010).

## US3 — Record into a newly-created file (P3)

1. On an empty track, assign destination = **New file** and pick a writable **folder** (no prior
   reservation). Arm, record, stop, **Keep**.
   - ✅ A new catalog file appears in the chosen folder with an **auto-generated (date/time) name**
     and the captured audio as its media; a segment references it on the track (SC-003, FR-012).
2. Record a second new-file take whose auto-name would collide.
   - ✅ The name auto-uniquifies (no prompt) (FR-012).
3. Try a folder where you lack write rights → ✅ refused with clear, localized feedback; nothing
   captured/created (FR-012 edge).

## US4 — Markers while recording (P4)

1. Arm+record a take; while recording, **drop a marker** (button/shortcut) at a couple of moments.
   Stop, **Keep**.
   - ✅ Markers show on the recorded segment at the dropped positions; navigate the playhead to them
     (SC-004, FR-015/FR-016).
2. **Split** the segment (Sprint 18) between two markers → ✅ each marker travels to the half it
   falls in. **Trim** the head past a marker → ✅ that marker is dropped (segment-relative geometry).
3. **Save & reopen** the edit (Sprint 15) → ✅ markers persist. **Undo** a marker add → ✅ reverted.

## US5 — Head/tail preview (P5)

1. On a recorded segment, invoke **Preview head** → ✅ a short window from the start plays and stops.
   Invoke **Preview tail** → ✅ a short window at the end plays and stops (SC-005, FR-017).
2. On a segment shorter than the preview window → ✅ the whole (short) segment plays, no error.
3. ✅ Controls are keyboard-operable and screen-reader labeled; preview never alters the edit.

## Cross-cutting checks

- **Device denied**: deny mic access → ✅ recording is refused with localized feedback; the rest of
  the editor stays usable (SC-007, FR-019). Optional **device picker** selects among multiple inputs.
- **Flag off**: turn the `Editor` flag off → ✅ no arm/record/marker/preview control or shortcut is
  reachable; the Record control is inert; browse/import/metadata/search + S15–S18 editor suites stay
  green (SC-009, FR-020).
- **Visual**: armed indicator, recording state, and marker glyphs use theme tokens, are DPR-crisp,
  and correct in dark (default) + light (SC-010, FR-025) — confirm against the approved mockup.
- **Manual UI checklist**: generate via `/speckit-checklist` before done (constitution DoD).
