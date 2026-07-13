import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SEGMENT_COLOR,
  EDL_VERSION,
  type Edl,
  InvalidEdlError,
  SEGMENT_COLORS,
  SEGMENT_NAME_MAX,
  type Segment,
  type SegmentRef,
  addSegmentAtStart,
  addTrack,
  applyTrimSilence,
  isLocked,
  moveSegmentSnapped,
  moveSelection,
  newEdit,
  parse,
  pasteSegments,
  removeSegments,
  segmentLength,
  serialize,
  setSegmentColor,
  setSegmentLocked,
  setSegmentName,
  splitSegment,
  trackHasLockedSegments,
  validateEdl,
} from '@features/editor/engine/edlModel';
import { toClipboard } from '@features/editor/engine/clipboard';
import { edlDocumentSchema } from '@features/editor/editorSchemas';

const seg = (id: string) => ({ id, sourceFileId: `file-${id}`, sourceInFrames: 0, sourceOutFrames: 1000 });

/** Build a validated v4 edl with explicit segments per lane. */
function edlWith(tracks: Array<Array<Partial<Segment> & { id: string; positionFrames: number }>>): Edl {
  const edl: Edl = {
    version: EDL_VERSION,
    timeline: { sampleRate: 48000 },
    tracks: tracks.map((segs, i) => ({
      id: `track-${i}`,
      index: i,
      outputLevelDb: 0,
      inputLevelDb: 0,
      segments: segs.map((s) => ({
        sourceFileId: `f-${s.id}`,
        sourceInFrames: 0,
        sourceOutFrames: 1000,
        ...s,
      })) as Segment[],
    })),
  };
  validateEdl(edl);
  return edl;
}

const ref = (trackIndex: number, segmentId: string): SegmentRef => ({ trackIndex, segmentId });
const idGen = () => {
  let n = 0;
  return () => `paste-${++n}`;
};

