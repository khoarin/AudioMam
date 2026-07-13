import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { SEGMENT_GAIN_MAX_DB } from '@features/editor/engine/edlModel';

/**
 * Sprint 21 US3 (T027) — normalize a segment/selection to the 0 dBFS peak ceiling by writing the
 * computed gain into `gainDb` (the US1 attribute). Silent ⇒ no-op; already-loud ⇒ ~0; locked skipped.
 * Decoded samples are injected via the same resolver `trimSilenceSelection` uses.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

/** A mono source whose peak is `peak` (linear). */
const samplesWithPeak = (peak: number) => () => {
  const buf = new Float32Array(48_000);
  buf[24_000] = peak;
  return { channels: [buf] };
};
const silent = () => ({ channels: [new Float32Array(48_000)] });

describe('editor normalize (US3)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useSelectionStore.getState().reset();
  });

  it('lifts a quiet segment to the 0 dBFS ceiling via the computed gain; one undo step', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().normalizeSelection(samplesWithPeak(0.25)); // peak ≈ −12.04 dBFS
    expect(seg0().gainDb).toBeCloseTo(-20 * Math.log10(0.25), 2); // ≈ +12.04 dB
    useEditorStore.getState().undo();
    expect(seg0().gainDb).toBeUndefined();
  });

  it('a silent segment is left unchanged (no commit, no divide-by-zero)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    const undoBefore = useEditorStore.getState().canUndo();
    useEditorStore.getState().normalizeSelection(() => silent());
    expect(seg0().gainDb).toBeUndefined();
    expect(useEditorStore.getState().canUndo()).toBe(undoBefore);
  });

  it('an already-at-ceiling segment gets ~0 dB (never pushed past the ceiling)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().normalizeSelection(samplesWithPeak(1));
    expect(seg0().gainDb ?? 0).toBeCloseTo(0, 5);
  });

  it('material quieter than −24 dBFS clamps to the +24 dB segment maximum', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().normalizeSelection(samplesWithPeak(0.01)); // −40 dBFS peak
    expect(seg0().gainDb).toBe(SEGMENT_GAIN_MAX_DB);
  });

  it('a selection normalizes each unlocked member independently as ONE undo step; locked skipped', () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    const [s1, s2] = useEditorStore.getState().edl.tracks[0].segments;
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s2.id });
    useEditorStore.getState().setSelectionLocked(true);
    useSelectionStore.setState({
      selected: [
        { trackIndex: 0, segmentId: s1.id },
        { trackIndex: 0, segmentId: s2.id },
      ],
    });
    useEditorStore.getState().normalizeSelection(samplesWithPeak(0.5)); // ≈ +6.02 for each
    const segs = useEditorStore.getState().edl.tracks[0].segments;
    expect(segs.find((s) => s.id === s1.id)?.gainDb).toBeCloseTo(6.02, 1);
    expect(segs.find((s) => s.id === s2.id)?.gainDb).toBeUndefined(); // locked skipped

    useEditorStore.getState().undo(); // one step
    expect(useEditorStore.getState().edl.tracks[0].segments.find((s) => s.id === s1.id)?.gainDb).toBeUndefined();
  });
});
