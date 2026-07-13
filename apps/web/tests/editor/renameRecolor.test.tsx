import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { parse, serialize } from '@features/editor/engine/edlModel';

/** Rename (single) + recolor (batch) segments (Sprint 18, US5). Driven through the stores. */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48000, name: id });
const segs = () => useEditorStore.getState().edl.tracks[0].segments;

describe('editor rename + recolor', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
  });

  it('rename sets a single-segment label; save/reopen preserves it; undo restores', () => {
    useEditorStore.getState().addSource(source('a'));
    const id = segs()[0].id;
    useEditorStore.getState().renameSegment(0, id, 'Narration');
    expect(segs()[0].name).toBe('Narration');

    const doc = parse(serialize(useEditorStore.getState().edl));
    expect(doc.tracks[0].segments[0].name).toBe('Narration');

    useEditorStore.getState().undo();
    expect(segs()[0].name).toBeUndefined();
  });

  it('recolor applies a palette color to the whole selection in one undoable op', () => {
    useEditorStore.getState().addSource(source('a'), 0);
    useEditorStore.getState().addSource(source('b'), 0);
    // Select both segments.
    useSelectionStore.setState({
      selected: segs().map((s) => ({ trackIndex: 0, segmentId: s.id })),
    });
    useEditorStore.getState().recolorSelection('clip-violet');
    expect(segs().every((s) => s.color === 'clip-violet')).toBe(true);

    useEditorStore.getState().undo();
    expect(segs().every((s) => s.color === undefined)).toBe(true);
  });
});
