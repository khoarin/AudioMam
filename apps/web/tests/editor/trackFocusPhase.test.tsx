import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { TrackFocusControls } from '@features/editor/panels/TrackFocusControls';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';

const addSource = (id: string) =>
  useEditorStore.getState().addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id });

beforeEach(() => act(() => {
  useEditorStore.getState().newEdit();
  useTransportStore.getState().reset();
}));
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Track focus (US5)', () => {
  it('expands the active track and resets heights (view-only, no EDL change)', async () => {
    const user = userEvent.setup();
    act(() => addSource('a'));
    const before = useEditorStore.getState().edl;
    renderWithProviders(<TrackFocusControls />);

    await user.click(screen.getByRole('button', { name: /expand track/i }));
    expect(useTransportStore.getState().expandedTrackIndex).toBe(0);

    await user.click(screen.getByRole('button', { name: /reset track heights/i }));
    expect(useTransportStore.getState().expandedTrackIndex).toBeNull();
    // The EDL is untouched by a view-only operation.
    expect(useEditorStore.getState().edl).toBe(before);
  });
});

describe('Phase fix (US5)', () => {
  it('shows the fix marker for a detected out-of-phase source and applies a reversible, undoable fix', async () => {
    const user = userEvent.setup();
    act(() => {
      addSource('src-1');
      useEditorStore.getState().setSourcePhase('src-1', true); // simulate detection
    });
    renderWithProviders(<EditTimeline />);

    const fix = await screen.findByRole('button', { name: /fix phase/i });
    await user.click(fix);

    const seg = useEditorStore.getState().edl.tracks[0].segments[0];
    expect(seg.polarityInverted).toBe(true);

    // Undoable (US3) — the flag reverts.
    act(() => useEditorStore.getState().undo());
    expect(useEditorStore.getState().edl.tracks[0].segments[0].polarityInverted).not.toBe(true);
  });

  it('shows no marker for an in-phase source', () => {
    act(() => {
      addSource('src-2');
      useEditorStore.getState().setSourcePhase('src-2', false);
    });
    renderWithProviders(<EditTimeline />);
    expect(screen.queryByRole('button', { name: /fix phase/i })).not.toBeInTheDocument();
  });
});
