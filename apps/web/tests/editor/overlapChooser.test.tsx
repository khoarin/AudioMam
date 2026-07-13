import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { OverlapChooser } from '@features/editor/dialogs/OverlapChooser';

/**
 * Sprint 22 US5 (T059) — the inline overlap chooser (clarification Q5: no mode, no modifier): a
 * single-segment gesture whose INTENT overlaps parks `pendingOverlap` (the timeline stays legal —
 * the segment sits at today's snap); the chooser converts it — Overwrite clears the covered region,
 * Crossfade joins a simple pair, Keep/cancel leaves the snap. Locked targets refuse; multi-segment
 * group gestures never surface the chooser (they keep the whole-group snap).
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const segs = () =>
  [...useEditorStore.getState().edl.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);

/** Two abutting whole-source segments (a: 0–48 000, b: 48 000–96 000). */
function twoSegments() {
  const store = useEditorStore.getState();
  store.addSource(source('a'));
  store.addSource(source('b'));
  return { a: segs()[0], b: segs()[1] };
}

describe('overlap intent parking (store)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('a single-segment move commit whose intent overlaps parks pendingOverlap; the timeline stays legal', () => {
    const { b } = twoSegments();
    useEditorStore.getState().commitPlacement(0, b.id, 36_000); // intent: onto a's tail

    const pending = useEditorStore.getState().pendingOverlap;
    expect(pending).toEqual({ trackIndex: 0, segmentId: b.id, targetPositionFrames: 36_000 });
    expect(segs()[1].positionFrames).toBe(48_000); // still at the legal snap — nothing destructive yet
  });

  it('a commit with no overlap clears any pending state and does nothing else', () => {
    const { b } = twoSegments();
    useEditorStore.getState().commitPlacement(0, b.id, 120_000);
    expect(useEditorStore.getState().pendingOverlap).toBeNull();
  });

  it("resolveOverlap('overwrite') clears the covered region as ONE undo step", () => {
    const { b } = twoSegments();
    useEditorStore.getState().commitPlacement(0, b.id, 36_000);
    useEditorStore.getState().resolveOverlap('overwrite');

    expect(useEditorStore.getState().pendingOverlap).toBeNull();
    expect(segs()[1].positionFrames).toBe(36_000);
    const a = segs()[0];
    expect(a.positionFrames + (a.sourceOutFrames - a.sourceInFrames)).toBe(36_000); // tail cleared

    useEditorStore.getState().undo(); // ONE step restores both
    expect(segs()[1].positionFrames).toBe(48_000);
  });

  it("resolveOverlap('crossfade') joins the pair with the default curve", () => {
    const { b } = twoSegments();
    useEditorStore.getState().commitPlacement(0, b.id, 43_200);
    useEditorStore.getState().resolveOverlap('crossfade');

    expect(segs()[1].positionFrames).toBe(43_200);
    expect(segs()[1].crossfadeCurve).toBe('sinusoidal');
  });

  it("resolveOverlap('cancel') keeps the legal snap and just closes", () => {
    const { b } = twoSegments();
    const undoDepth = useEditorStore.getState().history.past.length;
    useEditorStore.getState().commitPlacement(0, b.id, 36_000);
    useEditorStore.getState().resolveOverlap('cancel');

    expect(useEditorStore.getState().pendingOverlap).toBeNull();
    expect(segs()[1].positionFrames).toBe(48_000);
    expect(useEditorStore.getState().history.past.length).toBe(undoDepth);
  });

  it('a locked underlying segment refuses Overwrite (pending clears, nothing removed)', () => {
    const { a, b } = twoSegments();
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: a.id });
    useEditorStore.getState().setSelectionLocked(true);
    useEditorStore.getState().commitPlacement(0, b.id, 36_000);
    useEditorStore.getState().resolveOverlap('overwrite');

    expect(segs()[0].locked).toBe(true);
    expect(segs()[1].positionFrames).toBe(48_000); // untouched
  });
});

describe('OverlapChooser (component)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('renders Crossfade / Overwrite / Keep for a simple pair and resolves by click', async () => {
    const { b } = twoSegments();
    useEditorStore.getState().commitPlacement(0, b.id, 36_000);
    render(<OverlapChooser />);

    expect(screen.getByRole('dialog', { name: /existing audio/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /overwrite/i }));
    expect(segs()[1].positionFrames).toBe(36_000);
    expect(useEditorStore.getState().pendingOverlap).toBeNull();
  });

  it('disables Crossfade for an interior overlap and Escape cancels', async () => {
    const store = useEditorStore.getState();
    store.addSource(source('long')); // 48 000 frames
    store.addSource({ id: 'short', durationMs: 250, sampleRateHz: 48_000, name: 'short' }); // 12 000 frames
    const mover = segs()[1];
    // Interior intent: [12 000, 24 000) sits fully INSIDE the first segment — not a simple pair.
    useEditorStore.getState().commitPlacement(0, mover.id, 12_000);
    render(<OverlapChooser />);

    expect(screen.getByRole('button', { name: /crossfade/i })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(useEditorStore.getState().pendingOverlap).toBeNull();
    expect(segs()[1].positionFrames).toBe(48_000); // the legal snap kept
  });

  it('renders nothing when no overlap is pending', () => {
    render(<OverlapChooser />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
