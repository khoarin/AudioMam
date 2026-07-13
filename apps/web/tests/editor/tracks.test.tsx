import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { addSegmentAtStart, addTrack, newEdit } from '@features/editor/engine/edl';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

const addSource = (id: string, trackIndex?: number) =>
  useEditorStore
    .getState()
    .addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id }, trackIndex);

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Track management (US1)', () => {
  it('adds a track as a new lane and makes it active', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditTimeline />);
    expect(useEditorStore.getState().edl.tracks).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /add track/i }));

    expect(useEditorStore.getState().edl.tracks).toHaveLength(2);
    expect(useTransportStore.getState().activeTrackIndex).toBe(1); // the new lane is active
  });

  it('places a brought-in file on the active track', () => {
    act(() => {
      useEditorStore.getState().addTrack(); // active becomes track 1
      addSource('a'); // no explicit index → active track
    });
    const { tracks } = useEditorStore.getState().edl;
    expect(tracks[0].segments).toHaveLength(0);
    expect(tracks[1].segments[0].sourceFileId).toBe('a');
  });

  it('deletes a populated track and undo restores it with its segments', async () => {
    const user = userEvent.setup();
    act(() => {
      useEditorStore.getState().addTrack();
      addSource('a', 1);
    });
    renderWithProviders(<EditTimeline />);
    const before = useEditorStore.getState().edl;

    const deleteButtons = screen.getAllByRole('button', { name: /delete track/i });
    await user.click(deleteButtons[1]); // delete the second lane (holds 'a')

    expect(useEditorStore.getState().edl.tracks).toHaveLength(1);
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);

    act(() => useEditorStore.getState().undo());
    expect(useEditorStore.getState().edl).toEqual(before);
  });

  it('never leaves a zero-track edit when the last lane is deleted', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditTimeline />);
    await user.click(screen.getByRole('button', { name: /delete track/i }));
    expect(useEditorStore.getState().edl.tracks).toHaveLength(1);
  });

  it('schedules segments from every lane for playback (multitrack mix)', () => {
    let edl = addTrack(newEdit());
    edl = addSegmentAtStart(edl, { id: 's0', sourceFileId: 'f0', sourceInFrames: 0, sourceOutFrames: 48_000 }, 0);
    edl = addSegmentAtStart(edl, { id: 's1', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 48_000 }, 1);
    const { entries } = buildSchedule(edl, 0, 1);
    // Both lanes contribute an entry that starts at time 0 (they sound simultaneously).
    expect(entries.filter((e) => e.whenSeconds === 0).map((e) => e.trackIndex).sort()).toEqual([0, 1]);
  });

  it('clicking a lane header sets it as the active track', async () => {
    const user = userEvent.setup();
    act(() => useEditorStore.getState().addTrack()); // 2 lanes; active = 1
    renderWithProviders(<EditTimeline />);
    expect(useTransportStore.getState().activeTrackIndex).toBe(1);

    // Pointer-down on the first lane's header selects it.
    await user.pointer({ keys: '[MouseLeft]', target: screen.getByText('Track 1') });
    expect(useTransportStore.getState().activeTrackIndex).toBe(0);
  });
});
