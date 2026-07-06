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

export interface FileEntry {
  id: string;
  folderId: string;
  name: string;
  title: string | null;
  ownerId: string;
  groupId: string;
  categoryId: string;
  statusId: string;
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

/** The per-user last-active pointer: null+false = unset (fallback chain), null+true = built-in. */
export interface WorkspaceUiState {
  activeWorkspaceId: string | null;
  activeIsBuiltin: boolean;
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
