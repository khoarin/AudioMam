import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteEdit, listEdits, renameEdit, saveEdit } from '@lib/apiClient';

/**
 * TanStack Query hooks for the caller's saved edits (Sprint 15, feature 023). Mirrors the Search /
 * Workspaces client. The saved-edits list is the single server-state cache; save / rename / delete
 * invalidate it. Opening an edit (GetEdit + source resolution) is an imperative flow — see openEdit.ts.
 */

export const editorKeys = {
  all: ['editor', 'edits'] as const,
  list: () => [...editorKeys.all, 'list'] as const,
};

export function useEdits() {
  return useQuery({ queryKey: editorKeys.list(), queryFn: listEdits });
}

export function useSaveEdit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, document }: { name: string; document: unknown }) => saveEdit(name, document),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: editorKeys.list() }),
  });
}

export function useRenameEdit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameEdit(id, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: editorKeys.list() }),
  });
}

export function useDeleteEdit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteEdit(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: editorKeys.list() }),
  });
}
