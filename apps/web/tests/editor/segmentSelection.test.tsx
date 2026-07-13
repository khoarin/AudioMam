import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { useSelectionStore } from '@features/editor/selectionStore';

const addSource = (id: string, trackIndex?: number) =>
  useEditorStore
    .getState()
    .addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id }, trackIndex);

const segEl = (name: string) => screen.getByRole('slider', { name: new RegExp(`segment ${name}`, 'i') });

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Segment selection (US2)', () => {
  it('clicking a segment selects it (selected color) and sets its lane active', async () => {
    const user = userEvent.setup();
    act(() => {
      useEditorStore.getState().addTrack(); // lane 1
      addSource('a', 1);
    });
    renderWithProviders(<EditTimeline />);

    await user.click(segEl('a'));

    expect(segEl('a')).toHaveAttribute('data-selected', 'true');
    expect(useSelectionStore.getState().selected).toEqual([{ trackIndex: 1, segmentId: expect.any(String) }]);
    expect(useTransportStore.getState().activeTrackIndex).toBe(1);
  });

  it('modifier-click builds a multi-selection', async () => {
    const user = userEvent.setup();
    act(() => {
      addSource('a', 0);
      addSource('b', 0);
    });
    renderWithProviders(<EditTimeline />);

    await user.click(segEl('a'));
    await user.keyboard('{Control>}');
    await user.click(segEl('b'));
    await user.keyboard('{/Control}');

    expect(useSelectionStore.getState().selected).toHaveLength(2);
    expect(segEl('a')).toHaveAttribute('data-selected', 'true');
    expect(segEl('b')).toHaveAttribute('data-selected', 'true');
  });

  it('clicking empty lane space clears the selection', async () => {
    const user = userEvent.setup();
    act(() => addSource('a', 0));
    renderWithProviders(<EditTimeline />);
    await user.click(segEl('a'));
    expect(useSelectionStore.getState().selected).toHaveLength(1);

    // Pointer-down on the empty area of the lane (not on the segment) clears the selection.
    const lane = document.querySelector('[data-slot="track-lane-area"]') as HTMLElement;
    await user.pointer({ keys: '[MouseLeft]', target: lane });
    expect(useSelectionStore.getState().selected).toHaveLength(0);
  });

  it('a within-track drag onto a neighbour snaps and is undoable (media unchanged)', () => {
    // Two segments A@0, B@48000 (contiguous). Move B onto A's start → snaps back to 48000.
    act(() => {
      addSource('a', 0);
      addSource('b', 0);
    });
    const before = useEditorStore.getState().edl;
    const bId = before.tracks[0].segments[1].id;

    act(() => useEditorStore.getState().moveSegmentToTrack(0, bId, 0, 10_000)); // would overlap A
    const b = useEditorStore.getState().edl.tracks[0].segments.find((s) => s.id === bId);
    expect(b?.positionFrames).toBe(48_000); // snapped, not overlapping

    act(() => useEditorStore.getState().undo());
    expect(useEditorStore.getState().edl).toEqual(before); // exact prior state
  });
});
