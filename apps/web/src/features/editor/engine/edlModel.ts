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

function assertNonDegenerate(inFrames: number, outFrames: number): void {
  if (!Number.isInteger(inFrames) || !Number.isInteger(outFrames))
    throw new DegenerateSegmentError('Segment offsets must be integer sample frames.');
  if (inFrames < 0) throw new DegenerateSegmentError('Segment sourceInFrames must be ≥ 0.');
  if (outFrames <= inFrames)
    throw new DegenerateSegmentError('Segment sourceOutFrames must exceed sourceInFrames.');
}

/** Two half-open frame intervals [aPos, aPos+aLen) and [bPos, bPos+bLen) intersect? */
function overlaps(aPos: number, aLen: number, bPos: number, bLen: number): boolean {
  return aPos < bPos + bLen && bPos < aPos + aLen;
}

function trackAt(edl: Edl, trackIndex: number): Track {
  const track = edl.tracks.find((t) => t.index === trackIndex);
  if (!track) throw new InvalidEdlError(`No track at index ${trackIndex}.`);
  return track;
}

function withTrack(edl: Edl, trackIndex: number, segments: readonly Segment[]): Edl {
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

export interface NewSegmentInput {
  id: string;
  sourceFileId: string;
  sourceInFrames: number;
  sourceOutFrames: number;
}

/**
 * Add a segment to a track, defaulting to time 0 and snapping forward to the earliest
 * non-overlapping position (FR-008). Whole-source by default (caller supplies in/out).
 */
export function addSegmentAtStart(edl: Edl, input: NewSegmentInput, trackIndex = 0): Edl {
  assertNonDegenerate(input.sourceInFrames, input.sourceOutFrames);
  const track = trackAt(edl, trackIndex);
  const length = input.sourceOutFrames - input.sourceInFrames;
  const positionFrames = earliestFreePosition(track, length);
  return withTrack(edl, trackIndex, [...track.segments, { ...input, positionFrames }]);
}

/**
 * Move a segment to a new start position (FR-009). Gaps are allowed; overlapping another segment on
 * the same track is rejected (`SegmentOverlapError`), as is a negative position.
 */
export function moveSegment(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  desiredPositionFrames: number,
): Edl {
  if (!Number.isInteger(desiredPositionFrames) || desiredPositionFrames < 0)
    throw new InvalidEdlError('Timeline position must be a non-negative integer frame.');
  const track = trackAt(edl, trackIndex);
  const moving = track.segments.find((s) => s.id === segmentId);
  if (!moving) throw new InvalidEdlError(`No segment ${segmentId} on track ${trackIndex}.`);
  const movingLen = segmentLength(moving);
  for (const other of track.segments) {
    if (other.id === segmentId) continue;
    if (overlaps(desiredPositionFrames, movingLen, other.positionFrames, segmentLength(other)))
      throw new SegmentOverlapError('Segment would overlap another on the same track.');
  }
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId ? { ...s, positionFrames: desiredPositionFrames } : s,
    ),
  );
}

export function removeSegment(edl: Edl, trackIndex: number, segmentId: string): Edl {
  const track = trackAt(edl, trackIndex);
  return withTrack(edl, trackIndex, track.segments.filter((s) => s.id !== segmentId));
}

interface Interval {
  readonly start: number;
  readonly end: number;
}

/** Occupied [start,end) intervals on a track, excluding one segment id, sorted by start. */
function occupiedIntervals(track: Track, excludeId?: string): Interval[] {
  return track.segments
    .filter((s) => s.id !== excludeId)
    .map((s) => ({ start: s.positionFrames, end: s.positionFrames + segmentLength(s) }))
    .sort((a, b) => a.start - b.start);
}

/**
 * The legal start position closest to `desired` for a `length`-frame segment on `track` (excluding
 * `excludeId`): if `desired` is free it is returned; otherwise the segment butts up against the
 * nearest neighbour edge (Sprint-17 clarification: snap to nearest legal position). Never negative.
 */
export function nearestFreePosition(
  track: Track,
  length: number,
  desired: number,
  excludeId?: string,
): number {
  const occ = occupiedIntervals(track, excludeId);
  const fits = (pos: number): boolean => pos >= 0 && occ.every((o) => pos + length <= o.start || pos >= o.end);
  const target = Math.max(0, Math.round(desired));
  if (fits(target)) return target;
  const candidates = [0];
  for (const o of occ) {
    candidates.push(o.end, o.start - length); // butt to the right / left of this segment
  }
  const legal = candidates.filter(fits);
  if (legal.length === 0) return target;
  legal.sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
  return legal[0];
}

/** Move a segment within its track, snapping to the nearest legal position on overlap (FR-007). */
export function moveSegmentSnapped(edl: Edl, trackIndex: number, segmentId: string, desired: number): Edl {
  const track = trackAt(edl, trackIndex);
  const moving = track.segments.find((s) => s.id === segmentId);
  if (!moving) throw new InvalidEdlError(`No segment ${segmentId} on track ${trackIndex}.`);
  if (moving.locked === true) return edl; // locked segments do not move (FR-013)
  const pos = nearestFreePosition(track, segmentLength(moving), desired, segmentId);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, positionFrames: pos } : s)),
  );
}

/**
 * Move a segment onto another track at the dropped position, snapping to the nearest legal spot on
 * the target lane (FR-008). Preserves the source reference and in/out offsets. Same-track delegates
 * to `moveSegmentSnapped`.
 */
export function moveSegmentToTrack(
  edl: Edl,
  fromTrackIndex: number,
  segmentId: string,
  toTrackIndex: number,
  desired: number,
): Edl {
  if (fromTrackIndex === toTrackIndex) return moveSegmentSnapped(edl, fromTrackIndex, segmentId, desired);
  const from = trackAt(edl, fromTrackIndex);
  const moving = from.segments.find((s) => s.id === segmentId);
  if (!moving) throw new InvalidEdlError(`No segment ${segmentId} on track ${fromTrackIndex}.`);
  if (moving.locked === true) return edl; // locked segments do not move (FR-013)
  const to = trackAt(edl, toTrackIndex);
  const pos = nearestFreePosition(to, segmentLength(moving), desired);
  const without = withTrack(edl, fromTrackIndex, from.segments.filter((s) => s.id !== segmentId));
  const toTrack = trackAt(without, toTrackIndex);
  return withTrack(without, toTrackIndex, [...toTrack.segments, { ...moving, positionFrames: pos }]);
}

/** A fresh empty lane with default (0 dB) levels. */
function emptyTrack(id: string, index: number): Track {
  return { id, index, segments: [], outputLevelDb: LEVEL_DEFAULT_DB, inputLevelDb: LEVEL_DEFAULT_DB };
}

/** Smallest `track-N` id not already used by the edit (ids are stable across re-indexing). */
function nextTrackId(edl: Edl): string {
  const used = new Set(edl.tracks.map((t) => t.id));
  let n = edl.tracks.length;
  while (used.has(`track-${n}`)) n += 1;
  return `track-${n}`;
}

/** Append a new empty track at the next contiguous index (FR-001). */
export function addTrack(edl: Edl, id: string = nextTrackId(edl)): Edl {
  return { ...edl, tracks: [...edl.tracks, emptyTrack(id, edl.tracks.length)] };
}

export interface SegmentRef {
  readonly trackIndex: number;
  readonly segmentId: string;
}

/** Locate a segment by ref, or undefined if the track/segment no longer exists. */
export function findSegment(edl: Edl, ref: SegmentRef): Segment | undefined {
  return edl.tracks.find((t) => t.index === ref.trackIndex)?.segments.find((s) => s.id === ref.segmentId);
}

/** Is the segment referenced by `ref` currently locked? (envelope v4 lock guard, FR-012/013). */
export function isLocked(edl: Edl, ref: SegmentRef): boolean {
  return findSegment(edl, ref)?.locked === true;
}

interface GroupItem {
  readonly seg: Segment;
  readonly fromTrack: number;
  readonly toTrack: number;
}

const refKey = (trackIndex: number, segmentId: string): string => `${trackIndex}:${segmentId}`;

/** Resolve selection refs to concrete segments + their (clamped) target track for a rigid move. */
function resolveGroupItems(edl: Edl, refs: readonly SegmentRef[], trackDelta: number): GroupItem[] {
  const maxIndex = edl.tracks.length - 1;
  const items: GroupItem[] = [];
  for (const r of refs) {
    const track = edl.tracks.find((t) => t.index === r.trackIndex);
    const seg = track?.segments.find((s) => s.id === r.segmentId);
    if (seg && seg.locked !== true) // locked segments do not move (FR-013)
      items.push({ seg, fromTrack: r.trackIndex, toTrack: Math.min(maxIndex, Math.max(0, r.trackIndex + trackDelta)) });
  }
  return items;
}

