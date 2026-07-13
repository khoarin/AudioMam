import { describe, expect, it } from 'vitest';
import {
  frameLevel,
  blockColumn,
  emptyLivePeaks,
  appendColumn,
  toPeaks,
} from '@features/editor/engine/liveMeter';

/**
 * Spec 028 (feature) T002 — pure live-visualization helpers for the record dialog. `frameLevel`
 * drives the level/VU meter; the rolling scrolling-peaks accumulator (blockColumn/appendColumn/
 * toPeaks) drives the live waveform. No DOM (Constitution §IX).
 */

const filled = (n: number, v: number): Float32Array => {
  const a = new Float32Array(n);
  a.fill(v);
  return a;
};

describe('frameLevel (meter)', () => {
  it('is zero for silence', () => {
    expect(frameLevel([filled(128, 0)])).toEqual({ peak: 0, rms: 0 });
  });

  it('reports peak = max |sample| across channels', () => {
    const block = [filled(4, 0.25), filled(4, -0.8)];
    expect(frameLevel(block).peak).toBeCloseTo(0.8, 5);
  });

  it('reports RMS of a constant block ≈ |value|', () => {
    expect(frameLevel([filled(1000, 0.5)]).rms).toBeCloseTo(0.5, 5);
  });

  it('clamps peak and rms to 1 for out-of-range samples', () => {
    const level = frameLevel([filled(8, 2)]);
    expect(level.peak).toBe(1);
    expect(level.rms).toBe(1);
  });

  it('is zero for an empty block', () => {
    expect(frameLevel([])).toEqual({ peak: 0, rms: 0 });
  });
});

describe('blockColumn (one waveform column per block)', () => {
  it('reduces a block to its min/max/rms (channels mixed to mono)', () => {
    const col = blockColumn([new Float32Array([-0.4, 0.6, 0]), new Float32Array([-0.4, 0.6, 0])]);
    expect(col.min).toBeCloseTo(-0.4, 5);
    expect(col.max).toBeCloseTo(0.6, 5);
    expect(col.rms).toBeGreaterThan(0);
  });

  it('is flat (all zero) for silence', () => {
    expect(blockColumn([filled(64, 0)])).toEqual({ min: 0, max: 0, rms: 0 });
  });
});

describe('rolling scrolling-peaks accumulator', () => {
  it('appends one column per block', () => {
    let live = emptyLivePeaks();
    live = appendColumn(live, [filled(4, 0.5)], 100);
    live = appendColumn(live, [filled(4, -0.5)], 100);
    const peaks = toPeaks(live);
    expect(peaks.length).toBe(2);
    expect(peaks.max[0]).toBeCloseTo(0.5, 5);
    expect(peaks.min[1]).toBeCloseTo(-0.5, 5);
  });

  it('drops the oldest column past the cap (bounded window)', () => {
    let live = emptyLivePeaks();
    for (let i = 0; i < 10; i += 1) live = appendColumn(live, [filled(2, i / 10)], 3);
    const peaks = toPeaks(live);
    expect(peaks.length).toBe(3);
    // The last three appended blocks (i = 7,8,9) survived; the oldest were dropped.
    expect(peaks.max[2]).toBeCloseTo(0.9, 5);
    expect(peaks.max[0]).toBeCloseTo(0.7, 5);
  });

  it('does not mutate the previous accumulator (pure)', () => {
    const a = emptyLivePeaks();
    const b = appendColumn(a, [filled(2, 0.3)], 10);
    expect(a.max.length).toBe(0);
    expect(b.max.length).toBe(1);
  });
});
