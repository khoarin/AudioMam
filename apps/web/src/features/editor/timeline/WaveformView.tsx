import { useEffect, useRef } from 'react';
import { cn } from '@lib/utils';
import type { Peaks } from '../engine/waveform';

/**
 * The waveform renderer (Sprint 15, feature 023, FR-022/SC-008). Draws the industry-standard DAW
 * look: a filled **min/max peak envelope** (continuous, asymmetric) with an **RMS body** on top, from
 * the decoded audio's per-column peaks. Colored from the shared `--color-waveform` token (correct in
 * dark + light) on a device-pixel-ratio-aware `<canvas>` for retina crispness.
 */

/** Minimal 2D-context surface the pure draw routine needs (a real `CanvasRenderingContext2D` fits). */
export interface WaveformDrawContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

export interface DrawWaveformOptions {
  peaks: Peaks;
  /** CSS pixels (pre-DPR-scale). */
  width: number;
  height: number;
  /** Outer min/max peak envelope color (lighter/translucent). */
  peakColor: string;
  /** Inner RMS body color (stronger). */
  rmsColor: string;
  /**
   * Linear amplitude multiplier from the segment's gain (Sprint 21, US1): a boosted clip draws
   * taller, clamped per sample to full scale so it never overflows its lane. Default 1 (unity).
   */
  amplitudeScale?: number;
}

/** Fraction of the half-height a full-scale sample fills (leaves a little headroom). */
const WAVEFORM_AMPLITUDE = 0.9;

/** Aggregate the peak buckets covering pixel column `x` of `columns`. */
function columnRange(length: number, x: number, columns: number): [number, number] {
  const start = Math.floor((x / columns) * length);
  const end = Math.max(start + 1, Math.floor(((x + 1) / columns) * length));
  return [start, Math.min(end, length)];
}

/** Peak (min/max) envelope — continuous, asymmetric filled shape. */
function drawPeakEnvelope(
  ctx: WaveformDrawContext,
  peaks: Peaks,
  columns: number,
  mid: number,
  scale: number,
  amp: number,
): void {
  for (let x = 0; x < columns; x++) {
    const [start, end] = columnRange(peaks.length, x, columns);
    let lo = 0;
    let hi = 0;
    for (let i = start; i < end; i++) {
      if (peaks.min[i] < lo) lo = peaks.min[i];
      if (peaks.max[i] > hi) hi = peaks.max[i];
    }
    const top = mid - Math.min(1, hi * amp) * scale;
    const bottom = mid - Math.max(-1, lo * amp) * scale;
    ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
  }
}

/** RMS body — symmetric, stronger, sits inside the peak envelope. */
function drawRmsBody(
  ctx: WaveformDrawContext,
  peaks: Peaks,
  columns: number,
  mid: number,
  scale: number,
  amp: number,
): void {
  for (let x = 0; x < columns; x++) {
    const [start, end] = columnRange(peaks.length, x, columns);
    let level = 0;
    for (let i = start; i < end; i++) if (peaks.rms[i] > level) level = peaks.rms[i];
    const half = Math.min(1, level * amp) * scale;
    if (half > 0) ctx.fillRect(x, mid - half, 1, Math.max(1, half * 2));
  }
}

/**
 * Pure renderer — no DOM; unit-tested with a fake context. Two passes over 1px columns give the
 * industry-standard look: a filled min/max peak envelope with the RMS body inside it. Column count =
 * pixel width, so the shape is continuous at any clip size (a real waveform, not spaced bars).
 */
export function drawWaveform(ctx: WaveformDrawContext, options: DrawWaveformOptions): void {
  const { peaks, width, height, peakColor, rmsColor, amplitudeScale = 1 } = options;
  ctx.clearRect(0, 0, width, height);
  if (peaks.length === 0 || width <= 0 || height <= 0) return;

  const mid = height / 2;
  const scale = mid * WAVEFORM_AMPLITUDE;
  const columns = Math.max(1, Math.floor(width));
  const amp = Math.max(0, amplitudeScale);

  ctx.fillStyle = peakColor;
  drawPeakEnvelope(ctx, peaks, columns, mid, scale, amp);
  ctx.fillStyle = rmsColor;
  drawRmsBody(ctx, peaks, columns, mid, scale, amp);
}

export function WaveformView({
  peaks,
  label,
  className,
  amplitudeScale = 1,
}: Readonly<{
  peaks: Peaks;
  label?: string;
  className?: string;
  /** Linear amplitude multiplier from the segment gain (Sprint 21, US1); 1 = unity. */
  amplitudeScale?: number;
}>) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    if (cssWidth <= 0 || cssHeight <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Read the RAW theme token (`--waveform`), which is emitted on :root/.dark — unlike the Tailwind
    // `--color-waveform` alias, which `@theme inline` does NOT expose to getComputedStyle. Two shades:
    // a translucent peak envelope + a solid RMS body, both adapting to light/dark. A concrete fallback
    // avoids ever handing the canvas an unresolvable value (which would render black).
    const style = getComputedStyle(canvas);
    const base =
      style.getPropertyValue('--waveform').trim() ||
      style.getPropertyValue('--color-waveform').trim() ||
      'oklch(0.6 0.14 258)';
    const peakColor = `color-mix(in oklch, ${base} 45%, transparent)`;
    const rmsColor = base;
    drawWaveform(ctx, { peaks, width: cssWidth, height: cssHeight, peakColor, rmsColor, amplitudeScale });
  }, [peaks, amplitudeScale]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      data-slot="waveform-view"
      className={cn('block h-full w-full', className)}
    />
  );
}
