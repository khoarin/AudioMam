# Performance Spike Guide (SC-009 / T035) — Editor Transport & Audition

**Feature**: 024-editor-transport-audition | **Constitution**: Principle V (performance budgets are acceptance gates)

This is the runnable procedure for the Sprint-16 performance spike: measure playback/scrub/zoom at the sample tier + a long-duration file, then **set the SC-009 latency threshold** from the results. Also covers the T034 dark/light visual review. Run before the sprint is marked done.

## Prerequisites

- `Editor` feature flag on; sign in as the test user.
- Sample media imported: **PCM WAV, BWF, MPEG-1 Layer II**, plus a **long-duration** file (and a **phase-inverted stereo** sample for the phase check).
- `pnpm dev` running; open the editor and bring a file in.

## What to measure

| Metric | Definition | Cost lives in |
|---|---|---|
| **Time-to-first-audio (TTFA)** | Play click → first sound | `decodeToChannels` (first play only; buffers cached after) + scheduling |
| **Playhead sync** | Playhead reaches the end at the correct wall-clock time | `AudioContext.currentTime` clock accuracy |
| **Scrub follow-lag** | `pointermove` → audible grain | `scrub()` (cache hit) + `BufferSource.start` |
| **Zoom / fit-all** | Re-render frame time on rescale | React re-render + layout |

## Method A — DevTools only (fast; enough to set a threshold)

1. Chrome DevTools → **Performance** → **Record**.
2. Press Play, then scrub (drag the ruler), then click fit-all → **Stop**.
3. Read from the flame chart:
   - **TTFA**: gap from the click / `pointerup` to the first Web Audio render quantum (or the first `Playhead` paint after Play).
   - **Scrub lag**: distance between a `pointermove` and the following audio callback.
   - **Zoom**: find the **long task** (>50 ms, flagged red) on fit-all; its duration is the number.
4. **Playhead sync**: play the known-length sample (e.g. 10 s) and confirm the playhead hits the end at ~10 s (±a few ms).

## Method B — precise, via User Timing marks (temporary; remove before merge)

Add marks at the seams, then read them in the Performance **Timings** track or the console.

`engine/playbackEngine.ts` → `play` (around the scheduling loop):
```ts
performance.mark('ttfa:start');
// ... after the for-loop that schedules nodes, before tick(...):
performance.measure('time-to-first-audio', 'ttfa:start');
```
`engine/playbackEngine.ts` → `scrub`:
```ts
performance.mark('scrub:start');
// ... after node.start(...):
performance.measure('scrub-grain', 'scrub:start');
```
`ZoomControls.tsx` → `onFit`:
```ts
performance.mark('zoom:start');
setPxPerSecond(fitAll(seconds, getViewportWidth()));
requestAnimationFrame(() => performance.measure('zoom-fit', 'zoom:start'));
```
Read in the console:
```js
performance.getEntriesByType('measure').map((m) => [m.name, Math.round(m.duration)]);
```

## Record the results + set the threshold

Fill in, then set SC-009 from the **worst** sample (research §7). Paste this into the PR / architecture note.

```
| Sample        | TTFA (ms) | Scrub lag (ms) | Zoom fit (ms) | Playhead sync |
|---------------|-----------|----------------|---------------|---------------|
| WAV (short)   |           |                |               | ok / drift ms |
| BWF           |           |                |               |               |
| MP2           |           |                |               |               |
| Long-duration |           |                |               |               |
```
**SC-009 threshold (set from the above):** TTFA ≤ ____ ms · scrub ≤ ____ ms · no task > 50 ms · playhead drift ≤ ____ ms.

Mitigations already in the design if a number is over budget: decode runs off the main thread (worker); buffers are cached (replay is instant); the schedule is O(segments); the playhead uses `requestAnimationFrame`.

## T034 — dark/light visual review (screenshots)

Use Playwright (template: `e2e/editor-responsive.spec.ts`):
```ts
await page.emulateMedia({ colorScheme: 'dark' });   // then 'light'
await page.locator('[data-slot="editor-panel"]').screenshot({ path: 'editor-dark.png' });
```
Compare `editor-dark.png` / `editor-light.png` against `docs/mockup/edit-page.html`: playhead, selection band, expanded track, and phase marker — colours must come from theme tokens (no ad-hoc hex), crisp on retina (no blur), correct in both themes (FR-024 / SC-011).

## Done when

- [ ] Results table filled for all sample formats + the long file.
- [ ] SC-009 threshold set and recorded; measured values within it (or a documented follow-up if not).
- [ ] Temporary `performance.*` marks removed.
- [ ] Dark + light screenshots reviewed against the mockup.
