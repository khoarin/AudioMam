import { describe, expect, it } from 'vitest';
import { type Edl, type Segment, newEdit } from '@features/editor/engine/edlModel';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

/**
 * Sprint 21 (feature 031) T007 — the pure schedule carries the v6 processing fields (gainDb, pan,
 * fade offsets, stretch), derives placement/duration from the TIMELINE length, and clamps fade
 * offsets when the playhead starts inside a fade. Written first (Principle VIII).
 */

const SR = 48_000;

function edlWith(partial: Partial<Segment>): Edl {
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

describe('buildSchedule — v6 processing fields', () => {
  it('defaults to unity / center / no fade / no stretch when the fields are absent', () => {
    const { entries } = buildSchedule(edlWith({}), 0, 1);
    expect(entries).toHaveLength(1);
    expect(entries[0].gainDb).toBe(0);
    expect(entries[0].pan).toBe(0);
    expect(entries[0].fadeInSeconds).toBe(0);
    expect(entries[0].fadeOutSeconds).toBe(0);
    expect(entries[0].stretch).toBe(1);
  });

  it('carries gainDb, pan, fades (in seconds), and stretch from the segment', () => {
    const { entries } = buildSchedule(
      edlWith({ gainDb: 6, pan: -1, fadeInFrames: 4_800, fadeOutFrames: 9_600, stretch: 1.5 }),
      0,
      1,
    );
    expect(entries[0].gainDb).toBe(6);
    expect(entries[0].pan).toBe(-1);
    expect(entries[0].fadeInSeconds).toBeCloseTo(0.1);
    expect(entries[0].fadeOutSeconds).toBeCloseTo(0.2);
    expect(entries[0].stretch).toBe(1.5);
  });

  it('uses the TIMELINE length for placement — the edit end includes the stretch', () => {
    const { endFrames } = buildSchedule(edlWith({ stretch: 2 }), 0, 1);
    expect(endFrames).toBe(96_000); // 48000 source frames × 2
  });

  it('maps a mid-segment start into the source through the stretch ratio', () => {
    // Stretched ×2: timeline [0, 96000); starting at timeline 48000 is source frame 24000.
    const { entries } = buildSchedule(edlWith({ stretch: 2 }), 48_000, 1);
    expect(entries).toHaveLength(1);
    expect(entries[0].sourceInFrames).toBe(24_000);
    expect(entries[0].whenSeconds).toBe(0);
  });

  it('clamps the fade-in when the playhead starts inside it (no negative/oversized ramp)', () => {
    // Fade-in spans [0, 9600); starting at 4800 leaves 4800 frames (0.1 s) of ramp.
    const { entries } = buildSchedule(edlWith({ fadeInFrames: 9_600 }), 4_800, 1);
    expect(entries[0].fadeInSeconds).toBeCloseTo(0.1);
    // Starting past the fade-in leaves none.
    const past = buildSchedule(edlWith({ fadeInFrames: 9_600 }), 20_000, 1);
    expect(past.entries[0].fadeInSeconds).toBe(0);
  });

  it('clamps the fade-out to the remaining playable span', () => {
    // Fade-out 9600 on a 48000 segment; starting at 43200 leaves 4800 frames — the ramp shortens.
    const { entries } = buildSchedule(edlWith({ fadeOutFrames: 9_600 }), 43_200, 1);
    expect(entries[0].fadeOutSeconds).toBeCloseTo(0.1);
  });

  it('rate-scales fade seconds like every other schedule time (2× plays fades twice as fast)', () => {
    const { entries } = buildSchedule(edlWith({ fadeInFrames: 9_600 }), 0, 2);
    expect(entries[0].fadeInSeconds).toBeCloseTo(0.1); // 9600/48000/2
  });
});
