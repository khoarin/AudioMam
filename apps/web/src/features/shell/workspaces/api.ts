import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  getWorkspaceUiState,
  listWorkspaces,
  setDefaultWorkspace,
  setWorkspaceUiState,
  updateWorkspace,
} from '@lib/apiClient';

/**
 * Server state for Workspaces. Workspace lists/snapshots/ui-state live ONLY in TanStack Query
 * (front-end §III); the session-only active-id + dirty baseline live in `workspaceStore` and are
 * never duplicated here.
 */
export const workspaceKeys = {
  all: ['workspaces'] as const,
  list: () => [...workspaceKeys.all, 'list'] as const,
  detail: (id: string) => [...workspaceKeys.all, 'detail', id] as const,
  uiState: () => [...workspaceKeys.all, 'ui-state'] as const,
};

export function useWorkspaces(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: workspaceKeys.list(),
    queryFn: listWorkspaces,
    enabled: options.enabled ?? true,
  });
}

/** One workspace incl. snapshot — fetched on demand (switch / sign-in apply). */
export function useWorkspace(id: string, options: { enabled: boolean }) {
  return useQuery({
    queryKey: workspaceKeys.detail(id),
    queryFn: () => getWorkspace(id),
    enabled: options.enabled,
  });
}

export function useUiState(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: workspaceKeys.uiState(),
    queryFn: getWorkspaceUiState,
    enabled: options.enabled ?? true,
  });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createWorkspace,
    onSuccess: (created) => {
      qc.setQueryData(workspaceKeys.detail(created.id), created);
      return qc.invalidateQueries({ queryKey: workspaceKeys.list() });
    },
  });
}

export function useUpdateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateWorkspace,
    onSuccess: (updated) => {
      qc.setQueryData(workspaceKeys.detail(updated.id), updated);
      return qc.invalidateQueries({ queryKey: workspaceKeys.list() });
    },
  });
}

export function useDeleteWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteWorkspace,
    onSuccess: (_void, id) => {
      qc.removeQueries({ queryKey: workspaceKeys.detail(id) });
      // Deletion can null the server-side last-active pointer (ON DELETE SET NULL).
      return Promise.all([
        qc.invalidateQueries({ queryKey: workspaceKeys.list() }),
        qc.invalidateQueries({ queryKey: workspaceKeys.uiState() }),
      ]);
    },
  });
}

export function useSetDefaultWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: setDefaultWorkspace,
    onSuccess: () => qc.invalidateQueries({ queryKey: workspaceKeys.list() }),
  });
}

export function useSetUiState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: setWorkspaceUiState,
    onSuccess: (_void, state) => {
      qc.setQueryData(workspaceKeys.uiState(), state);
    },
  });
}
