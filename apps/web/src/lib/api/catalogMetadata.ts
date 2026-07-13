import { BASE } from './base';
import { jsonOrThrow } from './http';
import type { FileEntry } from './catalog';

// --- Sprint 11 (feature 018): AM metadata, languages & reference data ---

/** A language from the fixed seeded pick-list. */
export interface Language {
  id: string;
  code: string;
  name: string;
}

/** A category taxonomy node with nested children (GET /api/categories). */
export interface CategoryNode {
  id: string;
  name: string;
  isSystem: boolean;
  children: CategoryNode[];
}

export interface Group {
  id: string;
  name: string;
  memberIds: string[];
}

/** A file lifecycle status from the fixed seeded set (isProtected blocks trashing). */
export interface Status {
  id: string;
  code: string;
  isInitial: boolean;
  isProtected: boolean;
}

export async function getLanguages(): Promise<Language[]> {
  return jsonOrThrow<Language[]>(await fetch(`${BASE}/languages`, { credentials: 'include' }));
}

export async function getStatuses(): Promise<Status[]> {
  return jsonOrThrow<Status[]>(await fetch(`${BASE}/statuses`, { credentials: 'include' }));
}

/** Manually set the file's status — free-form over the seeded set (feature 018 US2). */
export async function changeFileStatus({ id, statusId }: { id: string; statusId: string }): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/files/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ statusId }),
    }),
  );
}

export async function getCategories(): Promise<CategoryNode[]> {
  return jsonOrThrow<CategoryNode[]>(await fetch(`${BASE}/categories`, { credentials: 'include' }));
}

export async function getGroups(): Promise<Group[]> {
  return jsonOrThrow<Group[]>(await fetch(`${BASE}/groups`, { credentials: 'include' }));
}

/** The full editable AM field set — a whole-form save (feature 018 US1). */
export interface UpdateFileMetadataInput {
  id: string;
  title: string | null;
  groupId: string;
  categoryId: string;
  description: string | null;
  author: string | null;
  editor: string | null;
  source: string | null;
  languageId: string | null;
  airAt: string | null;
  keywords: string[];
}

/** One changed field inside a metadataEdited history entry (previous → new values). */
export interface FieldChange {
  field: string;
  previous: string | string[] | null;
  new: string | string[] | null;
}

/** One immutable entry of a file's history (feature 018 US3), newest first. `detail` is
 * kind-specific: metadataEdited { changes }, statusChanged { previousStatusId, newStatusId },
 * renamed { previous, new }, moved { from/toFolderId, from/toFolderName (snapshots) },
 * created {} | { copiedFromFileId }, trashed/restored {}. */
export interface FileHistoryEntry {
  id: string;
  kind:
    | 'created'
    | 'metadataEdited'
    | 'statusChanged'
    | 'renamed'
    | 'moved'
    | 'trashed'
    | 'restored'
    | 'exported';
  actorId: string;
  actorName: string;
  occurredAt: string;
  detail: Record<string, unknown> & { changes?: FieldChange[] };
}

// --- Sprint 12 (feature 019): MP3 download & watch-folder export (Delivery flag) ---

/** The authenticated URL that streams the file transcoded to MP3 as an attachment (US1). A plain
 * navigation to this URL triggers the browser download; not audited. */
export function downloadFileUrl(id: string): string {
  return `${BASE}/files/${id}/download`;
}

/** Result of a watch-folder export (US2): the unique base name written and the canonical format. */
export interface ExportResult {
  exportedAs: string;
  format: string;
}

/** Export the file to the configured watch folder (media + Dalet XML); records an `exported`
 * history entry; status unchanged (feature 019 US2). */
export async function exportFile(id: string): Promise<ExportResult> {
  return jsonOrThrow<ExportResult>(
    await fetch(`${BASE}/files/${id}/export`, { method: 'POST', credentials: 'include' }),
  );
}

/** The file's history, newest first (read right; feature 018 US3). */
export async function getFileHistory(fileId: string): Promise<FileHistoryEntry[]> {
  return jsonOrThrow<FileHistoryEntry[]>(
    await fetch(`${BASE}/files/${fileId}/history`, { credentials: 'include' }),
  );
}

/** Save the AM form (feature 018 US1). The server diffs and records one history entry per
 * effective save; saving identical values is a harmless no-op. */
export async function updateFileMetadata({ id, ...body }: UpdateFileMetadataInput): Promise<FileEntry> {
  return jsonOrThrow<FileEntry>(
    await fetch(`${BASE}/files/${id}/metadata`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    }),
  );
}