/** The clamped time delta so the whole rigid group stays ≥ 0 and clear of stationary segments. */
function clampGroupDelta(edl: Edl, items: GroupItem[], selKey: Set<string>, wanted: number): number {
  let lo = -Infinity;
  let hi = Infinity;
  for (const it of items) {
    const length = segmentLength(it.seg);
    const pos = it.seg.positionFrames;
    lo = Math.max(lo, -pos); // never before frame 0
    const targetTrack = edl.tracks.find((t) => t.index === it.toTrack);
    const stationary = (targetTrack?.segments ?? []).filter((s) => !selKey.has(refKey(it.toTrack, s.id)));
    for (const s of stationary) {
      const oStart = s.positionFrames;
      const oEnd = s.positionFrames + segmentLength(s);
      if (pos + length <= oStart) hi = Math.min(hi, oStart - (pos + length));
      else if (pos >= oEnd) lo = Math.max(lo, oEnd - pos);
    }
  }
  if (lo > hi) return 0; // no room to move the group without overlap
  return Math.max(lo, Math.min(hi, wanted));
}

/**
 * Move a multi-segment selection as a RIGID group (Sprint-17 clarification): every selected segment
 * shifts by the same time delta (and clamped track delta), preserving its relative arrangement; the
 * group snaps as a whole so no member overlaps a stationary segment (FR-007). Selection/lasso state
 * lives outside the EDL, so callers pass plain segment refs.
 */
export function moveSelection(
  edl: Edl,
  refs: readonly SegmentRef[],
  frameDelta: number,
  trackDelta = 0,
): Edl {
  if (refs.length === 0) return edl;
  const items = resolveGroupItems(edl, refs, trackDelta);
  if (items.length === 0) return edl;
  const selKey = new Set(items.map((it) => refKey(it.fromTrack, it.seg.id)));
  const delta = clampGroupDelta(edl, items, selKey, Math.round(frameDelta));

  // Remove every selected segment, then re-place each on its target track at the shifted position.
  let tracks = edl.tracks.map((t) => ({
    ...t,
    segments: t.segments.filter((s) => !selKey.has(refKey(t.index, s.id))),
  }));
  for (const it of items) {
    const pos = Math.max(0, it.seg.positionFrames + delta);
    tracks = tracks.map((t) =>
      t.index === it.toTrack ? { ...t, segments: [...t.segments, { ...it.seg, positionFrames: pos }] } : t,
    );
  }
  return { ...edl, tracks };
}

/**
 * Remove a batch of segments (cut / delete, Sprint 18). **Locked segments are skipped** — a locked
 * member of a mixed selection is left in place (FR-013). Returns a new `Edl` (undoable via history).
 */
export function removeSegments(edl: Edl, refs: readonly SegmentRef[]): Edl {
  if (refs.length === 0) return edl;
  const targets = new Set(refs.map((r) => refKey(r.trackIndex, r.segmentId)));
  return {
    ...edl,
    tracks: edl.tracks.map((t) => ({
      ...t,
      segments: t.segments.filter((s) => !(targets.has(refKey(t.index, s.id)) && s.locked !== true)),
    })),
  };
}

/** One normalized clipboard entry: source region + original lane + time offset from the earliest copy. */
export interface ClipboardItem {
  readonly trackIndex: number;
  readonly relativePositionFrames: number;
  readonly sourceFileId: string;
  readonly sourceInFrames: number;
  readonly sourceOutFrames: number;
  readonly polarityInverted?: boolean;
  readonly name?: string;
  readonly color?: SegmentColor;
  /** v6 processing (Sprint 21): pasted copies keep their gain/pan/fades/stretch, like name/color. */
  readonly gainDb?: number;
  readonly pan?: number;
  readonly fadeInFrames?: number;
  readonly fadeOutFrames?: number;
  readonly stretch?: number;
}

/** The runtime clipboard payload (Sprint 18): the copied segments, normalized for paste placement. */
export interface ClipboardPayload {
  readonly items: readonly ClipboardItem[];
}

interface PlacedItem {
  readonly it: ClipboardItem;
  readonly toTrack: number;
  readonly len: number;
  readonly naive: number;
}

/** Does the whole group fit at time delta `d` — clear of existing segments, each other, and frame 0? */
function pasteFits(edl: Edl, placed: readonly PlacedItem[], d: number): boolean {
  const positioned = placed.map((p) => ({ ...p, pos: p.naive + d }));
  for (const p of positioned) {
    if (p.pos < 0) return false;
    const track = edl.tracks.find((t) => t.index === p.toTrack);
    for (const s of track?.segments ?? []) {
      if (overlaps(p.pos, p.len, s.positionFrames, segmentLength(s))) return false;
    }
  }
  for (let i = 0; i < positioned.length; i++) {
    for (let j = i + 1; j < positioned.length; j++) {
      const a = positioned[i];
      const b = positioned[j];
      if (a.toTrack === b.toTrack && overlaps(a.pos, a.len, b.pos, b.len)) return false;
    }
  }
  return true;
}

/** Smallest whole-group time delta so every pasted item lands on a legal position (whole-group snap). */
function pasteGroupDelta(edl: Edl, placed: readonly PlacedItem[]): number {
  if (pasteFits(edl, placed, 0)) return 0;
  const minNaive = Math.min(...placed.map((p) => p.naive));
  const candidates = new Set<number>([-minNaive]); // keep every position ≥ 0
  for (const p of placed) {
    const track = edl.tracks.find((t) => t.index === p.toTrack);
    for (const s of track?.segments ?? []) {
      candidates.add(s.positionFrames + segmentLength(s) - p.naive); // butt to the right of s
      candidates.add(s.positionFrames - (p.naive + p.len)); // butt to the left of s
    }
  }
  const legal = [...candidates]
    .filter((d) => d >= -minNaive)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  for (const d of legal) if (pasteFits(edl, placed, d)) return d;
  // Fallback: append past everything on the busiest lanes.
  const maxEnd = Math.max(0, ...edl.tracks.flatMap((t) => t.segments.map((s) => s.positionFrames + segmentLength(s))));
  return Math.max(0, maxEnd - minNaive);
}

/**
 * Paste a clipboard payload as NEW segments (Sprint 18, FR-003/004). Each pasted segment gets a fresh
 * id, keeps its original track index (clamped to the current track count), and is anchored so the
 * payload's earliest segment starts at `playheadFrames`; the whole group snaps to the nearest legal
 * position so no member overlaps. `name`/`color` are carried; `locked` is reset (pasted copies are
 * editable). Returns a new `Edl` (undoable via history).
 */
export function pasteSegments(
  edl: Edl,
  payload: ClipboardPayload | null,
  playheadFrames: number,
  newId: () => string,
): Edl {
  if (!payload || payload.items.length === 0) return edl;
  const maxIndex = edl.tracks.length - 1;
  const anchor = Math.max(0, Math.round(playheadFrames));
  const placed: PlacedItem[] = payload.items.map((it) => ({
    it,
    toTrack: Math.min(maxIndex, Math.max(0, it.trackIndex)),
    len: segmentLength(it), // TIMELINE length — stretch-aware placement (v6)
    naive: anchor + Math.max(0, Math.round(it.relativePositionFrames)),
  }));
  const delta = pasteGroupDelta(edl, placed);
  let tracks = edl.tracks.map((t) => ({ ...t }));
  for (const p of placed) {
    const segment: Segment = {
      id: newId(),
      sourceFileId: p.it.sourceFileId,
      sourceInFrames: p.it.sourceInFrames,
      sourceOutFrames: p.it.sourceOutFrames,
      positionFrames: Math.max(0, p.naive + delta),
      ...(p.it.polarityInverted !== undefined ? { polarityInverted: p.it.polarityInverted } : {}),
      ...(p.it.name !== undefined ? { name: p.it.name } : {}),
      ...(p.it.color !== undefined ? { color: p.it.color } : {}),
      // v6 processing travels with the copy (gain/pan/fades/stretch), like name/color.
      ...(p.it.gainDb !== undefined ? { gainDb: p.it.gainDb } : {}),
      ...(p.it.pan !== undefined ? { pan: p.it.pan } : {}),
      ...(p.it.fadeInFrames !== undefined ? { fadeInFrames: p.it.fadeInFrames } : {}),
      ...(p.it.fadeOutFrames !== undefined ? { fadeOutFrames: p.it.fadeOutFrames } : {}),
      ...(p.it.stretch !== undefined ? { stretch: p.it.stretch } : {}),
      // `locked` intentionally omitted ⇒ pasted copies are unlocked.
    };
    tracks = tracks.map((t) => (t.index === p.toTrack ? { ...t, segments: [...t.segments, segment] } : t));
  }
  return { ...edl, tracks };
}

