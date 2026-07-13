import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { EDL_VERSION, parse, serialize } from '@features/editor/engine/edlModel';
import { edlDocumentSchema } from '@features/editor/editorSchemas';

/**
 * Sprint 21 (T048) — envelope v6 round-trip: an edit using gain/fade/pan/stretch saves as v6 and
 * reloads with every value restored; a stored v1–v5 edit reopens with defaults (unity / center /
 * no fade / no stretch) and becomes v6 on next save. No data loss; Zod accepts what the engine emits.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];

describe('envelope v6 round-trip (save/reopen)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useSelectionStore.getState().reset();
  });

  it('an edit using every processing attribute saves as v6 and reloads intact', () => {
    const store = useEditorStore.getState();
    store.addSource(source('a'));
    const s = seg0();
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
    store.setSelectionGain(6);
    store.setSelectionPan(-0.5);
    store.setSegmentFade(0, s.id, 4_800, 9_600);
    store.setSegmentStretch(0, s.id, 1.5);

    // What the save path persists: the working EDL, Zod-validated at the boundary.
    const document = edlDocumentSchema.parse(JSON.parse(serialize(useEditorStore.getState().edl)));
    expect(document.version).toBe(EDL_VERSION);

    useEditorStore.getState().newEdit();
    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(seg0().gainDb).toBe(6);
    expect(seg0().pan).toBe(-0.5);
    expect(seg0().fadeInFrames).toBe(4_800);
    expect(seg0().fadeOutFrames).toBe(9_600);
    expect(seg0().stretch).toBe(1.5);
  });

  it('a stored v1 edit reopens with processing defaults and becomes v6 on next save', () => {
    const v1 = JSON.stringify({
      version: 1,
      timeline: { sampleRate: 48_000 },
      tracks: [
        {
          id: 't',
          index: 0,
          segments: [{ id: 's', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 0 }],
        },
      ],
    });
    const upgraded = parse(v1); // the engine upgrade the open path runs
    expect(upgraded.version).toBe(6);
    const s = upgraded.tracks[0].segments[0];
    expect(s.gainDb).toBeUndefined(); // unity
    expect(s.pan).toBeUndefined(); // center
    expect(s.fadeInFrames).toBeUndefined(); // no fade
    expect(s.stretch).toBeUndefined(); // no stretch
    // The next save writes the upgraded (v6) document; Zod accepts it, round-trip is identity.
    expect(edlDocumentSchema.parse(JSON.parse(serialize(upgraded))).version).toBe(6);
    expect(parse(serialize(upgraded))).toEqual(upgraded);
  });

  it('Zod accepts stored v1–v6 versions at the network boundary', () => {
    for (const version of [1, 2, 3, 4, 5, 6]) {
      expect(() => edlDocumentSchema.parse({ version, timeline: { sampleRate: 48_000 }, tracks: [] })).not.toThrow();
    }
    expect(() => edlDocumentSchema.parse({ version: 7, timeline: { sampleRate: 48_000 }, tracks: [] })).toThrow();
  });
});
