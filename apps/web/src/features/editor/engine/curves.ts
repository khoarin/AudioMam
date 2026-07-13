import type { FadeCurve } from './edlModel';

/**
 * Pure fade/crossfade curve sample tables (Sprint 22 US1, research §2). The engines apply
 * non-linear ramps via `AudioParam.setValueCurveAtTime(table × level, when, duration)` — one
 * automation event per ramp, the same cost class as the shipped linear ramps (no new DSP).
 *
 * Shapes (contract edl-envelope-v7):
 *  - `linear`      — the shipped v6 straight amplitude ramp (kept on `linearRampToValueAtTime`;
 *                    tables exist for completeness/tests).
 *  - `sinusoidal`  — EQUAL-POWER: fade-in `sin(t·π/2)`, fade-out `cos(t·π/2)`; in² + out² = 1 at
 *                    every sample, so a crossfade's two sides sum to constant power (no mid dip).
 *  - `logarithmic` — normalized exponential amplitude (slow → fast perceptually), reaching exactly
 *                    0 and 1 at the ends.
 *
 * No React, no Web Audio, no I/O — unit-tested in isolation.
 */

export type FadeDirection = 'in' | 'out';

/** Table resolution — interpolated by the audio engine; 1k samples is transparent (research §2). */
export const CURVE_TABLE_LENGTH = 1024;

/** Exponent span of the logarithmic shape (k = 3 ⇒ a 60 dB sweep, matching the level floor). */
const LOG_K = 3;

const cache = new Map<string, Float32Array>();

function computeIn(curve: FadeCurve, n: number): Float32Array {
  const table = new Float32Array(n);
  const floor = 10 ** -LOG_K;
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    if (curve === 'sinusoidal') table[i] = Math.sin((t * Math.PI) / 2);
    else if (curve === 'logarithmic') table[i] = (10 ** (LOG_K * (t - 1)) - floor) / (1 - floor);
    else table[i] = t; // linear
  }
  return table;
}

/**
 * The gain table for a fade `direction` of the given `curve` (unity peak — scale by the segment
 * level before handing to `setValueCurveAtTime`). Cached per (curve, direction, length); treat the
 * returned array as immutable.
 */
export function fadeTable(curve: FadeCurve, direction: FadeDirection, n: number = CURVE_TABLE_LENGTH): Float32Array {
  const key = `${curve}:${direction}:${n}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let table: Float32Array;
  if (curve === 'sinusoidal' && direction === 'out') {
    // cos is the exact equal-power complement of sin (NOT a mirrored sin table).
    table = new Float32Array(n);
    for (let i = 0; i < n; i += 1) table[i] = Math.cos(((i / (n - 1)) * Math.PI) / 2);
  } else if (direction === 'in') {
    table = computeIn(curve, n);
  } else {
    const asc = computeIn(curve, n);
    table = new Float32Array(n);
    for (let i = 0; i < n; i += 1) table[i] = asc[n - 1 - i];
  }
  cache.set(key, table);
  return table;
}

/** A copy of the curve table scaled to `level` — the absolute values `setValueCurveAtTime` needs. */
export function scaledFadeTable(curve: FadeCurve, direction: FadeDirection, level: number): Float32Array {
  const base = fadeTable(curve, direction);
  const out = new Float32Array(base.length);
  for (let i = 0; i < base.length; i += 1) out[i] = base[i] * level;
  return out;
}
