import { describe, expect, it } from 'vitest';
import {
  EDL_VERSION,
  SEGMENT_GAIN_MAX_DB,
  SEGMENT_GAIN_MIN_DB,
  STRETCH_MAX,
  STRETCH_MIN,
  type Edl,
  type Segment,
  adjustSegmentGain,
  applyGainToRange,
  applyTrimSilence,
  clampSegmentDb,
  moveSegmentSnapped,
  newEdit,
  normalizeGain,
  parse,
  segmentDbToGain,
  segmentLength,
  serialize,
  setSegmentFade,
  setSegmentGain,
  setSegmentPan,
  setSegmentStretch,
  setTrackFade,
  sourceFrameAtOffset,
  sourceWindowLength,
  splitSegment,
  validateEdl,
} from '@features/editor/engine/edlModel';

/**
 * Sprint 21 (feature 031) T004/T010/T018/T026/T033/T039 — EDL envelope v6: per-segment level & time
 * processing (gainDb / pan / fadeInFrames / fadeOutFrames / stretch), the segment-scoped gain
 * conversion, and the timeline-vs-source length decoupling. Written first (Principle VIII). All time
 * values are integer sample frames.
 */

const SR = 48_000;
let seq = 0;
const nextId = (): string => `gen-${(seq += 1)}`;

/** An edit with one whole-source segment [0, 48000) on track 0. */
function editWithSegment(partial: Partial<Segment> = {}): Edl {
  const base = newEdit(SR);
  const segment: Segment = {
    id: 'seg-1',
    sourceFileId: 'file-1',
    sourceInFrames: 0,
    sourceOutFrames: 48_000,
    positionFrames: 0,
    ...partial,
  };
  return { ...base, tracks: [{ ...base.tracks[0], segments: [segment] }] };
}

/** Two adjacent segments: [0,48000) and [48000,96000) — for stretch-overlap refusal. */
function editWithNeighbour(): Edl {
  const base = editWithSegment();
  const second: Segment = {
    id: 'seg-2',
    sourceFileId: 'file-2',
    sourceInFrames: 0,
    sourceOutFrames: 48_000,
    positionFrames: 48_000,
  };
  return { ...base, tracks: [{ ...base.tracks[0], segments: [...base.tracks[0].segments, second] }] };
}

const seg = (edl: Edl, id = 'seg-1'): Segment => {
  const found = edl.tracks[0].segments.find((s) => s.id === id);
  if (!found) throw new Error(`no segment ${id}`);
  return found;
};

// ---------------------------------------------------------------------------
// T004 — envelope v6 core: version, upgrades, round-trip, validation, gain conversion, decoupling
// ---------------------------------------------------------------------------

