import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SAMPLE_RATE,
  DegenerateSegmentError,
  EDL_VERSION,
  InvalidEdlError,
  SegmentOverlapError,
  addSegmentAtStart,
  earliestFreePosition,
  framesToSeconds,
  moveSegment,
  newEdit,
  parse,
  removeSegment,
  secondsToFrames,
  segmentLength,
  serialize,
  sourceFramesFromDuration,
  validateEdl,
  type Edl,
} from '@features/editor/engine/edlModel';

const seg = (id: string, sourceInFrames = 0, sourceOutFrames = 1000) => ({
  id,
  sourceFileId: `file-${id}`,
  sourceInFrames,
  sourceOutFrames,
});

describe('newEdit', () => {
  it('creates an empty single-track edit at the default sample rate', () => {
    const edl = newEdit();
    expect(edl.version).toBe(EDL_VERSION);
    expect(edl.timeline.sampleRate).toBe(DEFAULT_SAMPLE_RATE);
    expect(edl.tracks).toHaveLength(1);
    expect(edl.tracks[0].index).toBe(0);
    expect(edl.tracks[0].segments).toHaveLength(0);
  });

  it('honours an explicit sample rate', () => {
    expect(newEdit(44_100).timeline.sampleRate).toBe(44_100);
  });
});

describe('frame conversions', () => {
  it('round-trips seconds ↔ frames at a given rate', () => {
    expect(secondsToFrames(2, 48_000)).toBe(96_000);
    expect(framesToSeconds(96_000, 48_000)).toBe(2);
  });

  it('derives whole-source frames from duration + rate', () => {
    expect(sourceFramesFromDuration(1_000, 48_000)).toBe(48_000);
    expect(sourceFramesFromDuration(500, 44_100)).toBe(22_050);
  });

  it('computes segment length as out − in', () => {
    expect(segmentLength({ sourceInFrames: 100, sourceOutFrames: 900 })).toBe(800);
  });
});

describe('addSegmentAtStart', () => {
  it('places the first segment at time 0', () => {
    const edl = addSegmentAtStart(newEdit(), seg('a', 0, 1000));
    expect(edl.tracks[0].segments).toHaveLength(1);
    expect(edl.tracks[0].segments[0].positionFrames).toBe(0);
  });

  it('snaps a second same-length segment forward past the first (no overlap)', () => {
    let edl = addSegmentAtStart(newEdit(), seg('a', 0, 1000));
    edl = addSegmentAtStart(edl, seg('b', 0, 1000));
    const positions = edl.tracks[0].segments.map((s) => s.positionFrames).sort((x, y) => x - y);
    expect(positions).toEqual([0, 1000]);
  });

  it('fills a leading gap when the new segment fits before an existing one', () => {
    // Place a segment far out, then a short one that fits at 0.
    let edl = addSegmentAtStart(newEdit(), seg('far', 0, 1000)); // lands at 0
    edl = moveSegment(edl, 0, 'far', 5000); // now [5000,6000)
    edl = addSegmentAtStart(edl, seg('small', 0, 500)); // fits at 0
    const small = edl.tracks[0].segments.find((s) => s.id === 'small')!;
    expect(small.positionFrames).toBe(0);
  });

  it('rejects a degenerate (zero/negative-length) segment', () => {
    expect(() => addSegmentAtStart(newEdit(), seg('z', 500, 500))).toThrow(DegenerateSegmentError);
    expect(() => addSegmentAtStart(newEdit(), seg('n', 800, 400))).toThrow(DegenerateSegmentError);
  });

  it('does not mutate the input edit (structural sharing)', () => {
    const before = newEdit();
    addSegmentAtStart(before, seg('a'));
    expect(before.tracks[0].segments).toHaveLength(0);
  });
});

describe('earliestFreePosition', () => {
  it('returns 0 for an empty track', () => {
    expect(earliestFreePosition(newEdit().tracks[0], 1000)).toBe(0);
  });
});

describe('moveSegment', () => {
  const twoSegments = (): Edl => {
    let edl = addSegmentAtStart(newEdit(), seg('a', 0, 1000)); // [0,1000)
    edl = addSegmentAtStart(edl, seg('b', 0, 1000)); // [1000,2000)
    return edl;
  };

  it('allows repositioning into a gap', () => {
    const edl = moveSegment(twoSegments(), 0, 'b', 5000);
    expect(edl.tracks[0].segments.find((s) => s.id === 'b')!.positionFrames).toBe(5000);
  });

  it('rejects a move that would overlap another segment', () => {
    expect(() => moveSegment(twoSegments(), 0, 'b', 500)).toThrow(SegmentOverlapError);
  });

  it('rejects a negative position', () => {
    expect(() => moveSegment(twoSegments(), 0, 'a', -1)).toThrow(InvalidEdlError);
  });

  it('throws for an unknown segment id', () => {
    expect(() => moveSegment(twoSegments(), 0, 'nope', 0)).toThrow(InvalidEdlError);
  });
});

describe('removeSegment', () => {
  it('removes a segment by id', () => {
    let edl = addSegmentAtStart(newEdit(), seg('a'));
    edl = removeSegment(edl, 0, 'a');
    expect(edl.tracks[0].segments).toHaveLength(0);
  });
});

describe('mixed sample rates', () => {
  it('places segments from sources of differing rates by their own-frame length', () => {
    // 48k source: 1s = 48000 frames; 44.1k source: 1s = 44100 frames.
    let edl = addSegmentAtStart(newEdit(48_000), seg('hi', 0, 48_000));
    edl = addSegmentAtStart(edl, seg('lo', 0, 44_100));
    const positions = edl.tracks[0].segments.map((s) => s.positionFrames).sort((x, y) => x - y);
    expect(positions).toEqual([0, 48_000]);
  });
});

describe('serialize / parse round-trip', () => {
  it('round-trips a valid edit', () => {
    let edl = addSegmentAtStart(newEdit(), seg('a', 0, 1000));
    edl = addSegmentAtStart(edl, seg('b', 100, 700));
    expect(parse(serialize(edl))).toEqual(edl);
  });

  it('rejects malformed JSON', () => {
    expect(() => parse('{ not json')).toThrow(InvalidEdlError);
  });

  it('rejects an unknown version', () => {
    const bad = JSON.stringify({ ...newEdit(), version: 99 });
    expect(() => parse(bad)).toThrow(InvalidEdlError);
  });

  it('rejects an envelope with overlapping segments', () => {
    const bad = JSON.stringify({
      ...newEdit(),
      tracks: [
        {
          id: 'track-0',
          index: 0,
          segments: [
            { ...seg('a', 0, 1000), positionFrames: 0 },
            { ...seg('b', 0, 1000), positionFrames: 500 },
          ],
        },
      ],
    });
    expect(() => parse(bad)).toThrow(SegmentOverlapError);
  });
});

describe('validateEdl', () => {
  it('accepts a well-formed edit', () => {
    const edl = addSegmentAtStart(newEdit(), seg('a'));
    expect(() => validateEdl(edl)).not.toThrow();
  });

  it('rejects a non-positive sample rate', () => {
    const bad = { ...newEdit(), timeline: { sampleRate: 0 } } as Edl;
    expect(() => validateEdl(bad)).toThrow(InvalidEdlError);
  });
});
