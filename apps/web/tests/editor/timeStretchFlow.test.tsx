import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { STRETCH_MAX, segmentLength } from '@features/editor/engine/edlModel';
import { clearStretchCache } from '@features/editor/engine/timeStretch';

/**
 * Sprint 21 US5 (T041) — time-stretch a segment to a new timeline length: overlap refused (no
 * ripple), extreme ratios clamp, locked refused, one undo step, survives save/reopen, and a pending
 * indicator shows while the offline stretch computes (playback never blocked).
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};
const samples = () => ({ channels: [new Float32Array(48_000).fill(0.5)] });

describe('editor time-stretch (US5)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useSelectionStore.getState().reset();
    clearStretchCache();
  });

  it('stretches to 1.5× (longer) and 0.75× (shorter); timeline width follows; undoable; reopens', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    const applied = useEditorStore.getState().setSegmentStretch(0, s.id, 1.5);
    expect(applied).toBe(true);
    expect(seg0().stretch).toBe(1.5);
    expect(segmentLength(seg0())).toBe(72_000); // 50% longer on the timeline
    expect(seg0().sourceInFrames).toBe(0); // same source window (pitch preserved by playback)
    expect(seg0().sourceOutFrames).toBe(48_000);

    useEditorStore.getState().setSegmentStretch(0, s.id, 0.75);
    expect(segmentLength(seg0())).toBe(36_000);

    const document = JSON.parse(JSON.stringify(useEditorStore.getState().edl));
    useEditorStore.getState().undo();
    expect(seg0().stretch).toBe(1.5);
    useEditorStore.getState().undo();
    expect(seg0().stretch).toBeUndefined();

    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(seg0().stretch).toBe(0.75); // survives save/reopen
  });

  it('REFUSES a stretch that would overlap the following segment (no ripple), with no commit', () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b')); // butts at 48 000
    const s = seg0();
    const undoBefore = useEditorStore.getState().canUndo();
    const applied = useEditorStore.getState().setSegmentStretch(0, s.id, 1.5); // would reach 72 000
    expect(applied).toBe(false);
    expect(seg0().stretch).toBeUndefined();
    expect(useEditorStore.getState().canUndo()).toBe(undoBefore);
    // The neighbour never moved — no automatic ripple.
    const segs = [...useEditorStore.getState().edl.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs[1].positionFrames).toBe(48_000);
  });

  it('clamps an extreme ratio to the supported 0.5…2 range', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSegmentStretch(0, s.id, 10);
    expect(seg0().stretch).toBe(STRETCH_MAX);
  });

  it('a locked segment refuses the stretch', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    const applied = useEditorStore.getState().setSegmentStretch(0, s.id, 1.5);
    expect(applied).toBe(false);
    expect(seg0().stretch).toBeUndefined();
  });

  it('shows a pending state while the offline stretch pre-computes, then clears (non-blocking)', async () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSegmentStretch(0, s.id, 1.5, () => samples());
    // Pending immediately after the gesture — the compute runs off the current task.
    expect(useEditorStore.getState().stretchPendingIds).toContain(s.id);
    await vi.waitFor(() => {
      expect(useEditorStore.getState().stretchPendingIds).not.toContain(s.id);
    });
  });
});