describe('envelope v6 core', () => {
  it('EDL_VERSION is 6 and a fresh edit carries it', () => {
    expect(EDL_VERSION).toBe(7);
    expect(newEdit(SR).version).toBe(7);
  });

  it('parse upgrades v1..v5 to v6 with processing fields absent (defaults) and older defaults applied', () => {
    const v1 = JSON.stringify({
      version: 1,
      timeline: { sampleRate: SR },
      tracks: [
        { id: 't', index: 0, segments: [{ id: 's', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 100, positionFrames: 0 }] },
      ],
    });
    const fromV1 = parse(v1);
    expect(fromV1.version).toBe(7);
    expect(fromV1.tracks[0].outputLevelDb).toBe(0); // v3 default still applied
    const s1 = fromV1.tracks[0].segments[0];
    expect(s1.gainDb).toBeUndefined();
    expect(s1.pan).toBeUndefined();
    expect(s1.fadeInFrames).toBeUndefined();
    expect(s1.fadeOutFrames).toBeUndefined();
    expect(s1.stretch).toBeUndefined();

    const v5 = JSON.stringify({
      version: 5,
      timeline: { sampleRate: SR },
      tracks: [
        { id: 't', index: 0, segments: [{ id: 's', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 100, positionFrames: 0, markers: [{ frameInSource: 10 }] }] },
      ],
    });
    const fromV5 = parse(v5);
    expect(fromV5.version).toBe(7);
    expect(fromV5.tracks[0].segments[0].markers).toEqual([{ frameInSource: 10 }]); // v5 data kept
    expect(fromV5.tracks[0].segments[0].stretch).toBeUndefined();
  });

  it('serialize/parse of a v6 document round-trips identically', () => {
    const edl = editWithSegment({ gainDb: 6, pan: -0.5, fadeInFrames: 100, fadeOutFrames: 200, stretch: 1.5 });
    expect(parse(serialize(edl))).toEqual(edl);
  });

  it('rejects an unknown version', () => {
    expect(() => parse(JSON.stringify({ version: 8, timeline: { sampleRate: SR }, tracks: [] }))).toThrow();
  });

  it('validateEdl rejects out-of-range processing fields', () => {
    expect(() => validateEdl(editWithSegment({ gainDb: 25 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ gainDb: -61 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ pan: 1.5 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ pan: -1.5 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ fadeInFrames: -1 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ fadeInFrames: 30_000, fadeOutFrames: 30_000 }))).toThrow(); // in+out > length
    expect(() => validateEdl(editWithSegment({ stretch: 0.4 }))).toThrow();
    expect(() => validateEdl(editWithSegment({ stretch: 2.1 }))).toThrow();
    // in-range values pass
    validateEdl(editWithSegment({ gainDb: 24, pan: -1, fadeInFrames: 24_000, fadeOutFrames: 24_000, stretch: 2 }));
  });

  it('segmentDbToGain is the SEGMENT-scoped conversion — +24 dB is not capped at the +6 track bound', () => {
    expect(segmentDbToGain(0)).toBe(1);
    expect(segmentDbToGain(24)).toBeCloseTo(10 ** (24 / 20), 3); // ≈ 15.85
    expect(segmentDbToGain(999)).toBeCloseTo(10 ** (24 / 20), 3); // clamps to +24, not +6
    expect(segmentDbToGain(SEGMENT_GAIN_MIN_DB)).toBe(0); // floor is silent
    expect(clampSegmentDb(999)).toBe(SEGMENT_GAIN_MAX_DB);
    expect(clampSegmentDb(-999)).toBe(SEGMENT_GAIN_MIN_DB);
    expect(clampSegmentDb(Number.NaN)).toBe(0);
  });

  it('decouples timeline length from source-window length via stretch', () => {
    const plain = seg(editWithSegment());
    expect(sourceWindowLength(plain)).toBe(48_000);
    expect(segmentLength(plain)).toBe(48_000); // identity with stretch absent

    const stretched = seg(editWithSegment({ stretch: 1.5 }));
    expect(sourceWindowLength(stretched)).toBe(48_000); // source window unchanged
    expect(segmentLength(stretched)).toBe(72_000); // timeline length = window × ratio

    const compressed = seg(editWithSegment({ stretch: 0.5 }));
    expect(segmentLength(compressed)).toBe(24_000);
  });

  it('segmentLength identity: stretch absent or 1.0 equals sourceOut − sourceIn (regression guard)', () => {
    const a = seg(editWithSegment());
    const b = seg(editWithSegment({ stretch: 1 }));
    expect(segmentLength(a)).toBe(a.sourceOutFrames - a.sourceInFrames);
    expect(segmentLength(b)).toBe(b.sourceOutFrames - b.sourceInFrames);
  });

  it('sourceFrameAtOffset maps a timeline offset into the source through the ratio', () => {
    const plain = seg(editWithSegment());
    expect(sourceFrameAtOffset(plain, 1_000)).toBe(1_000);
    const stretched = seg(editWithSegment({ stretch: 2 }));
    expect(sourceFrameAtOffset(stretched, 1_000)).toBe(500);
  });
});

// ---------------------------------------------------------------------------
// T010 — US1 gain: setSegmentGain / adjustSegmentGain / applyGainToRange
// ---------------------------------------------------------------------------

