import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import type { BringInFile } from '@features/editor/io/bringIn';
import { EditDropZone } from '@features/editor/timeline/EditDropZone';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { FILE_DND_MIME, readFileDragData, setFileDragData } from '@features/editor/timeline/dnd';
import { useEditorStore } from '@features/editor/editorStore';

function fakeDataTransfer() {
  const store: Record<string, string> = {};
  const dt: Partial<DataTransfer> & { types: string[] } = {
    types: [],
    dropEffect: 'none',
    effectAllowed: 'none',
    setData(format: string, data: string) {
      store[format] = data;
      if (!this.types.includes(format)) this.types.push(format);
    },
    getData(format: string) {
      return store[format] ?? '';
    },
  };
  return dt as unknown as DataTransfer;
}

const dropFile: BringInFile = {
  id: 'file-1',
  name: 'clip.wav',
  media: {
    format: 'pcm_wav',
    durationMs: 1_000,
    sampleRateHz: 48_000,
    channels: 1,
    bitDepth: 16,
    bitRateKbps: null,
    sizeBytes: 1_000,
    sourceFileName: 'clip.wav',
  },
};

beforeEach(() => {
  useEditorStore.getState().newEdit();
});

describe('file drag payload (dnd)', () => {
  it('round-trips a file through the editor MIME', () => {
    const dt = fakeDataTransfer();
    setFileDragData(dt, dropFile);
    expect(dt.types).toContain(FILE_DND_MIME);
    expect(readFileDragData(dt)).toMatchObject({ id: 'file-1', name: 'clip.wav' });
  });

  it('ignores a drag with no editor payload', () => {
    expect(readFileDragData(fakeDataTransfer())).toBeNull();
  });
});

describe('EditDropZone', () => {
  it('hands a dropped catalog file to onFile', () => {
    const onFile = vi.fn();
    renderWithProviders(
      <EditDropZone onFile={onFile}>
        <div>drop here</div>
      </EditDropZone>,
    );
    const zone = screen.getByText('drop here').parentElement as HTMLElement;
    const dt = fakeDataTransfer();
    setFileDragData(dt, dropFile);
    fireEvent.drop(zone, { dataTransfer: dt });
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ id: 'file-1' }));
  });
});

describe('segment arrange (keyboard, no overlap)', () => {
  it('nudges a segment forward with ArrowRight', () => {
    useEditorStore.getState().addSource({ id: 'a', name: 'a.wav', durationMs: 1_000, sampleRateHz: 48_000 });
    renderWithProviders(<EditTimeline />);
    const segment = screen.getByLabelText('Segment a.wav');
    fireEvent.keyDown(segment, { key: 'ArrowRight' });
    const moved = useEditorStore.getState().edl.tracks[0].segments[0];
    expect(moved.positionFrames).toBe(4_800); // 100 ms @ 48k

    // Non-destructive (FR-007/T027): only the timeline position changed, source refs untouched.
    expect(moved.sourceFileId).toBe('a');
    expect(moved.sourceInFrames).toBe(0);
    expect(moved.sourceOutFrames).toBe(48_000);
  });

  it('snaps a move that would overlap another segment to the nearest legal position (Sprint 17)', () => {
    const store = useEditorStore.getState();
    store.addSource({ id: 'a', name: 'a.wav', durationMs: 1_000, sampleRateHz: 48_000 }); // [0, 48000)
    store.addSource({ id: 'b', name: 'b.wav', durationMs: 1_000, sampleRateHz: 48_000 }); // [48000, 96000)
    renderWithProviders(<EditTimeline />);

    const segmentB = screen.getByLabelText('Segment b.wav');
    fireEvent.keyDown(segmentB, { key: 'ArrowLeft' }); // 48000 → would overlap A → snaps back to butt A

    const b = useEditorStore.getState().edl.tracks[0].segments.find((s) => s.sourceFileId === 'b')!;
    expect(b.positionFrames).toBe(48_000); // snapped to the nearest legal position (FR-007), no overlap
  });
});
