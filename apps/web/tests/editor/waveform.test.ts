import { describe, it, expect } from 'vitest';
import { computePeaks } from '@features/editor/engine/waveform';

describe('computePeaks', () => {
  it('reduces a mono signal to per-bucket min/max', () => {
    const mono = Float32Array.from([1, -1, 0.5, -0.5]);
    const peaks = computePeaks([mono], 2);
    expect(peaks.length).toBe(2);
    expect(Array.from(peaks.max)).toEqual([1, 0.5]);
    expect(Array.from(peaks.min)).toEqual([-1, -0.5]);
  });

  it('mixes stereo channels down to mono by averaging', () => {
    const left = Float32Array.from([1, 1]);
    const right = Float32Array.from([-1, -1]);
    const peaks = computePeaks([left, right], 1);
    // (1 + -1)/2 = 0 for every frame → flat.
    expect(peaks.max[0]).toBe(0);
    expect(peaks.min[0]).toBe(0);
  });

  it('preserves stereo content that does not cancel', () => {
    const left = Float32Array.from([0.8, 0.8]);
    const right = Float32Array.from([0.4, 0.4]);
    const peaks = computePeaks([left, right], 1);
    expect(peaks.max[0]).toBeCloseTo(0.6, 5); // (0.8 + 0.4)/2
    expect(peaks.min[0]).toBe(0); // no negative sample
  });

  it('clamps the bucket count to the available frames', () => {
    const mono = Float32Array.from([1, -1]);
    const peaks = computePeaks([mono], 100);
    expect(peaks.length).toBe(2);
  });

  it('returns zero-filled buckets for empty input', () => {
    const peaks = computePeaks([], 4);
    expect(peaks.length).toBe(4);
    expect(Array.from(peaks.max)).toEqual([0, 0, 0, 0]);
    expect(Array.from(peaks.min)).toEqual([0, 0, 0, 0]);
    expect(Array.from(peaks.rms)).toEqual([0, 0, 0, 0]);
  });

  it('computes per-bucket RMS (root mean square)', () => {
    const mono = Float32Array.from([1, -1, 0.5, -0.5]);
    const peaks = computePeaks([mono], 1); // one bucket over all four frames
    // sqrt((1 + 1 + 0.25 + 0.25) / 4) = sqrt(0.625)
    expect(peaks.rms[0]).toBeCloseTo(Math.sqrt(0.625), 5);
  });

  it('covers all frames across buckets (last bucket includes the remainder)', () => {
    const mono = Float32Array.from([0.1, 0.2, 0.3]); // 3 frames into 2 buckets
    const peaks = computePeaks([mono], 2);
    // bucket 0 → frame [0,1); bucket 1 → frames [1,3)
    expect(peaks.max[0]).toBeCloseTo(0.1, 5);
    expect(peaks.max[1]).toBeCloseTo(0.3, 5);
  });
});
