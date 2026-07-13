import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';

/**
 * Spec 028 (reworking Sprint 19) — editorStore recording keep + marker actions (store logic, no DOM):
 * keep APPENDS a recorded segment after the target track's last existing segment (playhead-independent,
 * spec 028), registers the source, selects it, and is undoable; add/remove marker are undoable. The
 * DOM capture/UI is covered by the component tests (recordDialog / recordPlacement / markers).
 */

const SR = 48_000;
const source = { id: 'rec-file-1', durationMs: 1_000, sampleRateHz: SR, name: 'take-1.wav', channels: 1 };
const source2 = { id: 'rec-file-2', durationMs: 500, sampleRateHz: SR, name: 'take-2.wav', channels: 1 };

beforeEach(() => {
  useEditorStore.getState().newEdit();
  useTransportStore.getState().reset();
});

describe('editorStore.keepRecording', () => {
  it('appends the take at frame 0 on an empty track, registers the source, selects it', () => {
    const id = useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] });

    const edl = useEditorStore.getState().edl;
    const seg = edl.tracks[0].segments[0];
    expect(seg.id).toBe(id);
    expect(seg.sourceFileId).toBe('rec-file-1');
    expect(seg.positionFrames).toBe(0); // empty track → appended at 0
    expect(seg.sourceOutFrames).toBe(48_000); // 1000 ms @ 48 kHz
    expect(useEditorStore.getState().sourceInfo['rec-file-1'].name).toBe('take-1.wav');
    expect(useSelectionStore.getState().selected).toEqual([{ trackIndex: 0, segmentId: id }]);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it('appends a second take after the last existing segment (playhead-independent)', () => {
    useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] }); // [0, 48000)
    // Move the playhead elsewhere to prove placement ignores it (append, not record-position).
    useTransportStore.getState().setPlayhead(5_000);
    const id2 = useEditorStore.getState().keepRecording({ source: source2, trackIndex: 0, markerOffsets: [] });

    const seg = useEditorStore.getState().edl.tracks[0].segments.find((s) => s.id === id2)!;
    expect(seg.positionFrames).toBe(48_000); // after the first take's end
  });

  it('converts buffered marker offsets to in-window source-frame markers', () => {
    const id = useEditorStore.getState().keepRecording({
      source,
      trackIndex: 0,
      markerOffsets: [12_000, 36_000, 60_000], // last is past the 48k end → dropped
    });
    const seg = useEditorStore.getState().edl.tracks[0].segments.find((s) => s.id === id)!;
    expect(seg.markers).toEqual([{ frameInSource: 12_000 }, { frameInSource: 36_000 }]);
  });

  it('is undoable to the empty edit', () => {
    useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] });
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);
  });
});

describe('editorStore.addMarker / removeMarker', () => {
  it('adds and removes a marker through the undo stack', () => {
    const id = useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] });

    useEditorStore.getState().addMarker(0, id, 10_000, 'cue');
    expect(useEditorStore.getState().edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 10_000, name: 'cue' }]);

    useEditorStore.getState().removeMarker(0, id, 10_000);
    expect(useEditorStore.getState().edl.tracks[0].segments[0].markers).toEqual([]);

    useEditorStore.getState().undo(); // undo the remove
    expect(useEditorStore.getState().edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 10_000, name: 'cue' }]);
  });

  it('adding a marker outside the window is a no-op (no history entry)', () => {
    const id = useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] });
    const before = useEditorStore.getState().edl;
    useEditorStore.getState().addMarker(0, id, 99_999, 'nope'); // outside [0, 48000)
    expect(useEditorStore.getState().edl).toBe(before);
  });
});

describe('editorStore.dropMarkerAtPlayhead', () => {
  it('drops a marker on the segment under the playhead at the mapped source frame', () => {
    useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] }); // [0, 48000)
    useTransportStore.getState().setPlayhead(24_000);

    useEditorStore.getState().dropMarkerAtPlayhead();

    // frameInSource = sourceIn(0) + (playhead 24000 - position 0)
    expect(useEditorStore.getState().edl.tracks[0].segments[0].markers).toEqual([{ frameInSource: 24_000 }]);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().edl.tracks[0].segments[0].markers ?? []).toEqual([]);
  });

  it('is a no-op when the playhead is not inside a segment on the active track', () => {
    useEditorStore.getState().keepRecording({ source, trackIndex: 0, markerOffsets: [] });
    useTransportStore.getState().setPlayhead(99_999); // past the segment end
    const before = useEditorStore.getState().edl;
    useEditorStore.getState().dropMarkerAtPlayhead();
    expect(useEditorStore.getState().edl).toBe(before);
  });
});
