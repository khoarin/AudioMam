import { describe, it, expect } from 'vitest';
import {
  buildSchedule,
  editEndFrames,
  hasUnresolved,
  playAroundRange,
  unresolvedStopFrames,
} from '@features/editor/engine/playbackSchedule';
import type { Edl } from '@features/editor/engine/edlModel';

/** Build an EDL with explicit segment positions (sampleRate 1000 → 1000 frames = 1 s). */
const edl = (
  segs: { id: string; src: string; inF: number; outF: number; pos: number; inv?: boolean }[],
): Edl => ({
  version: 2,
  timeline: { sampleRate: 1000 },
  tracks: [
    {
      id: 'track-0',
      index: 0,
      segments: segs.map((s) => ({
        id: s.id,
        sourceFileId: s.src,
        sourceInFrames: s.inF,
        sourceOutFrames: s.outF,
        positionFrames: s.pos,
        ...(s.inv ? { polarityInverted: true } : {}),
      })),
    },
  ],
});

describe('buildSchedule', () => {
  it('returns no entries for an empty edit', () => {
    const s = buildSchedule(edl([]));
    expect(s.entries).toHaveLength(0);
    expect(s.endFrames).toBe(0);
  });

  it('places a single segment at time 0', () => {
    const s = buildSchedule(edl([{ id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 0 }]));
    expect(s.entries).toHaveLength(1);
    expect(s.entries[0]).toMatchObject({
      sourceFileId: 'f1',
      whenSeconds: 0,
      sourceInFrames: 0,
      sourceOutFrames: 1000,
      polarityInverted: false,
    });
    expect(s.endFrames).toBe(1000);
  });

  it('orders entries by timeline position and reflects gaps', () => {
    const s = buildSchedule(
      edl([
        { id: 'b', src: 'f2', inF: 0, outF: 1000, pos: 2000 },
        { id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 0 },
      ]),
    );
    expect(s.entries.map((e) => e.whenSeconds)).toEqual([0, 2]); // 2 s gap → silence in between
  });

  it('drops segments fully before a seek point', () => {
    const s = buildSchedule(
      edl([
        { id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 0 },
        { id: 'b', src: 'f2', inF: 0, outF: 1000, pos: 2000 },
      ]),
      1500,
    );
    expect(s.entries).toHaveLength(1);
    expect(s.entries[0].sourceFileId).toBe('f2');
    expect(s.entries[0].whenSeconds).toBeCloseTo(0.5); // (2000-1500)/1000
  });

  it('trims a segment straddling the seek point (advances source-in, starts at 0)', () => {
    const s = buildSchedule(edl([{ id: 'a', src: 'f1', inF: 100, outF: 1100, pos: 0 }]), 400);
    expect(s.entries[0]).toMatchObject({ whenSeconds: 0, sourceInFrames: 500, sourceOutFrames: 1100 });
  });

  it('scales timing by the playback rate (2× is twice as fast)', () => {
    const s = buildSchedule(edl([{ id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 2000 }]), 0, 2);
    expect(s.entries[0].whenSeconds).toBeCloseTo(1); // 2000/1000/2
  });

  it('carries the polarity flag through', () => {
    const s = buildSchedule(edl([{ id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 0, inv: true }]));
    expect(s.entries[0].polarityInverted).toBe(true);
  });
});

describe('editEndFrames', () => {
  it('is the furthest segment end', () => {
    expect(
      editEndFrames(
        edl([
          { id: 'a', src: 'f1', inF: 0, outF: 1000, pos: 0 },
          { id: 'b', src: 'f2', inF: 0, outF: 500, pos: 3000 },
        ]),
      ),
    ).toBe(3500);
  });
});

describe('unresolved sources', () => {
  const doc = edl([
    { id: 'a', src: 'ok', inF: 0, outF: 1000, pos: 0 },
    { id: 'b', src: 'missing', inF: 0, outF: 1000, pos: 2000 },
  ]);
  it('reports the timeline positions of unresolved segments', () => {
    expect(unresolvedStopFrames(doc, ['missing'])).toEqual([2000]);
  });
  it('has no unresolved when the list is empty', () => {
    expect(hasUnresolved(doc, [])).toBe(false);
    expect(hasUnresolved(doc, ['missing'])).toBe(true);
  });
});

describe('playAroundRange (sampleRate 1000, roll 2 s = 2000 frames)', () => {
  const sel = { inFrames: 5000, outFrames: 8000 };
  const editEnd = 20000;
  it('before → ~2 s up to the selection start', () => {
    expect(playAroundRange(sel, 'before', 1000, editEnd)).toEqual({ startFrames: 3000, endFrames: 5000 });
  });
  it('after → from the selection end to the end of the track', () => {
    expect(playAroundRange(sel, 'after', 1000, editEnd)).toEqual({ startFrames: 8000, endFrames: 20000 });
  });
  it('start → from the selection start to its end', () => {
    expect(playAroundRange(sel, 'start', 1000, editEnd)).toEqual({ startFrames: 5000, endFrames: 8000 });
  });
  it('end → up to the selection end', () => {
    expect(playAroundRange(sel, 'end', 1000, editEnd)).toEqual({ startFrames: 5000, endFrames: 8000 });
  });
  it('clamps to the edit bounds near the start/end', () => {
    const near = { inFrames: 500, outFrames: 1000 };
    expect(playAroundRange(near, 'before', 1000, editEnd).startFrames).toBe(0); // 500-2000 clamped
    const nearEnd = { inFrames: 19500, outFrames: 19800 };
    expect(playAroundRange(nearEnd, 'after', 1000, editEnd).endFrames).toBe(20000); // clamp to editEnd
  });
});
