import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { ZoomControls } from '@features/editor/panels/ZoomControls';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { DEFAULT_PX_PER_SECOND } from '@features/editor/transportStore';

beforeEach(() => act(() => {
  useEditorStore.getState().newEdit();
  useTransportStore.getState().reset();
  useTransportStore.getState().setPxPerSecond(DEFAULT_PX_PER_SECOND);
}));
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('ZoomControls (US2)', () => {
  it('zooms in and out, changing the horizontal scale', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ZoomControls getViewportWidth={() => 800} />);

    await user.click(screen.getByRole('button', { name: /zoom in/i }));
    expect(useTransportStore.getState().pxPerSecond).toBeGreaterThan(DEFAULT_PX_PER_SECOND);

    await user.click(screen.getByRole('button', { name: /zoom out/i }));
    expect(useTransportStore.getState().pxPerSecond).toBeCloseTo(DEFAULT_PX_PER_SECOND, 5);
  });

  it('fit-all scales the whole edit to the viewport width', async () => {
    const user = userEvent.setup();
    act(() =>
      useEditorStore.getState().addSource({
        id: 'a',
        durationMs: 10_000, // 10 s edit
        sampleRateHz: 48_000,
        format: 'pcm_wav',
        name: 'a',
      }),
    );
    renderWithProviders(<ZoomControls getViewportWidth={() => 1000} />);

    await user.click(screen.getByRole('button', { name: /fit all/i }));
    // 1000px / 10s = 100 px/s.
    expect(useTransportStore.getState().pxPerSecond).toBeCloseTo(100, 0);
  });
});
