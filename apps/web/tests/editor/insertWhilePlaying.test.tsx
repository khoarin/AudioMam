import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';
import { useSelectionStore } from '@features/editor/selectionStore';

/**
 * T029 — US4 insert-while-playing (spec 030, FR-013): while the timeline plays, an insert lands at
 * an EXPLICIT, STABLE anchor — the drop position semantics for drag-in (Sprint 15's earliest-free
 * placement on the dropped lane), or the CURRENT SELECTION for a menu insert — never the moving
 * playhead. The transport keeps playing (no stop/restart), the no-overlap/snap rule is identical to
 * the stopped case, and every insert is one undo step.
 */

const SR = 48_000;

/** A 2 s source segment on track 0 (frames [0, 2 s)); track 1 empty. */
function seedEdit(): void {
  act(() => {
    useEditorStore.getState().newEdit();
    useEditorStore.getState().addTrack();
    useEditorStore
      .getState()
      .addSource({ id: 'src-1', durationMs: 2000, sampleRateHz: SR, name: 'a.wav', format: 'pcm_wav' }, 0);
  });
}

const track = (i: number) => useEditorStore.getState().edl.tracks[i];

beforeEach(seedEdit);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('US4 — inserts land at a stable anchor while the transport keeps playing', () => {
  it('drag-in during playback lands on the dropped lane (not the moving playhead) and playback continues', () => {
    act(() => {
      useTransportStore.getState().seek(0);
      useTransportStore.getState().setStatus('playing');
      useTransportStore.getState().setPlayhead(3 * SR); // the playhead is moving
      useEditorStore
        .getState()
        .addSource({ id: 'src-2', durationMs: 1000, sampleRateHz: SR, name: 'b.wav', format: 'pcm_wav' }, 1);
    });
    // Sprint-15 drag-in anchor: the dropped lane's earliest free position — NOT the playhead.
    expect(track(1).segments).toHaveLength(1);
    expect(track(1).segments[0].positionFrames).toBe(0);
    expect(useTransportStore.getState().status).toBe('playing'); // no stop-restart
    // One undo step removes it.
    act(() => useEditorStore.getState().undo());
    expect(track(1).segments).toHaveLength(0);
  });

  it('a menu paste during playback anchors at the CURRENT SELECTION, never the moving playhead', () => {
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: track(0).segments[0].id }] });
      useEditorStore.getState().copySelection();
      useTransportStore.getState().setSelection({ inFrames: 4 * SR, outFrames: 5 * SR });
      useTransportStore.getState().setStatus('playing');
      useTransportStore.getState().setPlayhead(Math.round(2.7 * SR)); // moving playhead elsewhere
      useEditorStore.getState().paste();
    });
    const segs = [...track(0).segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs).toHaveLength(2);
    expect(segs[1].positionFrames).toBe(4 * SR); // the selection start — stable, explicit
    expect(useTransportStore.getState().status).toBe('playing');
    act(() => useEditorStore.getState().undo());
    expect(track(0).segments).toHaveLength(1); // one undo step
  });

  it('a menu paste during playback with no selection anchors at the stable play-start point', () => {
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: track(0).segments[0].id }] });
      useEditorStore.getState().copySelection();
      useTransportStore.getState().seek(3 * SR); // play starts here — a stable anchor
      useTransportStore.getState().setStatus('playing');
      useTransportStore.getState().setPlayhead(5 * SR); // playhead has moved on
      useEditorStore.getState().paste();
    });
    const segs = [...track(0).segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs).toHaveLength(2);
    expect(segs[1].positionFrames).toBe(3 * SR);
    expect(useTransportStore.getState().status).toBe('playing');
  });

  it('pin: a paste while STOPPED still anchors at the playhead exactly as Sprint 18 shipped it', () => {
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: track(0).segments[0].id }] });
      useEditorStore.getState().copySelection();
      useTransportStore.getState().seek(6 * SR);
      useEditorStore.getState().paste();
    });
    const segs = [...track(0).segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs[1].positionFrames).toBe(6 * SR);
  });

  it('the no-overlap/snap rule while playing is identical to the stopped case', () => {
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: track(0).segments[0].id }] });
      useEditorStore.getState().copySelection();
      // Anchor INSIDE the existing [0, 2 s) segment → whole-group snap to the nearest legal spot.
      useTransportStore.getState().setSelection({ inFrames: SR, outFrames: SR + 100 });
      useTransportStore.getState().setStatus('playing');
      useEditorStore.getState().paste();
    });
    const segs = [...track(0).segments].sort((a, b) => a.positionFrames - b.positionFrames);
    expect(segs).toHaveLength(2);
    expect(segs[1].positionFrames).toBe(2 * SR); // butts against the existing segment, like stopped
    expect(useTransportStore.getState().status).toBe('playing');
  });
});
