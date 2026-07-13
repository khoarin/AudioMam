import { describe, expect, it } from 'vitest';
import { CURVE_TABLE_LENGTH, fadeTable } from '@features/editor/engine/curves';

/**
 * Sprint 22 US1 (T008) — pure curve sample tables (research §2). `sinusoidal` is the equal-power
 * cos/sin pair (out² + in² = 1 at every sample — constant summed power through a crossfade);
 * `linear` is the identity ramp; `logarithmic` is monotonic and reaches 0 and 1 exactly at the
 * ends. Tables are cached per (curve, direction).
 */

describe('fadeTable', () => {
  it('linear is the identity ramp (in) and its mirror (out)', () => {
    const tIn = fadeTable('linear', 'in');
    const tOut = fadeTable('linear', 'out');
    expect(tIn.length).toBe(CURVE_TABLE_LENGTH);
    expect(tIn[0]).toBeCloseTo(0, 6);
    expect(tIn[tIn.length - 1]).toBeCloseTo(1, 6);
    expect(tOut[0]).toBeCloseTo(1, 6);
    expect(tOut[tOut.length - 1]).toBeCloseTo(0, 6);
    // Identity: value at the midpoint is 0.5.
    expect(tIn[Math.floor(tIn.length / 2)]).toBeCloseTo(0.5, 2);
  });

  it('sinusoidal is EQUAL-POWER: out² + in² = 1 at every sample', () => {
    const tIn = fadeTable('sinusoidal', 'in');
    const tOut = fadeTable('sinusoidal', 'out');
    for (let i = 0; i < tIn.length; i += 1) {
      expect(tIn[i] * tIn[i] + tOut[i] * tOut[i]).toBeCloseTo(1, 5);
    }
    expect(tIn[0]).toBeCloseTo(0, 6);
    expect(tIn[tIn.length - 1]).toBeCloseTo(1, 6);
    expect(tOut[0]).toBeCloseTo(1, 6);
    expect(tOut[tOut.length - 1]).toBeCloseTo(0, 6);
  });

  it('logarithmic is monotonic and reaches 0 and 1 exactly at the ends', () => {
    const tIn = fadeTable('logarithmic', 'in');
    expect(tIn[0]).toBe(0);
    expect(tIn[tIn.length - 1]).toBeCloseTo(1, 6);
    for (let i = 1; i < tIn.length; i += 1) expect(tIn[i]).toBeGreaterThanOrEqual(tIn[i - 1]);
    // Slow-then-fast: the midpoint sits well below the linear midpoint.
    expect(tIn[Math.floor(tIn.length / 2)]).toBeLessThan(0.4);

    const tOut = fadeTable('logarithmic', 'out');
    expect(tOut[0]).toBeCloseTo(1, 6);
    expect(tOut[tOut.length - 1]).toBe(0);
    for (let i = 1; i < tOut.length; i += 1) expect(tOut[i]).toBeLessThanOrEqual(tOut[i - 1]);
  });

  it('caches tables per (curve, direction) — same reference back', () => {
    expect(fadeTable('sinusoidal', 'in')).toBe(fadeTable('sinusoidal', 'in'));
    expect(fadeTable('sinusoidal', 'out')).not.toBe(fadeTable('sinusoidal', 'in'));
    expect(fadeTable('logarithmic', 'out')).toBe(fadeTable('logarithmic', 'out'));
  });
});