/**
 * Split a segment at project frame `at` into two adjacent segments over the same source (Sprint 18,
 * FR-006/007/008; stretch-aware since v6). The left half keeps the original start; the right half
 * ends at the original end; source offsets divide at the cut mapped **through the stretch ratio**
 * (identity when unstretched), and both halves keep the same `stretch`/`gainDb`/`pan`. Fades
 * partition geometrically (spec 031): the head keeps the fade-in, the tail keeps the fade-out, each
 * re-clamped to its half. Both halves inherit `name`/`color`; the right gets a fresh id from
 * `newId`. No-op when `at` is at/outside the segment's edges (never a zero-length segment) or the
 * segment is **locked** (FR-013). Returns a new `Edl`.
 */
export function splitSegment(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  at: number,
  newId: () => string,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const start = seg.positionFrames;
  const end = seg.positionFrames + segmentLength(seg);
  const cut = Math.round(at);
  if (cut <= start || cut >= end) return edl; // strictly inside → never a zero-length segment
  const cutSourceFrame = sourceFrameAtOffset(seg, cut - start);
  if (cutSourceFrame <= seg.sourceInFrames || cutSourceFrame >= seg.sourceOutFrames) return edl;
  // Segment-relative markers (v5) partition at the cut's source frame: < cut → left, ≥ cut → right.
  const leftMarkers = normalizeMarkers(seg.markers, seg.sourceInFrames, cutSourceFrame);
  const rightMarkers = normalizeMarkers(seg.markers, cutSourceFrame, seg.sourceOutFrames);
  const left: Segment = {
    ...seg,
    sourceOutFrames: cutSourceFrame,
    ...(leftMarkers.length > 0 ? { markers: leftMarkers } : { markers: undefined }),
    // Fade partitioning (v6): the head keeps its fade-in (re-clamped); the fade-out leaves with the tail.
    ...clampedFades(seg.fadeInFrames, undefined, segmentLengthAfter(seg, seg.sourceInFrames, cutSourceFrame)),
  };
  const right: Segment = {
    ...seg,
    id: newId(),
    sourceInFrames: cutSourceFrame,
    // Butt against the left half exactly (equals `cut` when unstretched; rounding-safe when stretched).
    positionFrames: start + segmentLength(left),
    ...(rightMarkers.length > 0 ? { markers: rightMarkers } : { markers: undefined }),
    ...clampedFades(undefined, seg.fadeOutFrames, segmentLengthAfter(seg, cutSourceFrame, seg.sourceOutFrames)),
  };
  return withTrack(
    edl,
    trackIndex,
    track.segments.flatMap((s) => (s.id === segmentId ? [left, right] : [s])),
  );
}

/** Timeline length a segment would have over the given source window (same stretch). */
function segmentLengthAfter(
  seg: Pick<Segment, 'stretch'>,
  sourceInFrames: number,
  sourceOutFrames: number,
): number {
  return segmentLength({ sourceInFrames, sourceOutFrames, stretch: seg.stretch });
}

/**
 * The canonical clamped fade pair for a segment of `timelineLength` frames (v6, FR-005): each fade
 * ≥ 0 and ≤ the length, and together they meet at most at one point (fade-in takes priority). A zero
 * fade is stored as ABSENT (`undefined`) so an unfaded segment round-trips without the key.
 */
function clampedFades(
  fadeInFrames: number | undefined,
  fadeOutFrames: number | undefined,
  timelineLength: number,
): { fadeInFrames: number | undefined; fadeOutFrames: number | undefined } {
  const fadeIn = Math.min(timelineLength, Math.max(0, Math.round(fadeInFrames ?? 0)));
  const fadeOut = Math.min(timelineLength - fadeIn, Math.max(0, Math.round(fadeOutFrames ?? 0)));
  return {
    fadeInFrames: fadeIn > 0 ? fadeIn : undefined,
    fadeOutFrames: fadeOut > 0 ? fadeOut : undefined,
  };
}

/**
 * Trim a segment to its audible window by adjusting only its source in/out offsets (Sprint 18,
 * FR-009/010). `firstAudibleFrame`/`lastAudibleFrame` are offsets **within the current segment
 * window** (0-based; last exclusive). Never touches `positionFrames` or source bytes. No-op when the
 * window is unchanged, degenerate, or the segment is **locked** (FR-013). Returns a new `Edl`.
 */
export function applyTrimSilence(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  firstAudibleFrame: number,
  lastAudibleFrame: number,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  // Audible bounds are offsets within the SOURCE window (the scan runs over source samples, v6).
  const first = Math.max(0, Math.round(firstAudibleFrame));
  const last = Math.min(sourceWindowLength(seg), Math.round(lastAudibleFrame));
  if (last <= first) return edl; // degenerate → leave untouched
  const nextIn = seg.sourceInFrames + first;
  const nextOut = seg.sourceInFrames + last;
  if (nextIn === seg.sourceInFrames && nextOut === seg.sourceOutFrames) return edl; // already tight
  // Segment-relative markers (v5) outside the tightened window are dropped.
  const trimmedMarkers = normalizeMarkers(seg.markers, nextIn, nextOut);
  // Fades re-clamp to the tightened TIMELINE length (v6, FR-005).
  const fades = clampedFades(seg.fadeInFrames, seg.fadeOutFrames, segmentLengthAfter(seg, nextIn, nextOut));
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId
        ? { ...s, sourceInFrames: nextIn, sourceOutFrames: nextOut, ...fades, ...(trimmedMarkers.length > 0 ? { markers: trimmedMarkers } : { markers: undefined }) }
        : s,
    ),
  );
}

/** Set a segment's display label (Sprint 18, FR-015); single-segment, clamped to the max length; locked ⇒ no-op. */
export function setSegmentName(edl: Edl, trackIndex: number, segmentId: string, name: string): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const next = name.slice(0, SEGMENT_NAME_MAX);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, name: next } : s)),
  );
}

export interface RecordedSegmentInput {
  id: string;
  sourceFileId: string;
  sourceInFrames: number;
  sourceOutFrames: number;
  /** Segment-relative cue points captured during the take (Sprint 19). */
  markers?: readonly SegmentMarker[];
}

/**
 * Place a just-recorded take as a NEW segment on a track (Sprint 19, FR-004). Anchored in time at
 * `desiredPositionFrames` (the record-start playhead), snapping to the nearest legal position under
 * the Sprint-17 no-overlap rule — never overwriting existing audio. Carries the take's markers.
 * Returns a new `Edl` (undoable via history).
 */
export function addRecordedSegment(
  edl: Edl,
  input: RecordedSegmentInput,
  trackIndex: number,
  desiredPositionFrames: number,
): Edl {
  assertNonDegenerate(input.sourceInFrames, input.sourceOutFrames);
  const track = trackAt(edl, trackIndex);
  const length = input.sourceOutFrames - input.sourceInFrames;
  const positionFrames = nearestFreePosition(track, length, Math.max(0, Math.round(desiredPositionFrames)));
  const markers = normalizeMarkers(input.markers, input.sourceInFrames, input.sourceOutFrames);
  const segment: Segment = {
    id: input.id,
    sourceFileId: input.sourceFileId,
    sourceInFrames: input.sourceInFrames,
    sourceOutFrames: input.sourceOutFrames,
    positionFrames,
    ...(markers.length > 0 ? { markers } : {}),
  };
  return withTrack(edl, trackIndex, [...track.segments, segment]);
}

export interface PunchRegionSpan {
  readonly inFrames: number;
  readonly endFrames: number;
}

export interface PunchTakeInput {
  id: string;
  sourceFileId: string;
  /** Length of the trimmed take in its own (capture) frames; the placed segment spans [in, in+length). */
  lengthFrames: number;
}

/** Does any LOCKED segment on the track overlap the half-open region [in, end)? (Sprint 20, FR-006.) */
export function regionHasLockedSegment(edl: Edl, trackIndex: number, region: PunchRegionSpan): boolean {
  const track = edl.tracks.find((t) => t.index === trackIndex);
  if (!track) return false;
  const len = region.endFrames - region.inFrames;
  return track.segments.some(
    (s) => s.locked === true && overlaps(s.positionFrames, segmentLength(s), region.inFrames, len),
  );
}

/**
 * Replace the region [in, end) on a track with a segment referencing a newly-captured punch take
 * (Sprint 20, FR-003/FR-005/FR-006/FR-007 — the non-destructive "overwrite"). Segments straddling a
 * bound are split there (source-relative markers partition like `splitSegment`: head keeps its id,
 * a both-sided remainder tail gets a fresh id from `newId`); segments fully inside leave with the
 * region (their markers go with them, recoverable by undo at the store); the take lands at the
 * in-point with `sourceIn 0`. Audio outside the region keeps its original source + offsets. Refuses
 * with `LockedRegionError` on locked overlap and `InvalidEdlError` on a missing track, degenerate
 * region/take, or a take that would collide with the preserved tail. Pure — one value in, one out
 * (a single history snapshot at the store, Principle IV).
 */
