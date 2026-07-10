import { describe, it, expect } from 'vitest';
import {
  type LaneGeometry,
  isSelected,
  segmentsInLasso,
  selectAll,
  selectOnly,
  toggleRef,
} from '@features/editor/engine/selection';
import { addSegmentAtStart, addTrack, moveSegment, newEdit } from '@features/editor/engine/edlModel';

const withSeg = (
  edl = newEdit(),
  id = 's1',
  trackIndex = 0,
  pos = 0,
) => {
  const next = addSegmentAtStart(edl, { id, sourceFileId: `f-${id}`, sourceInFrames: 0, sourceOutFrames: 48_000 }, trackIndex);
  return pos === 0 ? next : moveSegment(next, trackIndex, id, pos);
};

describe('selection set algebra (US2)', () => {
  const a = { trackIndex: 0, segmentId: 'a' };
  const b = { trackIndex: 0, segmentId: 'b' };

  it('selectOnly replaces the selection with a single ref', () => {
    expect(selectOnly(a)).toEqual([a]);
  });

  it('toggleRef adds an absent ref and removes a present one', () => {
    let sel = selectOnly(a);
    sel = toggleRef(sel, b);
    expect(sel).toHaveLength(2);
    expect(isSelected(sel, b)).toBe(true);
    sel = toggleRef(sel, a);
    expect(isSelected(sel, a)).toBe(false);
    expect(sel).toEqual([b]);
  });

  it('selectAll returns every segment across every lane', () => {
    let edl = withSeg(newEdit(), 's0', 0);
    edl = addTrack(edl);
    edl = withSeg(edl, 's1', 1);
    expect(selectAll(edl)).toEqual([
      { trackIndex: 0, segmentId: 's0' },
      { trackIndex: 1, segmentId: 's1' },
    ]);
  });
});

describe('lasso hit-testing across tracks (US3)', () => {
  // 48000 frames @ 50 px/s, 48000 sr → 1 second → 50 px wide, starting at x=0.
  const lanes: LaneGeometry[] = [
    { trackIndex: 0, top: 0, bottom: 100 },
    { trackIndex: 1, top: 100, bottom: 200 },
  ];

  it('selects exactly the segments the rectangle intersects, across spanned lanes', () => {
    let edl = withSeg(newEdit(), 's0', 0, 0); // lane 0, 0–50px
    edl = addTrack(edl);
    edl = withSeg(edl, 's1', 1, 0); // lane 1, 0–50px
    edl = withSeg(edl, 'far', 1, 480_000); // lane 1, far to the right (~500px)

    const hits = segmentsInLasso(edl, { x0: 5, y0: 10, x1: 40, y1: 190 }, 50, lanes);
    expect(hits).toEqual([
      { trackIndex: 0, segmentId: 's0' },
      { trackIndex: 1, segmentId: 's1' },
    ]);
  });

  it('selects nothing for a lasso over empty space', () => {
    const edl = withSeg(newEdit(), 's0', 0, 0);
    expect(segmentsInLasso(edl, { x0: 500, y0: 10, x1: 600, y1: 90 }, 50, lanes)).toEqual([]);
  });
});
