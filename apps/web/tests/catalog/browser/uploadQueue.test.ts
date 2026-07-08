import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { FileEntry } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import {
  MAX_FILES_PER_DROP,
  MAX_FILE_BYTES,
  PARALLEL_UPLOADS,
  configureUploadQueue,
  useUploadQueueStore,
} from '@features/catalog/browser/uploadQueueStore';

/**
 * Sprint 9 T036 (US2) — upload queue semantics: per-drop and per-file limits enforced client-side
 * (the server cannot see a "drop" — analysis U1), 3-slot parallelism, per-file progress and
 * isolated outcomes, applied-name capture, retry, and survival across folder navigation
 * (uploads keep targeting the folder they were dropped on — spec edge case, analysis C1).
 */

type Deferred = {
  resolve: (entry: FileEntry) => void;
  reject: (error: unknown) => void;
  onProgress: (pct: number) => void;
  fileName: string;
};

function fakeFile(name: string, size = 1000): File {
  return { name, size } as File;
}

function entry(name: string, folderId = 'folder-1'): FileEntry {
  return {
    id: `id-${name}`,
    folderId,
    name,
    title: null,
    ownerId: 'u',
    groupId: 'g',
    categoryId: 'c',
    statusId: 's',
    media: null,
  } as FileEntry;
}

describe('uploadQueueStore', () => {
  let pending: Deferred[];
  let imported: string[];

  beforeEach(() => {
    pending = [];
    imported = [];
    useUploadQueueStore.setState({ items: [] });
    configureUploadQueue({
      uploader: (request, onProgress) =>
        new Promise<FileEntry>((resolve, reject) => {
          pending.push({ resolve, reject, onProgress, fileName: request.file.name });
        }),
      onFileImported: (folderId) => imported.push(folderId),
    });
  });

  const enqueue = (files: File[], folderId = 'folder-1') =>
    useUploadQueueStore.getState().enqueueDrop(folderId, files);

  const items = () => useUploadQueueStore.getState().items;

  it('rejects a drop over the per-drop limit up front without starting anything', () => {
    const files = Array.from({ length: MAX_FILES_PER_DROP + 1 }, (_, i) => fakeFile(`f${i}.wav`));

    const result = enqueue(files);

    expect(result).toEqual({ rejected: 'too_many' });
    expect(items()).toHaveLength(0);
    expect(pending).toHaveLength(0);
  });

  it('fails oversized files locally while siblings still upload', () => {
    enqueue([fakeFile('big.wav', MAX_FILE_BYTES + 1), fakeFile('ok.wav')]);

    const big = items().find((i) => i.fileName === 'big.wav')!;
    expect(big.status).toBe('failed');
    expect(big.errorCode).toBe('catalog.media.too_large');
    expect(pending.map((p) => p.fileName)).toEqual(['ok.wav']);
  });

  it('runs at most three uploads in parallel', async () => {
    enqueue(Array.from({ length: 5 }, (_, i) => fakeFile(`f${i}.wav`)));

    expect(items().filter((i) => i.status === 'uploading')).toHaveLength(PARALLEL_UPLOADS);
    expect(items().filter((i) => i.status === 'queued')).toHaveLength(2);

    pending[0].resolve(entry('f0.wav'));
    await vi.waitFor(() => expect(pending).toHaveLength(4));
    expect(items().filter((i) => i.status === 'uploading')).toHaveLength(PARALLEL_UPLOADS);
  });

  it('tracks per-file progress and isolates outcomes', async () => {
    enqueue([fakeFile('good.wav'), fakeFile('bad.txt')]);

    pending.find((p) => p.fileName === 'good.wav')!.onProgress(50);
    expect(items().find((i) => i.fileName === 'good.wav')!.progress).toBe(50);

    pending
      .find((p) => p.fileName === 'bad.txt')!
      .reject(new ApiError({ status: 400, code: 'catalog.media.unsupported_format', title: 'nope' }));
    pending.find((p) => p.fileName === 'good.wav')!.resolve(entry('good.wav (2)'));

    await vi.waitFor(() => {
      const good = items().find((i) => i.fileName === 'good.wav')!;
      const bad = items().find((i) => i.fileName === 'bad.txt')!;
      expect(good.status).toBe('succeeded');
      expect(good.appliedName).toBe('good.wav (2)');
      expect(bad.status).toBe('failed');
      expect(bad.errorCode).toBe('catalog.media.unsupported_format');
    });
    expect(imported).toEqual(['folder-1']);
  });

  it('retries a failed item', async () => {
    enqueue([fakeFile('flaky.wav')]);
    pending[0].reject(new Error('network'));
    await vi.waitFor(() => expect(items()[0].status).toBe('failed'));

    useUploadQueueStore.getState().retry(items()[0].id);

    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[1].resolve(entry('flaky.wav'));
    await vi.waitFor(() => expect(items()[0].status).toBe('succeeded'));
  });

  it('keeps targeting the dropped-on folder across navigation and retains outcomes', async () => {
    enqueue([fakeFile('a.wav')], 'folder-A');
    enqueue([fakeFile('b.wav')], 'folder-B'); // user navigated; new drop elsewhere

    pending.find((p) => p.fileName === 'a.wav')!.resolve(entry('a.wav', 'folder-A'));

    await vi.waitFor(() => {
      const a = items().find((i) => i.fileName === 'a.wav')!;
      expect(a.status).toBe('succeeded');
      expect(a.folderId).toBe('folder-A');
    });
    expect(imported).toEqual(['folder-A']);
    expect(items().map((i) => i.fileName).sort()).toEqual(['a.wav', 'b.wav']);
  });
});