export function replaceRegionWithRecording(
  edl: Edl,
  trackIndex: number,
  region: PunchRegionSpan,
  take: PunchTakeInput,
  newId: () => string,
): Edl {
  const rIn = Math.round(region.inFrames);
  const rEnd = Math.round(region.endFrames);
  if (!Number.isInteger(take.lengthFrames) || take.lengthFrames <= 0)
    throw new InvalidEdlError('Punch take must have a positive integer frame length.');
  if (take.lengthFrames > rEnd - rIn)
    throw new InvalidEdlError('Punch take is longer than the replaced region span.');
  const cleared = clearRegion(edl, trackIndex, rIn, rEnd, newId);
  const track = trackAt(cleared, trackIndex);
  return withTrack(cleared, trackIndex, [
    ...track.segments,
    {
      id: take.id,
      sourceFileId: take.sourceFileId,
      sourceInFrames: 0,
      sourceOutFrames: take.lengthFrames,
      positionFrames: rIn,
    },
  ]);
}

/**
 * Empty the half-open region [start, end) on a track (Sprint 22 US5, FR-004 — the punch
 * primitive's extracted core): segments straddling a bound are split/trimmed there (markers
 * partition like `splitSegment`: the head keeps its id, a both-sided remainder tail gets a fresh id
 * from `newId`); segments fully inside are dropped. Audio outside the region keeps its original
 * source + offsets. Throws `LockedRegionError` when a locked segment overlaps the region and
 * `InvalidEdlError` on a missing track or degenerate span. Pure — one value in, one out.
 */
export function clearRegion(
  edl: Edl,
  trackIndex: number,
  startFrames: number,
  endFrames: number,
  newId: () => string,
): Edl {
  const rIn = Math.round(startFrames);
  const rEnd = Math.round(endFrames);
  if (!Number.isInteger(rIn) || rIn < 0 || rEnd <= rIn)
    throw new InvalidEdlError('Region must be a non-degenerate [start, end) frame span.');
  const track = trackAt(edl, trackIndex); // throws InvalidEdlError when the track no longer exists
  if (regionHasLockedSegment(edl, trackIndex, { inFrames: rIn, endFrames: rEnd }))
    throw new LockedRegionError('A locked segment overlaps the region.');

  const segments: Segment[] = [];
  for (const seg of track.segments) {
    const segStart = seg.positionFrames;
    const segEnd = segStart + segmentLength(seg);
    if (segEnd <= rIn || segStart >= rEnd) {
      segments.push(seg); // fully outside the region
      continue;
    }
    const hasHead = segStart < rIn;
    const hasTail = segEnd > rEnd;
    const ratio = seg.stretch ?? 1;
    if (hasHead) {
      // Floor the stretched mapping so the head's timeline end never lands past the in-point (v6).
      const cutSource =
        ratio === 1
          ? seg.sourceInFrames + (rIn - segStart)
          : seg.sourceInFrames + Math.floor((rIn - segStart) / ratio);
      const markers = normalizeMarkers(seg.markers, seg.sourceInFrames, cutSource);
      segments.push({ ...seg, sourceOutFrames: cutSource, ...(markers.length > 0 ? { markers } : { markers: undefined }) });
    }
    if (hasTail) {
      const tailSourceIn =
        ratio === 1
          ? seg.sourceInFrames + (rEnd - segStart)
          : seg.sourceInFrames + Math.ceil((rEnd - segStart) / ratio);
      const markers = normalizeMarkers(seg.markers, tailSourceIn, seg.sourceOutFrames);
      segments.push({
        ...seg,
        // A both-sided split needs a fresh id for the tail (like `splitSegment`); a front-trim keeps its identity.
        id: hasHead ? newId() : seg.id,
        sourceInFrames: tailSourceIn,
        positionFrames: rEnd,
        ...(markers.length > 0 ? { markers } : { markers: undefined }),
      });
    }
    // The covered span (and any segment fully inside) is dropped.
  }
  return withTrack(edl, trackIndex, segments);
}

/**
 * Relocate a segment to EXACTLY `positionFrames`, OVERWRITING whatever it covers (Sprint 22 US5,
 * FR-004 — the chooser's destructive-to-arrangement conversion): the covered region of other
 * segments is cleared (edge trim / interior split / full drop), the mover lands on the intent.
 * Refused (returns `edl` unchanged) when the mover is missing/locked or the covered region holds a
 * locked segment (FR-005). Non-destructive to source bytes; one undo step at the store.
 */
export function moveWithOverwrite(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  positionFrames: number,
  newId: () => string,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const pos = Math.max(0, Math.round(positionFrames));
  const without = withTrack(edl, trackIndex, track.segments.filter((s) => s.id !== segmentId));
  let cleared: Edl;
  try {
    cleared = clearRegion(without, trackIndex, pos, pos + segmentLength(seg), newId);
  } catch (error) {
    if (error instanceof LockedRegionError) return edl; // refused with feedback at the surface
    throw error;
  }
  const target = trackAt(cleared, trackIndex);
  return withTrack(cleared, trackIndex, [...target.segments, { ...seg, positionFrames: pos }]);
}

/**
 * Relocate a segment to `positionFrames` and JOIN the single overlapped neighbour with a crossfade
 * (Sprint 22 US5 → US1): the LATER segment of the resulting pair carries the curve (contract
 * edl-envelope-v7), and the fades at the join clear (exclusivity). Only a simple head/tail overlap
 * of exactly ONE unlocked neighbour qualifies — interior, containing, or multi-segment intents are
 * refused (returns `edl` unchanged), as is any result violating the overlap invariant.
 */
export function moveWithCrossfade(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  positionFrames: number,
  curve: FadeCurve,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const pos = Math.max(0, Math.round(positionFrames));
  const len = segmentLength(seg);
  const others = track.segments.filter((s) => s.id !== segmentId);
  const overlapped = others.filter((o) => overlaps(pos, len, o.positionFrames, segmentLength(o)));
  if (overlapped.length !== 1) return edl; // multi-segment or clear — not a simple pair
  const other = overlapped[0];
  if (other.locked === true) return edl;
  const oStart = other.positionFrames;
  const oEnd = oStart + segmentLength(other);
  const moverOnTail = pos > oStart && pos < oEnd && pos + len > oEnd; // mover is the LATER segment
  const moverOnHead = pos < oStart && pos + len > oStart && pos + len < oEnd; // other is the LATER
  if (!moverOnTail && !moverOnHead) return edl; // interior / containing — refuse

  const next = withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => {
      if (s.id === segmentId) {
        return moverOnTail
          ? { ...s, positionFrames: pos, crossfadeCurve: curve, fadeInFrames: undefined }
          : { ...s, positionFrames: pos, fadeOutFrames: undefined };
      }
      if (s.id === other.id) {
        return moverOnTail
          ? { ...s, fadeOutFrames: undefined }
          : { ...s, crossfadeCurve: curve, fadeInFrames: undefined };
      }
      return s;
    }),
  );
  try {
    validateEdl(next); // shorter-segment / chain-rule violations refuse rather than corrupt
  } catch {
    return edl;
  }
  return next;
}

/** Keep only in-window markers, integer-framed, sorted — the canonical form stored on a segment. */
function normalizeMarkers(
  markers: readonly SegmentMarker[] | undefined,
  inFrames: number,
  outFrames: number,
): SegmentMarker[] {
  if (!markers || markers.length === 0) return [];
  return markers
    .filter((m) => Number.isInteger(m.frameInSource) && m.frameInSource >= inFrames && m.frameInSource < outFrames)
    .map((m) => (m.name !== undefined ? { frameInSource: m.frameInSource, name: m.name.slice(0, SEGMENT_NAME_MAX) } : { frameInSource: m.frameInSource }))
    .sort((a, b) => a.frameInSource - b.frameInSource);
}

/**
 * Add a segment-relative marker at `frameInSource` to a segment (Sprint 19, FR-015/016). No-op when
 * the segment is locked, missing, or the point falls outside the segment's window. Returns a new `Edl`.
 */
export function addMarker(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  frameInSource: number,
  name?: string,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const frame = Math.round(frameInSource);
  if (frame < seg.sourceInFrames || frame >= seg.sourceOutFrames) return edl;
  const marker: SegmentMarker = name !== undefined ? { frameInSource: frame, name: name.slice(0, SEGMENT_NAME_MAX) } : { frameInSource: frame };
  const next = normalizeMarkers([...(seg.markers ?? []), marker], seg.sourceInFrames, seg.sourceOutFrames);
  return withTrack(edl, trackIndex, track.segments.map((s) => (s.id === segmentId ? { ...s, markers: next } : s)));
}

