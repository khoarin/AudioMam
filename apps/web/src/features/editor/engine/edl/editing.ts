import {
  assertNonDegenerate,
  earliestFreePosition,
  InvalidEdlError,
  LEVEL_DEFAULT_DB,
  LockedRegionError,
  overlaps,
  SEGMENT_NAME_MAX,
  SegmentOverlapError,
  segmentLength,
  sourceFrameAtOffset,
  sourceWindowLength,
  trackAt,
  withTrack,
} from './core';
import type { Edl, FadeCurve, Segment, SegmentColor, SegmentMarker, Track } from './core';
import { validateEdl } from './serialization';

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
export function emptyTrack(id: string, index: number): Track {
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

export const refKey = (trackIndex: number, segmentId: string): string => `${trackIndex}:${segmentId}`;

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
export function segmentLengthAfter(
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
export function clampedFades(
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
export function mapRefs(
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

