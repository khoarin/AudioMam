import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { openVirtualEdl } from '@features/editor/io/openEdit';
import { referencedFileIdsOf, resaveVirtualEdl, saveVirtualEdlAs } from '@features/editor/io/virtualEdl';
import type { FileEntry } from '@lib/api';

/**
 * Sprint 22 US4 (T048, editor half) — the virtual-EDL flows: save binds the edit to the created
 * file; a bound edit RE-SAVES IN PLACE (Q8) while Save-as-new mints another; the reference list is
 * the client-derived catalog sources (asset segments excluded — Q11); reopening restores the exact
 * edit incl. crossfades with the virtual binding set; a missing referenced source is REPORTED via
 * the unresolved notice, never silently dropped (FR-012).
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });

const fileDto = (id: string, name: string): FileEntry =>
  ({ id, folderId: 'folder-1', name, title: null, media: null, kind: 'edl' }) as unknown as FileEntry;

describe('virtual EDL flows (US4)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('referencedFileIdsOf lists distinct catalog sources and EXCLUDES asset segments (Q11)', () => {
    useEditorStore.getState().addSource(source('file-a'));
    useEditorStore.getState().addSource(source('file-a')); // second segment, same source
    const edl = useEditorStore.getState().edl;
    const withAsset = {
      ...edl,
      tracks: [
        {
          ...edl.tracks[0],
          segments: [
            ...edl.tracks[0].segments,
            { ...edl.tracks[0].segments[0], id: 'merged', sourceFileId: 'asset-1', sourceKind: 'asset' as const, positionFrames: 500_000 },
          ],
        },
      ],
    };
    expect(referencedFileIdsOf(withAsset)).toEqual(['file-a']);
  });

  it('saveVirtualEdlAs binds the edit to the created file (Save then re-saves in place)', async () => {
    useEditorStore.getState().addSource(source('file-a'));
    const save = vi.fn(async () => fileDto('edl-1', 'dự án'));

    const outcome = await saveVirtualEdlAs('folder-1', 'dự án', { save });

    expect(outcome).toEqual({ kind: 'saved', file: { id: 'edl-1', name: 'dự án' } });
    expect(save).toHaveBeenCalledWith('folder-1', 'dự án', expect.objectContaining({ version: 7 }), ['file-a']);
    expect(useEditorStore.getState().virtualFileId).toBe('edl-1');
    expect(useEditorStore.getState().dirty).toBe(false);
  });

  it('resaveVirtualEdl updates the SAME file in place (Q8) and is refused when unbound', async () => {
    const update = vi.fn(async () => undefined);
    expect(await resaveVirtualEdl({ update })).toEqual({ kind: 'refused' }); // unbound edit
    expect(update).not.toHaveBeenCalled();

    useEditorStore.getState().addSource(source('file-a'));
    await saveVirtualEdlAs('folder-1', 'p', { save: async () => fileDto('edl-9', 'p') });
    useEditorStore.getState().addSource(source('file-b')); // dirty again

    const outcome = await resaveVirtualEdl({ update });
    expect(outcome.kind).toBe('saved');
    expect(update).toHaveBeenCalledWith('edl-9', expect.objectContaining({ version: 7 }), ['file-a', 'file-b']);
    expect(useEditorStore.getState().virtualFileId).toBe('edl-9'); // still the same file
    expect(useEditorStore.getState().dirty).toBe(false);
  });

  it('a failed save leaves the binding and dirty state untouched', async () => {
    useEditorStore.getState().addSource(source('file-a'));
    const outcome = await saveVirtualEdlAs('folder-1', 'p', {
      save: async () => {
        throw Object.assign(new Error('forbidden'), { status: 403 });
      },
    });
    expect(outcome).toEqual({ kind: 'failed', reason: 'forbidden' });
    expect(useEditorStore.getState().virtualFileId).toBeNull();
    expect(useEditorStore.getState().dirty).toBe(true);
  });

  it('openVirtualEdl restores the exact edit (crossfades intact) with the virtual binding set', async () => {
    const document = {
      version: 7,
      timeline: { sampleRate: 48_000 },
      tracks: [
        {
          id: 't',
          index: 0,
          segments: [
            { id: 'a', sourceFileId: 'file-a', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 0 },
            { id: 'b', sourceFileId: 'file-a', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 43_200, crossfadeCurve: 'sinusoidal' },
          ],
        },
      ],
    };
    await openVirtualEdl('edl-1', {
      fetchDocument: async () => ({ document }),
      resolveSource: async (id) =>
        ({ id, name: id === 'edl-1' ? 'dự án S22' : 'nguồn', media: { format: 'pcm_wav', durationMs: 1000, sampleRateHz: 48_000, channels: 1, sizeBytes: 4, sourceFileName: 'a.wav' } }) as unknown as FileEntry,
      decode: async () => ({ channels: [new Float32Array(16)], sampleRate: 48_000 }),
    });

    const state = useEditorStore.getState();
    expect(state.virtualFileId).toBe('edl-1');
    expect(state.name).toBe('dự án S22');
    expect(state.edl.version).toBe(7);
    expect(state.edl.tracks[0].segments[1].crossfadeCurve).toBe('sinusoidal');
    expect(state.unresolvedSourceIds).toEqual([]);
  });

  it('a missing referenced source is REPORTED, and the rest of the edit still loads (FR-012)', async () => {
    const document = {
      version: 7,
      timeline: { sampleRate: 48_000 },
      tracks: [
        {
          id: 't',
          index: 0,
          segments: [
            { id: 'a', sourceFileId: 'gone', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 0 },
            { id: 'b', sourceFileId: 'file-a', sourceInFrames: 0, sourceOutFrames: 48_000, positionFrames: 48_000 },
          ],
        },
      ],
    };
    await openVirtualEdl('edl-1', {
      fetchDocument: async () => ({ document }),
      resolveSource: async (id) => {
        if (id === 'gone') throw new Error('404');
        return ({ id, name: id, media: null }) as unknown as FileEntry;
      },
    });

    const state = useEditorStore.getState();
    expect(state.unresolvedSourceIds).toEqual(['gone']); // reported — never silently dropped
    expect(state.edl.tracks[0].segments).toHaveLength(2); // the rest of the edit loaded
  });
});