/** Remove the marker at `frameInSource` from a segment (Sprint 19). No-op if locked/missing. */
export function removeMarker(edl: Edl, trackIndex: number, segmentId: string, frameInSource: number): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true || !seg.markers) return edl;
  const next = seg.markers.filter((m) => m.frameInSource !== Math.round(frameInSource));
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, markers: next } : s)),
  );
}

/**
 * Apply a boolean-ish predicate over a batch of refs, producing a new `Edl` (skips locked when
 * `guard`). Returns the ORIGINAL `edl` when no segment was actually updated (all locked/missing) so
 * callers can detect a refused batch and avoid a no-op undo commit (v6).
 */
function mapRefs(
  edl: Edl,
  refs: readonly SegmentRef[],
  guardLocked: boolean,
  update: (seg: Segment) => Segment,
): Edl {
  if (refs.length === 0) return edl;
  const targets = new Set(refs.map((r) => refKey(r.trackIndex, r.segmentId)));
  let changed = false;
  const next = {
    ...edl,
    tracks: edl.tracks.map((t) => ({
      ...t,
      segments: t.segments.map((s) => {
        if (!targets.has(refKey(t.index, s.id)) || (guardLocked && s.locked === true)) return s;
        changed = true;
        return update(s);
      }),
    })),
  };
  return changed ? next : edl;
}

/** Set a palette color on a batch of segments (Sprint 18, FR-016); skips locked members. */
export function setSegmentColor(edl: Edl, refs: readonly SegmentRef[], color: SegmentColor): Edl {
  return mapRefs(edl, refs, true, (s) => ({ ...s, color }));
}

/** Lock or unlock a batch of segments (Sprint 18, FR-012); lock/unlock itself is never guarded. */
export function setSegmentLocked(edl: Edl, refs: readonly SegmentRef[], locked: boolean): Edl {
  return mapRefs(edl, refs, false, (s) => ({ ...s, locked }));
}

/**
 * Set the level (gain) of a batch of segments to an absolute dB value (Sprint 21, US1/US4; FR-001).
 * Clamped to the SEGMENT range (−60…+24 via `clampSegmentDb`); locked members are skipped. The same
 * attribute backs the per-segment volume control and normalize's result (one source of truth).
 */
export function setSegmentGain(edl: Edl, refs: readonly SegmentRef[], db: number): Edl {
  const next = clampSegmentDb(db);
  return mapRefs(edl, refs, true, (s) => ({ ...s, gainDb: next }));
}

/** Nudge each segment's level by a relative dB delta, clamped per segment (US1); locked skipped. */
export function adjustSegmentGain(edl: Edl, refs: readonly SegmentRef[], deltaDb: number): Edl {
  return mapRefs(edl, refs, true, (s) => ({ ...s, gainDb: clampSegmentDb((s.gainDb ?? 0) + deltaDb) }));
}

/** Set the stereo pan of a batch of segments, clamped to −1…+1 (Sprint 21, US4; FR-009); locked skipped. */
export function setSegmentPan(edl: Edl, refs: readonly SegmentRef[], pan: number): Edl {
  const next = clampPan(pan);
  return mapRefs(edl, refs, true, (s) => ({ ...s, pan: next }));
}

/**
 * Set a segment's fade-in and/or fade-out length in timeline frames (Sprint 21, US2; FR-004/FR-005).
 * An `undefined` argument leaves that fade unchanged. Each fade clamps to the segment's TIMELINE
 * length and the pair is mutually clamped (they meet at most at one point, fade-in priority).
 * Locked ⇒ no-op. Returns a new `Edl`.
 */
export function setSegmentFade(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  fadeInFrames?: number,
  fadeOutFrames?: number,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const fades = clampedFades(
    fadeInFrames ?? seg.fadeInFrames,
    fadeOutFrames ?? seg.fadeOutFrames,
    segmentLength(seg),
  );
  if (fades.fadeInFrames === seg.fadeInFrames && fades.fadeOutFrames === seg.fadeOutFrames) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, ...fades } : s)),
  );
}

/**
 * Track-level fade (Sprint 21, US2 clarification): a track fade-in sets a fade-in on the track's
 * EARLIEST segment and a track fade-out sets a fade-out on its LATEST — reusing the per-segment fade
 * attribute (no separate track-wide fade region this sprint). Locked endpoints refuse per the
 * segment rule. Returns a new `Edl`.
 */
export function setTrackFade(
  edl: Edl,
  trackIndex: number,
  fadeInFrames?: number,
  fadeOutFrames?: number,
): Edl {
  const track = trackAt(edl, trackIndex);
  if (track.segments.length === 0) return edl;
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const earliest = sorted[0];
  const latest = sorted.reduce((best, s) =>
    s.positionFrames + segmentLength(s) > best.positionFrames + segmentLength(best) ? s : best,
  );
  let next = edl;
  if (fadeInFrames !== undefined) next = setSegmentFade(next, trackIndex, earliest.id, fadeInFrames, undefined);
  if (fadeOutFrames !== undefined) next = setSegmentFade(next, trackIndex, latest.id, undefined, fadeOutFrames);
  return next;
}

/**
 * Set the curve shape of a batch of segments' plain fade-in or fade-out (Sprint 22 US1, FR-003).
 * `linear` is the default and stores as ABSENT (an unfaded/linear segment round-trips without the
 * key). Locked members are skipped. Returns the original `edl` when nothing changed.
 */
export function setFadeCurve(
  edl: Edl,
  refs: readonly SegmentRef[],
  which: 'in' | 'out',
  curve: FadeCurve,
): Edl {
  const value = curve === DEFAULT_FADE_CURVE ? undefined : curve;
  return mapRefs(edl, refs, true, (s) =>
    which === 'in' ? { ...s, fadeInCurve: value } : { ...s, fadeOutCurve: value },
  );
}

/** The incoming segment + its predecessor on a track (by position order), or null. */
function crossfadePairOf(
  track: Track,
  segmentId: string,
): { prev: Segment; seg: Segment; follower: Segment | undefined } | null {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const i = sorted.findIndex((s) => s.id === segmentId);
  if (i <= 0) return null;
  return { prev: sorted[i - 1], seg: sorted[i], follower: sorted[i + 1] };
}

/** The largest legal crossfade duration for a pair (shorter segment, minus prev's own head region). */
function maxCrossfadeFrames(track: Track, prev: Segment, seg: Segment): number {
  const prevHead = prev.crossfadeCurve !== undefined ? crossfadeOverlapFrames(track, prev.id) : 0;
  return Math.min(segmentLength(seg), segmentLength(prev) - prevHead);
}

/**
 * Would placing `seg` at `positionFrames` (with `headOverlap` frames of its own head crossfade
 * remaining) keep the invariant against its FOLLOWER? A curve-less follower forbids any overlap; a
 * crossfaded follower allows it within the shorter-segment and chain rules.
 */
function fitsBeforeFollower(
  seg: Segment,
  positionFrames: number,
  follower: Segment | undefined,
  headOverlap: number,
): boolean {
  if (!follower) return true;
  const overlapOut = positionFrames + segmentLength(seg) - follower.positionFrames;
  if (overlapOut <= 0) return true;
  if (follower.crossfadeCurve === undefined) return false; // would create a curve-less overlap
  return (
    headOverlap + overlapOut <= segmentLength(seg) &&
    overlapOut <= Math.min(segmentLength(seg), segmentLength(follower))
  );
}

/**
 * Create a crossfade between a segment and its PREDECESSOR (Sprint 22 US1, FR-001/FR-002).
 * Already overlapping ⇒ set the curve (duration = the existing overlap). Merely abutting (or gapped)
 * ⇒ AUTO-CREATE the overlap by pulling the incoming segment earlier by `frames` (clarification Q4),
 * clamped to the shorter segment and to the room left by the predecessor's own head crossfade; no
 * room ⇒ refused (returns `edl` unchanged). Clears the fades at the join (the crossfade IS the fade
 * there). Locked on either side ⇒ refused. One value in, one out (a single undo step at the store).
 */
export function createCrossfade(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  frames: number,
  curve: FadeCurve,
): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg } = pair;
  if (prev.locked === true || seg.locked === true) return edl;

  const existingOverlap = prev.positionFrames + segmentLength(prev) - seg.positionFrames;
  let position = seg.positionFrames;
  if (existingOverlap <= 0) {
    const want = Math.round(frames);
    if (want <= 0) return edl;
    const duration = Math.min(want, maxCrossfadeFrames(track, prev, seg));
    if (duration <= 0) return edl;
    position = prev.positionFrames + segmentLength(prev) - duration;
  }
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => {
      if (s.id === seg.id) {
        // The crossfade replaces the incoming fade-in at the join (exclusivity, FR-002).
        return { ...s, positionFrames: position, crossfadeCurve: curve, fadeInFrames: undefined };
      }
      if (s.id === prev.id) return { ...s, fadeOutFrames: undefined };
      return s;
    }),
  );
}

