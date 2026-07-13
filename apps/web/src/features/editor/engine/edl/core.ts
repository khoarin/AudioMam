/**
 * Pure, framework-free EDL/segment model for the audio editor (Sprint 15, feature 023).
 *
 * An edit is a non-destructive Edit Decision List: segments only *reference* a source file and a
 * portion of it; nothing here touches audio bytes (Constitution IV). All time values are integer
 * SAMPLE FRAMES — sample-accurate (data-model §3). Single track this sprint; the `tracks` array is
 * multitrack-ready (Sprint 17). No React, no I/O, no new dependency — unit-tested in isolation
 * (research §10). Every operation returns a new `Edl` (structural sharing) so undo/redo (S16) can
 * layer on top without change.
 */

export const EDL_VERSION = 7 as const;
export const DEFAULT_SAMPLE_RATE = 48_000;
export const DEFAULT_TRACK_ID = 'track-0';

/** Per-track level bounds in decibels (0 dB = unity gain); the minimum is effectively silent. */
export const LEVEL_MIN_DB = -60;
export const LEVEL_MAX_DB = 6;
export const LEVEL_DEFAULT_DB = 0;

/**
 * Per-SEGMENT level bounds in decibels (envelope v6, Sprint 21). Deliberately wider than the
 * per-track trim above (+6): normalize (FR-007) writes this same attribute and must be able to lift
 * quiet material to the 0 dBFS ceiling, so the segment range carries +24 dB of headroom. Never use
 * the track-scoped `clampDb`/`dbToGain` for segment gain — they would silently cap at +6 (plan U1).
 */
export const SEGMENT_GAIN_MIN_DB = -60;
export const SEGMENT_GAIN_MAX_DB = 24;

/** Supported time-stretch ratio range (envelope v6, Sprint 21, FR-012): half to double length. */
export const STRETCH_MIN = 0.5;
export const STRETCH_MAX = 2;

/**
 * Fixed design-system segment-color palette (envelope v4, Sprint 18). Values are theme-token ids
 * (mapped to `--color-clip-*` CSS variables), never ad-hoc hex — front-end constitution §XV.
 */
export const SEGMENT_COLORS = [
  'clip-default',
  'clip-amber',
  'clip-blue',
  'clip-green',
  'clip-rose',
  'clip-violet',
  'clip-cyan',
] as const;
export type SegmentColor = (typeof SEGMENT_COLORS)[number];
export const DEFAULT_SEGMENT_COLOR: SegmentColor = 'clip-default';
/** Maximum length of a segment display label (envelope v4). */
export const SEGMENT_NAME_MAX = 120;

export const isSegmentColor = (v: unknown): v is SegmentColor =>
  typeof v === 'string' && (SEGMENT_COLORS as readonly string[]).includes(v);

/**
 * Fade / crossfade curve shapes (envelope v7, Sprint 22, FR-001/FR-003): `linear` is the shipped v6
 * ramp; `logarithmic` is a normalized exponential amplitude ramp; `sinusoidal` is the equal-power
 * cos/sin pair (a crossfade's two sides sum to constant power — no mid-fade dip). Sample tables live
 * in `engine/curves.ts`; the engines apply non-linear shapes via `AudioParam.setValueCurveAtTime`.
 */
export const FADE_CURVES = ['linear', 'logarithmic', 'sinusoidal'] as const;
export type FadeCurve = (typeof FADE_CURVES)[number];
export const DEFAULT_FADE_CURVE: FadeCurve = 'linear';
/** The default curve for a NEW crossfade (research §9): equal-power, the click/dip-free broadcast default. */
export const DEFAULT_CROSSFADE_CURVE: FadeCurve = 'sinusoidal';

export const isFadeCurve = (v: unknown): v is FadeCurve =>
  typeof v === 'string' && (FADE_CURVES as readonly string[]).includes(v);

/**
 * What a segment's `sourceFileId` denotes (envelope v7, Sprint 22 US2): a catalog **file** (default,
 * v1–v6 behavior) or an owner-scoped edit **asset** (a merge bounce, streamed from
 * `/api/editor/assets/{id}/media` — never a browsable catalog file).
 */
