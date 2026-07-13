import { describe, expect, it } from 'vitest';
import {
  EDL_VERSION,
  type Edl,
  addMarker,
  addRecordedSegment,
  addTrack,
  applyTrimSilence,
  moveSegmentSnapped,
  newEdit,
  parse,
  removeMarker,
  segmentLength,
  serialize,
  splitSegment,
  trackEndFrames,
} from '@features/editor/engine/edlModel';

/**
 * Sprint 19 (feature 027) T005/T038 — EDL envelope v5: recorded-segment placement and
 * segment-relative markers. Written first (Principle VIII). Time values are integer sample frames.
 */

const SR = 48_000;
let seq = 0;
const nextId = (): string => `gen-${(seq += 1)}`;

function editWithRecording(inFrames = 0, outFrames = 4_800): Edl {
  return addRecordedSegment(
    newEdit(SR),
    { id: 'rec-1', sourceFileId: 'file-1', sourceInFrames: inFrames, sourceOutFrames: outFrames },
    0,
    0,
  );
}

describe('addRecordedSegment', () => {
  it('places a new segment at the record position on the armed track', () => {
    const edl = addRecordedSegment(
      newEdit(SR),
      { id: 'rec-1', sourceFileId: 'file-1', sourceInFrames: 0, sourceOutFrames: 4_800 },
      0,
      1_000,
    );
    const seg = edl.tracks[0].segments[0];
    expect(seg.id).toBe('rec-1');
    expect(seg.positionFrames).toBe(1_000);
    expect(segmentLength(seg)).toBe(4_800);
  });

  it('snaps to the nearest legal position under the no-overlap rule (never overwrites)', () => {
    // A segment occupies [0, 4800); recording at 1000 must snap clear of it.
    let edl = editWithRecording(0, 4_800);
    edl = addRecordedSegment(
      edl,
      { id: 'rec-2', sourceFileId: 'file-2', sourceInFrames: 0, sourceOutFrames: 4_800 },
      0,
      1_000,
    );
    const positions = edl.tracks[0].segments.map((s) => s.positionFrames).sort((a, b) => a - b);
    expect(positions).toEqual([0, 4_800]); // second take butts up against the first, no overlap
  });

  it('carries in-window markers and drops out-of-window ones', () => {
    const edl = addRecordedSegment(
      newEdit(SR),
      {
        id: 'rec-1',
        sourceFileId: 'file-1',
        sourceInFrames: 0,
        sourceOutFrames: 4_800,
        markers: [{ frameInSource: 1_000, name: 'flub' }, { frameInSource: 9_999 }],
      },
      0,
      0,
    );
    expect(edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 1_000, name: 'flub' }]);
  });
});

describe('addMarker / removeMarker (segment-relative)', () => {
  it('adds a marker within the segment window and rejects out-of-window points', () => {
    let edl = editWithRecording(0, 4_800);
    edl = addMarker(edl, 0, 'rec-1', 2_000, 'here');
    expect(edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 2_000, name: 'here' }]);

    const unchanged = addMarker(edl, 0, 'rec-1', 5_000); // outside [0,4800)
    expect(unchanged).toBe(edl);
  });

  it('removes a marker by its source frame', () => {
    let edl = editWithRecording(0, 4_800);
    edl = addMarker(edl, 0, 'rec-1', 2_000);
    edl = removeMarker(edl, 0, 'rec-1', 2_000);
    expect(edl.tracks[0].segments[0].markers).toEqual([]);
  });
});

describe('marker geometry under split / trim / move', () => {
  it('partitions markers at the split point (< cut left, ≥ cut right)', () => {
    let edl = editWithRecording(0, 4_800); // position 0, length 4800
    edl = addMarker(edl, 0, 'rec-1', 1_000);
    edl = addMarker(edl, 0, 'rec-1', 3_000);
    // Split at project frame 2000 → source cut frame = 2000.
    edl = splitSegment(edl, 0, 'rec-1', 2_000, nextId);
    const [left, right] = [...edl.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(left.markers).toEqual([{ frameInSource: 1_000 }]);
    expect(right.markers).toEqual([{ frameInSource: 3_000 }]);
  });

  it('drops markers outside the tightened window on trim', () => {
    let edl = editWithRecording(0, 4_800);
    edl = addMarker(edl, 0, 'rec-1', 200); // will fall in the trimmed-off head
    edl = addMarker(edl, 0, 'rec-1', 2_000);
    // Trim to the audible window [500, 4000) within the segment.
    edl = applyTrimSilence(edl, 0, 'rec-1', 500, 4_000);
    expect(edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 2_000 }]);
  });

  it('preserves markers on move (source frames do not change)', () => {
    let edl = addTrack(editWithRecording(0, 4_800));
    edl = addMarker(edl, 0, 'rec-1', 1_500);
    edl = moveSegmentSnapped(edl, 0, 'rec-1', 10_000);
    const seg = edl.tracks[0].segments[0];
    expect(seg.positionFrames).toBe(10_000);
    expect(seg.markers).toEqual([{ frameInSource: 1_500 }]);
  });
});

describe('v4 → v5 upgrade & round-trip', () => {
  it('upgrades a stored v4 envelope to v5 (markers absent) and validates', () => {
    const v4 = JSON.stringify({
      version: 4,
      timeline: { sampleRate: SR },
      tracks: [
        { id: 'track-0', index: 0, outputLevelDb: 0, inputLevelDb: 0, segments: [
          { id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 4_800, positionFrames: 0, name: 'A' },
        ] },
      ],
    });
    const edl = parse(v4);
    expect(edl.version).toBe(EDL_VERSION);
    expect(edl.version).toBe(7); // upgraded to the current envelope (v7, Sprint 22)
    expect(edl.tracks[0].segments[0].markers).toBeUndefined();
  });

  it('round-trips a v5 document with markers to an identical value', () => {
    let edl = editWithRecording(0, 4_800);
    edl = addMarker(edl, 0, 'rec-1', 1_200, 'cue');
    const roundTripped = parse(serialize(edl));
    expect(roundTripped).toEqual(edl);
  });
});

/**
 * Spec 028 T004 — `trackEndFrames`: append placement helper for the record dialog. Returns the end
 * (position + length) of the last segment on a track, or 0 when the track is empty.
 */
describe('trackEndFrames', () => {
  it('is 0 for an empty track', () => {
    expect(trackEndFrames(newEdit(SR), 0)).toBe(0);
  });

  it('returns the end frame of a single segment (position + length)', () => {
    const edl = addRecordedSegment(
      newEdit(SR),
      { id: 'a', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 4_800 },
      0,
      1_000,
    );
    expect(trackEndFrames(edl, 0)).toBe(1_000 + 4_800);
  });

  it('returns the max end across multiple segments', () => {
    let edl = addRecordedSegment(
      newEdit(SR),
      { id: 'a', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 4_800 },
      0,
      0,
    );
    edl = addRecordedSegment(edl, { id: 'b', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 2_400 }, 0, 10_000);
    expect(trackEndFrames(edl, 0)).toBe(10_000 + 2_400);
  });

  it('is 0 for an out-of-range track index', () => {
    expect(trackEndFrames(newEdit(SR), 5)).toBe(0);
  });
});
