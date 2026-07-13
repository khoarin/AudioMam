import { describe, it, expect } from 'vitest';
import { SILENCE_THRESHOLD_DB, scanSilenceBounds, thresholdToAmplitude } from '@features/editor/engine/silence';

/** Build a mono buffer of `n` frames, audible (0.5) in [from, to), silent elsewhere. */
function mono(n: number, from: number, to: number): Float32Array {
  const buf = new Float32Array(n);
  for (let i = from; i < to; i++) buf[i] = 0.5;
  return buf;
}

describe('scanSilenceBounds (trim-silence, US3)', () => {
  it('threshold is fixed at −60 dBFS (≈0.001 linear)', () => {
    expect(SILENCE_THRESHOLD_DB).toBe(-60);
    expect(thresholdToAmplitude(-60)).toBeCloseTo(0.001, 4);
  });

  it('trims leading and trailing silence to the first/last audible frame', () => {
    const bounds = scanSilenceBounds([mono(1000, 100, 900)]);
    expect(bounds).toEqual({ firstAudibleFrame: 100, lastAudibleFrame: 900 });
  });

  it('returns null for a fully-silent buffer (nothing to trim to)', () => {
    expect(scanSilenceBounds([new Float32Array(1000)])).toBeNull();
  });

  it('leaves an already-tight buffer unchanged (audible at both edges)', () => {
    expect(scanSilenceBounds([mono(500, 0, 500)])).toEqual({ firstAudibleFrame: 0, lastAudibleFrame: 500 });
  });

  it('uses the per-frame peak across channels (stereo)', () => {
    const left = new Float32Array(1000); // fully silent
    const right = mono(1000, 200, 700); // audible in the middle
    expect(scanSilenceBounds([left, right])).toEqual({ firstAudibleFrame: 200, lastAudibleFrame: 700 });
  });

  it('treats sub-threshold noise as silence', () => {
    const buf = new Float32Array(1000);
    for (let i = 0; i < 1000; i++) buf[i] = 0.0005; // below −60 dBFS everywhere
    for (let i = 300; i < 600; i++) buf[i] = 0.4; // audible island
    expect(scanSilenceBounds([buf])).toEqual({ firstAudibleFrame: 300, lastAudibleFrame: 600 });
  });
});
