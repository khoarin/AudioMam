import { create } from 'zustand';
import type { FileEntry } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';

/** Client-enforced drop limits (spec FR-013; the server cannot see a "drop" — analysis U1). */
export const MAX_FILES_PER_DROP = 20;
export const MAX_FILE_BYTES = 2_147_483_648; // 2 GiB
export const PARALLEL_UPLOADS = 3;

export type UploadStatus = 'queued' | 'uploading' | 'succeeded' | 'failed';

export interface UploadItem {
  readonly id: string;
  /** The folder the file was dropped on — uploads keep targeting it across navigation (C1). */
  readonly folderId: string;
  readonly fileName: string;
  readonly size: number;
  readonly progress: number;
  readonly status: UploadStatus;
  /** The server-applied (possibly auto-uniquified) entry name, on success. */
  readonly appliedName?: string;
  readonly errorCode?: string;
}

export interface UploadRequest {
  readonly folderId: string;
  readonly file: File;
}

export type Uploader = (
  request: UploadRequest,
  onProgress: (percent: number) => void,
) => Promise<FileEntry>;

interface UploadQueueConfig {
  uploader: Uploader;
  /** Called after each successful import so the folder's contents query can be invalidated. */
  onFileImported?: (folderId: string) => void;
}

interface UploadQueueState {
  readonly items: UploadItem[];
  enqueueDrop(folderId: string, files: File[]): { rejected: 'too_many' } | undefined;
  retry(id: string): void;
  dismiss(id: string): void;
}

let config: UploadQueueConfig = {
  uploader: () => Promise.reject(new Error('upload queue not configured')),
};

/** Wire the real XHR uploader (app bootstrap) or a fake (tests). */
export function configureUploadQueue(next: UploadQueueConfig): void {
  config = next;
}

let nextId = 0;
const files = new Map<string, File>();

function patch(id: string, changes: Partial<UploadItem>): void {
  useUploadQueueStore.setState((state) => ({
    items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
  }));
}

/** Start queued items while fewer than PARALLEL_UPLOADS are in flight. */
function pump(): void {
  const state = useUploadQueueStore.getState();
  const active = state.items.filter((i) => i.status === 'uploading').length;
  const slots = PARALLEL_UPLOADS - active;
  if (slots <= 0) return;

  for (const item of state.items.filter((i) => i.status === 'queued').slice(0, slots)) {
    const file = files.get(item.id);
    if (!file) continue;
    patch(item.id, { status: 'uploading', progress: 0 });
    config
      .uploader({ folderId: item.folderId, file }, (percent) => patch(item.id, { progress: percent }))
      .then((entry) => {
        patch(item.id, { status: 'succeeded', progress: 100, appliedName: entry.name });
        config.onFileImported?.(item.folderId);
      })
      .catch((error: unknown) => {
        patch(item.id, {
          status: 'failed',
          errorCode: error instanceof ApiError ? error.problem.code : 'network',
        });
      })
      .finally(pump);
  }
}

export const useUploadQueueStore = create<UploadQueueState>()((set, get) => ({
  items: [],

  enqueueDrop(folderId, dropped) {
    if (dropped.length > MAX_FILES_PER_DROP) return { rejected: 'too_many' };

    const added: UploadItem[] = dropped.map((file) => {
      const id = `upload-${nextId++}`;
      const tooLarge = file.size > MAX_FILE_BYTES;
      if (!tooLarge) files.set(id, file);
      return {
        id,
        folderId,
        fileName: file.name,
        size: file.size,
        progress: 0,
        status: tooLarge ? 'failed' : 'queued',
        errorCode: tooLarge ? 'catalog.media.too_large' : undefined,
      };
    });
    set((state) => ({ items: [...state.items, ...added] }));
    pump();
    return undefined;
  },

  retry(id) {
    const item = get().items.find((i) => i.id === id);
    if (!item || item.status !== 'failed' || !files.has(id)) return;
    patch(id, { status: 'queued', progress: 0, errorCode: undefined });
    pump();
  },

  dismiss(id) {
    files.delete(id);
    set((state) => ({ items: state.items.filter((i) => i.id !== id) }));
  },
}));
