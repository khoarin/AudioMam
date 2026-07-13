import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { parse, serialize } from '@features/editor/engine/edlModel';

/** Lock protects a segment from every edit (Sprint 18, US4). Driven through the stores. */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

describe('editor segment lock', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  });

  it('locking blocks move, cut, delete, split, rename, recolor; unlock re-enables', () => {
    useEditorStore.getState().addSource(source('a'));
    const ref = { trackIndex: 0, segmentId: seg0().id };
    selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    expect(seg0().locked).toBe(true);

    // Every edit is a no-op while locked.
    useEditorStore.getState().moveSelection([ref], 5000, 0);
    expect(seg0().positionFrames).toBe(0);
    useEditorStore.getState().cutSelection();
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1);
    useEditorStore.getState().deleteSelection();
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1);
    useTransportStore.getState().seek(24_000);
    useEditorStore.getState().splitAtPlayhead();
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1);
    useEditorStore.getState().renameSegment(0, ref.segmentId, 'x');
    expect(seg0().name).toBeUndefined();
    useEditorStore.getState().recolorSelection('clip-blue');
    expect(seg0().color).toBeUndefined();

    // Unlock → editing works again.
    useEditorStore.getState().setSelectionLocked(false);
    useEditorStore.getState().recolorSelection('clip-blue');
    expect(seg0().color).toBe('clip-blue');
  });

  it('lock is undoable and survives save/reopen', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    expect(seg0().locked).toBe(true);

    // Round-trip through the persisted envelope preserves the lock.
    const doc = parse(serialize(useEditorStore.getState().edl));
    expect(doc.tracks[0].segments[0].locked).toBe(true);

    useEditorStore.getState().undo();
    expect(seg0().locked).not.toBe(true); // exact prior state (locked absent)
  });
});
