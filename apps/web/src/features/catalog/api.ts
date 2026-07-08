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
  searchFiltersActive,
  getSearchPreferences,
  setSearchPreferences,
  listSearchProfiles,
  saveSearchProfile,
  renameSearchProfile,
  deleteSearchProfile,
  getSearchHistory,
  recordSearch,
  clearSearchHistory,
  updateFileMetadata,
  type SearchFilters,
  type ResultSort,
  type SearchDefinitionPayload,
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
  // Sprint 13 (feature 021), extended Sprint 14: full-text search keyed by the (debounced) query text,
  // the active structured filters, and the sort, so changing any of them refetches.
  search: (query: string, filters?: SearchFilters, sort?: ResultSort) =>
    [...catalogKeys.all, 'search', query, filters ?? {}, sort ?? {}] as const,
  // Sprint 14: the caller's standing result-view preference (columns + sort).
  searchPreferences: () => [...catalogKeys.all, 'search', 'preferences'] as const,
  // Sprint 14: the caller's saved search profiles.
  searchProfiles: () => [...catalogKeys.all, 'search', 'profiles'] as const,
  // Sprint 14: the caller's search history.
  searchHistory: () => [...catalogKeys.all, 'search', 'history'] as const,
};

/** Minimum query length before a search runs (FR-013) — mirrors the back-end SearchQueryText rule. */
export const SEARCH_MIN_LENGTH = 3;

/**
 * Advanced full-text search (Sprint 13, extended Sprint 14). Pass the already-debounced query and the
 * active filters. The query text only constrains once it reaches the {@link SEARCH_MIN_LENGTH} minimum
 * (FR-013) — below that it is dropped — but a filters-only search is valid (FR-008), so the request
 * runs when the query is long enough OR any filter is active. Not retried or kept stale-long.
 */
export function useSearchFiles(query: string, filters?: SearchFilters, sort?: ResultSort) {
  const trimmed = query.trim();
  const effectiveQuery = trimmed.length >= SEARCH_MIN_LENGTH ? trimmed : '';
  const active = searchFiltersActive(filters);
  return useQuery({
    queryKey: catalogKeys.search(effectiveQuery, filters, sort),
    queryFn: async () => searchResponseSchema.parse(await searchFiles(effectiveQuery, filters, sort)),
    enabled: effectiveQuery.length >= SEARCH_MIN_LENGTH || active,
    retry: false,
    staleTime: 30_000,
  });
}

/** The caller's standing result-view preference (Sprint 14, feature 022 FR-012); loaded when the
 * popup opens. Falls back to the server's fixed default when none is stored. */
export function useSearchPreferences(enabled = true) {
  return useQuery({
    queryKey: catalogKeys.searchPreferences(),
    queryFn: getSearchPreferences,
    enabled,
    staleTime: 60_000,
  });
}

/** Persist the caller's standing result-view preference and prime the cache (Sprint 14, FR-012). */
export function useSetSearchPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setSearchPreferences,
    onSuccess: (data) => queryClient.setQueryData(catalogKeys.searchPreferences(), data),
  });
}

/** The caller's saved search profiles (Sprint 14, feature 022 FR-014); loaded when the popup opens. */
export function useSearchProfiles(enabled = true) {
  return useQuery({
    queryKey: catalogKeys.searchProfiles(),
    queryFn: listSearchProfiles,
    enabled,
    staleTime: 60_000,
  });
}

/** Save (upsert) a search profile and refresh the list (Sprint 14, FR-013). */
export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; definition: SearchDefinitionPayload }) =>
      saveSearchProfile(input.name, input.definition),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.searchProfiles() }),
  });
}

/** Rename a profile and refresh the list (Sprint 14, FR-014). */
export function useRenameProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; name: string }) => renameSearchProfile(input.id, input.name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.searchProfiles() }),
  });
}

/** Delete a profile and refresh the list (Sprint 14, FR-014). */
export function useDeleteProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSearchProfile,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.searchProfiles() }),
  });
}

/** The caller's bucketed search history (Sprint 14, feature 022 FR-016); loaded when opened. */
export function useSearchHistory(enabled = true) {
  return useQuery({
    queryKey: catalogKeys.searchHistory(),
    queryFn: getSearchHistory,
    enabled,
    staleTime: 30_000,
  });
}

/** Record a committed search into history (Sprint 14, FR-017). Fire-and-forget; refreshes the list. */
export function useRecordSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: recordSearch,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.searchHistory() }),
  });
}

/** Clear the caller's search history (Sprint 14, FR-017). */
export function useClearHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clearSearchHistory,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.searchHistory() }),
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
