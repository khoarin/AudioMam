import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';

const engineMock = {
  play: vi.fn(() => Promise.resolve()),
  scrub: vi.fn(() => Promise.resolve()),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
};
vi.mock('@features/editor/engine/playbackEngine', () => ({
  getPlaybackEngine: () => engineMock,
  createPlaybackEngine: () => engineMock,
}));

const { EditTimeline } = await import('@features/editor/EditTimeline');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore, DEFAULT_PX_PER_SECOND } = await import('@features/editor/transportStore');

beforeEach(() => {
  vi.clearAllMocks();
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useTransportStore.getState().setPxPerSecond(DEFAULT_PX_PER_SECOND);
    useEditorStore.getState().addSource({
      id: 'a',
      durationMs: 10_000,
      sampleRateHz: 48_000,
      format: 'pcm_wav',
      name: 'a',
    });
  });
});
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Scrub (US2 / FR-009)', () => {
  it('drag on the ruler moves the playhead to follow the pointer and auditions', () => {
    renderWithProviders(<EditTimeline />);
    const ruler = screen.getByRole('img', { name: /timeline ruler/i });

    fireEvent.pointerDown(ruler, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(ruler, { clientX: 200, pointerId: 1 });

    // 200px at 50 px/s = 4 s = 192000 frames (jsdom rect.left = 0).
    expect(useTransportStore.getState().playheadFrames).toBe(192_000);
    expect(engineMock.scrub).toHaveBeenCalled();

    fireEvent.pointerUp(ruler, { pointerId: 1 });
  });
});