/**
 * Resize an existing crossfade by MOVING the incoming segment (duration = geometry; Sprint 22 US1).
 * Clamps like {@link createCrossfade}; `frames` ≤ 0 delegates to {@link removeCrossfade}; refused
 * (unchanged) when there is no crossfade, a side is locked, or the move would collide with the
 * following segment.
 */
export function setCrossfadeDuration(edl: Edl, trackIndex: number, segmentId: string, frames: number): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg, follower } = pair;
  if (prev.locked === true || seg.locked === true) return edl;
  const existingOverlap = prev.positionFrames + segmentLength(prev) - seg.positionFrames;
  if (seg.crossfadeCurve === undefined && existingOverlap <= 0) return edl; // nothing to size
  const want = Math.round(frames);
  if (want <= 0) return removeCrossfade(edl, trackIndex, segmentId);
  const duration = Math.min(want, maxCrossfadeFrames(track, prev, seg));
  if (duration <= 0) return edl;
  const position = prev.positionFrames + segmentLength(prev) - duration;
  if (position === seg.positionFrames) return edl; // unchanged
  if (position > seg.positionFrames && !fitsBeforeFollower(seg, position, follower, duration)) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === seg.id ? { ...s, positionFrames: position } : s)),
  );
}

/** Swap the curve of an existing crossfade (no geometry change). No crossfade / locked ⇒ no-op. */
export function setCrossfadeCurve(edl: Edl, trackIndex: number, segmentId: string, curve: FadeCurve): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true || seg.crossfadeCurve === undefined) return edl;
  if (seg.crossfadeCurve === curve) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, crossfadeCurve: curve } : s)),
  );
}

/**
 * Remove a crossfade: clear the curve and push the incoming segment right to ABUT its predecessor.
 * Refused (unchanged) when pushing right would collide with the following segment (the user makes
 * room first — consistent with the stretch rule), or a side is locked.
 */
export function removeCrossfade(edl: Edl, trackIndex: number, segmentId: string): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg, follower } = pair;
  if (prev.locked === true || seg.locked === true) return edl;
  if (seg.crossfadeCurve === undefined) return edl;
  const position = prev.positionFrames + segmentLength(prev);
  if (position !== seg.positionFrames && !fitsBeforeFollower(seg, position, follower, 0)) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId ? { ...s, positionFrames: position, crossfadeCurve: undefined } : s,
    ),
  );
}

/**
 * Time-stretch a segment to a new ratio (Sprint 21, US5; FR-011/FR-012): the timeline length becomes
 * `round(sourceWindow × ratio)` with pitch preserved by playback and the source window unchanged.
 * The ratio clamps to 0.5…2; a stretch whose new length would OVERLAP another segment on the track
 * is REFUSED (returns `edl` unchanged — no clamp-to-gap, no ripple); locked ⇒ no-op. Fades re-clamp
 * to the new length. A ratio of exactly 1 stores as absent (no stretch). Returns a new `Edl`.
 */
export function setSegmentStretch(edl: Edl, trackIndex: number, segmentId: string, ratio: number): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const clamped = clampStretch(ratio);
  if (clamped === (seg.stretch ?? 1)) return edl; // unchanged
  const newLength = segmentLength({ ...seg, stretch: clamped });
  for (const other of track.segments) {
    if (other.id === segmentId) continue;
    if (overlaps(seg.positionFrames, newLength, other.positionFrames, segmentLength(other)))
      return edl; // refused — the user makes room first (FR-012)
  }
  const fades = clampedFades(seg.fadeInFrames, seg.fadeOutFrames, newLength);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId ? { ...s, stretch: clamped === 1 ? undefined : clamped, ...fades } : s,
    ),
  );
}

/**
 * Apply a gain to a RANGE of a segment (Sprint 21, US1; FR-002): the segment splits at the range
 * bounds (via {@link splitSegment} — markers/fades partition as usual) and only the middle span gets
 * the new level; the head/tail keep their source offsets and prior gain. A range covering the whole
 * segment sets the gain without splitting. Locked ⇒ no-op. Returns a new `Edl`.
 */
export function applyGainToRange(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  rangeStartFrames: number,
  rangeEndFrames: number,
  db: number,
  newId: () => string,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const start = seg.positionFrames;
  const end = start + segmentLength(seg);
  const rStart = Math.max(start, Math.round(Math.min(rangeStartFrames, rangeEndFrames)));
  const rEnd = Math.min(end, Math.round(Math.max(rangeStartFrames, rangeEndFrames)));
  if (rEnd <= rStart) return edl; // the range does not overlap the segment

  // Split at the range end first (the left piece keeps `segmentId`), then at the range start; the
  // piece that appears in the second split IS the middle span (or the original when rStart == start).
  const afterEnd = splitSegment(edl, trackIndex, segmentId, rEnd, newId);
  const idsAfterEnd = new Set(trackAt(afterEnd, trackIndex).segments.map((s) => s.id));
  const afterBoth = splitSegment(afterEnd, trackIndex, segmentId, rStart, newId);
  const appeared = trackAt(afterBoth, trackIndex).segments.find((s) => !idsAfterEnd.has(s.id));
  const middleId = appeared?.id ?? segmentId;
  return setSegmentGain(afterBoth, [{ trackIndex, segmentId: middleId }], db);
}

export interface MergeExtent {
  /** Earliest member position (project frames) — where the merged segment lands. */
  readonly spanStart: number;
  /** Latest member end (project frames, exclusive) — the render span's end. */
  readonly spanEnd: number;
  /** The TOPMOST involved track (lowest index) — where the merged segment lands (Q10). */
  readonly targetTrackIndex: number;
}

/**
 * Compute a merge's extent (Sprint 22 US2, FR-006/FR-007): the span [min position, max end] over
 * the members and the TOPMOST involved track. Returns null (refused) when there are fewer than two
 * members, any member is missing/locked, or an UNSELECTED segment on the target track overlaps the
 * span — except a pure boundary-crossfade overlap (an unselected neighbour joined to the selection
 * by a crossfade region survives the merge on the merged edge — spec edge case).
 */
export function mergeExtent(edl: Edl, refs: readonly SegmentRef[]): MergeExtent | null {
  if (refs.length < 2) return null;
  const members: Array<{ seg: Segment; trackIndex: number }> = [];
  for (const r of refs) {
    const seg = findSegment(edl, r);
    if (!seg || seg.locked === true) return null;
    members.push({ seg, trackIndex: r.trackIndex });
  }
  const spanStart = Math.min(...members.map((m) => m.seg.positionFrames));
  const spanEnd = Math.max(...members.map((m) => m.seg.positionFrames + segmentLength(m.seg)));
  const targetTrackIndex = Math.min(...members.map((m) => m.trackIndex));
  const memberIds = new Set(refs.filter((r) => r.trackIndex === targetTrackIndex).map((r) => r.segmentId));
  const target = edl.tracks.find((t) => t.index === targetTrackIndex);
  if (!target) return null;

  const targetMembers = members.filter((m) => m.trackIndex === targetTrackIndex);
  const earliest = targetMembers.reduce<Segment | undefined>(
    (best, m) => (best === undefined || m.seg.positionFrames < best.positionFrames ? m.seg : best),
    undefined,
  );
  for (const s of target.segments) {
    if (memberIds.has(s.id)) continue;
    const sEnd = s.positionFrames + segmentLength(s);
    if (!(s.positionFrames < spanEnd && spanStart < sEnd)) continue; // clear of the span
    if (s.positionFrames >= spanStart) {
      // Follower joined to the selection's tail by ITS crossfade — allowed; anything else refuses.
      const joined =
        s.crossfadeCurve !== undefined && crossfadeOverlapFrames(target, s.id) >= spanEnd - s.positionFrames;
      if (!joined) return null;
    } else {
      // Predecessor overlapping the span head — allowed only inside the earliest member's crossfade.
      const headOverlap =
        earliest?.crossfadeCurve !== undefined ? crossfadeOverlapFrames(target, earliest.id) : 0;
      if (sEnd - spanStart > headOverlap) return null;
    }
  }
  return { spanStart, spanEnd, targetTrackIndex };
}

/**
 * Replace the merge members with ONE segment referencing the newly-rendered edit asset (Sprint 22
 * US2, FR-006): lands at the extent's start on the TOPMOST involved track; fully emptied tracks are
 * KEPT (Q10 — never auto-deleted); the earliest member's head crossfade (toward an unselected
 * predecessor) is inherited by the merged segment so the join still plays. Pure — one value in, one
 * out (a single undo step at the store).
 */
