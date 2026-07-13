import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';

/** Capture the callbacks the engine is started with so we can simulate the playhead clock. */
let started: { startFrames: number; rate: 1 | 2 } | null = null;
let captured: { onPositionFrames: (f: number) => void; onEnded: () => void } | null = null;
const engineMock = {
  play: vi.fn((_edl, _resolve, opts, callbacks) => {
    started = { startFrames: opts.startFrames, rate: opts.rate };
    captured = callbacks;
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

const { TransportBar } = await import('@features/editor/panels/TransportBar');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');

const addResolvedSource = () =>
  useEditorStore.getState().addSource({
    id: 'src-1',
    durationMs: 2000,
    sampleRateHz: 48000,
    format: 'pcm_wav',
    name: 'clip.wav',
  });

beforeEach(() => {
  started = null;
  captured = null;
  vi.clearAllMocks();
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  });
});

afterEach(() => {
  act(() => useEditorStore.getState().newEdit());
});

describe('TransportBar (US1)', () => {
  it('play → pause toggles state and drives the engine', async () => {
    const user = userEvent.setup();
    act(() => addResolvedSource());
    renderWithProviders(<TransportBar />);

    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(engineMock.play).toHaveBeenCalledTimes(1);
    // Now showing Pause.
    const pause = await screen.findByRole('button', { name: 'Pause' });
    await user.click(pause);
    expect(engineMock.pause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('Stop returns the playhead to the play-start point', async () => {
    const user = userEvent.setup();
    act(() => addResolvedSource());
    renderWithProviders(<TransportBar />);

    act(() => useTransportStore.getState().seek(3000)); // play-start = 3000
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(started?.startFrames).toBe(3000);

    // Simulate the audio clock advancing the playhead.
    act(() => captured?.onPositionFrames(4000));
    expect(useTransportStore.getState().playheadFrames).toBe(4000);

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(engineMock.stop).toHaveBeenCalled();
    expect(useTransportStore.getState().playheadFrames).toBe(3000); // back to play-start
  });

  it('returns the playhead to 0 when playback finishes with no selection', async () => {
    const user = userEvent.setup();
    act(() => addResolvedSource());
    renderWithProviders(<TransportBar />);

    await user.click(screen.getByRole('button', { name: 'Play' }));
    act(() => captured?.onPositionFrames(90_000)); // clock advances near the end
    expect(useTransportStore.getState().playheadFrames).toBe(90_000);

    act(() => captured?.onEnded()); // playback finishes
    expect(useTransportStore.getState().playheadFrames).toBe(0); // back to start (no selection)
  });

  it('returns the playhead to the selection start when playback finishes with a selection', async () => {
    const user = userEvent.setup();
    act(() => addResolvedSource());
    act(() => useTransportStore.getState().setSelection({ inFrames: 24_000, outFrames: 60_000 }));
    renderWithProviders(<TransportBar />);

    await user.click(screen.getByRole('button', { name: 'Play' }));
    act(() => captured?.onPositionFrames(58_000));
    act(() => captured?.onEnded());
    expect(useTransportStore.getState().playheadFrames).toBe(24_000); // selection start
  });

  it('toggles playback speed between 1× and 2×', async () => {
    const user = userEvent.setup();
    act(() => addResolvedSource());
    renderWithProviders(<TransportBar />);

    expect(screen.getByRole('button', { name: /playback speed/i })).toHaveTextContent('1×');
    await user.click(screen.getByRole('button', { name: /playback speed/i }));
    expect(screen.getByRole('button', { name: /playback speed/i })).toHaveTextContent('2×');
    expect(useTransportStore.getState().rate).toBe(2);
  });

  it('blocks playback when a source is unresolved (FR-025)', async () => {
    const user = userEvent.setup();
    act(() => {
      addResolvedSource();
      useEditorStore.setState({ unresolvedSourceIds: ['src-1'] });
    });
    renderWithProviders(<TransportBar />);

    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toBeDisabled();
    await user.click(play).catch(() => undefined);
    expect(engineMock.play).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(/blocked/i);
  });
});
