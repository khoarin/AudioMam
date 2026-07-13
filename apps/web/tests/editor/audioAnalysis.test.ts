import { describe, expect, it } from 'vitest';
import { peakDbOf } from '@features/editor/engine/audioAnalysis';

/**
 * Sprint 21 US3 (T025) — pure peak scan for normalize: max |sample| over the window in dBFS;
 * −Infinity for pure silence; stereo uses the per-frame channel peak.
 */

describe('peakDbOf', () => {
  it('full-scale ⇒ 0 dBFS; half-scale ⇒ ≈ −6 dBFS', () => {
    const full = new Float32Array([0, 1, 0]);
    expect(peakDbOf([full], 0, 3)).toBeCloseTo(0, 5);
    const half = new Float32Array([0, 0.5, 0]);
    expect(peakDbOf([half], 0, 3)).toBeCloseTo(20 * Math.log10(0.5), 3); // ≈ −6.02
  });

  it('pure silence ⇒ −Infinity (normalize no-ops, never divides by zero)', () => {
    expect(peakDbOf([new Float32Array(100)], 0, 100)).toBe(Number.NEGATIVE_INFINITY);
  });

  it('scans only the requested window', () => {
    const buf = new Float32Array(100);
    buf[10] = 1; // outside the window below
    buf[50] = 0.25; // inside
    expect(peakDbOf([buf], 40, 60)).toBeCloseTo(20 * Math.log10(0.25), 3);
  });

  it('negative excursions count via |sample|, and stereo takes the per-frame channel peak', () => {
    const left = new Float32Array([0, -0.8, 0]);
    const right = new Float32Array([0, 0.1, 0]);
    expect(peakDbOf([left, right], 0, 3)).toBeCloseTo(20 * Math.log10(0.8), 3);
  });

  it('clamps the window to the buffer and handles empty input', () => {
    expect(peakDbOf([], 0, 10)).toBe(Number.NEGATIVE_INFINITY);
    const buf = new Float32Array([0.5]);
    expect(peakDbOf([buf], 0, 999)).toBeCloseTo(20 * Math.log10(0.5), 3);
  });
});