export function applyMerge(
  edl: Edl,
  refs: readonly SegmentRef[],
  asset: { id: string; frames: number },
  extent: MergeExtent,
  newSegmentId: string,
): Edl {
  const targets = new Set(refs.map((r) => refKey(r.trackIndex, r.segmentId)));
  const targetTrack = edl.tracks.find((t) => t.index === extent.targetTrackIndex);
  const earliestMember = targetTrack?.segments
    .filter((s) => targets.has(refKey(extent.targetTrackIndex, s.id)))
    .reduce<Segment | undefined>(
      (best, s) => (best === undefined || s.positionFrames < best.positionFrames ? s : best),
      undefined,
    );
  const merged: Segment = {
    id: newSegmentId,
    sourceFileId: asset.id,
    sourceKind: 'asset',
    sourceInFrames: 0,
    sourceOutFrames: asset.frames,
    positionFrames: extent.spanStart,
    ...(earliestMember?.crossfadeCurve !== undefined ? { crossfadeCurve: earliestMember.crossfadeCurve } : {}),
  };
  return {
    ...edl,
    tracks: edl.tracks.map((t) => {
      const kept = t.segments.filter((s) => !targets.has(refKey(t.index, s.id)));
      return t.index === extent.targetTrackIndex ? { ...t, segments: [...kept, merged] } : { ...t, segments: kept };
    }),
  };
}

/**
 * The gain that lifts a measured peak to the target ceiling (Sprint 21, US3; FR-007/FR-008):
 * `ceiling − peak`, clamped to the segment range (so very quiet material tops out at +24 dB and an
 * already-loud peak gets ≤ 0 — never pushed past the ceiling). A silent peak (−Infinity, no
 * measurable sample) yields 0 — normalize is a NO-OP on silence, never a divide-by-zero.
 */
export function normalizeGain(
  peakDb: number,
  ceilingDb = 0,
  maxGainDb: number = SEGMENT_GAIN_MAX_DB,
): number {
  if (!Number.isFinite(peakDb)) return 0;
  return Math.min(maxGainDb, Math.max(SEGMENT_GAIN_MIN_DB, ceilingDb - peakDb));
}

/** True if any segment on the track is locked — the UI confirms before deleting such a lane (FR-013). */
export function trackHasLockedSegments(edl: Edl, trackIndex: number): boolean {
  return edl.tracks.find((t) => t.index === trackIndex)?.segments.some((s) => s.locked === true) === true;
}

/** Set a track's default output (playback) level in dB, clamped to the valid range (FR-015). */
export function setTrackOutputLevel(edl: Edl, trackIndex: number, db: number): Edl {
  trackAt(edl, trackIndex); // throws if the track is absent
  return {
    ...edl,
    tracks: edl.tracks.map((t) => (t.index === trackIndex ? { ...t, outputLevelDb: clampDb(db) } : t)),
  };
}

/** Set a track's default input (record) level in dB, clamped to the valid range (FR-016). */
export function setTrackInputLevel(edl: Edl, trackIndex: number, db: number): Edl {
  trackAt(edl, trackIndex); // throws if the track is absent
  return {
    ...edl,
    tracks: edl.tracks.map((t) => (t.index === trackIndex ? { ...t, inputLevelDb: clampDb(db) } : t)),
  };
}

/**
 * Remove a track and all its segments, re-indexing the remaining lanes to stay contiguous (FR-003).
 * If that removed the last track, seed a fresh empty track so the edit is never zero-track
 * (never-zero invariant — bring-in stays possible on an empty edit).
 */
export function removeTrack(edl: Edl, trackIndex: number): Edl {
  const remaining = edl.tracks.filter((t) => t.index !== trackIndex).map((t, i) => ({ ...t, index: i }));
  const tracks = remaining.length > 0 ? remaining : [emptyTrack(DEFAULT_TRACK_ID, 0)];
  return { ...edl, tracks };
}

/**
 * Set (or clear) a segment's reversible stereo phase fix (envelope v2, FR-019). Non-destructive:
 * only flips a flag; never touches geometry or source bytes. Returns a new `Edl`.
 */
export function setSegmentPolarity(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  inverted: boolean,
): Edl {
  const track = trackAt(edl, trackIndex);
  if (!track.segments.some((s) => s.id === segmentId))
    throw new InvalidEdlError(`No segment ${segmentId} on track ${trackIndex}.`);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, polarityInverted: inverted } : s)),
  );
}

/** Throw unless the track's per-track levels are absent or within the valid dB range (v3). */
function validateTrackLevels(track: Track): void {
  for (const level of [track.outputLevelDb, track.inputLevelDb]) {
    if (level !== undefined && (!Number.isFinite(level) || level < LEVEL_MIN_DB || level > LEVEL_MAX_DB))
      throw new InvalidEdlError(`Track level must be within [${LEVEL_MIN_DB}, ${LEVEL_MAX_DB}] dB.`);
  }
}

/** Throw unless a segment's v4 metadata (name/color/locked) is well-formed. Non-geometric. */
function validateSegmentMeta(seg: Segment): void {
  if (seg.name !== undefined && (typeof seg.name !== 'string' || seg.name.length > SEGMENT_NAME_MAX))
    throw new InvalidEdlError(`Segment name must be a string ≤ ${SEGMENT_NAME_MAX} characters.`);
  if (seg.color !== undefined && !isSegmentColor(seg.color))
    throw new InvalidEdlError('Segment color must be one of the design-system palette tokens.');
  if (seg.locked !== undefined && typeof seg.locked !== 'boolean')
    throw new InvalidEdlError('Segment locked must be a boolean.');
  if (seg.markers !== undefined) {
    if (!Array.isArray(seg.markers)) throw new InvalidEdlError('Segment markers must be an array.');
    for (const m of seg.markers) {
      if (!Number.isInteger(m.frameInSource) || m.frameInSource < seg.sourceInFrames || m.frameInSource >= seg.sourceOutFrames)
        throw new InvalidEdlError('Marker frameInSource must be an integer within the segment window.');
      if (m.name !== undefined && (typeof m.name !== 'string' || m.name.length > SEGMENT_NAME_MAX))
        throw new InvalidEdlError(`Marker name must be a string ≤ ${SEGMENT_NAME_MAX} characters.`);
    }
  }
  validateSegmentProcessing(seg);
}

/** Throw unless a segment's v6 processing fields (gain/pan/fades/stretch) are well-formed. */
function validateSegmentProcessing(seg: Segment): void {
  if (seg.gainDb !== undefined && (!Number.isFinite(seg.gainDb) || seg.gainDb < SEGMENT_GAIN_MIN_DB || seg.gainDb > SEGMENT_GAIN_MAX_DB))
    throw new InvalidEdlError(`Segment gainDb must be within [${SEGMENT_GAIN_MIN_DB}, ${SEGMENT_GAIN_MAX_DB}] dB.`);
  if (seg.pan !== undefined && (!Number.isFinite(seg.pan) || seg.pan < -1 || seg.pan > 1))
    throw new InvalidEdlError('Segment pan must be within [-1, 1].');
  if (seg.stretch !== undefined && (!Number.isFinite(seg.stretch) || seg.stretch < STRETCH_MIN || seg.stretch > STRETCH_MAX))
    throw new InvalidEdlError(`Segment stretch must be within [${STRETCH_MIN}, ${STRETCH_MAX}].`);
  const length = segmentLength(seg);
  for (const fade of [seg.fadeInFrames, seg.fadeOutFrames]) {
    if (fade !== undefined && (!Number.isInteger(fade) || fade < 0 || fade > length))
      throw new InvalidEdlError('Segment fades must be non-negative integers within the timeline length.');
  }
  if ((seg.fadeInFrames ?? 0) + (seg.fadeOutFrames ?? 0) > length)
    throw new InvalidEdlError('Segment fade-in plus fade-out must not exceed the timeline length.');
  // v7 (Sprint 22): curve shapes and the source-kind discriminator are closed enums.
  for (const curve of [seg.crossfadeCurve, seg.fadeInCurve, seg.fadeOutCurve]) {
    if (curve !== undefined && !isFadeCurve(curve))
      throw new InvalidEdlError('Segment curve must be linear, logarithmic, or sinusoidal.');
  }
  if (seg.sourceKind !== undefined && !(SOURCE_KINDS as readonly string[]).includes(seg.sourceKind))
    throw new InvalidEdlError("Segment sourceKind must be 'file' or 'asset'.");
}