describe('setSegmentGain / adjustSegmentGain (US1)', () => {
  it('batch-sets gainDb clamped to −60…+24 and skips locked members', () => {
    const base = editWithNeighbour();
    const locked = { ...base, tracks: [{ ...base.tracks[0], segments: base.tracks[0].segments.map((s) => (s.id === 'seg-2' ? { ...s, locked: true } : s)) }] };
    const refs = [
      { trackIndex: 0, segmentId: 'seg-1' },
      { trackIndex: 0, segmentId: 'seg-2' },
    ];
    const next = setSegmentGain(locked, refs, 999);
    expect(seg(next, 'seg-1').gainDb).toBe(SEGMENT_GAIN_MAX_DB); // clamped
    expect(seg(next, 'seg-2').gainDb).toBeUndefined(); // locked skipped
  });

  it('adjustSegmentGain nudges each segment relative to its current level', () => {
    const edl = editWithSegment({ gainDb: 5 });
    const next = adjustSegmentGain(edl, [{ trackIndex: 0, segmentId: 'seg-1' }], 6);
    expect(seg(next).gainDb).toBe(11);
    const clamped = adjustSegmentGain(next, [{ trackIndex: 0, segmentId: 'seg-1' }], 100);
    expect(seg(clamped).gainDb).toBe(SEGMENT_GAIN_MAX_DB);
  });

  it('gain survives serialize/parse', () => {
    const edl = setSegmentGain(editWithSegment(), [{ trackIndex: 0, segmentId: 'seg-1' }], 6);
    expect(parse(serialize(edl)).tracks[0].segments[0].gainDb).toBe(6);
  });

  it('applyGainToRange splits at the range bounds and gains only the middle span', () => {
    const edl = editWithSegment({ gainDb: 0, name: 'take' });
    const next = applyGainToRange(edl, 0, 'seg-1', 10_000, 20_000, 6, nextId);
    const segs = [...next.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs).toHaveLength(3);
    // Head: [0,10000) keeps source offsets and prior gain.
    expect(segs[0].positionFrames).toBe(0);
    expect(segs[0].sourceInFrames).toBe(0);
    expect(segs[0].sourceOutFrames).toBe(10_000);
    expect(segs[0].gainDb ?? 0).toBe(0);
    // Middle: [10000,20000) carries the new gain.
    expect(segs[1].positionFrames).toBe(10_000);
    expect(segs[1].sourceInFrames).toBe(10_000);
    expect(segs[1].sourceOutFrames).toBe(20_000);
    expect(segs[1].gainDb).toBe(6);
    // Tail: [20000,48000) untouched.
    expect(segs[2].positionFrames).toBe(20_000);
    expect(segs[2].sourceInFrames).toBe(20_000);
    expect(segs[2].sourceOutFrames).toBe(48_000);
    expect(segs[2].gainDb ?? 0).toBe(0);
  });

  it('applyGainToRange over the whole segment sets gain without splitting', () => {
    const next = applyGainToRange(editWithSegment(), 0, 'seg-1', 0, 48_000, 6, nextId);
    expect(next.tracks[0].segments).toHaveLength(1);
    expect(seg(next).gainDb).toBe(6);
  });

  it('applyGainToRange is a no-op on a locked segment', () => {
    const edl = editWithSegment({ locked: true });
    expect(applyGainToRange(edl, 0, 'seg-1', 10_000, 20_000, 6, nextId)).toBe(edl);
  });
});

// ---------------------------------------------------------------------------
// T018 — US2 fades: setSegmentFade / setTrackFade
// ---------------------------------------------------------------------------

