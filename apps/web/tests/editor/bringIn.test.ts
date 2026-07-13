import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { FileEntry, MediaFormat, MediaInfo } from '@lib/apiClient';
import { bringInFile, UnsupportedSourceError } from '@features/editor/bringIn';
import { useEditorStore } from '@features/editor/editorStore';
import type { DecodedAudio } from '@features/editor/engine/waveform';

const media = (over?: Partial<MediaInfo>): MediaInfo => ({
  format: 'pcm_wav',
  durationMs: 1_000,
  sampleRateHz: 48_000,
  channels: 1,
  bitDepth: 16,
  bitRateKbps: null,
  sizeBytes: 1_000,
  sourceFileName: 'clip.wav',
  ...over,
});

const makeFile = (over?: Partial<FileEntry>): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'clip.wav',
  title: null,
  ownerId: 'owner-1',
  groupId: 'group-1',
  categoryId: 'cat-1',
  statusId: 'status-1',
  media: media(),
  ...over,
});

const fakeDecode = vi.fn(
  async (): Promise<DecodedAudio> => ({
    channels: [Float32Array.from([1, -1, 0.5, -0.5])],
    sampleRate: 48_000,
  }),
);

beforeEach(() => {
  useEditorStore.getState().newEdit();
  fakeDecode.mockClear();
});

describe('bringInFile', () => {
  it('appends a whole-file segment and loads its waveform peaks', async () => {
    await bringInFile(makeFile(), { decode: fakeDecode, bucketCount: 4 });

    const state = useEditorStore.getState();
    expect(state.edl.tracks[0].segments).toHaveLength(1);
    expect(state.edl.tracks[0].segments[0].sourceFileId).toBe('file-1');
    expect(state.edl.tracks[0].segments[0].sourceOutFrames).toBe(48_000); // 1s @ 48k
    expect(state.peaksBySource['file-1'].length).toBe(4);
    expect(state.sourceNames['file-1']).toBe('clip.wav');
    expect(fakeDecode).toHaveBeenCalledOnce();
  });

  it('appends (never replaces) — a second file adds a second segment', async () => {
    await bringInFile(makeFile({ id: 'a', name: 'a.wav' }), { decode: fakeDecode, bucketCount: 4 });
    await bringInFile(makeFile({ id: 'b', name: 'b.wav' }), { decode: fakeDecode, bucketCount: 4 });
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(2);
  });

  it('rejects an entry with no media and does not touch the edit (FR-005)', async () => {
    await expect(bringInFile(makeFile({ media: null }))).rejects.toBeInstanceOf(
      UnsupportedSourceError,
    );
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);
  });

  it('rejects an unsupported format before changing the edit', async () => {
    const bad = makeFile({ media: media({ format: 'ogg' as MediaFormat }) });
    await expect(bringInFile(bad, { decode: fakeDecode })).rejects.toBeInstanceOf(
      UnsupportedSourceError,
    );
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);
    expect(fakeDecode).not.toHaveBeenCalled();
  });
});
