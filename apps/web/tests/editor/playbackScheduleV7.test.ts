import { describe, expect, it } from 'vitest';
import { type Edl, type Segment, newEdit } from '@features/editor/engine/edlModel';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

/**
 * Sprint 22 US1 (T009) — schedule translation: a crossfaded pair compiles into COMPLEMENTARY curved
 * fades on the two entries (outgoing fade-out = D + curve, incoming fade-in = D + curve) with both
 * overlapping entries emitted (the scheduler plays overlap natively); plain fade curves pass
 * through; the mid-fade playhead-start slicing behaves exactly as the shipped linear rule.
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

describe('buildSchedule — crossfade translation (T009)', () => {
  it('compiles a crossfaded pair into complementary curved fades on both entries', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal' }));
    const { entries } = buildSchedule(edl, 0, 1);
    expect(entries).toHaveLength(2); // both segments play — overlap is native to the scheduler
    const a = entries.find((e) => e.sourceFileId === 'src-a')!;
    const b = entries.find((e) => e.sourceFileId === 'src-b')!;
    // Overlap = 48 000 − 43 200 = 4 800 frames = 0.1 s.
    expect(a.fadeOutSeconds).toBeCloseTo(0.1);
    expect(a.fadeOutCurve).toBe('sinusoidal');
    expect(b.fadeInSeconds).toBeCloseTo(0.1);
    expect(b.fadeInCurve).toBe('sinusoidal');
    expect(b.whenSeconds).toBeCloseTo(43_200 / SR);
  });

  it('a crossfade OVERRIDES nothing else: the outgoing keeps its own fade-in, the incoming its own fade-out', () => {
    const edl = edlWith(
      seg('a', 0, 48_000, { fadeInFrames: 2_400, fadeInCurve: 'logarithmic' }),
      seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal', fadeOutFrames: 4_800 }),
    );
    const { entries } = buildSchedule(edl, 0, 1);
    const a = entries.find((e) => e.sourceFileId === 'src-a')!;
    const b = entries.find((e) => e.sourceFileId === 'src-b')!;
    expect(a.fadeInSeconds).toBeCloseTo(0.05); // its own head fade, log curve
    expect(a.fadeInCurve).toBe('logarithmic');
    expect(a.fadeOutSeconds).toBeCloseTo(0.1); // the crossfade
    expect(b.fadeOutSeconds).toBeCloseTo(0.1); // its own tail fade (linear default)
    expect(b.fadeOutCurve).toBe('linear');
  });

  it('plain fade curves pass through; absent curves default to linear', () => {
    const edl = edlWith(seg('a', 0, 48_000, { fadeInFrames: 4_800, fadeOutFrames: 9_600, fadeOutCurve: 'logarithmic' }));
    const { entries } = buildSchedule(edl, 0, 1);
    expect(entries[0].fadeInCurve).toBe('linear');
    expect(entries[0].fadeOutCurve).toBe('logarithmic');
  });

  it('a mid-crossfade playhead start slices the remaining ramp exactly as the linear rule', () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal' }));
    // Start 2 400 frames into b (half its 4 800-frame crossfade region).
    const { entries } = buildSchedule(edl, 45_600, 1);
    const b = entries.find((e) => e.sourceFileId === 'src-b')!;
    expect(b.fadeInSeconds).toBeCloseTo(2_400 / SR); // only the remaining ramp plays
    expect(b.fadeInCurve).toBe('sinusoidal');
  });

  it('a stretched outgoing segment crossfades by TIMELINE length', () => {
    // a: source window 48 000, stretch 2 ⇒ timeline length 96 000; b overlaps its tail by 9 600.
    const edl = edlWith(
      seg('a', 0, 48_000, { stretch: 2 }),
      seg('b', 86_400, 48_000, { crossfadeCurve: 'linear' }),
    );
    const { entries } = buildSchedule(edl, 0, 1);
    const a = entries.find((e) => e.sourceFileId === 'src-a')!;
    expect(a.fadeOutSeconds).toBeCloseTo(9_600 / SR);
    expect(a.fadeOutCurve).toBe('linear');
  });
});
