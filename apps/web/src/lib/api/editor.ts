import { BASE } from './base';
import { throwProblem } from './http';
import type { FileEntry } from './catalog';

// --- Editor context (Sprint 15, feature 023): per-user saved edits (EDL documents) ---

/** A saved edit in the list — id, name, last-updated only (FR-014). */
export interface EditSummary {
  id: string;
  name: string;
  updatedAt: string;
}

/** A saved edit incl. its client-owned EDL envelope, returned verbatim for reopen (FR-013). The
 *  editor validates `document` with its own Zod schema on load. */
export interface EditDetail {
  id: string;
  name: string;
  document: unknown;
  createdAt: string;
  updatedAt: string;
}

export async function listEdits(): Promise<EditSummary[]> {
  const res = await fetch(`${BASE}/editor/edits`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditSummary[];
}

/** Save the current edit under a name; re-using a name upserts it (FR-012). */
export async function saveEdit(name: string, document: unknown): Promise<EditDetail> {
  const res = await fetch(`${BASE}/editor/edits`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, document }),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditDetail;
}

export async function getEdit(id: string): Promise<EditDetail> {
  const res = await fetch(`${BASE}/editor/edits/${id}`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditDetail;
}

export async function renameEdit(id: string, name: string): Promise<EditDetail> {
  const res = await fetch(`${BASE}/editor/edits/${id}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditDetail;
}

export async function deleteEdit(id: string): Promise<void> {
  const res = await fetch(`${BASE}/editor/edits/${id}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}

/**
 * Editor export — download path (feature 029 US1): upload the client-rendered PCM WAV `master` and
 * get back the transcoded rendition bytes for a browser download. `format` and `name` are appended
 * BEFORE the master so the streamed endpoint has them when the file part arrives.
 */
export async function exportEditDownload(
  master: Blob,
  format: 'mp3' | 'bwf',
  name: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const body = new FormData();
  body.append('format', format);
  body.append('name', name);
  body.append('master', master, 'master.wav');
  const res = await fetch(`${BASE}/editor/exports/download`, { method: 'POST', credentials: 'include', body, signal });
  if (!res.ok) await throwProblem(res);
  return await res.blob();
}

/** The result of a watch-folder edit export (feature 029 US2). */
export interface EditExportResult {
  exportedAs: string;
  format: string;
}

/**
 * Editor export — watch-folder path (feature 029 US2): upload the rendered PCM WAV master; the server
 * transcodes it and writes an atomic, unique-named pair to the drop-folder. `editId` (when the edit is
 * saved) is appended before the master so the server can audit the edit.
 */
export async function exportEditToWatchFolder(
  master: Blob,
  format: 'mp3' | 'bwf',
  name: string,
  editId?: string,
  signal?: AbortSignal,
): Promise<EditExportResult> {
  const body = new FormData();
  body.append('format', format);
  body.append('name', name);
  if (editId) body.append('editId', editId);
  body.append('master', master, 'master.wav');
  const res = await fetch(`${BASE}/editor/exports/watch-folder`, { method: 'POST', credentials: 'include', body, signal });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditExportResult;
}

/** The stored edit asset's facts (feature 032 US2) — what the editor needs to place the merged segment. */
export interface EditAssetDto {
  id: string;
  durationMs: number;
  sampleRateHz: number;
  channels: number;
  bitDepth: number | null;
  sizeBytes: number;
}

/**
 * Editor merge (feature 032 US2): upload the client-rendered PCM WAV bounce as an owner-scoped edit
 * asset — INTERNAL to the editor, never a catalog file. The envelope references the returned id via
 * `sourceKind: "asset"`; playback streams it from {@link editAssetMediaUrl}.
 */
export async function uploadEditAsset(master: Blob, signal?: AbortSignal): Promise<EditAssetDto> {
  const body = new FormData();
  body.append('master', master, 'bounce.wav');
  const res = await fetch(`${BASE}/editor/assets`, { method: 'POST', credentials: 'include', body, signal });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as EditAssetDto;
}

/** The media URL an edit asset streams from (owner-scoped, range-capable). */
export function editAssetMediaUrl(id: string): string {
  return `${BASE}/editor/assets/${id}/media`;
}

/**
 * Save a client-rendered edit master INTO the catalog as a NEW managed file (feature 032 US3) —
 * the mirror image of the editor export. `format` picks the stored catalog format: `pcm_wav`
 * stores the master as-is; `bwf` routes through the canonical Broadcast WAV transcode.
 */
export async function saveRenderedEdit(
  folderId: string,
  master: Blob,
  name: string,
  format: 'pcm_wav' | 'bwf',
  signal?: AbortSignal,
): Promise<FileEntry> {
  const body = new FormData();
  body.append('name', name);
  body.append('format', format);
  body.append('master', master, 'master.wav');
  const res = await fetch(`${BASE}/folders/${folderId}/files/from-edit`, {
    method: 'POST',
    credentials: 'include',
    body,
    signal,
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as FileEntry;
}

/**
 * Save the working edit as a NEW virtual EDL catalog file (feature 032 US4): kind=edl, no media —
 * the envelope stored verbatim. `referencedFileIds` is the client-derived catalog source list.
 */
export async function saveVirtualEdl(
  folderId: string,
  name: string,
  document: unknown,
  referencedFileIds: readonly string[],
): Promise<FileEntry> {
  const res = await fetch(`${BASE}/folders/${folderId}/files/edl`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, document, referencedFileIds }),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as FileEntry;
}

/** Re-save a reopened virtual EDL file IN PLACE (feature 032 US4, Q8). */
export async function updateVirtualEdl(
  fileId: string,
  document: unknown,
  referencedFileIds: readonly string[],
): Promise<void> {
  const res = await fetch(`${BASE}/files/${fileId}/edl`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document, referencedFileIds }),
  });
  if (!res.ok) await throwProblem(res);
}

/** Fetch a virtual EDL file's stored envelope for reopening (feature 032 US4). */
export async function getVirtualEdl(fileId: string): Promise<{ document: unknown }> {
  const res = await fetch(`${BASE}/files/${fileId}/edl`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as { document: unknown };
}
