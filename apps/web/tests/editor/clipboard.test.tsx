import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useClipboardStore } from '@features/editor/clipboardStore';
import { useTransportStore } from '@features/editor/transportStore';

/**
 * Cut / copy / paste / delete drive the runtime clipboard + edit history through the stores
 * (Sprint 18, US1). Tested at the store level — the stores are the real logic the components render.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48000, name: id });
const segs = () => useEditorStore.getState().edl.tracks[0].segments;
const selectFirst = () => {
  const s = segs()[0];
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

describe('editor clipboard — cut / copy / paste / delete', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
  });

  it('copy → paste creates an independent segment at the playhead, content preserved', () => {
    useEditorStore.getState().addSource(source('src1'));
    const original = selectFirst();
    useEditorStore.getState().copySelection();
    expect(useClipboardStore.getState().hasContent()).toBe(true);

    useTransportStore.getState().seek(96_000); // paste 2 s later
    useEditorStore.getState().paste();

    expect(segs()).toHaveLength(2);
    const pasted = segs().find((s) => s.id !== original.id)!;
    expect(pasted.sourceFileId).toBe(original.sourceFileId);
    expect(pasted.sourceOutFrames - pasted.sourceInFrames).toBe(original.sourceOutFrames - original.sourceInFrames);
    expect(pasted.positionFrames).toBe(96_000);
    // The pasted segment becomes the selection.
    expect(useSelectionStore.getState().selected).toEqual([{ trackIndex: 0, segmentId: pasted.id }]);
  });

  it('copy alone adds nothing to the undo stack', () => {
    useEditorStore.getState().addSource(source('src1'));
    selectFirst();
    const undoBefore = useEditorStore.getState().canUndo();
    useEditorStore.getState().copySelection();
    expect(useEditorStore.getState().canUndo()).toBe(undoBefore);
    expect(segs()).toHaveLength(1); // edit unchanged
  });

  it('cut removes the selection and is undoable', () => {
    useEditorStore.getState().addSource(source('src1'));
    selectFirst();
    useEditorStore.getState().cutSelection();
    expect(segs()).toHaveLength(0);
    expect(useClipboardStore.getState().hasContent()).toBe(true);

    useEditorStore.getState().undo();
    expect(segs()).toHaveLength(1); // cut undone
  });

  it('delete removes the selection WITHOUT touching the clipboard', () => {
    useEditorStore.getState().addSource(source('src1'));
    const a = selectFirst();
    useEditorStore.getState().copySelection(); // clipboard now holds A

    // Delete A — clipboard must be untouched, so A can still be pasted.
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: a.id });
    useEditorStore.getState().deleteSelection();
    expect(segs()).toHaveLength(0);
    expect(useClipboardStore.getState().hasContent()).toBe(true); // clipboard intact

    useTransportStore.getState().seek(0);
    useEditorStore.getState().paste();
    expect(segs()).toHaveLength(1); // prior copy still pastes after delete

    // Undo the paste, then undo the delete → A returns.
    useEditorStore.getState().undo();
    expect(segs()).toHaveLength(0);
    useEditorStore.getState().undo();
    expect(segs()).toHaveLength(1);
  });

  it('clipboard resets on a new edit', () => {
    useEditorStore.getState().addSource(source('src1'));
    selectFirst();
    useEditorStore.getState().copySelection();
    expect(useClipboardStore.getState().hasContent()).toBe(true);
    useEditorStore.getState().newEdit();
    expect(useClipboardStore.getState().hasContent()).toBe(false);
  });
});
