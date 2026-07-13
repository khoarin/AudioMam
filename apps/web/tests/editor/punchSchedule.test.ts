import { describe, it, expect } from 'vitest';
import { punchProgram, recordedSpan } from '@features/editor/engine/punchSchedule';
import { buildSchedule, PLAY_AROUND_ROLL_SECONDS } from '@features/editor/engine/playbackSchedule';
import type { Edl, Segment } from '@features/editor/engine/edlModel';

/**
 * T002 — pure punch-program tests (spec 030 US1, FR-002).
 *
 * sampleRate 1000 ⇒ 1000 frames = 1 s, so the 2 s roll (`PLAY_AROUND_ROLL_SECONDS`) = 2000 frames.
 */

const SR = 1000;
const ROLL = PLAY_AROUND_ROLL_SECONDS * SR;

interface SegSpec {
  id: string;
  src: string;
  inF: number;
  outF: number;
  pos: number;
  locked?: boolean;
}

const edl = (tracks: SegSpec[][]): Edl => ({
  version: 6, // current envelope (v6, Sprint 21)
  timeline: { sampleRate: SR },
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
      }),
    ),
  })),
});

describe('punchProgram — roll windows', () => {
  it('pre-roll starts 2 s before the in-point and post-roll ends 2 s after the out-point', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const p = punchProgram(e, 0, { inFrames: 5000, outFrames: 6000 });
    expect(p.prerollStartFrames).toBe(5000 - ROLL);
    expect(p.inFrames).toBe(5000);
    expect(p.outFrames).toBe(6000);
    expect(p.postrollEndFrames).toBe(6000 + ROLL);
  });

  it('clamps the pre-roll at frame 0 when less than 2 s precedes the in-point', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const p = punchProgram(e, 0, { inFrames: 1000, outFrames: 3000 });
    expect(p.prerollStartFrames).toBe(0);
  });

  it('clamps the post-roll at the content end (plays what exists)', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const p = punchProgram(e, 0, { inFrames: 8000, outFrames: 9500 });
    expect(p.postrollEndFrames).toBe(10_000);
  });

  it('post-roll degrades to nothing (= out-point) when the region ends at/after all content', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 4000, pos: 0 }]]);
    const p = punchProgram(e, 0, { inFrames: 2000, outFrames: 6000 });
    expect(p.postrollEndFrames).toBe(6000); // nothing exists past the out-point
  });
});

describe('punchProgram — armed-track mute-by-omission', () => {
  it('excludes the armed-track span inside [in,out): straddling segment plays up to in and resumes after out', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const p = punchProgram(e, 0, { inFrames: 4000, outFrames: 6000 });
    const armed = p.edl.tracks[0].segments;
    expect(armed).toHaveLength(2);
    // Head: plays until the in-point.
    expect(armed[0]).toMatchObject({ sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 4000, positionFrames: 0 });
    // Tail: resumes at the out-point, source offset advanced past the region.
    expect(armed[1]).toMatchObject({ sourceFileId: 'f1', sourceInFrames: 6000, sourceOutFrames: 10_000, positionFrames: 6000 });
  });

  it('drops an armed-track segment fully inside the region and keeps ones outside', () => {
    const e = edl([
      [
        { id: 'before', src: 'f1', inF: 0, outF: 1000, pos: 0 },
        { id: 'inside', src: 'f2', inF: 0, outF: 1000, pos: 4500 },
        { id: 'after', src: 'f3', inF: 0, outF: 1000, pos: 8000 },
      ],
    ]);
    const p = punchProgram(e, 0, { inFrames: 4000, outFrames: 6000 });
    expect(p.edl.tracks[0].segments.map((s) => s.id)).toEqual(['before', 'after']);
  });

  it('leaves other tracks untouched (they are the timing reference)', () => {
    const e = edl([
      [{ id: 'armed', src: 'f1', inF: 0, outF: 10_000, pos: 0 }],
      [{ id: 'ref', src: 'f2', inF: 0, outF: 10_000, pos: 0 }],
    ]);
    const p = punchProgram(e, 0, { inFrames: 4000, outFrames: 6000 });
    expect(p.edl.tracks[1].segments).toEqual(e.tracks[1].segments);
  });

  it('schedule entries from the program EDL contain no armed-track audio inside the region', () => {
    const e = edl([
      [{ id: 'armed', src: 'f1', inF: 0, outF: 10_000, pos: 0 }],
      [{ id: 'ref', src: 'f2', inF: 0, outF: 10_000, pos: 0 }],
    ]);
    const p = punchProgram(e, 0, { inFrames: 4000, outFrames: 6000 });
    const { entries } = buildSchedule(p.edl, p.prerollStartFrames, 1);
    const armedEntries = entries.filter((en) => en.trackIndex === 0);
    // Pre-roll starts at 2000: the head is front-trimmed to sourceIn 2000 and ends at the in-point.
    expect(armedEntries).toHaveLength(2);
    expect(armedEntries[0]).toMatchObject({ whenSeconds: 0, sourceInFrames: 2000, sourceOutFrames: 4000 });
    // The tail starts exactly at the out-point (4 s after the pre-roll start = whenSeconds 4).
    expect(armedEntries[1]).toMatchObject({ whenSeconds: 4, sourceInFrames: 6000 });
    // The reference lane is untouched: one continuous entry from the pre-roll start.
    const refEntries = entries.filter((en) => en.trackIndex === 1);
    expect(refEntries).toHaveLength(1);
    expect(refEntries[0]).toMatchObject({ whenSeconds: 0, sourceInFrames: 2000, sourceOutFrames: 10_000 });
  });

  it('does not mutate the input EDL', () => {
    const e = edl([[{ id: 'a', src: 'f1', inF: 0, outF: 10_000, pos: 0 }]]);
    const snapshot = JSON.parse(JSON.stringify(e)) as Edl;
    punchProgram(e, 0, { inFrames: 4000, outFrames: 6000 });
    expect(e).toEqual(snapshot);
  });
});

describe('recordedSpan — auto punch-out vs early stop', () => {
  const region = { inFrames: 4000, outFrames: 6000 };

  it('full punch (no stop) spans in→out', () => {
    expect(recordedSpan(region, null)).toEqual({ inFrames: 4000, endFrames: 6000 });
  });

  it('an early stop ends the span at the stop position', () => {
    expect(recordedSpan(region, 5000)).toEqual({ inFrames: 4000, endFrames: 5000 });
  });

  it('clamps a stop past the out-point to the out-point (auto punch-out already released)', () => {
    expect(recordedSpan(region, 9000)).toEqual({ inFrames: 4000, endFrames: 6000 });
  });

  it('clamps a stop before the in-point to a zero-length span', () => {
    expect(recordedSpan(region, 1000)).toEqual({ inFrames: 4000, endFrames: 4000 });
  });
});
