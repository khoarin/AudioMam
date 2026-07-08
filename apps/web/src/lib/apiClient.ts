const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

export interface SampleResult {
  value: string;
  generatedAt: string;
  correlationId: string;
}

export interface ApiProblem {
  title?: string;
  status: number;
  code: string;
  correlationId?: string;
}

export class ApiError extends Error {
  readonly problem: ApiProblem;

  constructor(problem: ApiProblem) {
    super(problem.code);
    this.problem = problem;
  }
}

async function throwProblem(res: Response): Promise<never> {
  let problem: ApiProblem = { status: res.status, code: 'server.unexpected_error' };
  try {
    problem = { ...problem, ...(await res.json()) };
  } catch {
    /* keep default problem */
  }
  throw new ApiError(problem);
}

export async function login(username: string, password: string): Promise<void> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) await throwProblem(res);
}

export async function logout(): Promise<void> {
  await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
}

/** True when the session cookie is still valid — used to restore the authenticated view on reload. */
export async function getSession(): Promise<boolean> {
  const res = await fetch(`${BASE}/auth/session`, { credentials: 'include' });
  return res.ok;
}

export async function getSample(): Promise<SampleResult> {
  const res = await fetch(`${BASE}/sample`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SampleResult;
}

export interface FeatureFlag {
  name: string;
  enabled: boolean;
}

export async function getFeatures(): Promise<FeatureFlag[]> {
  const res = await fetch(`${BASE}/features`, { credentials: 'include' });
  if (!res.ok) return [];
  return (await res.json()) as FeatureFlag[];
}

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
}

export interface FolderContents {
  folders: Folder[];
  files: FileEntry[];
}

// --- Search (Sprint 13, feature 021) — shapes mirror docs/api/audiomam-api.openapi.yaml ---

export interface SearchResult {
  fileId: string;
  folderId: string;
  name: string;
  /** Withheld (null) when the caller may browse but not read the containing folder. */
  title: string | null;
  folderPath: string;
}

export interface SearchResponse {
  results: SearchResult[];
  hasMore: boolean;
}

/**
 * Quick full-text search across file metadata (Sprint 13). Diacritic- and case-insensitive
 * substring matching, permission-scoped server-side. The caller MUST pass a query of ≥ 3 characters
 * (FR-013); the search box gates on this before calling, so a too-short call is a programming error.
 */
export async function searchFiles(query: string): Promise<SearchResponse> {
  const res = await fetch(`${BASE}/search?q=${encodeURIComponent(query)}`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchResponse;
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

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as T;
}

// --- Workspaces (Sprint 7) — shapes mirror docs/api/audiomam-api.openapi.yaml ---

/** Toolbar customization captured inside a workspace snapshot. */
export interface WorkspaceToolbarSnapshot {
  shown: string[];
  iconOverrides: Record<string, string>;
}

/**
 * The client-owned, versioned snapshot envelope (opaque to the server). `layout` is the
 * dockview-react `SerializedDockview` produced by `api.toJSON()`; it never contains popout groups
 * (normalized to floating at capture) and never contains the theme.
 */
export interface WorkspaceSnapshotEnvelope {
  version: number;
  layout: Record<string, unknown>;
  toolbar: WorkspaceToolbarSnapshot;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  isDefault: boolean;
  updatedAt: string;
}

export interface Workspace extends WorkspaceSummary {
  snapshot: WorkspaceSnapshotEnvelope;
  createdAt: string;
}

/** File-browser display mode persisted in the per-user ui-state (Sprint 9). */
export type BrowserDisplayMode = 'detail' | 'mosaic' | 'snippet';

/**
 * The per-user last-active pointer: null+false = unset (fallback chain), null+true = built-in.
 * PUT replaces the WHOLE state, so writers must read-modify-write: send the current pointer along
 * with any changed field. `browserDisplayMode` null/omitted = the default ('detail').
 */
export interface WorkspaceUiState {
  activeWorkspaceId: string | null;
  activeIsBuiltin: boolean;
  browserDisplayMode?: BrowserDisplayMode | null;
}

export interface CreateWorkspaceInput {
  name: string;
  snapshot: WorkspaceSnapshotEnvelope;
}

export interface UpdateWorkspaceInput {
  id: string;
  name?: string;
  snapshot?: WorkspaceSnapshotEnvelope;
}

/** The user's workspaces as summaries (no snapshots), ordered by name. */
export async function listWorkspaces(): Promise<WorkspaceSummary[]> {
  return jsonOrThrow<WorkspaceSummary[]>(
    await fetch(`${BASE}/workspaces`, { credentials: 'include' }),
  );
}

export async function createWorkspace(input: CreateWorkspaceInput): Promise<Workspace> {
  return jsonOrThrow<Workspace>(
    await fetch(`${BASE}/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(input),
    }),
  );
}

/** One workspace incl. its snapshot — fetched on switch and at sign-in. */
export async function getWorkspace(id: string): Promise<Workspace> {
  return jsonOrThrow<Workspace>(await fetch(`${BASE}/workspaces/${id}`, { credentials: 'include' }));
}

/** Rename and/or replace the snapshot (update-in-place save). */
export async function updateWorkspace({ id, ...changes }: UpdateWorkspaceInput): Promise<Workspace> {
  return jsonOrThrow<Workspace>(
    await fetch(`${BASE}/workspaces/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(changes),
    }),
  );
}

export async function deleteWorkspace(id: string): Promise<void> {
  const res = await fetch(`${BASE}/workspaces/${id}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}

/** Designate the user's default workspace (idempotent; moves the single marker). */
export async function setDefaultWorkspace(id: string): Promise<WorkspaceSummary> {
  return jsonOrThrow<WorkspaceSummary>(
    await fetch(`${BASE}/workspaces/${id}/default`, { method: 'PUT', credentials: 'include' }),
  );
}

export async function getWorkspaceUiState(): Promise<WorkspaceUiState> {
  return jsonOrThrow<WorkspaceUiState>(
    await fetch(`${BASE}/workspaces/ui-state`, { credentials: 'include' }),
  );
}

/** Record the active selection after a successful apply (last completed write wins). */
export async function setWorkspaceUiState(state: WorkspaceUiState): Promise<void> {
  const res = await fetch(`${BASE}/workspaces/ui-state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(state),
  });
  if (!res.ok) await throwProblem(res);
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

/** Send a file to the recoverable trash (Sprint 10 US3). */
export async function trashFile(id: string): Promise<void> {
  const res = await fetch(`${BASE}/files/${id}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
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
