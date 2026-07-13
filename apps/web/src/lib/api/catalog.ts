import { BASE } from './base';
import { ApiError, jsonOrThrow, throwProblem, type ApiProblem } from './http';

// --- Catalog: folder tree (Sprint 3) — shapes mirror docs/api/audiomam-api.openapi.yaml ---

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  ownerId: string;
  isPersonal: boolean;
}

/** Supported broadcast audio formats (Sprint 9). */
export type MediaFormat = 'pcm_wav' | 'bwf' | 'mpeg1_layer2';

/**
 * Technical properties read from the audio content at import (Sprint 9). `bitDepth` applies to
 * pcm_wav/bwf only; `bitRateKbps` to mpeg1_layer2 only.
 */
export interface MediaInfo {
  format: MediaFormat;
  durationMs: number;
  sampleRateHz: number;
  channels: number;
  bitDepth: number | null;
  bitRateKbps: number | null;
  sizeBytes: number;
  sourceFileName: string;
}

export interface FileEntry {
  id: string;
  folderId: string;
  name: string;
  title: string | null;
  ownerId: string;
  groupId: string;
  categoryId: string;
  statusId: string;
  /** Imported audio properties — null for a placeholder entry with no content yet (an "empty file"). */
  media: MediaInfo | null;
  /**
   * Sprint 10 (feature 017): non-null in a folder listing marks this row as a LINK appearance —
   * the fields are the ROOT file's values and `folderId` is the root's home folder. Null/absent on
   * the root's own row and on single-entry responses.
   */
  linkId?: string | null;
  // Sprint 11 (feature 018): the AM descriptive fields — all optional.
  description?: string | null;
  author?: string | null;
  editor?: string | null;
  source?: string | null;
  languageId?: string | null;
  /** Exact air moment (ISO, UTC on the wire); rendered in the user's local time. */
  airAt?: string | null;
  /** Discrete keyword tags (feature 018, clarified) — always an array, possibly empty. */
  keywords?: string[];
  /** Sprint 22 (feature 032): "audio" (default) or a virtual "edl" file (no media; opens in the editor). */
  kind?: 'audio' | 'edl';
}

export interface FolderContents {
  folders: Folder[];
  files: FileEntry[];
}

export interface CreateFolderInput {
  name: string;
  parentId?: string | null;
  isPersonal?: boolean;
}

export interface RenameFolderInput {
  id: string;
  name: string;
}

export interface CreateFileEntryInput {
  folderId: string;
  name: string;
  title?: string | null;
}

/** The current user's root folders (the tree's top level). */
export async function listRootFolders(): Promise<Folder[]> {
  return jsonOrThrow<Folder[]>(await fetch(`${BASE}/folders`, { credentials: 'include' }));
}

/** A folder's direct contents: child folders + file entries (by name). */
export async function browseFolder(folderId: string): Promise<FolderContents> {
  return jsonOrThrow<FolderContents>(
    await fetch(`${BASE}/folders/${folderId}/contents`, { credentials: 'include' }),
  );
}

