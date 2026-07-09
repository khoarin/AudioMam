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

export const EDL_VERSION = 1 as const;
export const DEFAULT_SAMPLE_RATE = 48_000;
export const DEFAULT_TRACK_ID = 'track-0';

export interface Segment {
  readonly id: string;
  readonly sourceFileId: string;
  /** Start offset within the source, in the source's own frames (inclusive). */
  readonly sourceInFrames: number;
  /** End offset within the source (exclusive); must exceed `sourceInFrames`. */
  readonly sourceOutFrames: number;
  /** Start on the timeline, in project frames; ≥ 0, non-overlapping per track. */
  readonly positionFrames: number;
}

export interface Track {
  readonly id: string;
  readonly index: number;
  readonly segments: readonly Segment[];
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
    tracks: [{ id: DEFAULT_TRACK_ID, index: 0, segments: [] }],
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

/** Throw if any invariant is violated (unknown version, bad rate, degenerate segment, overlap). */
export function validateEdl(edl: Edl): void {
  if (edl.version !== EDL_VERSION)
    throw new InvalidEdlError(`Unsupported EDL version ${String((edl as Edl).version)}.`);
  if (!edl.timeline || !Number.isInteger(edl.timeline.sampleRate) || edl.timeline.sampleRate <= 0)
    throw new InvalidEdlError('EDL timeline.sampleRate must be a positive integer.');
  if (!Array.isArray(edl.tracks)) throw new InvalidEdlError('EDL tracks must be an array.');
  for (const track of edl.tracks) {
    const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
    for (let i = 0; i < sorted.length; i++) {
      assertNonDegenerate(sorted[i].sourceInFrames, sorted[i].sourceOutFrames);
      if (!Number.isInteger(sorted[i].positionFrames) || sorted[i].positionFrames < 0)
        throw new InvalidEdlError('Segment positionFrames must be a non-negative integer.');
      if (i > 0) {
        const prev = sorted[i - 1];
        if (
          overlaps(
            prev.positionFrames,
            segmentLength(prev),
            sorted[i].positionFrames,
            segmentLength(sorted[i]),
          )
        )
          throw new SegmentOverlapError('Segments overlap on the same track.');
      }
    }
  }
}

export function serialize(edl: Edl): string {
  return JSON.stringify(edl);
}

/** Parse + validate a stored envelope; throws `InvalidEdlError` on malformed/unknown/invalid input. */
export function parse(json: string): Edl {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new InvalidEdlError('EDL document is not well-formed JSON.');
  }
  if (typeof raw !== 'object' || raw === null || (raw as Edl).version !== EDL_VERSION)
    throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  const edl = raw as Edl;
  validateEdl(edl);
  return edl;
}
