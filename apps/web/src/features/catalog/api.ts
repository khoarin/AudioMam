import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  browseFolder,
  createFolder,
  deleteFolder,
  listRootFolders,
  renameFolder,
} from '@lib/apiClient';

/**
 * Server state for the folder tree. Server data lives ONLY in TanStack Query (front-end §III);
 * the tree's expanded/selected state is local UI state held by the components, never duplicated here.
 */
export const catalogKeys = {
  all: ['catalog'] as const,
  roots: () => [...catalogKeys.all, 'folders', 'roots'] as const,
  contents: (folderId: string) => [...catalogKeys.all, 'folders', 'contents', folderId] as const,
};

export function useFolderRoots() {
  return useQuery({ queryKey: catalogKeys.roots(), queryFn: listRootFolders });
}

/** Lazily loads a folder's contents — only enabled once the node is expanded/opened (§V, FR-002). */
export function useFolderContents(folderId: string, options: { enabled: boolean }) {
  return useQuery({
    queryKey: catalogKeys.contents(folderId),
    queryFn: () => browseFolder(folderId),
    enabled: options.enabled,
  });
}

/** Invalidate the level a folder lives in: its parent's contents, or the roots for a top-level folder. */
function useInvalidateLevel() {
  const qc = useQueryClient();
  return (parentId: string | null) =>
    qc.invalidateQueries({
      queryKey: parentId ? catalogKeys.contents(parentId) : catalogKeys.roots(),
    });
}

export function useCreateFolder() {
  const invalidateLevel = useInvalidateLevel();
  return useMutation({
    mutationFn: createFolder,
    onSuccess: (folder) => invalidateLevel(folder.parentId),
  });
}

export function useRenameFolder() {
  const invalidateLevel = useInvalidateLevel();
  return useMutation({
    mutationFn: renameFolder,
    onSuccess: (folder) => invalidateLevel(folder.parentId),
  });
}

export function useDeleteFolder() {
  const invalidateLevel = useInvalidateLevel();
  // The caller passes the deleted folder's parentId so we invalidate the right level (server-confirmed).
  return useMutation({
    mutationFn: ({ id }: { id: string; parentId: string | null }) => deleteFolder(id),
    onSuccess: (_void, variables) => invalidateLevel(variables.parentId),
  });
}