// ── Foundational: envelope v4 core (version, v3→v4 upgrade, per-segment metadata) ─────────────────
describe('EDL envelope v4 — core', () => {
  it('EDL_VERSION is the current version', () => {
    expect(EDL_VERSION).toBe(6); // v6 (Sprint 21)
    expect(newEdit().version).toBe(6);
  });

  it('round-trips a v4 document with segment metadata identically (no field injection)', () => {
    let edl = addSegmentAtStart(newEdit(), seg('a'));
    edl = {
      ...edl,
      tracks: edl.tracks.map((t) => ({
        ...t,
        segments: t.segments.map((s) => ({ ...s, name: 'Intro', color: 'clip-amber' as const, locked: true })),
      })),
    };
    expect(parse(serialize(edl))).toEqual(edl);
  });

  it('upgrades a v3 document to v4 (segment metadata absent ⇒ defaults, version 4)', () => {
    const v3 = JSON.stringify({
      version: 3,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 'track-0',
          index: 0,
          outputLevelDb: -6,
          inputLevelDb: 0,
          segments: [{ id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0 }],
        },
      ],
    });
    const upgraded = parse(v3);
    expect(upgraded.version).toBe(6); // upgraded to the current envelope (v6, Sprint 21)
    expect(upgraded.tracks[0].outputLevelDb).toBe(-6); // v3 level preserved
    const s = upgraded.tracks[0].segments[0];
    expect(s.name).toBeUndefined();
    expect(s.color).toBeUndefined();
    expect(s.locked).toBeUndefined();
  });

  it('upgrades a v1 document all the way to v4', () => {
    const v1 = JSON.stringify({
      version: 1,
      timeline: { sampleRate: 48000 },
      tracks: [
        { id: 'track-0', index: 0, segments: [{ id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0 }] },
      ],
    });
    const upgraded = parse(v1);
    expect(upgraded.version).toBe(6); // upgraded to the current envelope (v6, Sprint 21)
    expect(upgraded.tracks[0].segments[0].polarityInverted).toBe(false);
    expect(upgraded.tracks[0].outputLevelDb).toBe(0);
  });

  it('rejects a segment name longer than the limit', () => {
    const bad = JSON.stringify({
      version: 4,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 'track-0',
          index: 0,
          segments: [
            { id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0, name: 'x'.repeat(SEGMENT_NAME_MAX + 1) },
          ],
        },
      ],
    });
    expect(() => parse(bad)).toThrow(InvalidEdlError);
  });

  it('rejects a segment color outside the palette', () => {
    const bad = JSON.stringify({
      version: 4,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 'track-0',
          index: 0,
          segments: [
            { id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0, color: '#ff0000' },
          ],
        },
      ],
    });
    expect(() => parse(bad)).toThrow(InvalidEdlError);
  });

  it('accepts the palette tokens and a boolean locked flag', () => {
    const good = addSegmentAtStart(newEdit(), seg('a'));
    for (const color of SEGMENT_COLORS) {
      const edl = {
        ...good,
        tracks: good.tracks.map((t) => ({
          ...t,
          segments: t.segments.map((s) => ({ ...s, color, locked: false })),
        })),
      };
      expect(() => validateEdl(edl)).not.toThrow();
    }
    expect(DEFAULT_SEGMENT_COLOR).toBe('clip-default');
  });

  it('isLocked reports a segment lock state by ref', () => {
    let edl = addSegmentAtStart(addTrack(newEdit()), seg('a'), 0);
    expect(isLocked(edl, { trackIndex: 0, segmentId: 'a' })).toBe(false);
    edl = {
      ...edl,
      tracks: edl.tracks.map((t) =>
        t.index === 0 ? { ...t, segments: t.segments.map((s) => ({ ...s, locked: true })) } : t,
      ),
    };
    expect(isLocked(edl, { trackIndex: 0, segmentId: 'a' })).toBe(true);
    expect(isLocked(edl, { trackIndex: 0, segmentId: 'missing' })).toBe(false);
  });

  it('Zod schema accepts v4 documents with segment metadata and rejects a bad color', () => {
    const base = {
      version: 4,
      timeline: { sampleRate: 48000 },
      tracks: [
        {
          id: 't',
          index: 0,
          segments: [
            { id: 's', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 1000, positionFrames: 0, name: 'Take', color: 'clip-blue', locked: true },
          ],
        },
      ],
    };
    expect(edlDocumentSchema.safeParse(base).success).toBe(true);
    const badColor = { ...base, tracks: [{ ...base.tracks[0], segments: [{ ...base.tracks[0].segments[0], color: 'nope' }] }] };
    expect(edlDocumentSchema.safeParse(badColor).success).toBe(false);
  });
});

// ── US1: cut / copy / paste / delete (removeSegments, pasteSegments) ──────────────────────────────
describe('EDL removeSegments — batch delete, skip locked', () => {
  it('removes every referenced segment', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }, { id: 'b', positionFrames: 2000 }, { id: 'c', positionFrames: 4000 }]]);
    const out = removeSegments(edl, [ref(0, 'a'), ref(0, 'c')]);
    expect(out.tracks[0].segments.map((s) => s.id)).toEqual(['b']);
  });

  it('skips a locked segment in a mixed batch', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }, { id: 'b', positionFrames: 2000, locked: true }]]);
    const out = removeSegments(edl, [ref(0, 'a'), ref(0, 'b')]);
    expect(out.tracks[0].segments.map((s) => s.id)).toEqual(['b']); // locked 'b' survives
  });
});

