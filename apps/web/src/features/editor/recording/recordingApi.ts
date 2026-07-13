import { ApiError, type FileEntry, type Folder, createFolder, listRootFolders } from '@lib/apiClient';

/**
 * Recording persistence clients (Sprint 19, feature 027). Two destination paths (data-model §3):
 *  - RESERVED empty file (US1): POST the recorded WAV to `/files/{id}/media` (attach; 200).
 *  - NEW file (US3): reuse the Sprint-9 import endpoint `/folders/{id}/files/import` (201) — the
 *    same streamed uploader path the browser already uses, so no second create path.
 * Both return the now media-bearing `FileEntry`, which the editor registers as an EDL source.
 *
 * Sprint 20 (feature 030) adds the PUNCH destination on top: a kept punch take auto-creates a new
 * catalog file in a client find-or-create **"Recordings"** root folder through the SAME import
 * endpoint — zero new server contract (research §4, contracts/README.md).
 */

const base = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

async function postRecording(path: string, blob: Blob, fileName: string, okStatus: number): Promise<FileEntry> {
  const body = new FormData();
  body.append('file', blob, fileName);
  const res = await fetch(`${base}${path}`, { method: 'POST', credentials: 'include', body });
  if (res.status === okStatus) return (await res.json()) as FileEntry;

  let problem: { code?: string; title?: string } = {};
  try {
    problem = (await res.json()) as { code?: string; title?: string };
  } catch {
    // no problem+json body
  }
  throw new ApiError({ status: res.status, code: problem.code ?? 'unknown', title: problem.title });
}

/** Attach a recorded take as the media of a reserved empty file (US1) → the media-bearing file. */
export function attachRecordedMedia(fileId: string, blob: Blob, fileName: string): Promise<FileEntry> {
  return postRecording(`/files/${fileId}/media`, blob, fileName, 200);
}

/** Record into a newly-created file in a folder (US3) — reuses the import endpoint (auto-named). */
export function recordIntoNewFile(folderId: string, blob: Blob, fileName: string): Promise<FileEntry> {
  return postRecording(`/folders/${folderId}/files/import`, blob, fileName, 201);
}

/**
 * The punch-take destination folder's STABLE, UNLOCALIZED name (spec 030 clarification): find-or-
 * create must stay deterministic across locale switches; UI labels referring to it are localized.
 */
export const RECORDINGS_FOLDER_NAME = 'Recordings';

/**
 * Find (or create) the root "Recordings" folder — the well-known destination every kept punch take
 * lands in, with no prompt (spec 030, FR-004). If the user renamed/deleted it, it is simply
 * re-created on the next punch (research §4). Owner-scoped; write rights are server-enforced.
 */
export async function findOrCreateRecordingsFolder(): Promise<Folder> {
  const roots = await listRootFolders();
  return roots.find((f) => f.name === RECORDINGS_FOLDER_NAME) ?? createFolder({ name: RECORDINGS_FOLDER_NAME, parentId: null });
}

/** Auto-generated date/time WAV name for a punch take (the server auto-uniquifies on collision). */
export function punchTakeFileName(now: Date = new Date()): string {
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  const date = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const time = `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `punch-${date}-${time}.wav`;
}

/**
 * Save a kept punch take: encode already done by the caller; imports the WAV into the Recordings
 * folder via the existing endpoint (FR-004, FR-015 — a failure throws so the caller can report and
 * retry WITHOUT splicing). Returns the new media-bearing `FileEntry` (its `folderId` is the
 * Recordings folder — invalidate that folder's contents query after a keep).
 */
export async function savePunchTake(blob: Blob, fileName: string): Promise<FileEntry> {
  const folder = await findOrCreateRecordingsFolder();
  return recordIntoNewFile(folder.id, blob, fileName);
}
