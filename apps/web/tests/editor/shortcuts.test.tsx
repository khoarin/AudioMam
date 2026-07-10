import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/EditTimeline';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { useSelectionStore } from '@features/editor/selectionStore';

const addSource = (id: string, trackIndex?: number) =>
  useEditorStore
    .getState()
    .addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id }, trackIndex);

const renderEditor = () => {
  const { container } = renderWithProviders(<EditTimeline />);
  return container.querySelector('section') as HTMLElement;
};

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Editor keyboard shortcuts (US4)', () => {
  it('Shift+T adds a track (same as the pointer control)', () => {
    const section = renderEditor();
    expect(useEditorStore.getState().edl.tracks).toHaveLength(1);
    fireEvent.keyDown(section, { key: 'T', shiftKey: true });
    expect(useEditorStore.getState().edl.tracks).toHaveLength(2);
  });

  it('Ctrl+A selects all segments; Escape clears', () => {
    act(() => {
      addSource('a', 0);
      addSource('b', 0);
    });
    const section = renderEditor();

    fireEvent.keyDown(section, { key: 'a', ctrlKey: true });
    expect(useSelectionStore.getState().selected).toHaveLength(2);

    fireEvent.keyDown(section, { key: 'Escape' });
    expect(useSelectionStore.getState().selected).toHaveLength(0);
  });

  it('Shift+Delete removes the active track', () => {
    act(() => useEditorStore.getState().addTrack()); // active becomes track 1
    const section = renderEditor();
    expect(useTransportStore.getState().activeTrackIndex).toBe(1);
    fireEvent.keyDown(section, { key: 'Delete', shiftKey: true });
    expect(useEditorStore.getState().edl.tracks).toHaveLength(1);
  });

  it('ArrowRight nudges the selection by the fine increment (≈10 ms), undoable', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    const ref = { trackIndex: 0, segmentId: useEditorStore.getState().edl.tracks[0].segments[0].id };
    act(() => useSelectionStore.getState().selectOnly(ref));

    fireEvent.keyDown(section, { key: 'ArrowRight' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].positionFrames).toBe(480); // 10 ms @ 48k

    fireEvent.keyDown(section, { key: 'ArrowRight', shiftKey: true });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].positionFrames).toBe(480 + 48_000); // +1 s coarse

    act(() => useEditorStore.getState().undo());
    expect(useEditorStore.getState().edl.tracks[0].segments[0].positionFrames).toBe(480);
  });

  it('does not fire when the event originates outside the editor section', () => {
    renderEditor();
    const tracksBefore = useEditorStore.getState().edl.tracks.length;
    fireEvent.keyDown(document.body, { key: 'T', shiftKey: true });
    expect(useEditorStore.getState().edl.tracks).toHaveLength(tracksBefore); // no add
  });
});