describe('EDL pasteSegments — new ids, original tracks, playhead anchor, snap', () => {
  it('pastes at the playhead on the original lane with a fresh id, carrying name/color and unlocked', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0, sourceOutFrames: 500, name: 'Intro', color: 'clip-amber', locked: true }]]);
    const payload = toClipboard(edl, [ref(0, 'a')])!;
    const out = pasteSegments(edl, payload, 3000, idGen());
    expect(out.tracks[0].segments).toHaveLength(2);
    const pasted = out.tracks[0].segments.find((s) => s.id !== 'a')!;
    expect(pasted.id).toBe('paste-1'); // fresh id, distinct from original
    expect(pasted.positionFrames).toBe(3000); // anchored at the playhead
    expect(pasted.sourceInFrames).toBe(0);
    expect(pasted.sourceOutFrames).toBe(500); // identical content/length
    expect(pasted.name).toBe('Intro');
    expect(pasted.color).toBe('clip-amber');
    expect(pasted.locked).toBeUndefined(); // pasted copies are unlocked
    expect(() => validateEdl(out)).not.toThrow();
  });

  it('preserves original track indices for a multi-lane clipboard, anchored at the playhead', () => {
    const edl = edlWith([
      [{ id: 'a', positionFrames: 0, sourceOutFrames: 400 }],
      [{ id: 'b', positionFrames: 1000, sourceOutFrames: 400 }],
    ]);
    const payload = toClipboard(edl, [ref(0, 'a'), ref(1, 'b')])!;
    const out = pasteSegments(edl, payload, 5000, idGen());
    const t0New = out.tracks[0].segments.find((s) => s.id !== 'a')!;
    const t1New = out.tracks[1].segments.find((s) => s.id !== 'b')!;
    expect(t0New.positionFrames).toBe(5000); // earliest anchored at playhead
    expect(t1New.positionFrames).toBe(6000); // relative +1000 preserved, on its original lane
  });

  it('whole-group snaps so a pasted segment never overlaps an existing one', () => {
    // Existing segment occupies [3000, 3500). Paste a 500-frame clip at 3200 → must not overlap.
    const edl = edlWith([[{ id: 'x', positionFrames: 3000, sourceOutFrames: 500 }, { id: 'a', positionFrames: 0, sourceOutFrames: 500 }]]);
    const payload = toClipboard(edl, [ref(0, 'a')])!;
    const out = pasteSegments(edl, payload, 3200, idGen());
    const pasted = out.tracks[0].segments.find((s) => s.id === 'paste-1')!;
    const existingEnd = 3000 + 500;
    const overlapsExisting = pasted.positionFrames < existingEnd && 3000 < pasted.positionFrames + segmentLength(pasted);
    expect(overlapsExisting).toBe(false);
    expect(() => validateEdl(out)).not.toThrow();
  });

  it('a null/empty payload is a no-op', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }]]);
    expect(pasteSegments(edl, null, 0, idGen())).toEqual(edl);
    expect(pasteSegments(edl, { items: [] }, 0, idGen())).toEqual(edl);
  });
});

// ── US2: split ────────────────────────────────────────────────────────────────────────────────────
describe('EDL splitSegment', () => {
  const at = idGen();
  it('divides one segment into two adjacent segments over the same source', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 100, sourceInFrames: 0, sourceOutFrames: 1000 }]]);
    const out = splitSegment(edl, 0, 'a', 500, at); // cut at project frame 500 (400 into the segment)
    const segs = out.tracks[0].segments;
    expect(segs).toHaveLength(2);
    const [left, right] = segs;
    expect(left.id).toBe('a'); // left keeps the original id + start
    expect(left.positionFrames).toBe(100);
    expect(left.sourceInFrames).toBe(0);
    expect(left.sourceOutFrames).toBe(400);
    expect(right.positionFrames).toBe(500); // right starts at the cut
    expect(right.sourceInFrames).toBe(400);
    expect(right.sourceOutFrames).toBe(1000);
    expect(left.positionFrames + segmentLength(left)).toBe(right.positionFrames); // adjacent, no gap/overlap
    expect(() => validateEdl(out)).not.toThrow();
  });

  it('is a no-op at an edge or outside the segment (never a zero-length segment)', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 100, sourceInFrames: 0, sourceOutFrames: 1000 }]]);
    expect(splitSegment(edl, 0, 'a', 100, at)).toEqual(edl); // at start edge
    expect(splitSegment(edl, 0, 'a', 1100, at)).toEqual(edl); // at end edge
    expect(splitSegment(edl, 0, 'a', 5000, at)).toEqual(edl); // outside
  });

  it('is blocked for a locked segment', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 100, sourceInFrames: 0, sourceOutFrames: 1000, locked: true }]]);
    expect(splitSegment(edl, 0, 'a', 500, at)).toEqual(edl);
  });
});