describe('setSegmentFade / setTrackFade (US2)', () => {
  it('sets fade-in/out lengths, clamped to the segment and mutually clamped', () => {
    const edl = editWithSegment();
    const next = setSegmentFade(edl, 0, 'seg-1', 4_800, 9_600);
    expect(seg(next).fadeInFrames).toBe(4_800);
    expect(seg(next).fadeOutFrames).toBe(9_600);

    // Fade longer than the segment clamps to its (timeline) length.
    const over = setSegmentFade(edl, 0, 'seg-1', 100_000, undefined);
    expect(seg(over).fadeInFrames).toBe(48_000);

    // fadeIn + fadeOut clamp so the ramps meet at most at one point.
    const both = setSegmentFade(edl, 0, 'seg-1', 30_000, 30_000);
    expect((seg(both).fadeInFrames ?? 0) + (seg(both).fadeOutFrames ?? 0)).toBeLessThanOrEqual(48_000);
    expect(seg(both).fadeInFrames).toBe(30_000); // fade-in takes priority; fade-out gets the rest
    expect(seg(both).fadeOutFrames).toBe(18_000);
  });

  it('fades clamp against the TIMELINE length of a stretched segment', () => {
    const edl = editWithSegment({ stretch: 0.5 }); // timeline length 24000
    const next = setSegmentFade(edl, 0, 'seg-1', 30_000, undefined);
    expect(seg(next).fadeInFrames).toBe(24_000);
  });

  it('is a no-op on a locked segment', () => {
    const edl = editWithSegment({ locked: true });
    expect(setSegmentFade(edl, 0, 'seg-1', 4_800, undefined)).toBe(edl);
  });

  it('setTrackFade writes fade-in on the earliest segment and fade-out on the latest', () => {
    const edl = editWithNeighbour();
    const next = setTrackFade(edl, 0, 4_800, 9_600);
    expect(seg(next, 'seg-1').fadeInFrames).toBe(4_800);
    expect(seg(next, 'seg-1').fadeOutFrames).toBeUndefined();
    expect(seg(next, 'seg-2').fadeOutFrames).toBe(9_600);
    expect(seg(next, 'seg-2').fadeInFrames).toBeUndefined();
  });

  it('fades survive serialize/parse', () => {
    const edl = setSegmentFade(editWithSegment(), 0, 'seg-1', 100, 200);
    const back = parse(serialize(edl)).tracks[0].segments[0];
    expect(back.fadeInFrames).toBe(100);
    expect(back.fadeOutFrames).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// T026 — US3 normalize: normalizeGain formula
// ---------------------------------------------------------------------------

describe('normalizeGain (US3)', () => {
  it('computes the gain that lifts the peak to the ceiling', () => {
    expect(normalizeGain(-12)).toBe(12);
    expect(normalizeGain(-6, 0)).toBe(6);
  });

  it('a silent peak (−Infinity) yields 0 — no divide-by-zero, no-op', () => {
    expect(normalizeGain(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('an already-at/above-ceiling peak yields ≤ 0 (never pushed past the ceiling)', () => {
    expect(normalizeGain(0)).toBe(0);
    expect(normalizeGain(3)).toBe(-3);
  });

  it('clamps to the +24 dB segment-gain maximum for very quiet material', () => {
    expect(normalizeGain(-90)).toBe(SEGMENT_GAIN_MAX_DB);
  });
});

// ---------------------------------------------------------------------------
// T033 — US4 pan
// ---------------------------------------------------------------------------

describe('setSegmentPan (US4)', () => {
  it('batch-sets pan clamped to −1…+1 and skips locked members', () => {
    const base = editWithNeighbour();
    const locked = { ...base, tracks: [{ ...base.tracks[0], segments: base.tracks[0].segments.map((s) => (s.id === 'seg-2' ? { ...s, locked: true } : s)) }] };
    const refs = [
      { trackIndex: 0, segmentId: 'seg-1' },
      { trackIndex: 0, segmentId: 'seg-2' },
    ];
    const next = setSegmentPan(locked, refs, -5);
    expect(seg(next, 'seg-1').pan).toBe(-1); // clamped hard-L
    expect(seg(next, 'seg-2').pan).toBeUndefined(); // locked skipped
  });

  it('pan survives serialize/parse and absent reads as center', () => {
    const edl = setSegmentPan(editWithSegment(), [{ trackIndex: 0, segmentId: 'seg-1' }], 0.5);
    expect(parse(serialize(edl)).tracks[0].segments[0].pan).toBe(0.5);
    expect(seg(editWithSegment()).pan).toBeUndefined(); // default center
  });
});

// ---------------------------------------------------------------------------
// T039 — US5 time-stretch: setSegmentStretch + stretch-aware split/trim/overlap
// ---------------------------------------------------------------------------

describe('setSegmentStretch (US5)', () => {
  it('sets the ratio clamped to 0.5…2 and changes the timeline length', () => {
    const next = setSegmentStretch(editWithSegment(), 0, 'seg-1', 1.5);
    expect(seg(next).stretch).toBe(1.5);
    expect(segmentLength(seg(next))).toBe(72_000);

    const clamped = setSegmentStretch(editWithSegment(), 0, 'seg-1', 10);
    expect(seg(clamped).stretch).toBe(STRETCH_MAX);
    const clampedLow = setSegmentStretch(editWithSegment(), 0, 'seg-1', 0.1);
    expect(seg(clampedLow).stretch).toBe(STRETCH_MIN);
  });

  it('refuses (returns the edl unchanged) when the stretch would overlap the next segment', () => {
    const edl = editWithNeighbour(); // seg-1 [0,48000), seg-2 at 48000
    expect(setSegmentStretch(edl, 0, 'seg-1', 1.5)).toBe(edl); // would reach 72000 → overlap
    // Shrinking is always fine.
    const shrunk = setSegmentStretch(edl, 0, 'seg-1', 0.5);
    expect(seg(shrunk).stretch).toBe(0.5);
  });

  it('is a no-op on a locked segment', () => {
    const edl = editWithSegment({ locked: true });
    expect(setSegmentStretch(edl, 0, 'seg-1', 1.5)).toBe(edl);
  });

  it('stretch survives serialize/parse', () => {
    const edl = setSegmentStretch(editWithSegment(), 0, 'seg-1', 1.25);
    expect(parse(serialize(edl)).tracks[0].segments[0].stretch).toBe(1.25);
  });

  it('split of a stretched segment maps the cut through the ratio; both halves keep the stretch', () => {
    const edl = editWithSegment({ stretch: 2 }); // timeline [0, 96000) over source [0, 48000)
    const next = splitSegment(edl, 0, 'seg-1', 48_000, nextId); // cut mid-timeline
    const parts = [...next.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(parts).toHaveLength(2);
    expect(parts[0].sourceOutFrames).toBe(24_000); // 48000 timeline / 2 ratio
    expect(parts[1].sourceInFrames).toBe(24_000);
    expect(parts[0].stretch).toBe(2);
    expect(parts[1].stretch).toBe(2);
    // The two halves tile the original timeline span exactly.
    expect(parts[0].positionFrames + segmentLength(parts[0])).toBe(parts[1].positionFrames);
    expect(parts[1].positionFrames + segmentLength(parts[1])).toBe(96_000);
  });

  it('split partitions fades: head keeps the fade-in, tail keeps the fade-out', () => {
    const edl = editWithSegment({ fadeInFrames: 4_800, fadeOutFrames: 4_800 });
    const next = splitSegment(edl, 0, 'seg-1', 24_000, nextId);
    const parts = [...next.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(parts[0].fadeInFrames).toBe(4_800);
    expect(parts[0].fadeOutFrames).toBeUndefined();
    expect(parts[1].fadeInFrames).toBeUndefined();
    expect(parts[1].fadeOutFrames).toBe(4_800);
  });

  it('trim clamps against the SOURCE window and re-clamps fades to the new timeline length', () => {
    const edl = editWithSegment({ stretch: 2, fadeInFrames: 90_000 });
    // Trim to the audible source window [1000, 2000) → timeline length 2000.
    const next = applyTrimSilence(edl, 0, 'seg-1', 1_000, 2_000);
    expect(seg(next).sourceInFrames).toBe(1_000);
    expect(seg(next).sourceOutFrames).toBe(2_000);
    expect(segmentLength(seg(next))).toBe(2_000);
    expect(seg(next).fadeInFrames).toBe(2_000); // re-clamped to the new timeline length
  });

  it('overlap/move honours the TIMELINE length of a stretched segment', () => {
    // seg-1 stretched ×2 occupies [0, 96000); moving seg-2 to 50000 must snap clear of it.
    const base = editWithNeighbour();
    const stretched = {
      ...base,
      tracks: [{ ...base.tracks[0], segments: base.tracks[0].segments.map((s) => (s.id === 'seg-1' ? { ...s, stretch: 2 } : { ...s, positionFrames: 200_000 })) }],
    };
    const moved = moveSegmentSnapped(stretched, 0, 'seg-2', 50_000);
    expect(seg(moved, 'seg-2').positionFrames).toBe(96_000); // butts against the stretched end
  });
});