export const SOURCE_KINDS = ['file', 'asset'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** Clamp a decibel level to the valid per-track range (FR-015/FR-016). */
export function clampDb(db: number): number {
  if (!Number.isFinite(db)) return LEVEL_DEFAULT_DB;
  return Math.min(LEVEL_MAX_DB, Math.max(LEVEL_MIN_DB, db));
}

/** Convert a decibel level to a linear amplitude gain (0 dB → 1). At the minimum bound, silent. */
export function dbToGain(db: number): number {
  const clamped = clampDb(db);
  if (clamped <= LEVEL_MIN_DB) return 0;
  return 10 ** (clamped / 20);
}

/** Clamp a decibel level to the per-SEGMENT range (−60…+24, envelope v6 — FR-001/FR-007). */
export function clampSegmentDb(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.min(SEGMENT_GAIN_MAX_DB, Math.max(SEGMENT_GAIN_MIN_DB, db));
}

/**
 * Segment-scoped dB → linear gain (envelope v6): clamps to −60…+24 (NOT the +6 track bound — a
 * +24 dB or normalize-computed gain must not be capped, plan U1). At the floor, silent.
 */
export function segmentDbToGain(db: number): number {
  const clamped = clampSegmentDb(db);
  if (clamped <= SEGMENT_GAIN_MIN_DB) return 0;
  return 10 ** (clamped / 20);
}

/** Clamp a stereo pan position to −1…+1 (envelope v6, FR-009); non-finite ⇒ center. */
export function clampPan(pan: number): number {
  if (!Number.isFinite(pan)) return 0;
  return Math.min(1, Math.max(-1, pan));
}

/** Clamp a time-stretch ratio to the supported 0.5…2 range (FR-012); non-finite ⇒ 1 (no stretch). */
export function clampStretch(ratio: number): number {
  if (!Number.isFinite(ratio)) return 1;
  return Math.min(STRETCH_MAX, Math.max(STRETCH_MIN, ratio));
}

/**
 * A segment-relative cue point (envelope v5, Sprint 19). Stored as a point in the SOURCE's frames
 * (`frameInSource`), so it travels with the audio: move is a no-op, split partitions markers at the
 * cut's source frame, and trim drops markers outside the new window (data-model §1.3). A marker is
 * "in" its segment iff `sourceInFrames ≤ frameInSource < sourceOutFrames`.
 */
export interface SegmentMarker {
  /** A point within the source, in the source's own frames (≥ 0). */
  readonly frameInSource: number;
  /** Optional label (≤ SEGMENT_NAME_MAX); absent ⇒ unnamed. */
  readonly name?: string;
}

export interface Segment {
  readonly id: string;
  readonly sourceFileId: string;
  /** Start offset within the source, in the source's own frames (inclusive). */
  readonly sourceInFrames: number;
  /** End offset within the source (exclusive); must exceed `sourceInFrames`. */
  readonly sourceOutFrames: number;
  /** Start on the timeline, in project frames; ≥ 0, non-overlapping per track. */
  readonly positionFrames: number;
  /**
   * Reversible stereo phase fix (Sprint 16, envelope v2): when true, one channel is inverted on
   * playback so out-of-phase L/R play in phase (FR-019). Absent/false ⇒ no fix. Non-geometric.
   */
  readonly polarityInverted?: boolean;
  /** Display label (envelope v4, Sprint 18): ≤ 120 chars; absent ⇒ default display (FR-015). Non-geometric. */
  readonly name?: string;
  /** Segment color (envelope v4, Sprint 18): a palette-token id, never hex; absent ⇒ default (FR-016). */
  readonly color?: SegmentColor;
  /** Edit-protection flag (envelope v4, Sprint 18): when true, protected from all edits (FR-012/013). */
  readonly locked?: boolean;
  /** Segment-relative cue points (envelope v5, Sprint 19): absent ⇒ none (FR-015/016). Non-geometric. */
  readonly markers?: readonly SegmentMarker[];
  /**
   * Per-segment level in dB (envelope v6, Sprint 21): the single source of truth for gain (US1),
   * volume (US4), and normalize's result (US3). −60…+24; absent ⇒ 0 (unity). Non-geometric.
   */
  readonly gainDb?: number;
  /** Stereo placement −1 (hard L) … +1 (hard R) (envelope v6, US4): equal-power; absent ⇒ 0 (center). */
  readonly pan?: number;
  /** Linear fade-in length on the head, in TIMELINE frames (envelope v6, US2): absent ⇒ 0. */
  readonly fadeInFrames?: number;
  /** Linear fade-out length on the tail, in TIMELINE frames (envelope v6, US2): absent ⇒ 0. */
  readonly fadeOutFrames?: number;
  /**
   * Time-stretch ratio (envelope v6, US5): timeline length = source window × ratio, pitch preserved,
   * source window unchanged. 0.5…2; absent ⇒ 1 (no stretch). GEOMETRIC — the only v6 field that is.
   */
  readonly stretch?: number;
  /**
   * Crossfade with the PREVIOUS segment on the track (envelope v7, Sprint 22 US1): presence marks the
   * crossfade; its DURATION is the geometric overlap between the two segments (one degree of freedom
   * — no stored length, contract edl-envelope-v7). Zero overlap ⇒ inert (canonicalized away on
   * serialize). Absent ⇒ hard cut (v6 behavior).
   */
  readonly crossfadeCurve?: FadeCurve;
  /** Curve shape of the v6 `fadeInFrames` ramp (envelope v7, US1/FR-003). Absent ⇒ linear. */
  readonly fadeInCurve?: FadeCurve;
  /** Curve shape of the v6 `fadeOutFrames` ramp (envelope v7, US1/FR-003). Absent ⇒ linear. */
  readonly fadeOutCurve?: FadeCurve;
  /** What `sourceFileId` denotes (envelope v7, US2): a catalog file (absent/'file') or an edit asset. */
  readonly sourceKind?: SourceKind;
}

export interface Track {
  readonly id: string;
  readonly index: number;
  readonly segments: readonly Segment[];
  /**
   * Per-track default output (playback) level in dB (envelope v3, Sprint 17): scales the lane's
   * contribution to playback (FR-015). Absent ⇒ 0 dB (unity).
   */
  readonly outputLevelDb?: number;
  /**
   * Per-track default input (record) level in dB (envelope v3, Sprint 17): stored default consumed
   * when recording arrives (Sprint 19, FR-016). Absent ⇒ 0 dB (unity).
   */
  readonly inputLevelDb?: number;
}

export interface Edl {
  readonly version: typeof EDL_VERSION;
  readonly timeline: { readonly sampleRate: number };
  readonly tracks: readonly Track[];
}

export class EdlError extends Error {}
export class DegenerateSegmentError extends EdlError {}
export class SegmentOverlapError extends EdlError {}
export class InvalidEdlError extends EdlError {}
/** A punch region overlaps a locked segment — the whole punch is refused (Sprint 20, FR-006). */
export class LockedRegionError extends EdlError {}

/** Frames read from the SOURCE (source out − in) — unchanged by a time-stretch (envelope v6). */
export function sourceWindowLength(seg: Pick<Segment, 'sourceInFrames' | 'sourceOutFrames'>): number {
  return seg.sourceOutFrames - seg.sourceInFrames;
}

/** The segment's stretch ratio, defaulting to 1 (no stretch). */
function stretchOf(seg: Pick<Segment, 'stretch'>): number {
  return seg.stretch ?? 1;
}

/**
 * TIMELINE length of a segment, in project frames (envelope v6 decoupling, Sprint 21): the source
 * window × the stretch ratio. With `stretch` absent/1 this equals `sourceOut − sourceIn` exactly —
 * byte-identical to the pre-v6 model (Principle III identity guard). Every overlap/placement/schedule
 * consumer uses THIS length; source offsets map through {@link sourceFrameAtOffset}.
 */
export function segmentLength(
  seg: Pick<Segment, 'sourceInFrames' | 'sourceOutFrames' | 'stretch'>,
): number {
  const window = sourceWindowLength(seg);
  const ratio = stretchOf(seg);
  return ratio === 1 ? window : Math.round(window * ratio);
}

/**
 * Map a TIMELINE offset within the segment to the SOURCE frame it plays (envelope v6): the offset
 * divided by the stretch ratio, from the segment's source-in. Identity when unstretched.
 */
export function sourceFrameAtOffset(
  seg: Pick<Segment, 'sourceInFrames' | 'stretch'>,
  timelineOffsetFrames: number,
): number {
  const ratio = stretchOf(seg);
  const local = ratio === 1 ? timelineOffsetFrames : Math.round(timelineOffsetFrames / ratio);
  return seg.sourceInFrames + local;
}

/**
 * The end (position + length) of the last segment on a track, or 0 when the track is empty or the
 * index is out of range (spec 028). Used to append a recorded take after existing content.
 */
export function trackEndFrames(edl: Edl, trackIndex: number): number {
  const track = edl.tracks.find((t) => t.index === trackIndex) ?? edl.tracks[trackIndex];
  if (!track) return 0;
  let end = 0;
  for (const seg of track.segments) {
    const segEnd = seg.positionFrames + segmentLength(seg);
    if (segEnd > end) end = segEnd;
  }
  return end;
}

export function framesToSeconds(frames: number, sampleRate: number): number {
  return frames / sampleRate;
}

export function secondsToFrames(seconds: number, sampleRate: number): number {
  return Math.round(seconds * sampleRate);
}

/** Whole-source length in frames from a source's duration + sample rate (data-model §3.5). */
export function sourceFramesFromDuration(durationMs: number, sampleRateHz: number): number {
  return Math.round((durationMs / 1000) * sampleRateHz);
}

/** A fresh, empty single-track edit. */
export function newEdit(sampleRate: number = DEFAULT_SAMPLE_RATE): Edl {
  return {
    version: EDL_VERSION,
    timeline: { sampleRate },
    tracks: [{ id: DEFAULT_TRACK_ID, index: 0, segments: [], outputLevelDb: 0, inputLevelDb: 0 }],
  };
}

export function assertNonDegenerate(inFrames: number, outFrames: number): void {
  if (!Number.isInteger(inFrames) || !Number.isInteger(outFrames))
    throw new DegenerateSegmentError('Segment offsets must be integer sample frames.');
  if (inFrames < 0) throw new DegenerateSegmentError('Segment sourceInFrames must be ≥ 0.');
  if (outFrames <= inFrames)
    throw new DegenerateSegmentError('Segment sourceOutFrames must exceed sourceInFrames.');
}

/** Two half-open frame intervals [aPos, aPos+aLen) and [bPos, bPos+bLen) intersect? */
export function overlaps(aPos: number, aLen: number, bPos: number, bLen: number): boolean {
  return aPos < bPos + bLen && bPos < aPos + aLen;
}

export function trackAt(edl: Edl, trackIndex: number): Track {
  const track = edl.tracks.find((t) => t.index === trackIndex);
  if (!track) throw new InvalidEdlError(`No track at index ${trackIndex}.`);
  return track;
}

export function withTrack(edl: Edl, trackIndex: number, segments: readonly Segment[]): Edl {
  return {
    ...edl,
    tracks: edl.tracks.map((t) => (t.index === trackIndex ? { ...t, segments } : t)),
  };
}

/**
 * Earliest position ≥ 0 on the track where a segment of `length` frames fits without overlapping
 * any existing segment — fills a leading/interior gap if one is large enough, else appends
 * (FR-008 / clarification Q6: default time 0, snap forward).
 */
export function earliestFreePosition(track: Track, length: number): number {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  let pos = 0;
  for (const seg of sorted) {
    if (overlaps(pos, length, seg.positionFrames, segmentLength(seg))) {
      pos = seg.positionFrames + segmentLength(seg);
    }
  }
  return pos;
}