// ── US3: trim-silence (offset-only) ─────────────────────────────────────────────────────────────
describe('EDL applyTrimSilence', () => {
  it('adjusts source in/out offsets only, never position', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 500, sourceInFrames: 100, sourceOutFrames: 1100 }]]);
    // audible window within the 1000-frame segment: [200, 800)
    const out = applyTrimSilence(edl, 0, 'a', 200, 800);
    const s = out.tracks[0].segments[0];
    expect(s.positionFrames).toBe(500); // position unchanged
    expect(s.sourceInFrames).toBe(300); // 100 + 200
    expect(s.sourceOutFrames).toBe(900); // 100 + 800
    expect(() => validateEdl(out)).not.toThrow();
  });

  it('is a no-op when already tight or degenerate, and when locked', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0, sourceInFrames: 0, sourceOutFrames: 1000 }]]);
    expect(applyTrimSilence(edl, 0, 'a', 0, 1000)).toEqual(edl); // already tight
    expect(applyTrimSilence(edl, 0, 'a', 500, 500)).toEqual(edl); // degenerate window
    const locked = edlWith([[{ id: 'a', positionFrames: 0, sourceInFrames: 0, sourceOutFrames: 1000, locked: true }]]);
    expect(applyTrimSilence(locked, 0, 'a', 100, 900)).toEqual(locked); // locked
  });
});

// ── US4: lock guard + setSegmentLocked ──────────────────────────────────────────────────────────
describe('EDL lock guard', () => {
  const locked = () =>
    edlWith([[{ id: 'a', positionFrames: 0, sourceOutFrames: 500, locked: true }, { id: 'b', positionFrames: 2000, sourceOutFrames: 500 }]]);

  it('setSegmentLocked toggles a batch (never guarded)', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }, { id: 'b', positionFrames: 2000 }]]);
    const out = setSegmentLocked(edl, [ref(0, 'a'), ref(0, 'b')], true);
    expect(out.tracks[0].segments.every((s) => s.locked === true)).toBe(true);
    const back = setSegmentLocked(out, [ref(0, 'a')], false);
    expect(back.tracks[0].segments.find((s) => s.id === 'a')!.locked).toBe(false);
  });

  it('leaves a locked segment unchanged across move / trim / rename / recolor', () => {
    const edl = locked();
    expect(moveSegmentSnapped(edl, 0, 'a', 4000)).toEqual(edl);
    expect(moveSelection(edl, [ref(0, 'a')], 1000, 0)).toEqual(edl);
    expect(applyTrimSilence(edl, 0, 'a', 100, 400)).toEqual(edl);
    expect(setSegmentName(edl, 0, 'a', 'x')).toEqual(edl);
    expect(setSegmentColor(edl, [ref(0, 'a')], 'clip-blue')).toEqual(edl); // batch skips locked
  });

  it('trackHasLockedSegments reports a lane with a locked member', () => {
    expect(trackHasLockedSegments(locked(), 0)).toBe(true);
    expect(trackHasLockedSegments(edlWith([[{ id: 'a', positionFrames: 0 }]]), 0)).toBe(false);
  });
});

// ── US5: rename + recolor ───────────────────────────────────────────────────────────────────────
describe('EDL setSegmentName / setSegmentColor', () => {
  it('sets a single-segment name, clamped to the max length, and round-trips', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }]]);
    const out = setSegmentName(edl, 0, 'a', 'My Take');
    expect(out.tracks[0].segments[0].name).toBe('My Take');
    const long = setSegmentName(edl, 0, 'a', 'x'.repeat(SEGMENT_NAME_MAX + 50));
    expect(long.tracks[0].segments[0].name!.length).toBe(SEGMENT_NAME_MAX);
    expect(parse(serialize(out))).toEqual(out);
  });

  it('recolors a batch from the palette and round-trips', () => {
    const edl = edlWith([[{ id: 'a', positionFrames: 0 }, { id: 'b', positionFrames: 2000 }]]);
    const out = setSegmentColor(edl, [ref(0, 'a'), ref(0, 'b')], 'clip-green');
    expect(out.tracks[0].segments.every((s) => s.color === 'clip-green')).toBe(true);
    expect(parse(serialize(out))).toEqual(out);
  });
});
