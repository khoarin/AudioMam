import type { FileEntry } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import type { UploadRequest } from './uploadQueueStore';

const base = import.meta.env.VITE_API_BASE ?? '/api';

/**
 * The real uploader for the queue: one multipart request per file (part name `file`, original OS
 * filename preserved) via XHR — `fetch` still has no upload progress. Errors surface as
 * `ApiError` carrying the ProblemDetails code so the queue can localize them.
 */
export function uploadFileWithProgress(
  request: UploadRequest,
  onProgress: (percent: number) => void,
): Promise<FileEntry> {
  return new Promise<FileEntry>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base}/folders/${request.folderId}/files/import`);
    xhr.withCredentials = true;
    xhr.responseType = 'json';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };

    xhr.onload = () => {
      if (xhr.status === 201) {
        resolve(xhr.response as FileEntry);
        return;
      }
      const problem = (xhr.response ?? {}) as { code?: string; title?: string };
      reject(
        new ApiError({
          status: xhr.status,
          code: problem.code ?? 'unknown',
          title: problem.title,
        }),
      );
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(new Error('aborted'));

    const body = new FormData();
    body.append('file', request.file, request.file.name);
    xhr.send(body);
  });
}
