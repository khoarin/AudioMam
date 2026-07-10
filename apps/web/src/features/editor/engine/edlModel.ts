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

export const EDL_VERSION = 3 as const;
export const DEFAULT_SAMPLE_RATE = 48_000;
export const DEFAULT_TRACK_ID = 'track-0';

/** Per-track level bounds in decibels (0 dB = unity gain); the minimum is effectively silent. */
export const LEVEL_MIN_DB = -60;
export const LEVEL_MAX_DB = 6;
export const LEVEL_DEFAULT_DB = 0;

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

/** Timeline length of a segment, in frames (source out − in). */
export function segmentLength(seg: Pick<Segment, 'sourceInFrames' | 'sourceOutFrames'>): number {
  return seg.sourceOutFrames - seg.sourceInFrames;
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
    if (seg)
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

/** Throw unless every segment on a track is sample-accurate, non-degenerate, and non-overlapping. */
function validateTrackSegments(track: Track): void {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  for (let i = 0; i < sorted.length; i++) {
    assertNonDegenerate(sorted[i].sourceInFrames, sorted[i].sourceOutFrames);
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
 * Upgrade a v2 envelope to v3: default every track's `outputLevelDb`/`inputLevelDb` to 0 dB (unity)
 * and set `version = 3`. v1/v2 saved edits reopen cleanly and become v3 on next save (data-model §3).
 */
function upgradeV2ToV3(raw: RawEnvelope): Edl {
  return {
    version: EDL_VERSION,
    timeline: raw.timeline,
    tracks: (raw.tracks ?? []).map((t) => ({
      ...t,
      outputLevelDb: clampDb(t.outputLevelDb ?? LEVEL_DEFAULT_DB),
      inputLevelDb: clampDb(t.inputLevelDb ?? LEVEL_DEFAULT_DB),
    })),
  };
}

/**
 * Parse + validate a stored envelope; throws `InvalidEdlError` on malformed/unknown/invalid input.
 * Accepts v1 and v2 (upgraded to v3) and v3; any other version is rejected. A v3 document is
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
  if (version === 1) edl = upgradeV2ToV3(upgradeV1ToV2(raw as RawEnvelope));
  else if (version === 2) edl = upgradeV2ToV3(raw as RawEnvelope);
  else if (version === EDL_VERSION) edl = raw as Edl;
  else throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  validateEdl(edl);
  return edl;
}
