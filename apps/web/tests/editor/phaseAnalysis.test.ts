import { describe, it, expect } from 'vitest';
import { channelCorrelation, isPhaseInverted } from '@features/editor/engine/phaseAnalysis';

/** A short deterministic signal (one sine cycle). */
const signal = (n = 256): Float32Array => {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.sin((2 * Math.PI * i) / n);
  return a;
};

describe('channelCorrelation', () => {
  it('is ~1 for identical channels', () => {
    const s = signal();
    expect(channelCorrelation(s, s)).toBeCloseTo(1, 5);
  });
  it('is ~-1 for polarity-inverted channels', () => {
    const s = signal();
    const inv = s.map((v) => -v) as Float32Array;
    expect(channelCorrelation(s, inv)).toBeCloseTo(-1, 5);
  });
  it('is 0 for silence', () => {
    expect(channelCorrelation(new Float32Array(128), new Float32Array(128))).toBe(0);
  });
});

describe('isPhaseInverted', () => {
  it('flags a stereo source whose L/R are inverted', () => {
    const s = signal();
    const inv = s.map((v) => -v) as Float32Array;
    expect(isPhaseInverted([s, inv])).toBe(true);
  });
  it('does not flag in-phase stereo', () => {
    const s = signal();
    expect(isPhaseInverted([s, s])).toBe(false);
  });
  it('never flags a mono source', () => {
    expect(isPhaseInverted([signal()])).toBe(false);
  });
});
