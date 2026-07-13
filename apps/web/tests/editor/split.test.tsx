import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

/**
 * Split at the playhead (Sprint 18, US2). Driven through the store; playback seamlessness is asserted
 * via the pure schedule (the source frames covered are identical before and after the split).
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48000, name: id });
const segs = () => useEditorStore.getState().edl.tracks[0].segments;

const coveredSourceFrames = () =>
  buildSchedule(useEditorStore.getState().edl, 0, 1).entries.map((e) => [e.sourceInFrames, e.sourceOutFrames]);

describe('editor split at playhead', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
  });

  it('splits the segment under the playhead into two adjacent segments; playback is seamless', () => {
    useEditorStore.getState().addSource(source('a')); // one 48 000-frame segment at 0
    const before = coveredSourceFrames();

    useTransportStore.getState().seek(24_000);
    useEditorStore.getState().splitAtPlayhead();

    expect(segs()).toHaveLength(2);
    const [left, right] = segs();
    expect(left.positionFrames + (left.sourceOutFrames - left.sourceInFrames)).toBe(right.positionFrames);
    // Same source frames are scheduled → audio across the boundary is unchanged (seamless).
    const after = coveredSourceFrames();
    const flat = (pairs: number[][]) => pairs.flat();
    expect(flat(after)).toEqual([0, 24_000, 24_000, 48_000]);
    void before;
  });

  it('undo restores the single original segment', () => {
    useEditorStore.getState().addSource(source('a'));
    useTransportStore.getState().seek(24_000);
    useEditorStore.getState().splitAtPlayhead();
    expect(segs()).toHaveLength(2);
    useEditorStore.getState().undo();
    expect(segs()).toHaveLength(1);
  });

  it('is a no-op when the playhead is not inside a segment on the active lane', () => {
    useEditorStore.getState().addSource(source('a'));
    useTransportStore.getState().seek(999_999); // past the segment
    useEditorStore.getState().splitAtPlayhead();
    expect(segs()).toHaveLength(1);
  });
});
