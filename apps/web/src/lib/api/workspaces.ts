import { BASE } from './base';
import { jsonOrThrow, throwProblem } from './http';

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
