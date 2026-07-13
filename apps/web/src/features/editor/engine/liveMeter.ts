import type { Peaks } from './waveform';

/**
 * Pure live-visualization helpers for the record dialog (spec 028). Fed by the recorder's live-sample
 * tap (`onFrame`), one captured block at a time:
 *  - `frameLevel` → the live level/VU meter (peak + RMS of the incoming block).
 *  - the rolling scrolling-peaks accumulator (`blockColumn`/`appendColumn`/`toPeaks`) → the live
 *    waveform of the take-so-far, a bounded (scrolling) window drawn by the existing `drawWaveform`.
 *
 * All functions are DOM-free and unit-tested (Constitution §IX). Silence yields zero level and flat
 * columns, so the meter sits at its floor and the waveform draws flat (FR-008).
 */

/** Live input level for one captured block: peak = max |sample|, rms = √mean(sample²), each clamped 0..1. */
export function frameLevel(block: readonly Float32Array[]): { peak: number; rms: number } {
  let peak = 0;
  let sumSquares = 0;
  let count = 0;
  for (const channel of block) {
    for (let i = 0; i < channel.length; i += 1) {
      const sample = channel[i];
      const magnitude = Math.abs(sample);
      if (magnitude > peak) peak = magnitude;
      sumSquares += sample * sample;
      count += 1;
    }
  }
  const rms = count > 0 ? Math.sqrt(sumSquares / count) : 0;
  return { peak: Math.min(1, peak), rms: Math.min(1, rms) };
}

/** One waveform column (min/max/rms) reduced from a captured block, channels averaged to mono. */
export function blockColumn(block: readonly Float32Array[]): { min: number; max: number; rms: number } {
  const frames = block[0]?.length ?? 0;
  const channelCount = block.length;
  if (frames === 0 || channelCount === 0) return { min: 0, max: 0, rms: 0 };

  let min = 0;
  let max = 0;
  let sumSquares = 0;
  for (let i = 0; i < frames; i += 1) {
    let mono = 0;
    for (let ch = 0; ch < channelCount; ch += 1) mono += block[ch][i] ?? 0;
    mono /= channelCount;
    if (mono < min) min = mono;
    if (mono > max) max = mono;
    sumSquares += mono * mono;
  }
  return { min, max, rms: Math.sqrt(sumSquares / frames) };
}

/** A rolling window of waveform columns (mutable-free; grown via `appendColumn`). */
export interface LivePeaks {
  readonly min: readonly number[];
  readonly max: readonly number[];
  readonly rms: readonly number[];
}

export function emptyLivePeaks(): LivePeaks {
  return { min: [], max: [], rms: [] };
}

/**
 * Append a block's column to the rolling window, dropping the oldest columns once the window exceeds
 * `maxColumns` (the scrolling behavior). Pure — returns a new `LivePeaks`.
 */
export function appendColumn(prev: LivePeaks, block: readonly Float32Array[], maxColumns: number): LivePeaks {
  const column = blockColumn(block);
  const min = [...prev.min, column.min];
  const max = [...prev.max, column.max];
  const rms = [...prev.rms, column.rms];
  const overflow = Math.max(0, min.length - maxColumns);
  if (overflow === 0) return { min, max, rms };
  return { min: min.slice(overflow), max: max.slice(overflow), rms: rms.slice(overflow) };
}

/** Convert the rolling window to a `Peaks` the pure `drawWaveform` renders. */
export function toPeaks(live: LivePeaks): Peaks {
  return {
    min: Float32Array.from(live.min),
    max: Float32Array.from(live.max),
    rms: Float32Array.from(live.rms),
    length: live.min.length,
  };
}
