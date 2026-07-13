import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { TrackLevels } from '@features/editor/panels/TrackLevels';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { parse, serialize } from '@features/editor/engine/edl';
import { trackOutputGains } from '@features/editor/engine/playbackSchedule';

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('Per-track levels (US5)', () => {
  it('setting the output level lowers that lane playback gain and is undoable', () => {
    renderWithProviders(<TrackLevels trackIndex={0} trackName="Track 1" />);
    const before = useEditorStore.getState().edl;

    const output = screen.getByRole('slider', { name: /output level/i });
    fireEvent.change(output, { target: { value: '-6' } });

    const track = useEditorStore.getState().edl.tracks[0];
    expect(track.outputLevelDb).toBe(-6);
    expect(trackOutputGains(useEditorStore.getState().edl).get(0)).toBeCloseTo(0.5012, 3);

    act(() => useEditorStore.getState().undo());
    expect(useEditorStore.getState().edl).toEqual(before); // exact prior state restored
  });

  it('stores the input level as the track default without affecting playback gain', () => {
    renderWithProviders(<TrackLevels trackIndex={0} trackName="Track 1" />);
    const input = screen.getByRole('slider', { name: /input level/i });
    fireEvent.change(input, { target: { value: '-12' } });

    expect(useEditorStore.getState().edl.tracks[0].inputLevelDb).toBe(-12);
    expect(trackOutputGains(useEditorStore.getState().edl).get(0)).toBe(1); // output unchanged
  });

  it('preserves both level defaults across a save + reopen (serialize/parse round-trip)', () => {
    act(() => {
      useEditorStore.getState().setTrackOutputLevel(0, -3);
      useEditorStore.getState().setTrackInputLevel(0, -9);
    });
    const saved = serialize(useEditorStore.getState().edl);
    const reopened = parse(saved);
    expect(reopened.tracks[0].outputLevelDb).toBe(-3);
    expect(reopened.tracks[0].inputLevelDb).toBe(-9);
  });
});
