import { describe, it, expect } from 'vitest';
import {
  type Edl,
  type Segment,
  InvalidEdlError,
  LockedRegionError,
  parse,
  regionHasLockedSegment,
  replaceRegionWithRecording,
  serialize,
} from '@features/editor/engine/edlModel';

/**
 * T003 — pure re-splice tests (spec 030 US1, FR-003/FR-005/FR-006/FR-007).
 *
 * `replaceRegionWithRecording` replaces exactly [in,end) on one track with a segment referencing
 * the newly-captured take source; everything outside the region keeps its original source +
 * offsets. One pure value in → one new value out (a single history snapshot at the store).
 */

interface SegSpec {
  id: string;
  src: string;
  inF: number;
  outF: number;
  pos: number;
  locked?: boolean;
  markers?: number[];
}

const edl = (tracks: SegSpec[][]): Edl => ({
  version: 7, // current envelope (v7, Sprint 22)
  timeline: { sampleRate: 1000 },
  tracks: tracks.map((segs, index) => ({
    id: `track-${index}`,
    index,
    segments: segs.map(
      (s): Segment => ({
        id: s.id,
        sourceFileId: s.src,
        sourceInFrames: s.inF,
        sourceOutFrames: s.outF,
        positionFrames: s.pos,
        ...(s.locked ? { locked: true } : {}),
        ...(s.markers ? { markers: s.markers.map((frameInSource) => ({ frameInSource })) } : {}),
      }),
    ),
  })),
});

let n = 0;
const newId = (): string => `new-${++n}`;
const take = (lengthFrames: number) => ({ id: 'take-seg', sourceFileId: 'rec-1', lengthFrames });

describe('replaceRegionWithRecording — exact-span splice', () => {
  it('replaces a region inside one segment: head/tail keep the original source + offsets', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 6000 }, take(2000), newId);
    const segs = [...out.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs).toHaveLength(3);
    // Head: original id, original source, trimmed at the in-point.
    expect(segs[0]).toMatchObject({ id: 'a', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 4000, positionFrames: 0 });
    // Take occupies exactly the region.
    expect(segs[1]).toMatchObject({ id: 'take-seg', sourceFileId: 'rec-1', sourceInFrames: 0, sourceOutFrames: 2000, positionFrames: 4000 });
    // Tail: fresh id, original source with the offset advanced past the region.
    expect(segs[2]).toMatchObject({ sourceFileId: 'f1', sourceInFrames: 6000, sourceOutFrames: 10_000, positionFrames: 6000 });
    expect(segs[2].id).not.toBe('a');
  });

  it('handles a region spanning multiple segments and a gap', () => {
    const e = edl([
      [
        { id: 's1', src: 'f1', inF: 0, outF: 3000, pos: 0 },
        { id: 's2', src: 'f2', inF: 0, outF: 3000, pos: 5000 }, // gap 3000..5000
      ],
    ]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 2000, endFrames: 7000 }, take(5000), newId);
    const segs = [...out.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs).toHaveLength(3);
    expect(segs[0]).toMatchObject({ id: 's1', sourceFileId: 'f1', sourceOutFrames: 2000, positionFrames: 0 });
    expect(segs[1]).toMatchObject({ id: 'take-seg', positionFrames: 2000, sourceOutFrames: 5000 });
    // s2's tail resumes at 7000; its source offset advanced by the covered 2000 frames.
    expect(segs[2]).toMatchObject({ id: 's2', sourceFileId: 'f2', sourceInFrames: 2000, sourceOutFrames: 3000, positionFrames: 7000 });
  });

  it('a region extending beyond existing content appends into empty timeline', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 3000, pos: 0 }]]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 2000, endFrames: 6000 }, take(4000), newId);
    const segs = [...out.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ id: 'a', sourceOutFrames: 2000 });
    expect(segs[1]).toMatchObject({ id: 'take-seg', positionFrames: 2000, sourceOutFrames: 4000 }); // ends at 6000
  });

  it('early stop: a shorter recorded span preserves the rest of the original region', () => {
    // The caller passes the ACTUALLY-recorded span (in→stop) as the region (FR-007).
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 5000 }, take(1000), newId);
    const segs = [...out.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    // The original audio from 5000 (the stop point) onward survives.
    expect(segs[2]).toMatchObject({ sourceFileId: 'f1', sourceInFrames: 5000, sourceOutFrames: 10_000, positionFrames: 5000 });
  });

  it('only the target track changes; other tracks are untouched', () => {
    const e = edl([
      [{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }],
      [{ id: 'b', src: 'f2', inF: 0, outF: 10_000, pos: 0 }],
    ]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 6000 }, take(2000), newId);
    expect(out.tracks[1].segments).toEqual(e.tracks[1].segments);
  });
});

