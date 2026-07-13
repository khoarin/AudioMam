import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useClipboardStore } from '@features/editor/clipboardStore';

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

describe('Editor editing shortcuts (Sprint 18 — US1/US2)', () => {
  const selectFirst = () => {
    const s = useEditorStore.getState().edl.tracks[0].segments[0];
    act(() => useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id }));
    return s;
  };

  it('Ctrl+C copies the selection (edit unchanged, clipboard filled)', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    selectFirst();
    fireEvent.keyDown(section, { key: 'c', ctrlKey: true });
    expect(useClipboardStore.getState().hasContent()).toBe(true);
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1);
  });

  it('Ctrl+X cuts, Ctrl+V pastes at the playhead', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    selectFirst();
    fireEvent.keyDown(section, { key: 'x', ctrlKey: true });
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);

    act(() => useTransportStore.getState().seek(96_000));
    fireEvent.keyDown(section, { key: 'v', ctrlKey: true });
    const segs = useEditorStore.getState().edl.tracks[0].segments;
    expect(segs).toHaveLength(1);
    expect(segs[0].positionFrames).toBe(96_000);
  });

  it('Delete removes the current selection', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    selectFirst();
    fireEvent.keyDown(section, { key: 'Delete' });
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);
  });

  it('Ctrl+K splits the segment under the playhead on the active track', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    act(() => useTransportStore.getState().seek(24_000)); // inside the 48 000-frame segment
    fireEvent.keyDown(section, { key: 'k', ctrlKey: true });
    const segs = useEditorStore.getState().edl.tracks[0].segments;
    expect(segs).toHaveLength(2);
  });

  it('editing shortcuts do not fire from outside the editor section', () => {
    act(() => addSource('a', 0));
    renderEditor();
    selectFirst();
    fireEvent.keyDown(document.body, { key: 'x', ctrlKey: true });
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1); // no cut
    expect(useClipboardStore.getState().hasContent()).toBe(false);
  });
});

describe('Editor gain shortcuts (Sprint 21 — US1)', () => {
  const selectFirst = () => {
    const s = useEditorStore.getState().edl.tracks[0].segments[0];
    act(() => useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id }));
    return s;
  };

  it('] nudges the selection gain +1 dB and [ nudges −1 dB (same action as the pointer control)', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    selectFirst();
    fireEvent.keyDown(section, { key: ']' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].gainDb).toBe(1);
    fireEvent.keyDown(section, { key: ']' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].gainDb).toBe(2);
    fireEvent.keyDown(section, { key: '[' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].gainDb).toBe(1);
  });

  it('gain shortcuts do nothing with no selection', () => {
    act(() => addSource('a', 0));
    const section = renderEditor();
    fireEvent.keyDown(section, { key: ']' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].gainDb).toBeUndefined();
  });

  it('gain shortcuts do not fire from outside the editor section (flag/focus guard)', () => {
    act(() => addSource('a', 0));
    renderEditor();
    selectFirst();
    fireEvent.keyDown(document.body, { key: ']' });
    expect(useEditorStore.getState().edl.tracks[0].segments[0].gainDb).toBeUndefined();
  });
});
