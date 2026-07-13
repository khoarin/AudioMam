import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { EditToolbar } from '@features/editor/panels/EditToolbar';
import { useEditorStore } from '@features/editor/editorStore';

beforeEach(() => {
  useEditorStore.getState().newEdit();
});

describe('EditTimeline (store-driven)', () => {
  it('shows the empty state when the edit has no segments', () => {
    renderWithProviders(<EditTimeline />);
    expect(screen.getByText(/no audio in this edit/i)).toBeInTheDocument();
  });

  it('renders a segment block after a source is brought in', () => {
    useEditorStore.getState().addSource({ id: 'file-1', durationMs: 1000, sampleRateHz: 48_000 });
    renderWithProviders(<EditTimeline />);
    expect(screen.getByLabelText('Segment file-1')).toBeInTheDocument();
    expect(screen.queryByText(/no audio in this edit/i)).not.toBeInTheDocument();
  });

  it('places a second whole-file segment without overlap (snap forward)', () => {
    const store = useEditorStore.getState();
    store.addSource({ id: 'a', durationMs: 1000, sampleRateHz: 48_000 });
    store.addSource({ id: 'b', durationMs: 1000, sampleRateHz: 48_000 });
    const positions = useEditorStore
      .getState()
      .edl.tracks[0].segments.map((s) => s.positionFrames)
      .sort((x, y) => x - y);
    expect(positions).toEqual([0, 48_000]);
  });
});

describe('EditToolbar — New edit', () => {
  it('clears the working edit (FR-004)', () => {
    useEditorStore.getState().addSource({ id: 'file-1', durationMs: 1000, sampleRateHz: 48_000 });
    renderWithProviders(<EditToolbar />);
    fireEvent.click(screen.getByRole('button', { name: /new edit/i }));
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);
  });
});
