import { describe, expect, it } from 'vitest';
import {
  type Edl,
  type Segment,
  InvalidEdlError,
  SegmentOverlapError,
  createCrossfade,
  crossfadeOverlapFrames,
  newEdit,
  removeCrossfade,
  setCrossfadeCurve,
  setCrossfadeDuration,
  setFadeCurve,
  validateEdl,
} from '@features/editor/engine/edlModel';

/**
 * Sprint 22 US1 (T007) — the overlap-iff-crossfade invariant and the crossfade operations.
 * Two consecutive segments on a track may overlap IFF the later carries `crossfadeCurve`; the
 * crossfade's DURATION is the geometric overlap (one degree of freedom — no stored length).
 * Documents with no `crossfadeCurve` behave EXACTLY as v6 (identity regression, Principle III).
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

function edlWith(...segments: Segment[]): Edl {
  const base = newEdit(SR);
  return { ...base, tracks: [{ ...base.tracks[0], segments }] };
}

const track0 = (edl: Edl) => edl.tracks[0];
const byId = (edl: Edl, id: string) => track0(edl).segments.find((s) => s.id === id);

describe('overlap-iff-crossfade invariant (validateEdl)', () => {
  it('IDENTITY: overlap without a crossfadeCurve still throws SegmentOverlapError (v6 behavior)', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 40_000, 48_000));
    expect(() => validateEdl(edl)).toThrow(SegmentOverlapError);
  });

  it('overlap with crossfadeCurve on the LATER segment validates', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 40_000, 48_000, { crossfadeCurve: 'sinusoidal' }));
    expect(() => validateEdl(edl)).not.toThrow();
    expect(crossfadeOverlapFrames(track0(edl), 'b')).toBe(8_000);
  });

  it('an overlap exceeding the shorter segment throws', () => {
    // b is only 4 000 frames long but overlaps a by 8 000.
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 40_000, 4_000, { crossfadeCurve: 'linear' }));
    expect(() => validateEdl(edl)).toThrow(SegmentOverlapError);
  });

  it('chained crossfades whose overlap regions meet inside the middle segment throw', () => {
    // b head-overlaps a by 10 000; c overlaps b by 15 000 — 25 000 > len(b) = 20 000.
    const edl = edlWith(
      seg('a', 0, 100_000),
      seg('b', 90_000, 20_000, { crossfadeCurve: 'sinusoidal' }),
      seg('c', 95_000, 30_000, { crossfadeCurve: 'sinusoidal' }),
    );
    expect(() => validateEdl(edl)).toThrow(SegmentOverlapError);
  });

  it('a legal chain (regions apart) validates', () => {
    const edl = edlWith(
      seg('a', 0, 100_000),
      seg('b', 95_000, 20_000, { crossfadeCurve: 'sinusoidal' }), // head overlap 5 000
      seg('c', 110_000, 30_000, { crossfadeCurve: 'sinusoidal' }), // overlap on b's tail: 5 000
    );
    expect(() => validateEdl(edl)).not.toThrow();
  });

  it('a crossfaded join replaces the fades there: incoming fade-in / outgoing fade-out must be absent', () => {
    const withIn = edlWith(
      seg('a', 0, 48_000),
      seg('b', 40_000, 48_000, { crossfadeCurve: 'linear', fadeInFrames: 1_000 }),
    );
    expect(() => validateEdl(withIn)).toThrow(InvalidEdlError);
    const withOut = edlWith(
      seg('a', 0, 48_000, { fadeOutFrames: 1_000 }),
      seg('b', 40_000, 48_000, { crossfadeCurve: 'linear' }),
    );
    expect(() => validateEdl(withOut)).toThrow(InvalidEdlError);
  });
});

describe('createCrossfade', () => {
  it('pulls the incoming segment earlier over an abutting pair (clarification Q4)', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000));
    const next = createCrossfade(edl, 0, 'b', 4_800, 'sinusoidal');
    expect(byId(next, 'b')?.positionFrames).toBe(43_200);
    expect(byId(next, 'b')?.crossfadeCurve).toBe('sinusoidal');
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('clamps the duration to the shorter of the two segments', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 2_000));
    const next = createCrossfade(edl, 0, 'b', 5_000, 'linear');
    expect(byId(next, 'b')?.positionFrames).toBe(46_000); // duration clamped to len(b) = 2 000
    expect(crossfadeOverlapFrames(track0(next), 'b')).toBe(2_000);
  });

  it('sets the curve on an ALREADY overlapping pair without moving anything', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal' }));
    const next = setCrossfadeCurve(createCrossfade(edl, 0, 'b', 0, 'logarithmic'), 0, 'b', 'logarithmic');
    expect(byId(next, 'b')?.positionFrames).toBe(43_200);
    expect(byId(next, 'b')?.crossfadeCurve).toBe('logarithmic');
  });

  it('refuses when there is no predecessor', () => {
    const edl = edlWith(seg('a', 0, 48_000));
    expect(createCrossfade(edl, 0, 'a', 4_800, 'linear')).toBe(edl);
  });

  it('refuses when either side is locked', () => {
    const lockedPrev = edlWith(seg('a', 0, 48_000, { locked: true }), seg('b', 48_000, 48_000));
    expect(createCrossfade(lockedPrev, 0, 'b', 4_800, 'linear')).toBe(lockedPrev);
    const lockedIn = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000, { locked: true }));
    expect(createCrossfade(lockedIn, 0, 'b', 4_800, 'linear')).toBe(lockedIn);
  });

  it('clears the fades at the join (the crossfade IS the fade there)', () => {
    const edl = edlWith(
      seg('a', 0, 48_000, { fadeOutFrames: 5_000 }),
      seg('b', 48_000, 48_000, { fadeInFrames: 3_000 }),
    );
    const next = createCrossfade(edl, 0, 'b', 4_800, 'sinusoidal');
    expect(byId(next, 'a')?.fadeOutFrames).toBeUndefined();
    expect(byId(next, 'b')?.fadeInFrames).toBeUndefined();
    expect(() => validateEdl(next)).not.toThrow();
  });
});

describe('setCrossfadeDuration', () => {
  const base = () => createCrossfade(edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000)), 0, 'b', 4_800, 'sinusoidal');

  it('moves the incoming segment to the requested overlap', () => {
    const next = setCrossfadeDuration(base(), 0, 'b', 9_600);
    expect(byId(next, 'b')?.positionFrames).toBe(38_400);
    expect(crossfadeOverlapFrames(track0(next), 'b')).toBe(9_600);
  });

  it('clamps to the shorter segment', () => {
    const next = setCrossfadeDuration(base(), 0, 'b', 200_000);
    expect(crossfadeOverlapFrames(track0(next), 'b')).toBe(48_000);
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('zero removes the crossfade and re-abuts the pair', () => {
    const next = setCrossfadeDuration(base(), 0, 'b', 0);
    expect(byId(next, 'b')?.positionFrames).toBe(48_000);
    expect(byId(next, 'b')?.crossfadeCurve).toBeUndefined();
  });

  it('is a no-op when the pair has no crossfade', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000));
    expect(setCrossfadeDuration(edl, 0, 'b', 4_800)).toBe(edl);
  });
});

describe('setCrossfadeCurve / removeCrossfade', () => {
  it('swaps the curve of an existing crossfade', () => {
    const edl = createCrossfade(edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000)), 0, 'b', 4_800, 'sinusoidal');
    const next = setCrossfadeCurve(edl, 0, 'b', 'logarithmic');
    expect(byId(next, 'b')?.crossfadeCurve).toBe('logarithmic');
    expect(setCrossfadeCurve(next, 0, 'b', 'linear').tracks[0].segments.find((s) => s.id === 'b')?.crossfadeCurve).toBe('linear');
  });

  it('is a no-op on a segment without a crossfade', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000));
    expect(setCrossfadeCurve(edl, 0, 'b', 'logarithmic')).toBe(edl);
  });

  it('removeCrossfade clears the curve and pushes the incoming segment back to abut', () => {
    const edl = createCrossfade(edlWith(seg('a', 0, 48_000), seg('b', 48_000, 48_000)), 0, 'b', 4_800, 'sinusoidal');
    const next = removeCrossfade(edl, 0, 'b');
    expect(byId(next, 'b')?.positionFrames).toBe(48_000);
    expect(byId(next, 'b')?.crossfadeCurve).toBeUndefined();
  });

  it('removeCrossfade refuses when pushing back would collide with the following segment', () => {
    // a 0..48k; b crossfaded at 40k (len 20k, ends 60k); c sits at 62k — pushing b to 48k would
    // end it at 68k, overlapping c without a crossfade → refused, unchanged.
    const edl = edlWith(
      seg('a', 0, 48_000),
      seg('b', 40_000, 20_000, { crossfadeCurve: 'sinusoidal' }),
      seg('c', 62_000, 10_000),
    );
    expect(removeCrossfade(edl, 0, 'b')).toBe(edl);
  });
});

describe('setFadeCurve (plain Sprint-21 fades gain shapes — FR-003)', () => {
  it('sets the fade-out curve on a batch, skipping locked members; linear stores as absent', () => {
    const edl = edlWith(
      seg('a', 0, 48_000, { fadeOutFrames: 4_800 }),
      seg('b', 48_000, 48_000, { fadeOutFrames: 4_800, locked: true }),
    );
    const refs = [
      { trackIndex: 0, segmentId: 'a' },
      { trackIndex: 0, segmentId: 'b' },
    ];
    const next = setFadeCurve(edl, refs, 'out', 'logarithmic');
    expect(byId(next, 'a')?.fadeOutCurve).toBe('logarithmic');
    expect(byId(next, 'b')?.fadeOutCurve).toBeUndefined(); // locked — skipped

    const backToLinear = setFadeCurve(next, [{ trackIndex: 0, segmentId: 'a' }], 'out', 'linear');
    expect(byId(backToLinear, 'a')?.fadeOutCurve).toBeUndefined(); // linear is the default — stored absent
  });

  it('sets the fade-in curve independently', () => {
    const edl = edlWith(seg('a', 0, 48_000, { fadeInFrames: 4_800 }));
    const next = setFadeCurve(edl, [{ trackIndex: 0, segmentId: 'a' }], 'in', 'sinusoidal');
    expect(byId(next, 'a')?.fadeInCurve).toBe('sinusoidal');
    expect(byId(next, 'a')?.fadeOutCurve).toBeUndefined();
  });
});
