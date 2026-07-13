import { describe, it, expect } from 'vitest';
import {
  EDL_VERSION,
  InvalidEdlError,
  LEVEL_MAX_DB,
  LEVEL_MIN_DB,
  addSegmentAtStart,
  addTrack,
  clampDb,
  dbToGain,
  moveSegmentSnapped,
  moveSegmentToTrack,
  moveSelection,
  nearestFreePosition,
  newEdit,
  parse,
  removeTrack,
  segmentLength,
  serialize,
  setTrackInputLevel,
  setTrackOutputLevel,
  validateEdl,
} from '@features/editor/engine/edlModel';
import { edlDocumentSchema } from '@features/editor/editorSchemas';

const seg = (id: string) => ({ id, sourceFileId: `file-${id}`, sourceInFrames: 0, sourceOutFrames: 1000 });

// ── Foundational: envelope v3 core (version, upgrade chain, dB helpers) ──────────────────────────
describe('EDL envelope v3 — core', () => {
  it('newEdit produces the current version with a default-level track', () => {
    expect(EDL_VERSION).toBe(6); // v6 (Sprint 21)
    const edl = newEdit();
    expect(edl.version).toBe(6); // upgraded to the current envelope (v6, Sprint 21)
    expect(edl.tracks[0].outputLevelDb).toBe(0);
    expect(edl.tracks[0].inputLevelDb).toBe(0);
  });

  it('clampDb clamps to [-60, 6] and rejects non-finite', () => {
    expect(clampDb(0)).toBe(0);
    expect(clampDb(-100)).toBe(LEVEL_MIN_DB);
    expect(clampDb(100)).toBe(LEVEL_MAX_DB);
    expect(clampDb(Number.NaN)).toBe(0);
  });

  it('dbToGain: 0 dB → unity, -6 dB → ~0.501, minimum → silent', () => {
    expect(dbToGain(0)).toBeCloseTo(1, 6);
    expect(dbToGain(-6)).toBeCloseTo(0.5012, 3);
    expect(dbToGain(6)).toBeCloseTo(1.995, 3);
    expect(dbToGain(LEVEL_MIN_DB)).toBe(0);
  });

  it('round-trips a v3 document identically (no field injection)', () => {
    const edl = addSegmentAtStart(newEdit(), seg('a'));
    expect(parse(serialize(edl))).toEqual(edl);
  });

  it('upgrades a v2 document to v3, defaulting track levels to 0', () => {
    const v2 = JSON.stringify({
      version: 2,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 'track-0',
          index: 0,
          segments: [
            { id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0, polarityInverted: false },
          ],
        },
      ],
    });
    const upgraded = parse(v2);
    expect(upgraded.version).toBe(6); // upgraded to the current envelope (v6, Sprint 21)
    expect(upgraded.tracks[0].outputLevelDb).toBe(0);
    expect(upgraded.tracks[0].inputLevelDb).toBe(0);
  });

  it('upgrades a Sprint-15 v1 document to v3 (polarity + levels defaulted)', () => {
    const v1 = JSON.stringify({
      version: 1,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 'track-0',
          index: 0,
          segments: [{ id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0 }],
        },
      ],
    });
    const upgraded = parse(v1);
    expect(upgraded.version).toBe(6); // upgraded to the current envelope (v6, Sprint 21)
    expect(upgraded.tracks[0].segments[0].polarityInverted).toBe(false);
    expect(upgraded.tracks[0].outputLevelDb).toBe(0);
  });

  it('rejects an unknown version', () => {
    expect(() => parse(JSON.stringify({ ...newEdit(), version: 99 }))).toThrow(InvalidEdlError);
  });

  it('rejects a track level outside the valid range on parse', () => {
    const bad = JSON.stringify({
      version: 3,
      timeline: { sampleRate: 48000 },
      tracks: [{ id: 'track-0', index: 0, segments: [], outputLevelDb: 99 }],
    });
    expect(() => parse(bad)).toThrow(InvalidEdlError);
  });

  it('Zod schema accepts v1, v2 and v3 documents and validates the level range', () => {
    const base = { timeline: { sampleRate: 48000 }, tracks: [] };
    expect(edlDocumentSchema.safeParse({ ...base, version: 1 }).success).toBe(true);
    expect(edlDocumentSchema.safeParse({ ...base, version: 2 }).success).toBe(true);
    expect(edlDocumentSchema.safeParse({ ...base, version: 3 }).success).toBe(true);
    const withLevel = {
      version: 3,
      timeline: { sampleRate: 48000 },
      tracks: [{ id: 't', index: 0, segments: [], outputLevelDb: 3, inputLevelDb: -12 }],
    };
    expect(edlDocumentSchema.safeParse(withLevel).success).toBe(true);
    expect(
      edlDocumentSchema.safeParse({ ...withLevel, tracks: [{ ...withLevel.tracks[0], outputLevelDb: 50 }] }).success,
    ).toBe(false);
  });
});

