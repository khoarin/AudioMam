# Quickstart & Validation: Editor Level & Time Processing (Sprint 21, spec 031)

Manual validation for each user story plus the Principle-V performance gate. Front-end only; no
back-end setup beyond the usual dev stack. All behavior is behind the **`Editor`** feature flag.

## Prerequisites

- Dev stack running (`apps/web` on Vite; API up for edit save/load) with the **`Editor` flag ON**.
- An edit open with at least one track carrying a segment from the standard sample media
  (PCM/BWF/MP2), plus a **quiet** segment (for normalize) and a **stereo** and a **mono** source
  (for pan) — the fixtures used by prior editor sprints.
- Automated suites green first (test-first): `cd apps/web && pnpm test` (Vitest/RTL). The pure and
  flow tests below back each story.

## US1 — Gain / level (P1) — "+6 dB segment → amplitude"

1. Select a segment; raise its gain by **+6 dB** (nudge or type).
2. **Expect**: it plays ~2× louder (measurable), its waveform re-renders taller, no source bytes
   change, one **undo** restores exactly, and it **survives save + reopen**.
3. Select **multiple** segments → apply gain → all change together (one undo); a **locked** member is
   skipped with feedback.
4. Make a **selection range** covering part of a segment → apply gain → the segment splits at the
   range bounds and only that span changes.
5. Adjust **track** gain → the lane scales (clamped −60…+6 dB).

## US2 — Fade in/out (P1) — "fade out end"

1. Add a **fade-out** of ~1.5 s to a segment's tail.
2. **Expect**: the tail ramps smoothly to silence; a fade curve is drawn; one undo restores; survives
   save/reopen.
3. Add a **fade-in**; verify a fade longer than the segment **clamps**, and fade-in + fade-out on a
   short segment **meet at most at one point** (never overlap).
4. Apply a **track fade** → fade-in appears on the track's earliest segment, fade-out on its latest.
5. A **locked** segment refuses fades with feedback.

## US3 — Normalize (P2) — "normalize peak"

1. Select the **quiet** segment → **Normalize**.
2. **Expect**: its peak is lifted to the **0 dBFS** ceiling by a computed gain (stored as `gainDb`);
   one undo restores; survives save/reopen.
3. Normalize a **silent** segment → **no change** (no error). Normalize an **already-loud** segment →
   ~0 dB change (never pushed past the ceiling). Normalize a **selection** → each member normalized;
   locked skipped.

## US4 — Pan & volume (P2) — "pan L/R"

1. Pan a **stereo** segment **hard-L** → it plays in the left channel (right → silence); center is the
   default; one undo restores; survives save/reopen.
2. Set **volume** from the segment's inline control → level changes exactly as a US1 gain (same
   attribute).
3. Pan a **mono** segment → it is **placed** in the field (not silenced).
4. A **locked** segment refuses pan/volume.

## US5 — Time-stretch (P3) — "stretch length"

1. Time-stretch a segment to **1.5×** → it becomes 50% longer on the timeline, **pitch preserved**,
   same source window; then **0.75×** shorter. One undo restores; survives save/reopen.
2. A stretch that would **overlap the next segment** is **refused** with feedback (move/trim to make
   room first — no ripple).
3. An **extreme** ratio clamps to **0.5×…2×** with feedback. A **locked** segment refuses.
4. While a stretch computes, the segment shows a brief **pending** indicator; playback is never
   blocked.

## Export consistency (FR-011)

- Apply gain (+6 dB), a fade-out, a hard-L pan, and a 1.5× stretch to segments, then **Export** (spec
  029). **Expect**: the rendered master **includes** the gain (louder), the fade (tail ramps), the pan
  (left channel), and the stretched segment at its **new length** — i.e. the delivered file matches
  what the transport plays. A plain (unprocessed) edit exports byte-identical to before.

## Envelope round-trip

- Save an edit using gain/fade/pan/stretch → reload → all values restored (**v6**).
- Reopen a **pre-Sprint-21** saved edit (v1–v5) → unity gain, center pan, no fade, no stretch; it
  becomes v6 on next save. No data loss.

## Cross-cutting checks

- **Flag off** → no processing surface reachable; prior-sprint editor stays as-is; existing
  browse/import/metadata/search + editor 15–20 + export suites green (zero regression, Principle III).
- **a11y / i18n** → every new control is keyboard-operable and screen-reader labeled; all labels and
  messages present in **en** and **vi**; shortcuts do not fire with the flag off or focus outside the
  editor.
- **Visuals** → fade curves, boosted-amplitude waveforms, pan/volume controls, and stretched widths
  use theme tokens, crisp on high-DPI, correct in dark + light.

## Performance gate (Principle V / SC-012) — REQUIRED before done

- On the **≥8-track** load target: applying gain/fade/pan/normalize causes **no perceptible glitch or
  dropout**.
- **Time-stretch spike** (research §1): the pitch-preserving DSP meets the quality bar across
  0.5×/0.75×/1.25×/1.5×/2× on a voice fixture, and the offline compute runs **off the render path**
  (cached; a pending indicator, never a transport stall). The quantitative bar is set by the spike
  and recorded before US5 is accepted. Extends the Sprint-19/20 latency harness.
