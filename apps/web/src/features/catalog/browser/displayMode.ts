import { useMutation, useQueryClient } from '@tanstack/react-query';
import { setWorkspaceUiState } from '@lib/apiClient';
import type { BrowserDisplayMode, WorkspaceUiState } from '@lib/apiClient';
import { useUiState, workspaceKeys } from '@features/shell/workspaces/api';

/** The three browser display modes, in switcher order. */
export const BROWSER_DISPLAY_MODES: readonly BrowserDisplayMode[] = [
  'detail',
  'mosaic',
  'snippet',
] as const;

const DEFAULT_MODE: BrowserDisplayMode = 'detail';

/**
 * The persisted file-browser display mode (Sprint 9 US1). Reads the workspaces ui-state via TanStack
 * Query (shared `workspaceKeys.uiState()` — same cache the workspace bootstrap uses) and defaults to
 * 'detail' while loading or when the server reports null. `setMode` updates the cache optimistically
 * and PUTs the WHOLE ui-state read-modify-write, preserving the active-workspace pointer; on failure
 * the cache is re-synced from the server.
 */
export function useBrowserDisplayMode(): [BrowserDisplayMode, (mode: BrowserDisplayMode) => void] {
  const queryClient = useQueryClient();
  const uiState = useUiState();
  const mode = uiState.data?.browserDisplayMode ?? DEFAULT_MODE;

  const mutation = useMutation({
    mutationFn: setWorkspaceUiState,
    onMutate: (next) => queryClient.setQueryData(workspaceKeys.uiState(), next),
    onError: () => queryClient.invalidateQueries({ queryKey: workspaceKeys.uiState() }),
  });

  const setMode = (next: BrowserDisplayMode) => {
    const current = queryClient.getQueryData<WorkspaceUiState>(workspaceKeys.uiState()) ?? {
      activeWorkspaceId: null,
      activeIsBuiltin: false,
    };
    mutation.mutate({ ...current, browserDisplayMode: next });
  };

  return [mode, setMode];
}
