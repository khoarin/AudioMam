import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearStretchCache,
  getStretched,
  isStretchCached,
  stretchChannels,
} from '@features/editor/engine/timeStretch';

/**
 * Sprint 21 US5 (T040) — pure WSOLA time-stretch: output length is exactly the target, pitch is
 * preserved (zero-crossing rate on a sine fixture), and results are cached by the exact request key.
 */

const SR = 48_000;

/** A `frames`-long sine at `hz` (peak 0.8). */
function sine(frames: number, hz: number): Float32Array {
  const buf = new Float32Array(frames);
  for (let i = 0; i < frames; i++) buf[i] = 0.8 * Math.sin((2 * Math.PI * hz * i) / SR);
  return buf;
}

/** Zero-crossings per second — 2× the fundamental frequency for a clean sine. */
function zeroCrossingRate(buf: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < buf.length; i++) {
    if ((buf[i - 1] < 0 && buf[i] >= 0) || (buf[i - 1] >= 0 && buf[i] < 0)) crossings++;
  }
  return crossings / (buf.length / SR);
}

describe('stretchChannels', () => {
  it.each([0.5, 0.75, 1.25, 1.5, 2])('output length is round(window × %s)', (ratio) => {
    const input = sine(SR, 440);
    const out = stretchChannels([input], 0, SR, ratio);
    expect(out).toHaveLength(1);
    expect(out[0].length).toBe(Math.round(SR * ratio));
  });

  it.each([0.5, 0.75, 1.25, 1.5, 2])('pitch is preserved at ratio %s (not varispeed)', (ratio) => {
    const hz = 440;
    const out = stretchChannels([sine(SR, hz)], 0, SR, ratio);
    // A varispeed would shift the rate to hz/ratio (e.g. 880 Hz at 0.5×); WSOLA keeps it at hz.
    const rate = zeroCrossingRate(out[0]);
    expect(rate).toBeGreaterThan(2 * hz * 0.95);
    expect(rate).toBeLessThan(2 * hz * 1.05);
  });

  it('stretches only the requested source window', () => {
    const input = sine(2 * SR, 440);
    const out = stretchChannels([input], SR / 2, SR + SR / 2, 2); // 1 s window → 2 s
    expect(out[0].length).toBe(2 * SR);
  });

  it('keeps stereo channels the same length (correlated decisions)', () => {
    const out = stretchChannels([sine(SR, 440), sine(SR, 220)], 0, SR, 1.5);
    expect(out[0].length).toBe(out[1].length);
  });

  it('ratio 1 copies the window; empty windows yield empty output', () => {
    const input = sine(1_000, 440);
    const copy = stretchChannels([input], 0, 1_000, 1);
    expect(Array.from(copy[0])).toEqual(Array.from(input));
    expect(stretchChannels([input], 500, 500, 2)[0].length).toBe(0);
  });
});

describe('stretch cache', () => {
  beforeEach(() => clearStretchCache());

  it('caches by (sourceId, in, out, ratio): same key ⇒ same buffer, no recompute', () => {
    const channels = [sine(SR, 440)];
    expect(isStretchCached('src', 0, SR, 1.5)).toBe(false);
    const first = getStretched('src', 0, SR, 1.5, channels);
    expect(isStretchCached('src', 0, SR, 1.5)).toBe(true);
    const second = getStretched('src', 0, SR, 1.5, channels);
    expect(second).toBe(first); // identity — cached, not recomputed
    expect(isStretchCached('src', 0, SR, 2)).toBe(false); // a different ratio is a different key
  });
});
