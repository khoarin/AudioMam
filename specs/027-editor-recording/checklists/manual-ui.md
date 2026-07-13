# Manual UI Test Checklist — Editor Recording (Sprint 19 / 027)

**Purpose**: validate the recording feature in the real UI (constitution DoD — manual UI checklist).
**Run against**: the app on `localhost`/`https` (getUserMedia needs a secure context), API + web dev
server running, the `Editor` **and** `Media` feature flags **on**, an audio input device available,
and the standard sample media imported. Headphones recommended (no live input monitoring).

Legend: ☐ = to verify. Each item is `action → expected`.

## US1 — Arm & record into a reserved empty file (P1) 🎯

- ☐ In the browser, create a **named empty file** (e.g. `voiceover-take`) in a writable folder → it
  appears, visibly empty (no media).
- ☐ In the editor, on a track, open the **destination** control → pick that empty file (it appears
  under "Choose an empty file"; files that already have media do **not**) → the control shows it as
  the reserved destination.
- ☐ Click **arm** on that track → the arm indicator lights; arming a second track disarms the first
  (only one armed at a time).
- ☐ Press **Record** (was disabled until armed+assigned) → grant mic access → the transport shows a
  recording state and a "Recording…" indicator; audio begins capturing from the playhead.
- ☐ Speak a few seconds → press **Stop** → a **keep/discard** review appears.
- ☐ Choose **Keep** → a new segment appears on the armed track at the record position; **playing it
  back reproduces what you recorded**, gap-free. The reserved file now shows media in the browser.
- ☐ **Undo** → the segment is removed; the captured catalog file **persists** (still browsable).
- ☐ Record again → choose **Discard** → nothing is written (no new file, no segment).
- ☐ Deny mic access on a fresh attempt → a localized error appears ("Microphone access was denied…");
  the rest of the editor stays usable.

## US2 — Multitrack overdub (P2)

- ☐ With one track carrying audio (imported or recorded), assign + arm a **second** empty track.
- ☐ Press **Record** → the **existing track plays back** while you record; you do **not** hear your
  own input echoed (no live monitor). Stop → Keep.
- ☐ Play the arrangement → both tracks play together **in sync** (within the agreed latency budget —
  see the T001 spike). *(If the spike set `RECORD_COMPENSATION_SECONDS`, confirm the overdub lands
  aligned; if still 0, expect it late by the round-trip.)*
- ☐ Set the armed track's **input level** (Sprint 17) non-zero, record, keep → the captured level
  reflects it.

## US3 — Record into a newly-created file (P3)

- ☐ Select a folder in the browser; on a track, open the destination control → choose **New file ·
  {folder}**.
- ☐ Arm, record, stop, **Keep** → a **new catalog file** appears in that folder with an auto name and
  the captured audio; a segment references it on the track.
- ☐ Repeat so the auto-name would collide → it auto-uniquifies (no prompt).
- ☐ Try a folder without write rights → refused with clear feedback; nothing captured/created.

## US4 — Markers (P4)

- ☐ On a recorded segment, position the playhead inside it and press **M** (or the marker action) →
  a marker glyph appears at the playhead.
- ☐ Click a marker glyph → the playhead **seeks** to it.
- ☐ **Split** the segment between two markers → each marker travels to the half it falls in. **Trim**
  the head past a marker → that marker is dropped.
- ☐ **Save & reopen** the edit → markers persist. **Undo** a marker add → reverted.

## US5 — Head/tail preview (P5)

- ☐ Select a single recorded segment → **Preview start** plays a short window from the start and
  stops; **Preview end** plays a short window at the end.
- ☐ On a segment shorter than the window → it plays whole, no error.
- ☐ Controls are keyboard-operable (Tab + Enter) and screen-reader labeled; preview doesn't change
  the edit.

## Cross-cutting

- ☐ **Flag off**: turn the `Editor` flag off → no arm/record/marker/preview control or shortcut is
  reachable; the Record control is inert.
- ☐ **2 GiB guard**: (long take, or a forced small limit) capture stops cleanly at the limit keeping
  what was captured; the take can still be kept/discarded.
- ☐ **Non-destructive**: after any record/keep/undo, the referenced source media is byte-for-byte
  unchanged; no existing segment/source is altered.
- ☐ **i18n**: switch to Vietnamese → all recording labels/messages are localized.
- ☐ **Theme**: armed indicator, recording state, and marker glyphs are correct and crisp in dark
  (default) and light.
- ☐ **Performance** (T054): on a ≥8-populated-track edit, recording and overdub playback stay
  responsive with no perceptible freeze or dropped samples.

## Notes

- Items under US2 sync, T054 performance, and the 2 GiB long-take path depend on the **T001 latency
  spike** and real hardware; run them once the spike sets the compensation and (if needed) the
  AudioWorklet capture lands. Everything else is exercisable today against the shipped, tested code.
