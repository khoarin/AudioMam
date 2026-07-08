import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import i18n from '@i18n';
import type { FileEntry } from '@lib/apiClient';
import { usePreviewStore } from '@features/catalog/browser/previewStore';
import { PreviewBar } from '@features/catalog/browser/PreviewBar';
import { PreviewButton } from '@features/catalog/browser/PreviewButton';
import { startPlayback } from '@features/catalog/browser/audio/previewEngine';

/**
 * Sprint 9 T041 (US3) — preview controller: single active preview (starting another stops the
 * first), play/pause/resume/stop transitions with a visible position (no seeking this sprint),
 * clearly unavailable for entries without media (FR-015/FR-016).
 */

vi.mock('@features/catalog/browser/audio/previewEngine', () => ({
  startPlayback: vi.fn(() => ({
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
  })),
}));

const startPlaybackMock = vi.mocked(startPlayback);

function fileWith(name: string, media: boolean): FileEntry {
  return {
    id: `id-${name}`,
    folderId: 'f',
    name,
    title: null,
    ownerId: 'u',
    groupId: 'g',
    categoryId: 'c',
    statusId: 's',
    media: media
      ? {
          format: 'pcm_wav',
          durationMs: 5000,
          sampleRateHz: 48000,
          channels: 2,
          bitDepth: 16,
          bitRateKbps: null,
          sizeBytes: 960044,
          sourceFileName: `${name}.wav`,
        }
      : null,
  };
}

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);
}

describe('previewStore + PreviewBar', () => {
  beforeEach(() => {
    usePreviewStore.getState().stop();
    startPlaybackMock.mockClear();
  });

  it('starting a second preview stops the first (single active preview)', () => {
    const first = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn() };
    const second = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn() };
    startPlaybackMock.mockReturnValueOnce(first).mockReturnValueOnce(second);

    usePreviewStore.getState().play(fileWith('a', true));
    usePreviewStore.getState().play(fileWith('b', true));

    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(usePreviewStore.getState().current?.file.name).toBe('b');
    expect(usePreviewStore.getState().current?.status).toBe('playing');
  });

  it('pause, resume and stop drive the playback and the state', () => {
    const playback = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn() };
    startPlaybackMock.mockReturnValueOnce(playback);
    const store = usePreviewStore.getState;

    store().play(fileWith('a', true));
    store().pause();
    expect(playback.pause).toHaveBeenCalled();
    expect(store().current?.status).toBe('paused');

    store().resume();
    expect(playback.resume).toHaveBeenCalled();
    expect(store().current?.status).toBe('playing');

    store().stop();
    expect(playback.stop).toHaveBeenCalled();
    expect(store().current).toBeNull();
  });

  it('ignores play for entries without media', () => {
    usePreviewStore.getState().play(fileWith('empty', false));

    expect(startPlaybackMock).not.toHaveBeenCalled();
    expect(usePreviewStore.getState().current).toBeNull();
  });

  it('PreviewBar shows the playing file with controls and an advancing position', async () => {
    startPlaybackMock.mockImplementationOnce((_file, callbacks) => {
      callbacks.onPosition(2000);
      return { pause: vi.fn(), resume: vi.fn(), stop: vi.fn() };
    });
    renderWithI18n(<PreviewBar />);

    usePreviewStore.getState().play(fileWith('a', true));

    expect(await screen.findByText('a')).toBeInTheDocument();
    expect(screen.getByText('00:02 / 00:05')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause|tạm dừng/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /stop|dừng/i })).toBeInTheDocument();
  });

  it('PreviewButton is disabled with an accessible label for empty entries', async () => {
    renderWithI18n(<PreviewButton file={fileWith('empty', false)} />);

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleName(/no audio|chưa có âm thanh/i);
  });

  it('PreviewButton starts playback for media-bearing entries', async () => {
    const user = userEvent.setup();
    renderWithI18n(<PreviewButton file={fileWith('a', true)} />);

    await user.click(screen.getByRole('button'));

    expect(startPlaybackMock).toHaveBeenCalledTimes(1);
    expect(usePreviewStore.getState().current?.file.name).toBe('a');
  });
});
