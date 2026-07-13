import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { RecordingDialog, type CaptureStatus } from '@features/editor/dialogs/RecordingDialog';
import { formatElapsed } from '@features/editor/hooks/useElapsedSeconds';
import { emptyLivePeaks, toPeaks } from '@features/editor/engine/liveMeter';

/**
 * Spec 028 rework — the recording dialog's professional footer transport (presentational): the right
 * controls show/enable per capture status (idle / recording / paused), the elapsed time renders, and
 * the buttons invoke their handlers. Driven purely by props (the session lives in RecordFlow).
 */

const handlers = () => ({
  onRecord: vi.fn(),
  onPause: vi.fn(),
  onResume: vi.fn(),
  onPlay: vi.fn(),
  onStopPlay: vi.fn(),
  onSave: vi.fn(),
  onDiscard: vi.fn(),
});

const base = {
  open: true as const,
  fileName: 'take-1.wav',
  level: { left: 0, right: 0 },
  peaks: toPeaks(emptyLivePeaks()),
  elapsedSeconds: 0,
  hasCapture: false,
  isPlaying: false,
  deviceId: null,
  onDeviceChange: vi.fn(),
  error: null,
};

const render = (status: CaptureStatus, over: Partial<React.ComponentProps<typeof RecordingDialog>> = {}) => {
  const h = handlers();
  renderWithProviders(<RecordingDialog {...base} {...h} status={status} {...over} />);
  return h;
};

describe('RecordingDialog footer transport', () => {
  it('idle: Record shown; Pause absent; Play and Save disabled', () => {
    render('idle');
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Pause recording' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play recording' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save recording' })).toBeDisabled();
  });

  it('Record calls onRecord', async () => {
    const user = userEvent.setup();
    const h = render('idle');
    await user.click(screen.getByRole('button', { name: 'Record' }));
    expect(h.onRecord).toHaveBeenCalledTimes(1);
  });

  it('recording: Pause shown and calls onPause; device selector disabled', async () => {
    const user = userEvent.setup();
    const h = render('recording', { hasCapture: true });
    expect(screen.queryByRole('button', { name: 'Record' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pause recording' }));
    expect(h.onPause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('combobox', { name: 'Input device' })).toBeDisabled();
  });

  it('paused with capture: Resume + Play + Save available', async () => {
    const user = userEvent.setup();
    const h = render('paused', { hasCapture: true });
    await user.click(screen.getByRole('button', { name: 'Resume recording' }));
    expect(h.onResume).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Play recording' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Save recording' }));
    expect(h.onSave).toHaveBeenCalledTimes(1);
  });

  it('while playing: shows Stop playback and calls onStopPlay', async () => {
    const user = userEvent.setup();
    const h = render('paused', { hasCapture: true, isPlaying: true });
    await user.click(screen.getByRole('button', { name: 'Stop playback' }));
    expect(h.onStopPlay).toHaveBeenCalledTimes(1);
  });

  it('Discard calls onDiscard; elapsed time renders', async () => {
    const user = userEvent.setup();
    const h = render('recording', { hasCapture: true, elapsedSeconds: 75 });
    expect(screen.getByText('1:15')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(h.onDiscard).toHaveBeenCalledTimes(1);
  });

  it('shows both the live waveform and a stereo L/R VU meter', () => {
    render('recording', { hasCapture: true, level: { left: 0.5, right: 0.9 } });
    expect(screen.getByRole('img', { name: 'Live recording waveform' })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Input level, left channel' })).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByRole('meter', { name: 'Input level, right channel' })).toHaveAttribute('aria-valuenow', '90');
  });
});

describe('formatElapsed', () => {
  it('formats seconds as m:ss', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(9)).toBe('0:09');
    expect(formatElapsed(75)).toBe('1:15');
    expect(formatElapsed(605)).toBe('10:05');
  });
});
