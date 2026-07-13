import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';

const engineMock = {
  play: vi.fn(() => Promise.resolve()),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
};
vi.mock('@features/editor/engine/playbackEngine', () => ({
  getPlaybackEngine: () => engineMock,
  createPlaybackEngine: () => engineMock,
}));

const { SelectionControls } = await import('@features/editor/panels/SelectionControls');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');

beforeEach(() => {
  vi.clearAllMocks();
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    // A resolved source so playback is not blocked; sampleRate 48000, 10 s edit.
    useEditorStore.getState().addSource({
      id: 'src-1',
      durationMs: 10_000,
      sampleRateHz: 48_000,
      format: 'pcm_wav',
      name: 'clip.wav',
    });
  });
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('SelectionControls (US4)', () => {
  it('renders nothing without a selection', () => {
    renderWithProviders(<SelectionControls />);
    expect(screen.queryByRole('button', { name: /play from start/i })).not.toBeInTheDocument();
  });

  it('plays the four play-around ranges for the selection', async () => {
    const user = userEvent.setup();
    // Selection 2 s – 5 s at 48 kHz.
    act(() => useTransportStore.getState().setSelection({ inFrames: 96_000, outFrames: 240_000 }));
    renderWithProviders(<SelectionControls />);

    await user.click(screen.getByRole('button', { name: /play from start/i }));
    expect(engineMock.play).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ startFrames: 96_000, stopAtFrames: 240_000 }),
      expect.anything(),
    );

    await user.click(screen.getByRole('button', { name: /play before/i }));
    // ~2 s before start: 96000 - 96000 = 0 → 96000
    expect(engineMock.play).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ startFrames: 0, stopAtFrames: 96_000 }),
      expect.anything(),
    );

    await user.click(screen.getByRole('button', { name: /play after/i }));
    // From the selection end to the end of the track: 240000 → 480000 (10 s edit).
    expect(engineMock.play).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ startFrames: 240_000, stopAtFrames: 480_000 }),
      expect.anything(),
    );

    await user.click(screen.getByRole('button', { name: /play to end/i }));
    expect(engineMock.play).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ startFrames: 96_000, stopAtFrames: 240_000 }),
      expect.anything(),
    );
  });

  it('clears the selection', async () => {
    const user = userEvent.setup();
    act(() => useTransportStore.getState().setSelection({ inFrames: 0, outFrames: 48_000 }));
    renderWithProviders(<SelectionControls />);
    await user.click(screen.getByRole('button', { name: /clear selection/i }));
    expect(useTransportStore.getState().selection).toBeNull();
  });
});