// ── US1: track management (add / remove / re-index / never-zero) ─────────────────────────────────
describe('EDL track management', () => {
  const seg2 = (id: string) => ({ id, sourceFileId: `f-${id}`, sourceInFrames: 0, sourceOutFrames: 1000 });

  it('addTrack appends an empty lane at the next contiguous index with default levels', () => {
    const edl = addTrack(newEdit());
    expect(edl.tracks).toHaveLength(2);
    expect(edl.tracks[1].index).toBe(1);
    expect(edl.tracks[1].segments).toHaveLength(0);
    expect(edl.tracks[1].outputLevelDb).toBe(0);
    expect(() => validateEdl(edl)).not.toThrow();
    expect(new Set(edl.tracks.map((t) => t.id)).size).toBe(2); // unique ids
  });

  it('removeTrack drops the track + its segments and re-indexes remaining lanes', () => {
    let edl = addTrack(addTrack(newEdit())); // 3 tracks: 0,1,2
    edl = addSegmentAtStart(edl, seg2('a'), 1);
    edl = removeTrack(edl, 0);
    expect(edl.tracks).toHaveLength(2);
    expect(edl.tracks.map((t) => t.index)).toEqual([0, 1]);
    // The track that was index 1 (with segment 'a') is now index 0.
    expect(edl.tracks[0].segments[0].id).toBe('a');
  });

  it('deleting the last remaining track seeds a fresh empty track (never-zero)', () => {
    const edl = removeTrack(newEdit(), 0);
    expect(edl.tracks).toHaveLength(1);
    expect(edl.tracks[0].index).toBe(0);
    expect(edl.tracks[0].segments).toHaveLength(0);
  });
});

// ── US2: snapping moves + rigid-group move ───────────────────────────────────────────────────────
describe('EDL snapping moves', () => {
  const L = 48_000;
  const mk = (id: string) => ({ id, sourceFileId: `f-${id}`, sourceInFrames: 0, sourceOutFrames: L });

  /** Two segments on one track: A at 0, B at `bPos`. */
  const twoSeg = (bPos: number) => {
    let edl = addSegmentAtStart(newEdit(), mk('A')); // A → 0
    edl = addSegmentAtStart(edl, mk('B')); // B → 48000 (snapped after A)
    edl = moveSegmentSnapped(edl, 0, 'B', bPos);
    return edl;
  };

  it('nearestFreePosition returns a free desired position unchanged', () => {
    const track = twoSeg(200_000).tracks[0];
    expect(nearestFreePosition(track, L, 120_000, 'B')).toBe(120_000);
  });

  it('moveSegmentSnapped snaps an overlapping move to butt the neighbour', () => {
    // A occupies [0,48000); move B onto it → snaps to 48000 (right edge of A).
    const edl = moveSegmentSnapped(twoSeg(200_000), 0, 'B', 20_000);
    const b = edl.tracks[0].segments.find((s) => s.id === 'B');
    expect(b?.positionFrames).toBe(L);
  });

  it('moveSegmentToTrack relocates a segment, preserving source ref + in/out', () => {
    let edl = addTrack(addSegmentAtStart(newEdit(), mk('A'))); // A on track 0, empty track 1
    edl = moveSegmentToTrack(edl, 0, 'A', 1, 100_000);
    expect(edl.tracks[0].segments).toHaveLength(0);
    expect(edl.tracks[1].segments[0]).toMatchObject({ id: 'A', sourceFileId: 'f-A', positionFrames: 100_000 });
  });

  it('moveSelection moves a multi-selection as a rigid group, snapping the group as a whole', () => {
    // A@0, B@96000 selected; stationary C@192000. Push far right → group butts C, spacing preserved.
    let edl = twoSeg(96_000); // A@0, B@96000
    edl = addSegmentAtStart(edl, mk('C')); // snaps after B → 144000
    edl = moveSegmentSnapped(edl, 0, 'C', 192_000); // gap before C
    edl = moveSelection(edl, [{ trackIndex: 0, segmentId: 'A' }, { trackIndex: 0, segmentId: 'B' }], 1_000_000);
    const byId = Object.fromEntries(edl.tracks[0].segments.map((s) => [s.id, s.positionFrames]));
    expect(byId.A).toBe(48_000);
    expect(byId.B).toBe(144_000); // butts C (192000) — 144000 + 48000
    expect(byId.B - byId.A).toBe(96_000); // relative spacing preserved
    expect(byId.C).toBe(192_000); // stationary segment untouched
    expect(() => validateEdl(edl)).not.toThrow();
    // sanity: lengths intact
    expect(segmentLength(edl.tracks[0].segments[0])).toBe(L);
  });
});

// ── US5: per-track level setters ─────────────────────────────────────────────────────────────────
describe('EDL track levels', () => {
  it('setTrackOutputLevel / setTrackInputLevel store the value clamped to [-60, 6]', () => {
    let edl = setTrackOutputLevel(newEdit(), 0, -6);
    expect(edl.tracks[0].outputLevelDb).toBe(-6);
    edl = setTrackOutputLevel(edl, 0, 999);
    expect(edl.tracks[0].outputLevelDb).toBe(LEVEL_MAX_DB);
    edl = setTrackInputLevel(edl, 0, -999);
    expect(edl.tracks[0].inputLevelDb).toBe(LEVEL_MIN_DB);
  });

  it('levels survive a serialize/parse round-trip', () => {
    const edl = setTrackInputLevel(setTrackOutputLevel(newEdit(), 0, -3), 0, -9);
    expect(parse(serialize(edl))).toEqual(edl);
  });
});
