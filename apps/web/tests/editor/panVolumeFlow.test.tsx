import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { buildSchedule } from '@features/editor/engine/playbackSchedule';

/**
 * Sprint 21 US4 (T034) — per-segment pan (equal-power, center default) + volume (the SAME `gainDb`
 * attribute as US1). One undo step each; locked refused; mono sources are placed via the schedule.
 */

const source = (id: string, channels = 2) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id, channels });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];
const selectFirst = () => {
  const s = seg0();
  useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
  return s;
};

describe('editor pan & volume (US4)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useSelectionStore.getState().reset();
  });

  it('pans a segment hard-L; the schedule carries the pan; center is the default; undoable', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    expect(seg0().pan).toBeUndefined(); // default center

    useEditorStore.getState().setSelectionPan(-1);
    expect(seg0().pan).toBe(-1);
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries[0].pan).toBe(-1); // hard-L reaches the engine (right channel silenced)

    useEditorStore.getState().undo();
    expect(seg0().pan).toBeUndefined();
  });

  it('pan survives save/reopen', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionPan(0.5);
    const document = JSON.parse(JSON.stringify(useEditorStore.getState().edl));
    useEditorStore.getState().newEdit();
    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(seg0().pan).toBe(0.5);
  });

  it('volume routes through the SAME gainDb attribute as US1 gain (one source of truth)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionGain(-6); // the volume control calls this same action
    expect(seg0().gainDb).toBe(-6);
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries[0].gainDb).toBe(-6);
  });

  it('a MONO source still receives a pan value — placed in the field, not silenced', () => {
    useEditorStore.getState().addSource(source('m', 1));
    selectFirst();
    useEditorStore.getState().setSelectionPan(-1);
    const { entries } = buildSchedule(useEditorStore.getState().edl, 0, 1);
    expect(entries[0].pan).toBe(-1); // the engine's StereoPannerNode places mono equal-power
  });

  it('a locked segment refuses pan and volume (nothing committed)', () => {
    useEditorStore.getState().addSource(source('a'));
    selectFirst();
    useEditorStore.getState().setSelectionLocked(true);
    useEditorStore.getState().setSelectionPan(-1);
    useEditorStore.getState().setSelectionGain(-6);
    expect(seg0().pan).toBeUndefined();
    expect(seg0().gainDb).toBeUndefined();
  });
});
