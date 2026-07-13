import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';
import { edlDocumentSchema } from '@features/editor/editorSchemas';
import { serialize } from '@features/editor/engine/edlModel';

/**
 * Sprint 22 US1 (T011) — the crossfade flow end-to-end at the store: create over an abutting pair
 * (auto-pull), switch all three curves, adjust the duration (clamped), locked refusal (no commit),
 * ONE undo step per gesture, save/reopen keeps everything, and a stored v6 document reopens with
 * hard cuts + linear fades (SC-008) — loadDocument upgrades to v7.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const segs = () =>
  [...useEditorStore.getState().edl.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);

/** Two whole-source segments abutting exactly (b snaps to a's end at 48 000). */
function twoAbutting() {
  const store = useEditorStore.getState();
  store.addSource(source('a'));
  store.addSource(source('b'));
  return { a: segs()[0], b: segs()[1] };
}

describe('crossfade flow (US1)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('creates a crossfade over an abutting pair by pulling the incoming segment earlier', () => {
    const { b } = twoAbutting();
    const ok = useEditorStore.getState().createCrossfade(0, b.id, 4_800, 'sinusoidal');
    expect(ok).toBe(true);
    expect(segs()[1].positionFrames).toBe(43_200);
    expect(segs()[1].crossfadeCurve).toBe('sinusoidal');

    // The schedule plays the pair as complementary curved fades over the overlap.
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    const out = entries.find((e) => e.sourceFileId === 'a')!;
    const into = entries.find((e) => e.sourceFileId === 'b')!;
    expect(out.fadeOutSeconds).toBeCloseTo(0.1);
    expect(out.fadeOutCurve).toBe('sinusoidal');
    expect(into.fadeInSeconds).toBeCloseTo(0.1);

    // ONE undo step restores position AND curve exactly.
    useEditorStore.getState().undo();
    expect(segs()[1].positionFrames).toBe(48_000);
    expect(segs()[1].crossfadeCurve).toBeUndefined();
    useEditorStore.getState().redo();
    expect(segs()[1].positionFrames).toBe(43_200);
  });

  it('switches among the three curves, each switch one undoable step', () => {
    const { b } = twoAbutting();
    useEditorStore.getState().createCrossfade(0, b.id, 4_800, 'sinusoidal');
    useEditorStore.getState().setCrossfadeCurve(0, b.id, 'logarithmic');
    expect(segs()[1].crossfadeCurve).toBe('logarithmic');
    useEditorStore.getState().setCrossfadeCurve(0, b.id, 'linear');
    expect(segs()[1].crossfadeCurve).toBe('linear');
    useEditorStore.getState().undo();
    expect(segs()[1].crossfadeCurve).toBe('logarithmic');
  });

  it('adjusts the duration, clamped to the shorter segment; removal re-abuts', () => {
    const { b } = twoAbutting();
    useEditorStore.getState().createCrossfade(0, b.id, 4_800, 'sinusoidal');
    useEditorStore.getState().setCrossfadeDuration(0, b.id, 9_600);
    expect(segs()[1].positionFrames).toBe(38_400);
    useEditorStore.getState().setCrossfadeDuration(0, b.id, 500_000); // clamps to 48 000
    expect(segs()[1].positionFrames).toBe(0);
    useEditorStore.getState().removeCrossfade(0, b.id);
    expect(segs()[1].positionFrames).toBe(48_000);
    expect(segs()[1].crossfadeCurve).toBeUndefined();
  });

  it('a locked segment refuses the crossfade with no commit', () => {
    const { a, b } = twoAbutting();
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: a.id });
    useEditorStore.getState().setSelectionLocked(true);
    const undoDepthBefore = useEditorStore.getState().history.past.length;
    const ok = useEditorStore.getState().createCrossfade(0, b.id, 4_800, 'sinusoidal');
    expect(ok).toBe(false);
    expect(segs()[1].positionFrames).toBe(48_000); // unchanged
    expect(useEditorStore.getState().history.past.length).toBe(undoDepthBefore);
  });

  it('fade curves apply to plain fades from the store', () => {
    const { a } = twoAbutting();
    useEditorStore.getState().setSegmentFade(0, a.id, undefined, 9_600);
    useEditorStore.getState().setSegmentFadeCurve(0, a.id, 'out', 'logarithmic');
    expect(segs()[0].fadeOutCurve).toBe('logarithmic');
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries.find((e) => e.sourceFileId === 'a')?.fadeOutCurve).toBe('logarithmic');
  });

  it('save → reopen keeps the crossfade and curves (v7 round-trip through Zod + loadDocument)', () => {
    const { b } = twoAbutting();
    useEditorStore.getState().createCrossfade(0, b.id, 4_800, 'sinusoidal');
    const document = edlDocumentSchema.parse(JSON.parse(serialize(useEditorStore.getState().edl)));
    expect(document.version).toBe(7);

    useEditorStore.getState().newEdit();
    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(segs()[1].crossfadeCurve).toBe('sinusoidal');
    expect(segs()[1].positionFrames).toBe(43_200);
  });

  it('a stored v6 document reopens with hard cuts and linear fades, upgraded to v7 (SC-008)', () => {
    const v6 = edlDocumentSchema.parse({
      version: 6,
      timeline: { sampleRate: 48_000 },
      tracks: [
        {
          id: 't',
          index: 0,
          segments: [
            { id: 's1', sourceFileId: 'f', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 0, fadeOutFrames: 9_600 },
          ],
        },
      ],
    });
    useEditorStore.getState().loadDocument(v6, { id: 'e2', name: 'old', unresolvedSourceIds: [] });
    const edl = useEditorStore.getState().edl;
    expect(edl.version).toBe(7); // loadDocument runs the engine upgrade
    expect(edl.tracks[0].segments[0].crossfadeCurve).toBeUndefined();
    expect(edl.tracks[0].segments[0].fadeOutCurve).toBeUndefined(); // linear
    expect(edl.tracks[0].segments[0].fadeOutFrames).toBe(9_600); // v6 state intact
  });
});
