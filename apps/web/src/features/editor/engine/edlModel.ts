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

export const EDL_VERSION = 6 as const;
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
  if (!Number.isInteger(rIn) || rIn < 0 || rEnd <= rIn)
    throw new InvalidEdlError('Punch region must be a non-degenerate [in, end) frame span.');
  if (!Number.isInteger(take.lengthFrames) || take.lengthFrames <= 0)
    throw new InvalidEdlError('Punch take must have a positive integer frame length.');
  if (take.lengthFrames > rEnd - rIn)
    throw new InvalidEdlError('Punch take is longer than the replaced region span.');
  const track = trackAt(edl, trackIndex); // throws InvalidEdlError when the track no longer exists
  if (regionHasLockedSegment(edl, trackIndex, { inFrames: rIn, endFrames: rEnd }))
    throw new LockedRegionError('A locked segment overlaps the punch region.');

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
    // The covered span (and any segment fully inside) is dropped — replaced by the take.
  }
  segments.push({
    id: take.id,
    sourceFileId: take.sourceFileId,
    sourceInFrames: 0,
    sourceOutFrames: take.lengthFrames,
    positionFrames: rIn,
  });
  return withTrack(edl, trackIndex, segments);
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
}

/** Throw unless every segment on a track is sample-accurate, non-degenerate, and non-overlapping. */
function validateTrackSegments(track: Track): void {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  for (let i = 0; i < sorted.length; i++) {
    assertNonDegenerate(sorted[i].sourceInFrames, sorted[i].sourceOutFrames);
    validateSegmentMeta(sorted[i]);
    if (!Number.isInteger(sorted[i].positionFrames) || sorted[i].positionFrames < 0)
      throw new InvalidEdlError('Segment positionFrames must be a non-negative integer.');
    if (i === 0) continue;
    const prev = sorted[i - 1];
    if (overlaps(prev.positionFrames, segmentLength(prev), sorted[i].positionFrames, segmentLength(sorted[i])))
      throw new SegmentOverlapError('Segments overlap on the same track.');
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

export function serialize(edl: Edl): string {
  return JSON.stringify(edl);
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
 * Upgrade a v5 envelope to v6 (Sprint 21): set `version = 6`. The new per-segment processing fields
 * (`gainDb`/`pan`/`fadeInFrames`/`fadeOutFrames`/`stretch`) are optional and remain absent ⇒ unity /
 * center / no fade / no stretch; v1–v5 saved edits reopen cleanly and become v6 on the next save
 * (data-model §1, contract edl-envelope-v6).
 */
function upgradeV5ToV6(raw: RawEnvelope): Edl {
  return { version: EDL_VERSION, timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Parse + validate a stored envelope; throws `InvalidEdlError` on malformed/unknown/invalid input.
 * Accepts v1/v2/v3/v4/v5 (upgraded to v6) and v6; any other version is rejected. A v6 document is
 * returned as-is (no field injection) so `serialize`/`parse` round-trips to an identical value.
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
  if (version === 1) edl = upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(upgradeV1ToV2(raw as RawEnvelope)))));
  else if (version === 2) edl = upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(raw as RawEnvelope))));
  else if (version === 3) edl = upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(raw as RawEnvelope)));
  else if (version === 4) edl = upgradeV5ToV6(upgradeV4ToV5(raw as RawEnvelope));
  else if (version === 5) edl = upgradeV5ToV6(raw as RawEnvelope);
  else if (version === EDL_VERSION) edl = raw as Edl;
  else throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  validateEdl(edl);
  return edl;
}
