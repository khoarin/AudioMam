import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

/**
 * Sprint 21 US2 (T019) — fade in/out on a segment (clamped, mutually clamped) and the track-level
 * fade (fade-in on the earliest segment, fade-out on the latest). One undo step; locked refused.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

describe('editor fades (US2)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('adds a fade-out that reaches the schedule as a ramp; undoable; survives reopen', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSegmentFade(0, s.id, undefined, 9_600);
    expect(seg0().fadeOutFrames).toBe(9_600);

    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries[0].fadeOutSeconds).toBeCloseTo(0.2); // the engine ramps the tail to silence

    const document = JSON.parse(JSON.stringify(useEditorStore.getState().edl));
    useEditorStore.getState().undo();
    expect(seg0().fadeOutFrames).toBeUndefined();

    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(seg0().fadeOutFrames).toBe(9_600); // reopened intact
  });

  it('adds a fade-in on the head', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSegmentFade(0, s.id, 4_800, undefined);
    expect(seg0().fadeInFrames).toBe(4_800);
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries[0].fadeInSeconds).toBeCloseTo(0.1);
  });

  it('clamps a fade longer than the segment, and the pair to meet at most at one point', () => {
    useEditorStore.getState().addSource(source('a')); // 48 000 frames
    const s = selectFirst();
    useEditorStore.getState().setSegmentFade(0, s.id, 100_000, undefined);
    expect(seg0().fadeInFrames).toBe(48_000);

    useEditorStore.getState().setSegmentFade(0, s.id, 30_000, 30_000);
    expect((seg0().fadeInFrames ?? 0) + (seg0().fadeOutFrames ?? 0)).toBeLessThanOrEqual(48_000);
  });

  it('a track fade lands on the FIRST segment (in) and the LAST segment (out)', () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b')); // appended after a
    useEditorStore.getState().setTrackFade(0, 4_800, 9_600);
    const segs = [...useEditorStore.getState().edl.tracks[0].segments].sort((x, y) => x.positionFrames - y.positionFrames);
    expect(segs[0].fadeInFrames).toBe(4_800);
    expect(segs[0].fadeOutFrames).toBeUndefined();
    expect(segs[1].fadeOutFrames).toBe(9_600);
    expect(segs[1].fadeInFrames).toBeUndefined();

    useEditorStore.getState().undo(); // one step restores both
    expect(seg0().fadeInFrames).toBeUndefined();
  });

  it('a locked segment refuses fades (nothing committed)', () => {
    useEditorStore.getState().addSource(source('a'));
    const s = selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    const undoBefore = useEditorStore.getState().canUndo();
    useEditorStore.getState().setSegmentFade(0, s.id, 4_800, undefined);
    expect(seg0().fadeInFrames).toBeUndefined();
    expect(useEditorStore.getState().canUndo()).toBe(undoBefore);
  });
});
