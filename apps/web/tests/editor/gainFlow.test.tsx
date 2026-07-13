import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { LEVEL_MAX_DB, SEGMENT_GAIN_MAX_DB } from '@features/editor/engine/edlModel';

/**
 * Sprint 21 US1 (T011) — gain/level of a segment, a multi-segment selection, a selection RANGE
 * (split at bounds), and a track. Non-destructive, one undo step per gesture, locked refused.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

describe('editor gain (US1)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('sets +6 dB on the selected segment; undoable; source offsets untouched', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionGain(6);
    expect(seg0().gainDb).toBe(6);
    expect(seg0().sourceInFrames).toBe(0); // non-destructive — geometry & source untouched
    expect(seg0().sourceOutFrames).toBe(48_000);

    useEditorStore.getState().undo();
    expect(seg0().gainDb).toBeUndefined();
  });

  it('nudges the selection relative to its current level, clamped to +24', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().nudgeSelectionGain(6);
    useEditorStore.getState().nudgeSelectionGain(6);
    expect(seg0().gainDb).toBe(12);
    useEditorStore.getState().nudgeSelectionGain(100);
    expect(seg0().gainDb).toBe(SEGMENT_GAIN_MAX_DB);
  });

  it('changes a multi-segment selection together as ONE undo step, skipping locked members', () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    const [s1, s2] = useEditorStore.getState().edl.tracks[0].segments;
    useSelectionStore.setState({
      selected: [
        { trackIndex: 0, segmentId: s1.id },
        { trackIndex: 0, segmentId: s2.id },
      ],
    });
    // Lock the second, then re-select both and apply gain.
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s2.id });
    useEditorStore.getState().setSelectionLocked(true);
    useSelectionStore.setState({
      selected: [
        { trackIndex: 0, segmentId: s1.id },
        { trackIndex: 0, segmentId: s2.id },
      ],
    });
    useEditorStore.getState().setSelectionGain(6);
    const segs = useEditorStore.getState().edl.tracks[0].segments;
    expect(segs.find((s) => s.id === s1.id)?.gainDb).toBe(6);
    expect(segs.find((s) => s.id === s2.id)?.gainDb).toBeUndefined(); // locked skipped

    useEditorStore.getState().undo(); // ONE step restores
    expect(useEditorStore.getState().edl.tracks[0].segments.find((s) => s.id === s1.id)?.gainDb).toBeUndefined();
  });

  it('a selection RANGE covering part of a segment splits at the bounds and gains only that span', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useTransportStore.getState().setSelection({ inFrames: 10_000, outFrames: 20_000 });
    useEditorStore.getState().applyGainToSelectionRange(6);
    const segs = [...useEditorStore.getState().edl.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs).toHaveLength(3);
    expect(segs[0].gainDb ?? 0).toBe(0);
    expect(segs[1].positionFrames).toBe(10_000);
    expect(segs[1].gainDb).toBe(6);
    expect(segs[2].gainDb ?? 0).toBe(0);

    useEditorStore.getState().undo(); // one step restores the unsplit segment
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1);
  });

  it('track gain reuses the Sprint-17 output level, clamped to −60…+6', () => {
    useEditorStore.getState().setTrackOutputLevel(0, 100);
    expect(useEditorStore.getState().edl.tracks[0].outputLevelDb).toBe(LEVEL_MAX_DB);
  });

  it('a locked segment refuses gain (nothing committed)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    const undoDepthBefore = useEditorStore.getState().canUndo();
    useEditorStore.getState().setSelectionGain(6);
    expect(seg0().gainDb).toBeUndefined();
    expect(useEditorStore.getState().canUndo()).toBe(undoDepthBefore); // no no-op commit
  });

  it('gain survives save/reopen (serializes into the envelope)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionGain(6);
    const document = JSON.parse(JSON.stringify(useEditorStore.getState().edl));
    useEditorStore.getState().newEdit();
    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(seg0().gainDb).toBe(6);
  });
});
