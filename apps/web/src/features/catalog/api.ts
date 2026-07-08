import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  browseFolder,
  changeFileStatus,
  createFolder,
  deleteFolder,
  exportFile,
  getCategories,
  getFileHistory,
  getGroups,
  getLanguages,
  getStatuses,
  listRootFolders,
  listTrash,
  renameFile,
  renameFolder,
  restoreFile,
  searchFiles,
  updateFileMetadata,
} from '@lib/apiClient';
import { searchResponseSchema } from './search/searchSchemas';

/**
 * Server state for the folder tree. Server data lives ONLY in TanStack Query (front-end §III);
 * the tree's expanded/selected state is local UI state held by the components, never duplicated here.
 */
export const catalogKeys = {
  all: ['catalog'] as const,
  roots: () => [...catalogKeys.all, 'folders', 'roots'] as const,
  contents: (folderId: string) => [...catalogKeys.all, 'folders', 'contents', folderId] as const,
  trash: () => [...catalogKeys.all, 'trash'] as const,
  // Sprint 11 (feature 018): reference pick-lists + per-file history.
  languages: () => [...catalogKeys.all, 'languages'] as const,
  categories: () => [...catalogKeys.all, 'categories'] as const,
  groups: () => [...catalogKeys.all, 'groups'] as const,
  statuses: () => [...catalogKeys.all, 'statuses'] as const,
  history: (fileId: string) => [...catalogKeys.all, 'files', fileId, 'history'] as const,
  // Sprint 13 (feature 021): quick full-text search, keyed by the (debounced) query text.
  search: (query: string) => [...catalogKeys.all, 'search', query] as const,
};

/** Minimum query length before a search runs (FR-013) — mirrors the back-end SearchQueryText rule. */
export const SEARCH_MIN_LENGTH = 3;

/**
 * Quick full-text search (Sprint 13). Pass the already-debounced query; the query only runs once it
 * reaches the {@link SEARCH_MIN_LENGTH} minimum (FR-001/FR-013), so no request fires on short input.
 * Results are not retried or kept stale-long — the box is ephemeral.
 */
export function useSearchFiles(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: catalogKeys.search(trimmed),
    queryFn: async () => searchResponseSchema.parse(await searchFiles(trimmed)),
    enabled: trimmed.length >= SEARCH_MIN_LENGTH,
    retry: false,
    staleTime: 30_000,
  });
}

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

/** Sprint 10 US1 — rename a file; the file's folder listing refreshes on success (FR-013). */
export function useRenameFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: renameFile,
    onSuccess: (file) =>
      qc.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) }),
  });
}

/** Sprint 10 US3 — the trashed files the user may see (Trash node). */
export function useTrash(options: { enabled: boolean }) {
  return useQuery({ queryKey: catalogKeys.trash(), queryFn: listTrash, enabled: options.enabled });
}

/** Restore a trashed file; the trash list and the file's original folder refresh on success. */
export function useRestoreFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: restoreFile,
    onSuccess: (file) => {
      void qc.invalidateQueries({ queryKey: catalogKeys.trash() });
      void qc.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) });
    },
  });
}

// --- Sprint 11 (feature 018): AM form reference pick-lists + metadata save ---

/** The fixed language pick-list (reference data — effectively static, cache indefinitely). */
export function useLanguages() {
  return useQuery({ queryKey: catalogKeys.languages(), queryFn: getLanguages, staleTime: Infinity });
}

export function useCategories() {
  return useQuery({ queryKey: catalogKeys.categories(), queryFn: getCategories, staleTime: 60_000 });
}

export function useGroups() {
  return useQuery({ queryKey: catalogKeys.groups(), queryFn: getGroups, staleTime: 60_000 });
}

/** The file's history, newest first (US3) — fetched when the dialog opens. */
export function useFileHistory(fileId: string, options: { enabled: boolean }) {
  return useQuery({
    queryKey: catalogKeys.history(fileId),
    queryFn: () => getFileHistory(fileId),
    enabled: options.enabled,
  });
}

/** The fixed status set (isProtected marks statuses that block trashing). */
export function useStatuses() {
  return useQuery({ queryKey: catalogKeys.statuses(), queryFn: getStatuses, staleTime: Infinity });
}

/** Manual status change (US2); the file's folder listing refreshes on success. */
export function useChangeFileStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: changeFileStatus,
    onSuccess: (file) =>
      qc.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) }),
  });
}

/** Save the AM form; the file's folder listing refreshes on success (refresh-on-action). */
export function useUpdateFileMetadata() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateFileMetadata,
    onSuccess: (file) =>
      qc.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) }),
  });
}

/** Export a file to the watch folder (feature 019 US2). On success the file's history changes
 * (a new `exported` entry), so its history query is invalidated. */
export function useExportFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => exportFile(fileId),
    onSuccess: (_result, fileId) =>
      qc.invalidateQueries({ queryKey: catalogKeys.history(fileId) }),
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
