import { type FadeCurve, type Segment } from '../engine/edl';
import { fadeTable } from '../engine/curves';
import type { MediaFormat } from '@lib/api';

/** Horizontal scale: CSS pixels per second of timeline (fixed default; zoom is Sprint 16). */
export const EDITOR_PX_PER_SECOND = 50;

export const FORMAT_LABEL: Record<MediaFormat, string> = {
  pcm_wav: 'WAV',
  bwf: 'BWF',
  mpeg1_layer2: 'MP2',
};

/**
 * Resolve a segment's palette-token color to its raw theme CSS variable (default ⇒ the base clip
 * color). Uses the raw `--clip-*` tokens (plain `:root`/`.dark` custom properties) rather than the
 * `@theme inline` `--color-clip-*` layer, which is not guaranteed to emit runtime `:root` vars.
 */
export function clipColorVar(color?: string): string {
  return color && color !== 'clip-default' ? `var(--${color})` : 'var(--clip)';
}

export function kHz(hz?: number): string {
  if (!hz) return '';
  const k = hz / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)} kHz`;
}

export function channelsLabel(n?: number): string {
  if (!n) return '';
  if (n === 1) return 'mono';
  if (n === 2) return 'stereo';
  return `${n}ch`;
}

/** Compact readout of the segment's non-default v6 processing: gain (dB), pan (L/R %), stretch (×). */
export function processingBadge(segment: Segment): string {
  const parts: string[] = [];
  const gainDb = segment.gainDb ?? 0;
  if (gainDb !== 0) parts.push(`${gainDb > 0 ? '+' : ''}${Number(gainDb.toFixed(1))} dB`);
  const pan = segment.pan ?? 0;
  if (pan < 0) parts.push(`L${Math.round(-pan * 100)}`);
  else if (pan > 0) parts.push(`R${Math.round(pan * 100)}`);
  const stretch = segment.stretch ?? 1;
  if (stretch !== 1) parts.push(`×${stretch}`);
  return parts.join(' ');
}

/**
 * CSS clip-path tracing a fade curve (Sprint 22 US1): the filled area under the ramp, shaped by the
 * actual curve table (9 points — a faithful glyph; linear degrades to the shipped v6 triangle).
 */
export function curveClipPath(curve: FadeCurve, direction: 'in' | 'out'): string {
  const table = fadeTable(curve, direction, 9);
  const pts = Array.from(table, (v, i) => `${((i / (table.length - 1)) * 100).toFixed(1)}% ${((1 - v) * 100).toFixed(1)}%`);
  return direction === 'in' ? `polygon(${pts.join(', ')}, 100% 100%)` : `polygon(${pts.join(', ')}, 0% 100%)`;
}

/** Timecode m:ss.mmm from seconds — the source/record points in an EDL event read this way. */
export function timecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
