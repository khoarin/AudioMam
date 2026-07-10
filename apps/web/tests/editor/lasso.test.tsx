import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import type { LaneGeometry } from '@features/editor/engine/selection';

const addSource = (id: string, trackIndex?: number) =>
  useEditorStore
    .getState()
    .addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id }, trackIndex);

const lanes: LaneGeometry[] = [
  { trackIndex: 0, top: 0, bottom: 100 },
  { trackIndex: 1, top: 100, bottom: 200 },
];

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useSelectionStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Lasso selection (US3)', () => {
  it('commits a lasso spanning two lanes, selecting exactly the intersected segments', () => {
    act(() => {
      useEditorStore.getState().addTrack(); // lane 1
      addSource('a', 0); // lane 0 @ 0..1s → 0..50px
      addSource('b', 1); // lane 1 @ 0..1s → 0..50px
    });
    const edl = useEditorStore.getState().edl;
    const aId = edl.tracks[0].segments[0].id;
    const bId = edl.tracks[1].segments[0].id;

    act(() => {
      useSelectionStore.getState().setLasso({ x0: 5, y0: 10, x1: 40, y1: 190 }); // spans both lanes
      useSelectionStore.getState().commitLasso(edl, 50, lanes);
    });

    const sel = useSelectionStore.getState().selected;
    expect(sel).toEqual([
      { trackIndex: 0, segmentId: aId },
      { trackIndex: 1, segmentId: bId },
    ]);
    expect(useSelectionStore.getState().lasso).toBeNull(); // rect cleared after commit
  });

  it('a lasso over empty space selects nothing and clears any prior selection', () => {
    act(() => addSource('a', 0));
    const edl = useEditorStore.getState().edl;
    act(() => {
      useSelectionStore.getState().selectAll(edl); // prior selection
      useSelectionStore.getState().setLasso({ x0: 500, y0: 10, x1: 600, y1: 90 }); // empty area
      useSelectionStore.getState().commitLasso(edl, 50, lanes);
    });
    expect(useSelectionStore.getState().selected).toEqual([]);
  });

  it('lassoing never mutates the edit (selection is view state, not on the undo stack)', () => {
    act(() => addSource('a', 0));
    const before = useEditorStore.getState().edl;
    const historyDepth = useEditorStore.getState().history.past.length;
    act(() => {
      useSelectionStore.getState().setLasso({ x0: 0, y0: 0, x1: 60, y1: 100 });
      useSelectionStore.getState().commitLasso(before, 50, lanes);
    });
    expect(useEditorStore.getState().edl).toBe(before); // identical reference — no EDL change
    expect(useEditorStore.getState().history.past).toHaveLength(historyDepth); // not on the undo stack
  });
});
