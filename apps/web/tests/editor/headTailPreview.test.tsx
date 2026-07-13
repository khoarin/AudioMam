import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { PREVIEW_WINDOW_SECONDS, headTailRange } from '@features/editor/engine/headTailPreview';

/**
 * Sprint 19 (feature 027) T046 (US5) — head/tail preview: the pure range math and the SegmentActions
 * buttons that audition a segment's start/end via the Sprint-16 `playRange`. Written test-first (VIII).
 */

let started: { startFrames: number } | null = null;
const engineMock = {
  play: vi.fn((_edl, _resolve, opts: { startFrames: number }) => {
    started = { startFrames: opts.startFrames };
    return Promise.resolve();
  }),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
};
vi.mock('@features/editor/engine/playbackEngine', () => ({
  getPlaybackEngine: () => engineMock,
  createPlaybackEngine: () => engineMock,
}));

const { SegmentActions } = await import('@features/editor/panels/SegmentActions');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useSelectionStore } = await import('@features/editor/selectionStore');
const { useTransportStore } = await import('@features/editor/transportStore');

describe('headTailRange (pure)', () => {
  const seg = { positionFrames: 0, sourceInFrames: 0, sourceOutFrames: 48_000 }; // length 48000, ends at 48000

  it('returns the leading window for the head', () => {
    expect(headTailRange(seg, 'head', 24_000)).toEqual({ startFrames: 0, endFrames: 24_000 });
  });

  it('returns the trailing window for the tail', () => {
    expect(headTailRange(seg, 'tail', 24_000)).toEqual({ startFrames: 24_000, endFrames: 48_000 });
  });

  it('plays the whole segment when it is shorter than the window', () => {
    const shortSeg = { positionFrames: 0, sourceInFrames: 0, sourceOutFrames: 6_000 }; // length 6000
    expect(headTailRange(shortSeg, 'head', 24_000)).toEqual({ startFrames: 0, endFrames: 6_000 });
    expect(headTailRange(shortSeg, 'tail', 24_000)).toEqual({ startFrames: 0, endFrames: 6_000 });
  });
});

describe('SegmentActions head/tail preview (US5)', () => {
  beforeEach(() => {
    started = null;
    vi.clearAllMocks();
    act(() => {
      useEditorStore.getState().newEdit();
      useTransportStore.getState().reset();
      useSelectionStore.getState().reset();
    });
  });

  afterEach(() => act(() => useEditorStore.getState().newEdit()));

  it('auditions the segment head and tail via playRange', async () => {
    const user = userEvent.setup();
    act(() => useEditorStore.getState().addSource({ id: 's1', durationMs: 10_000, sampleRateHz: 48_000, name: 'clip' }));
    const seg = useEditorStore.getState().edl.tracks[0].segments[0]; // position 0, length 480000
    act(() => useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: seg.id }));
    renderWithProviders(<SegmentActions />);

    const window = Math.round(PREVIEW_WINDOW_SECONDS * 48_000); // 96000

    await user.click(screen.getByRole('button', { name: 'Preview start' }));
    expect(started?.startFrames).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Preview end' }));
    expect(started?.startFrames).toBe(480_000 - window);
  });
});
