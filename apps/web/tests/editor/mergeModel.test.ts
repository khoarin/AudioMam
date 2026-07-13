import { describe, expect, it } from 'vitest';
import {
  type Edl,
  type Segment,
  applyMerge,
  mergeExtent,
  newEdit,
  validateEdl,
} from '@features/editor/engine/edlModel';

/**
 * Sprint 22 US2 (T024) — pure merge geometry. `mergeExtent` computes the span (min position → max
 * end over the members) and the TARGET track (the TOPMOST involved — clarification Q10), refusing
 * on <2 members, a locked member, or an unselected segment on the target track inside the span.
 * `applyMerge` replaces the members with ONE asset-backed segment on the target track; fully
 * emptied tracks are KEPT; a boundary crossfade with an unselected neighbour survives the merge
 * (spec edge case — the merged edge inherits it).
 */

const SR = 48_000;

function seg(id: string, position: number, lenFrames: number, over: Partial<Segment> = {}): Segment {
  return {
    id,
    sourceFileId: `src-${id}`,
    sourceInFrames: 0,
    sourceOutFrames: lenFrames,
    positionFrames: position,
    ...over,
  } as Segment;
}

function edlTracks(...trackSegments: Segment[][]): Edl {
  const base = newEdit(SR);
  return {
    ...base,
    tracks: trackSegments.map((segments, index) => ({
      id: `track-${index}`,
      index,
      segments,
      outputLevelDb: 0,
      inputLevelDb: 0,
    })),
  };
}

const refs = (trackIndex: number, ...ids: string[]) => ids.map((segmentId) => ({ trackIndex, segmentId }));

describe('mergeExtent (T024)', () => {
  it('spans min position → max end and targets the members’ track', () => {
    const edl = edlTracks([seg('a', 12_000, 24_000), seg('b', 36_000, 12_000), seg('c', 48_000, 24_000)]);
    const extent = mergeExtent(edl, refs(0, 'a', 'b', 'c'));
    expect(extent).toEqual({ spanStart: 12_000, spanEnd: 72_000, targetTrackIndex: 0 });
  });

  it('a cross-track selection targets the TOPMOST involved track (clarification Q10)', () => {
    const edl = edlTracks([], [seg('a', 0, 24_000)], [seg('b', 24_000, 24_000)]);
    const extent = mergeExtent(edl, [
      { trackIndex: 1, segmentId: 'a' },
      { trackIndex: 2, segmentId: 'b' },
    ]);
    expect(extent?.targetTrackIndex).toBe(1);
    expect(extent?.spanStart).toBe(0);
    expect(extent?.spanEnd).toBe(48_000);
  });

  it('refuses fewer than two members', () => {
    const edl = edlTracks([seg('a', 0, 24_000)]);
    expect(mergeExtent(edl, refs(0, 'a'))).toBeNull();
    expect(mergeExtent(edl, [])).toBeNull();
  });

  it('refuses a locked member (FR-007)', () => {
    const edl = edlTracks([seg('a', 0, 24_000, { locked: true }), seg('b', 24_000, 24_000)]);
    expect(mergeExtent(edl, refs(0, 'a', 'b'))).toBeNull();
  });

  it('refuses when an UNSELECTED segment sits on the target track inside the span', () => {
    // a…c selected on track 0, but x (unselected) lies between them on the same lane.
    const edl = edlTracks([seg('a', 0, 12_000), seg('x', 12_000, 12_000), seg('c', 24_000, 12_000)]);
    expect(mergeExtent(edl, refs(0, 'a', 'c'))).toBeNull();
  });

  it('an unselected segment on ANOTHER track inside the span is fine (it plays alongside)', () => {
    const edl = edlTracks(
      [seg('a', 0, 12_000), seg('c', 24_000, 12_000)],
      [seg('x', 6_000, 12_000)],
    );
    expect(mergeExtent(edl, refs(0, 'a', 'c'))).not.toBeNull();
  });
});

describe('applyMerge (T024)', () => {
  it('replaces the members with ONE asset-backed segment spanning the extent', () => {
    const edl = edlTracks([seg('a', 12_000, 24_000), seg('b', 36_000, 24_000), seg('z', 90_000, 10_000)]);
    const extent = mergeExtent(edl, refs(0, 'a', 'b'))!;
    const next = applyMerge(edl, refs(0, 'a', 'b'), { id: 'asset-1', frames: 48_000 }, extent, 'merged-1');

    const segments = next.tracks[0].segments;
    expect(segments).toHaveLength(2); // merged + untouched z
    const merged = segments.find((s) => s.id === 'merged-1')!;
    expect(merged.sourceKind).toBe('asset');
    expect(merged.sourceFileId).toBe('asset-1');
    expect(merged.sourceInFrames).toBe(0);
    expect(merged.sourceOutFrames).toBe(48_000);
    expect(merged.positionFrames).toBe(12_000);
    expect(segments.find((s) => s.id === 'z')).toBeDefined(); // untouched
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('a cross-track merge lands on the topmost track and KEEPS emptied tracks (Q10)', () => {
    const edl = edlTracks([], [seg('a', 0, 24_000)], [seg('b', 24_000, 24_000)]);
    const memberRefs = [
      { trackIndex: 1, segmentId: 'a' },
      { trackIndex: 2, segmentId: 'b' },
    ];
    const extent = mergeExtent(edl, memberRefs)!;
    const next = applyMerge(edl, memberRefs, { id: 'asset-2', frames: 48_000 }, extent, 'merged-2');

    expect(next.tracks).toHaveLength(3); // no track auto-deleted
    expect(next.tracks[1].segments.map((s) => s.id)).toEqual(['merged-2']);
    expect(next.tracks[2].segments).toHaveLength(0); // emptied but kept
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('a boundary crossfade with an UNSELECTED neighbour survives on the merged edge', () => {
    // Members a+b; unselected follower f crossfades INTO the selection's tail (f carries the curve).
    const edl = edlTracks([
      seg('a', 0, 24_000),
      seg('b', 24_000, 24_000),
      seg('f', 43_200, 24_000, { crossfadeCurve: 'sinusoidal' }),
    ]);
    const memberRefs = refs(0, 'a', 'b');
    const extent = mergeExtent(edl, memberRefs)!;
    const next = applyMerge(edl, memberRefs, { id: 'asset-3', frames: 48_000 }, extent, 'merged-3');

    const f = next.tracks[0].segments.find((s) => s.id === 'f')!;
    expect(f.crossfadeCurve).toBe('sinusoidal'); // still crossfades — now into the merged segment
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('a member crossfading FROM an unselected predecessor bequeaths the curve to the merged segment', () => {
    // p (unselected) … a carries the crossfade toward p; a+b merge — the merged head inherits it.
    const edl = edlTracks([
      seg('p', 0, 24_000),
      seg('a', 19_200, 24_000, { crossfadeCurve: 'logarithmic' }),
      seg('b', 43_200, 24_000),
    ]);
    const memberRefs = refs(0, 'a', 'b');
    const extent = mergeExtent(edl, memberRefs)!;
    const next = applyMerge(edl, memberRefs, { id: 'asset-4', frames: 48_000 }, extent, 'merged-4');

    const merged = next.tracks[0].segments.find((s) => s.id === 'merged-4')!;
    expect(merged.crossfadeCurve).toBe('logarithmic');
    expect(merged.positionFrames).toBe(19_200);
    expect(() => validateEdl(next)).not.toThrow();
  });
});
