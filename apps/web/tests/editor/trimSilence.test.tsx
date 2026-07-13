import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';

/** Trim-silence over the selection (Sprint 18, US3), with decoded samples injected (mocked). */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

/** A 48 000-frame mono source: silence in [0,4800) and [43200,48000), audible between. */
function paddedSamples(): { channels: readonly Float32Array[] } {
  const buf = new Float32Array(48_000);
  for (let i = 4800; i < 43_200; i++) buf[i] = 0.5;
  return { channels: [buf] };
}
const provider = () => paddedSamples();
const silentProvider = () => ({ channels: [new Float32Array(48_000)] });

describe('editor trim-silence', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
  });

  it('tightens the segment offsets to the audible window; undoable; source untouched', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    expect(seg0().sourceInFrames).toBe(0);
    expect(seg0().sourceOutFrames).toBe(48_000);

    useEditorStore.getState().trimSilenceSelection(provider);
    expect(seg0().sourceInFrames).toBe(4800);
    expect(seg0().sourceOutFrames).toBe(43_200);

    useEditorStore.getState().undo();
    expect(seg0().sourceInFrames).toBe(0);
    expect(seg0().sourceOutFrames).toBe(48_000);
  });

  it('is a no-op for a fully-silent segment', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    const undoBefore = useEditorStore.getState().canUndo();
    useEditorStore.getState().trimSilenceSelection(silentProvider);
    expect(seg0().sourceInFrames).toBe(0);
    expect(useEditorStore.getState().canUndo()).toBe(undoBefore); // nothing committed
  });

  it('skips a locked segment', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    useEditorStore.getState().trimSilenceSelection(provider);
    expect(seg0().sourceInFrames).toBe(0); // untouched
  });
});
