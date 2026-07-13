import { describe, expect, it } from 'vitest';
import {
  type Edl,
  type Segment,
  LockedRegionError,
  clearRegion,
  moveWithCrossfade,
  moveWithOverwrite,
  newEdit,
  validateEdl,
} from '@features/editor/engine/edlModel';

/**
 * Sprint 22 US5 (T058) — the overwrite region ops: `clearRegion` (the punch primitive's extracted
 * core — edge trims, interior split, full cover removes, locked refusal) and the chooser's two
 * conversions: `moveWithOverwrite` (relocate a segment onto the intended position, clearing the
 * covered region — FR-004) and `moveWithCrossfade` (relocate + join the overlapped neighbour with
 * a crossfade; only a simple single-neighbour overlap qualifies).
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

const byId = (edl: Edl, id: string) => edl.tracks[0].segments.find((s) => s.id === id);

describe('clearRegion (T058)', () => {
  it('trims an edge overlap, splits an interior cover, and drops a fully covered segment', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('mid', 48_000, 10_000), seg('c', 58_000, 48_000));
    // Region [40_000, 70_000): trims a's tail, drops mid entirely, trims c's head.
    const next = clearRegion(edl, 0, 40_000, 70_000, () => 'fresh');
    expect(byId(next, 'mid')).toBeUndefined();
    const a = byId(next, 'a')!;
    expect(a.positionFrames + (a.sourceOutFrames - a.sourceInFrames)).toBe(40_000);
    const c = byId(next, 'c')!;
    expect(c.positionFrames).toBe(70_000);
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('splits a segment when the region is fully interior', () => {
    const edl = edlWith(seg('long', 0, 96_000));
    const next = clearRegion(edl, 0, 24_000, 48_000, () => 'tail-id');
    const segments = [...next.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segments).toHaveLength(2);
    expect(segments[0].positionFrames).toBe(0);
    expect(segments[1].positionFrames).toBe(48_000);
    expect(segments[1].id).toBe('tail-id'); // both-sided split mints a fresh tail id
  });

  it('refuses when a LOCKED segment overlaps the region', () => {
    const edl = edlWith(seg('a', 0, 48_000, { locked: true }));
    expect(() => clearRegion(edl, 0, 10_000, 20_000, () => 'x')).toThrow(LockedRegionError);
  });
});

describe('moveWithOverwrite (T059 conversion)', () => {
  it('relocates the segment onto the intended position, clearing the covered tail', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 24_000));
    // Intent: b onto a's tail at 36_000 — a's tail [36_000, 48_000) is cleared, b sits there.
    const next = moveWithOverwrite(edl, 0, 'b', 36_000, () => 'fresh');
    const a = byId(next, 'a')!;
    expect(a.positionFrames + (a.sourceOutFrames - a.sourceInFrames)).toBe(36_000);
    expect(byId(next, 'b')?.positionFrames).toBe(36_000);
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('an interior landing splits the underlying segment around the mover', () => {
    const edl = edlWith(seg('long', 0, 96_000), seg('b', 96_000, 12_000));
    const next = moveWithOverwrite(edl, 0, 'b', 24_000, () => 'tail-id');
    const ids = next.tracks[0].segments.map((s) => s.id).sort((x, y) => x.localeCompare(y));
    expect(ids).toEqual(['b', 'long', 'tail-id']);
    expect(byId(next, 'b')?.positionFrames).toBe(24_000);
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('refuses (unchanged) when the covered region holds a LOCKED segment', () => {
    const edl = edlWith(seg('a', 0, 48_000, { locked: true }), seg('b', 48_000, 24_000));
    expect(moveWithOverwrite(edl, 0, 'b', 36_000, () => 'x')).toBe(edl);
  });
});

describe('moveWithCrossfade (T059 conversion)', () => {
  it('relocates onto the predecessor’s tail and joins with a crossfade (curve on the mover)', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 48_000, 24_000));
    const next = moveWithCrossfade(edl, 0, 'b', 43_200, 'sinusoidal');
    expect(byId(next, 'b')?.positionFrames).toBe(43_200);
    expect(byId(next, 'b')?.crossfadeCurve).toBe('sinusoidal');
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('landing on a FOLLOWER’s head puts the curve on the follower (the later segment)', () => {
    const edl = edlWith(seg('b', 0, 24_000), seg('c', 48_000, 48_000));
    // Intent: b's tail onto c's head — move b to 28_800 so it overlaps c by 4_800.
    const next = moveWithCrossfade(edl, 0, 'b', 28_800, 'linear');
    expect(byId(next, 'b')?.positionFrames).toBe(28_800);
    expect(byId(next, 'c')?.crossfadeCurve).toBe('linear'); // the LATER segment carries the curve
    expect(() => validateEdl(next)).not.toThrow();
  });

  it('refuses an interior / multi-segment overlap (not a simple pair)', () => {
    const edl = edlWith(seg('long', 0, 96_000), seg('b', 96_000, 12_000));
    expect(moveWithCrossfade(edl, 0, 'b', 24_000, 'sinusoidal')).toBe(edl); // interior
    const multi = edlWith(seg('a', 0, 24_000), seg('c', 24_000, 24_000), seg('b', 48_000, 60_000));
    expect(moveWithCrossfade(multi, 0, 'b', 12_000, 'sinusoidal')).toBe(multi); // spans two
  });

  it('refuses when either side is locked', () => {
    const edl = edlWith(seg('a', 0, 48_000, { locked: true }), seg('b', 48_000, 24_000));
    expect(moveWithCrossfade(edl, 0, 'b', 43_200, 'sinusoidal')).toBe(edl);
  });
});
