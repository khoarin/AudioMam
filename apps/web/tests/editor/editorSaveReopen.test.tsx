import { describe, it, expect, beforeEach } from 'vitest';
import type { FileEntry } from '@lib/apiClient';
import { listEdits, saveEdit } from '@lib/apiClient';
import { openEdit } from '@features/editor/openEdit';
import { useEditorStore } from '@features/editor/editorStore';
import { resetEditorMocks } from '@/mocks/handlers';

const asFile = (id: string): FileEntry => ({ id, name: `${id}.wav` }) as unknown as FileEntry;

beforeEach(() => {
  resetEditorMocks();
  useEditorStore.getState().newEdit();
});

function seedTwoSegments() {
  const store = useEditorStore.getState();
  store.addSource({ id: 'a', name: 'a.wav', durationMs: 1_000, sampleRateHz: 48_000 });
  store.addSource({ id: 'b', name: 'b.wav', durationMs: 1_000, sampleRateHz: 48_000 });
}

describe('save → list → reopen (FR-012/FR-013)', () => {
  it('restores the arrangement and source names on reopen', async () => {
    seedTwoSegments();
    const saved = await saveEdit('My edit', useEditorStore.getState().edl);

    useEditorStore.getState().newEdit();
    expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(0);

    await openEdit(saved.id, { resolveSource: async (id) => asFile(id) });

    const state = useEditorStore.getState();
    expect(state.name).toBe('My edit');
    expect(state.savedId).toBe(saved.id);
    expect(state.edl.tracks[0].segments).toHaveLength(2);
    expect(state.unresolvedSourceIds).toHaveLength(0);
    expect(state.sourceNames['a']).toBe('a.wav');
  });

  it('upserts when saving under the same name (no duplicate in the list)', async () => {
    seedTwoSegments();
    await saveEdit('Repeated', useEditorStore.getState().edl);

    useEditorStore.getState().newEdit();
    useEditorStore.getState().addSource({ id: 'c', name: 'c.wav', durationMs: 1_000, sampleRateHz: 48_000 });
    await saveEdit('Repeated', useEditorStore.getState().edl);

    const list = await listEdits();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Repeated');
  });
});

describe('reopen recomputes waveforms (display-only analysis is never persisted)', () => {
  const withMedia = (id: string): FileEntry =>
    ({
      id,
      name: `${id}.wav`,
      media: { format: 'pcm_wav', durationMs: 1_000, sampleRateHz: 48_000, channels: 1 },
    }) as unknown as FileEntry;

  it('computes peaks for each resolved source on open so segments draw', async () => {
    seedTwoSegments();
    const saved = await saveEdit('With waveform', useEditorStore.getState().edl);
    useEditorStore.getState().newEdit();
    expect(Object.keys(useEditorStore.getState().peaksBySource)).toHaveLength(0);

    const decode = async () => ({ channels: [Float32Array.from({ length: 1_000 }, () => 0.5)], sampleRate: 48_000 });
    await openEdit(saved.id, { resolveSource: async (id) => withMedia(id), decode, bucketCount: 32 });

    const peaks = useEditorStore.getState().peaksBySource;
    expect(peaks['a']).toBeDefined();
    expect(peaks['b']).toBeDefined();
    expect(peaks['a']).toHaveLength(32);
  });
});

describe('reopen with a missing source (FR-015)', () => {
  it('loads resolvable segments and flags the unresolved source', async () => {
    seedTwoSegments();
    const saved = await saveEdit('Has missing', useEditorStore.getState().edl);
    useEditorStore.getState().newEdit();

    await openEdit(saved.id, {
      resolveSource: async (id) => {
        if (id === 'b') throw new Error('404'); // deleted / withheld
        return asFile(id);
      },
    });

    const state = useEditorStore.getState();
    expect(state.edl.tracks[0].segments).toHaveLength(2); // whole edit still loaded
    expect(state.unresolvedSourceIds).toEqual(['b']); // just the missing one flagged
    expect(state.sourceNames['a']).toBe('a.wav');
    expect(state.sourceNames['b']).toBeUndefined();
  });
});