/**
 * Throw unless every segment on a track is sample-accurate, non-degenerate, and — since v7 —
 * OVERLAP-IFF-CROSSFADE (Sprint 22, FR-001/FR-002): two CONSECUTIVE segments may overlap only when
 * the later carries `crossfadeCurve`, the overlap never exceeds the shorter segment, chained
 * crossfade regions never meet inside a segment, and the fades at a crossfaded join are absent (the
 * crossfade IS the fade there). A document with no `crossfadeCurve` validates exactly as v6.
 */
function validateTrackSegments(track: Track): void {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  for (let i = 0; i < sorted.length; i++) {
    assertNonDegenerate(sorted[i].sourceInFrames, sorted[i].sourceOutFrames);
    validateSegmentMeta(sorted[i]);
    if (!Number.isInteger(sorted[i].positionFrames) || sorted[i].positionFrames < 0)
      throw new InvalidEdlError('Segment positionFrames must be a non-negative integer.');
    if (i === 0) continue;
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const overlap = prev.positionFrames + segmentLength(prev) - cur.positionFrames;
    if (overlap <= 0) continue; // gap or abut — always legal
    if (cur.crossfadeCurve === undefined)
      throw new SegmentOverlapError('Segments overlap on the same track.');
    if (overlap > Math.min(segmentLength(prev), segmentLength(cur)))
      throw new SegmentOverlapError('Crossfade overlap exceeds the shorter segment.');
    // Chain rule: the previous segment's own head crossfade region and this overlap must not meet.
    const prevHead =
      i >= 2 && prev.crossfadeCurve !== undefined
        ? Math.max(0, sorted[i - 2].positionFrames + segmentLength(sorted[i - 2]) - prev.positionFrames)
        : 0;
    if (prevHead + overlap > segmentLength(prev))
      throw new SegmentOverlapError('Adjacent crossfade regions meet inside a segment.');
    // The crossfade replaces the fades at the join (FR-002 exclusivity)…
    if ((cur.fadeInFrames ?? 0) > 0)
      throw new InvalidEdlError('A crossfaded join replaces the incoming fade-in.');
    if ((prev.fadeOutFrames ?? 0) > 0)
      throw new InvalidEdlError('A crossfaded join replaces the outgoing fade-out.');
    // …and each side's OTHER fade must still fit beside the crossfade region.
    if (overlap + (cur.fadeOutFrames ?? 0) > segmentLength(cur))
      throw new InvalidEdlError('Crossfade region plus fade-out exceeds the incoming segment.');
    if ((prev.fadeInFrames ?? 0) + overlap > segmentLength(prev))
      throw new InvalidEdlError('Fade-in plus crossfade region exceeds the outgoing segment.');
  }
}

/** Throw if any invariant is violated (unknown version, bad rate, degenerate segment, overlap, level). */
export function validateEdl(edl: Edl): void {
  if (edl.version !== EDL_VERSION)
    throw new InvalidEdlError(`Unsupported EDL version ${String((edl as Edl).version)}.`);
  if (!edl.timeline || !Number.isInteger(edl.timeline.sampleRate) || edl.timeline.sampleRate <= 0)
    throw new InvalidEdlError('EDL timeline.sampleRate must be a positive integer.');
  if (!Array.isArray(edl.tracks)) throw new InvalidEdlError('EDL tracks must be an array.');
  for (const track of edl.tracks) {
    validateTrackLevels(track);
    validateTrackSegments(track);
  }
}

/**
 * Timeline-frame overlap between a segment and its PREDECESSOR on the track — the crossfade's
 * duration when the segment carries `crossfadeCurve` (envelope v7: duration IS the geometry, one
 * degree of freedom). 0 when there is no predecessor or the pair does not overlap.
 */
export function crossfadeOverlapFrames(track: Track, segmentId: string): number {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const i = sorted.findIndex((s) => s.id === segmentId);
  if (i <= 0) return 0;
  const prev = sorted[i - 1];
  return Math.max(0, prev.positionFrames + segmentLength(prev) - sorted[i].positionFrames);
}

/**
 * Canonical form for persistence (v7): a `crossfadeCurve` whose overlap is ZERO is inert (tolerated
 * in memory so moves that close a gap need not clear fields atomically) and is dropped on serialize
 * — contract edl-envelope-v7. Returns the ORIGINAL edl when nothing needed dropping.
 */
function canonicalize(edl: Edl): Edl {
  let changed = false;
  const tracks = edl.tracks.map((t) => {
    let trackChanged = false;
    const segments = t.segments.map((s) => {
      if (s.crossfadeCurve === undefined || crossfadeOverlapFrames(t, s.id) > 0) return s;
      trackChanged = true;
      const rest = { ...s } as Record<string, unknown>;
      delete rest.crossfadeCurve;
      return rest as unknown as Segment;
    });
    if (!trackChanged) return t;
    changed = true;
    return { ...t, segments };
  });
  return changed ? { ...edl, tracks } : edl;
}

export function serialize(edl: Edl): string {
  return JSON.stringify(canonicalize(edl));
}

interface RawEnvelope {
  timeline: Edl['timeline'];
  tracks: readonly Track[];
}

/**
 * Upgrade a Sprint-15 v1 envelope: default every segment's `polarityInverted` to false (the v2
 * step) — track levels are then defaulted by the v2→v3 upgrade. v1 saved edits reopen cleanly.
 */
function upgradeV1ToV2(raw: RawEnvelope): RawEnvelope {
  return {
    timeline: raw.timeline,
    tracks: (raw.tracks ?? []).map((t) => ({
      ...t,
      segments: (t.segments ?? []).map((s) => ({ ...s, polarityInverted: s.polarityInverted === true })),
    })),
  };
}

/**
 * Upgrade a v2 envelope toward v3: default every track's `outputLevelDb`/`inputLevelDb` to 0 dB
 * (unity). Returns a raw envelope so the v3→v4 step can finalize the version (data-model §3).
 */
function upgradeV2ToV3(raw: RawEnvelope): RawEnvelope {
  return {
    timeline: raw.timeline,
    tracks: (raw.tracks ?? []).map((t) => ({
      ...t,
      outputLevelDb: clampDb(t.outputLevelDb ?? LEVEL_DEFAULT_DB),
      inputLevelDb: clampDb(t.inputLevelDb ?? LEVEL_DEFAULT_DB),
    })),
  };
}

/**
 * Upgrade a v3 envelope toward v4 (Sprint 18): the new per-segment fields (`name`/`color`/`locked`)
 * are optional and remain absent ⇒ defaults. Returns a raw envelope so the v4→v5 step finalizes the
 * version; v1/v2/v3 saved edits reopen cleanly (data-model §3, contract edl-envelope-v4).
 */
function upgradeV3ToV4(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v4 envelope toward v5 (Sprint 19): the per-segment `markers` field is optional and
 * remains absent ⇒ no markers. Returns a raw envelope so the v5→v6 step finalizes the version.
 */
function upgradeV4ToV5(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v5 envelope toward v6 (Sprint 21): the per-segment processing fields
 * (`gainDb`/`pan`/`fadeInFrames`/`fadeOutFrames`/`stretch`) are optional and remain absent ⇒ unity /
 * center / no fade / no stretch. Returns a raw envelope so the v6→v7 step finalizes the version.
 */
function upgradeV5ToV6(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v6 envelope to v7 (Sprint 22): set `version = 7`. The new per-segment fields
 * (`crossfadeCurve`/`fadeInCurve`/`fadeOutCurve`/`sourceKind`) are optional and remain absent ⇒
 * hard cuts / linear fades / catalog-file sources; v1–v6 saved edits reopen cleanly and become v7 on
 * the next save (data-model §1, contract edl-envelope-v7).
 */
function upgradeV6ToV7(raw: RawEnvelope): Edl {
  return { version: EDL_VERSION, timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Parse + validate a stored envelope; throws `InvalidEdlError` on malformed/unknown/invalid input.
 * Accepts v1–v6 (upgraded to v7) and v7; any other version is rejected. A v7 document is returned
 * as-is (no field injection) so `serialize`/`parse` round-trips to an identical value (after the
 * zero-overlap crossfade canonicalization `serialize` applies).
 */
export function parse(json: string): Edl {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new InvalidEdlError('EDL document is not well-formed JSON.');
  }
  if (typeof raw !== 'object' || raw === null)
    throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  const version = (raw as { version?: unknown }).version;
  let edl: Edl;
  if (version === 1) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(upgradeV1ToV2(raw as RawEnvelope))))));
  else if (version === 2) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(raw as RawEnvelope)))));
  else if (version === 3) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(raw as RawEnvelope))));
  else if (version === 4) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(raw as RawEnvelope)));
  else if (version === 5) edl = upgradeV6ToV7(upgradeV5ToV6(raw as RawEnvelope));
  else if (version === 6) edl = upgradeV6ToV7(raw as RawEnvelope);
  else if (version === EDL_VERSION) edl = raw as Edl;
  else throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  validateEdl(edl);
  return edl;
}
