import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getWorkspace } from '@lib/apiClient';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { useDockApi } from '../dockApi';
import { useUiState, useWorkspaces, workspaceKeys } from './api';
import { useWorkspaceActions } from './useWorkspaceActions';

/**
 * Post–sign-in bootstrap (US2 / FR-007): once the dock and the server state are ready, apply —
 * exactly once per mount — the user's **last-active** workspace; when unset, the **designated
 * default**; else keep the **built-in default** the dock already built. The dock renders the
 * built-in arrangement while this resolves, so the shell is never blank; any failure simply leaves
 * it in place (SC-006). Runs only when the `Workspaces` flag is on.
 */
export function useActiveWorkspace(): void {
  const { enabled } = useFeatureFlag('Workspaces');
  const dockApi = useDockApi();
  const queryClient = useQueryClient();
  const { data: uiState, isError: uiStateFailed } = useUiState({ enabled });
  const { data: workspaces } = useWorkspaces({ enabled });
  const { applyWorkspace } = useWorkspaceActions();
  const bootstrapped = useRef(false);

  useEffect(() => {
    if (bootstrapped.current || !enabled || !dockApi) return;
    if (uiStateFailed) {
      bootstrapped.current = true; // built-in stays on screen — nothing to apply (SC-006)
      return;
    }
    if (!uiState || !workspaces) return;
    bootstrapped.current = true;

    const applyById = async (id: string) => {
      const workspace = await queryClient.fetchQuery({
        queryKey: workspaceKeys.detail(id),
        queryFn: () => getWorkspace(id),
      });
      await applyWorkspace(workspace);
    };

    void (async () => {
      try {
        if (uiState.activeWorkspaceId) {
          await applyById(uiState.activeWorkspaceId);
          return;
        }
        if (uiState.activeIsBuiltin) {
          // The built-in default is what the dock already built at boot — re-applying would only
          // reset a layout the user may already be arranging. Nothing to do.
          return;
        }
        const designated = workspaces.find((w) => w.isDefault);
        if (designated) await applyById(designated.id);
        // No default designated → the built-in arrangement already on screen is correct (FR-007).
      } catch {
        // Any failure leaves the built-in arrangement in place — never a broken shell (SC-006).
      }
    })();
  }, [enabled, dockApi, uiState, uiStateFailed, workspaces, queryClient, applyWorkspace]);
}
