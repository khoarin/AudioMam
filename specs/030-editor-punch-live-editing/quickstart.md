# Quickstart: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Feature**: 030-editor-punch-live-editing | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Manual validation scenarios that prove the feature end-to-end (Principle I). One scenario per user story; each is independently demoable. Use the **standard sample set** (PCM / BWF / MPEG-1 Layer II) as timeline sources (Principle II); capture uses a real microphone (or a synthetic input in automated tests). Verify labels in both **English and Vietnamese**.

## Prerequisites

- API running with the `Editor` (and `Catalog`/`Media`) feature flags **on**; web client running (`apps/web`); signed in; microphone available and permitted.
- An edit open on the timeline built from sample media: **≥2 tracks**, several segments on each, at least one **locked** segment somewhere (for the refusal check), a **gap**, and one segment long enough to punch inside.
- No "Recordings" folder existing yet (to observe auto-creation).

## US1 — Punch in/out over a region with a 2-second pre-roll (P1, MVP)

1. **Arm** a track carrying audio (track-header Arm toggle). Arm a second track → confirm the first **disarms** (exactly one).
2. Position the playhead just before a passage, press **Set In**; move past the passage, press **Set Out** → the region highlights with in/out markers on the armed track. Press Set In again elsewhere → the in-point **re-sets**. Set the points reversed → they **normalize** (earlier = in). With only one point set → **Arm punch is disabled**.
3. **Arm the punch** → press **Record**.
4. **Expect, in order**: ~2 s **pre-roll** (everything plays, including the armed track, up to the in-point — nothing records); at the **in-point** capture engages (clear recording/punch state on transport + track), the armed track's old region audio is **muted** while **other tracks keep playing** as reference, and your live voice is **not** echoed; at the **out-point** capture **auto-releases**; ~2 s **post-roll** plays the exit transition; the transport stops and a **keep/discard** bar appears.
5. **Discard** → the timeline is exactly as before (no new file anywhere, points retained). Record again and **Keep** → a new file appears in an auto-created **"Recordings"** root folder (date/time name, no prompt), and the region — and *only* the region — now plays the new take; audio before the in-point and after the out-point is unchanged. Zoom in: the original segment is split at the bounds; head/tail are intact.
6. **Undo** (one Ctrl+Z) → the exact pre-punch arrangement returns; **Redo** re-applies. The Recordings file **persists** through undo.
7. **Early stop**: punch again but press **Stop** mid-region → only in→stop is replaced; the rest of the original region survives.
8. **Locked refusal**: mark a region overlapping the locked segment → arming/keeping is **refused** with a clear localized message; nothing changes.
9. **Edge**: set the in-point at frame 0 (no 2 s of material) → the pre-roll plays what exists, without error; a region past the end of content records into empty timeline.

**Automated coverage**: `punchSchedule.test.ts`, `edlModelReplaceRegion.test.ts`, `punchSession.test.ts`, `punchFlow.test.tsx`.

## US2 — Re-record a sentence inside a segment (P2)

1. On a track that is **not** armed, **select** a segment (or drag a selection range inside one) spanning a sentence.
2. Invoke **Re-record sentence** (context/selection action).
3. **Expect**: the selection's track **auto-arms** (any previously armed track disarms), the region is taken from the selection (no hand-marking), and the same pre-roll → capture → auto-out → post-roll → keep/discard ride runs.
4. **Keep** → only the selected span is replaced; the rest of the segment and its neighbours are unchanged; **one undo step** restores.
5. With **no selection** (or zero-length) → the action is **disabled** with localized feedback.

**Automated coverage**: `sentenceRerecord.test.tsx`.

## US3 — Keep editing while a take is recording (P2)

1. Mark a generous region on the armed track and start a punch. **While it records**:
   - **Copy** a segment on a different track → succeeds.
   - **Save** the edit → succeeds (the in-flight take is not part of the save).
   - Open the **Search** panel and run a search → works; no modal lock anywhere.
   - **Drag a catalog file onto another, non-armed track** → it lands as a normal segment (roadmap test).
   - Try to **drop onto the armed track** / delete or move an armed-track segment → **refused** with clear localized feedback; capture unharmed.
2. The take keeps recording uninterrupted throughout; on **keep**, both the punch splice and every side edit are present, each undoable.
3. **Device loss** (unplug/revoke mic mid-punch) → a clean localized error; the arrangement is untouched; the editor stays fully usable; retry works.

**Automated coverage**: `captureGuard.test.ts`, `editWhileRecording.test.tsx`.

## US4 — Search and insert a clip while the timeline is playing (P3)

1. Start **playback** of the arrangement.
2. Run a **search**, then **drag a result onto a track** (or paste at the current selection).
3. **Expect**: the clip lands at the **drop position / selection** (never the moving playhead), honouring the no-overlap/snap rule exactly as when stopped; the transport **keeps playing** with no stop-restart; the insert is **one undo step**. (The new clip becoming audible mid-play is not required.)

**Automated coverage**: `insertWhilePlaying.test.tsx`.

## Cross-cutting checks

- **Flag off** (`Editor=false`): no arm/set-in/set-out/punch/re-record surface anywhere; shortcuts inert; all existing suites (editor 15–19, recorder 028, export 029, browse/import/metadata/search) stay green.
- **A11y/i18n**: every new control keyboard-operable + screen-reader labeled; all new labels present in **en + vi** (switch locale and repeat US1); shortcuts don't fire when focus is outside the editor.
- **Theming**: region highlight, in/out glyphs (distinct from segment markers), punch/recording states correct in **dark and light**, crisp on high-DPI.

## Performance gate (Principle V, SC-012 — spike, research §1)

- Run the extended latency harness (from `specs/027-editor-recording/spike-latency-harness.html`): the **pre-roll→in-point transition is seamless**, the kept take **aligns at both splice points within the spike-set threshold** (no perceptible gap/overlap), and there is **no drift** over a long take — on an arrangement at the Sprint-17 **≥8-track** load target. During capture and playback, copy/save/search/drag-in cause **no perceptible UI freeze or dropped samples**. The spike records the threshold before the feature is considered done.