export async function createFolder(input: CreateFolderInput): Promise<Folder> {
  return jsonOrThrow<Folder>(
    await fetch(`${BASE}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(input),
    }),
  );
}

/** Create a named EMPTY file entry (Sprint 9 US4 — the S19 recording destination). Explicit
 * names reject duplicates (`catalog.file.duplicate_name`) — no auto-uniquify outside import. */
export async function createFileEntry({ folderId, ...body }: CreateFileEntryInput): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/folders/${folderId}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    }),
  );
}

/** Fetch a single file entry (permission-scoped). Throws ApiError (404/403) when withheld/deleted —
 *  used at editor open time to resolve segment sources and flag the unresolvable ones (FR-015). */
export async function getFile(id: string): Promise<FileEntry> {
  const res = await fetch(`${BASE}/files/${id}`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as FileEntry;
}

/** One trashed file under the Trash node (Sprint 10 US3). */
export interface TrashEntry {
  fileId: string;
  name: string;
  title: string | null;
  originalFolderId: string;
  originalFolderName: string;
  deletedAt: string;
  hasMedia: boolean;
}

/** The trashed files the current user may see (delete right on the original folder). */
export async function listTrash(): Promise<TrashEntry[]> {
  return jsonOrThrow<TrashEntry[]>(await fetch(`${BASE}/trash`, { credentials: 'include' }));
}

/** A virtual EDL file referencing a source the user is trashing (feature 032 US4, Q11). */
export interface EdlReferrer {
  id: string;
  name: string;
}

/**
 * Send a file to the recoverable trash (Sprint 10 US3). Since Sprint 22 (feature 032 US4, Q11) a
 * source a live virtual EDL references WARNS first — the 409 problem's `referencedBy` lists the
 * referencing EDLs; retry with `confirm: true` to proceed (the link/status hard blocks never
 * bypass). Use {@link edlReferrersOf} to read the warning payload from the thrown ApiError.
 */
export async function trashFile(id: string, confirm = false): Promise<void> {
  const suffix = confirm ? '?confirm=true' : '';
  const res = await fetch(`${BASE}/files/${id}${suffix}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}

/** The virtual-EDL warning payload of a trash 409, or null when the error is something else. */
export function edlReferrersOf(error: unknown): EdlReferrer[] | null {
  if (!(error instanceof ApiError)) return null;
  const problem = error.problem as ApiProblem & { referencedBy?: EdlReferrer[] };
  return problem.code === 'catalog.file.referenced_by_edl' ? (problem.referencedBy ?? []) : null;
}

/** Restore a trashed file to its original folder (Sprint 10 US3). */
export async function restoreFile(id: string): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/files/${id}/restore`, { method: 'POST', credentials: 'include' }),
  );
}

export interface FileLink {
  id: string;
  fileId: string;
  folderId: string;
}

/** Link a file into another folder — the link resolves the root (Sprint 10 US5). */
export async function createFileLink(id: string, folderId: string): Promise<FileLink> {
  return jsonOrThrow<FileLink>(
    await fetch(`${BASE}/files/${id}/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ folderId }),
    }),
  );
}

/** Remove a link appearance (Sprint 10 US5) — only that appearance disappears. */
export async function removeFileLink(linkId: string): Promise<void> {
  const res = await fetch(`${BASE}/links/${linkId}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}

export type CopyMode = 'full' | 'metadataOnly';

export interface CopyFileInput {
  id: string;
  targetFolderId: string;
  mode: CopyMode;
}

/** Copy a file (full or metadata-only) into a folder (Sprint 10 US4). */
export async function copyFile({ id, targetFolderId, mode }: CopyFileInput): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/files/${id}/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ targetFolderId, mode }),
    }),
  );
}

export interface RenameFileInput {
  id: string;
  name: string;
}

export interface MoveFileInput {
  id: string;
  targetFolderId: string;
}

/** A moved file: the entry plus whether a link to it in the destination was auto-replaced. */
export interface MovedFile extends FileEntry {
  replacedLink: boolean;
}

/** Move a file to another folder (Sprint 10 US2) — identity, metadata, and media preserved. */
export async function moveFile({ id, targetFolderId }: MoveFileInput): Promise<MovedFile> {
  return jsonOrThrow<MovedFile>(
    await fetch(`${BASE}/files/${id}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ targetFolderId }),
    }),
  );
}

/** Rename a file's unique name (Sprint 10 US1) — the title is not editable here (clarified). */
export async function renameFile({ id, name }: RenameFileInput): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/files/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name }),
    }),
  );
}

export async function renameFolder({ id, name }: RenameFolderInput): Promise<Folder> {
  return jsonOrThrow<Folder>(
    await fetch(`${BASE}/folders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name }),
    }),
  );
}

export async function deleteFolder(id: string): Promise<void> {
  const res = await fetch(`${BASE}/folders/${id}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}