describe('replaceRegionWithRecording — refusals', () => {
  it('refuses when a locked segment overlaps the region (whole punch refused)', () => {
    const e = edl([
      [
        { id: 'a', src: 'f1', inF: 0, outF: 3000, pos: 0 },
        { id: 'lk', src: 'f2', inF: 0, outF: 2000, pos: 5000, locked: true },
      ],
    ]);
    expect(() => replaceRegionWithRecording(e, 0, { inFrames: 2000, endFrames: 6000 }, take(4000), newId)).toThrow(
      LockedRegionError,
    );
  });

  it('regionHasLockedSegment reports overlap; edges (half-open) do not overlap', () => {
    const e = edl([[{ id: 'lk', src: 'f1', inF: 0, outF: 2000, pos: 5000, locked: true }]]);
    expect(regionHasLockedSegment(e, 0, { inFrames: 6000, endFrames: 8000 })).toBe(true);
    expect(regionHasLockedSegment(e, 0, { inFrames: 7000, endFrames: 9000 })).toBe(false); // starts at lock end
    expect(regionHasLockedSegment(e, 0, { inFrames: 1000, endFrames: 5000 })).toBe(false); // ends at lock start
    expect(regionHasLockedSegment(e, 0, { inFrames: 1000, endFrames: 3000 })).toBe(false); // no lock in range
  });

  it('refuses cleanly (typed error, EDL untouched) when the target track no longer exists', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 3000, pos: 0 }]]);
    const snapshot = JSON.parse(JSON.stringify(e)) as Edl;
    expect(() => replaceRegionWithRecording(e, 7, { inFrames: 0, endFrames: 1000 }, take(1000), newId)).toThrow(
      InvalidEdlError,
    );
    expect(e).toEqual(snapshot);
  });

  it('refuses a degenerate region or take', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 3000, pos: 0 }]]);
    expect(() => replaceRegionWithRecording(e, 0, { inFrames: 2000, endFrames: 2000 }, take(1), newId)).toThrow(InvalidEdlError);
    expect(() => replaceRegionWithRecording(e, 0, { inFrames: 1000, endFrames: 2000 }, take(0), newId)).toThrow(InvalidEdlError);
    // A take longer than the cleared span would collide with the preserved tail.
    expect(() => replaceRegionWithRecording(e, 0, { inFrames: 1000, endFrames: 2000 }, take(5000), newId)).toThrow(InvalidEdlError);
  });
});

describe('replaceRegionWithRecording — markers & envelope', () => {
  it('partitions source-relative markers at the bounds; markers inside the region leave with it', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0, markers: [1000, 4500, 7000] }]]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 6000 }, take(2000), newId);
    const segs = [...out.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs[0].markers?.map((m) => m.frameInSource)).toEqual([1000]);
    expect(segs[1].markers).toBeUndefined(); // fresh take carries no markers
    expect(segs[2].markers?.map((m) => m.frameInSource)).toEqual([7000]); // 4500 left with the replaced span
  });

  it('emits a valid current envelope that round-trips through serialize/parse', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 6000 }, take(2000), newId);
    expect(out.version).toBe(7); // v7 (Sprint 22)
    expect(parse(serialize(out))).toEqual(out);
  });

  it('is pure: returns a new value and never mutates the input', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const snapshot = JSON.parse(JSON.stringify(e)) as Edl;
    const out = replaceRegionWithRecording(e, 0, { inFrames: 4000, endFrames: 6000 }, take(2000), newId);
    expect(out).not.toBe(e);
    expect(e).toEqual(snapshot);
  });
});
