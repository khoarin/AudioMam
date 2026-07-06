import { screen } from '@testing-library/react';
import { DOCK_PANEL_COMPONENT } from '@features/shell/dockPanels';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { useToolbarStore } from '@features/shell/toolbarStore';
import { BUILTIN_WORKSPACE_ID, useWorkspaceStore } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import type { Workspace, WorkspaceSnapshotEnvelope } from '@lib/apiClient';

/** A valid envelope whose layout carries exactly the given panels (mock-dock serialized shape). */
export function envelopeWith(panelIds: string[]): WorkspaceSnapshotEnvelope {
  return {
    version: 1,
    layout: {
      grid: {
        root: {
          type: 'branch',
          data: [{ type: 'leaf', data: { views: panelIds, activeView: panelIds[0], id: '1' } }],
        },
        width: 800,
        height: 600,
        orientation: 'HORIZONTAL',
      },
      panels: Object.fromEntries(
        panelIds.map((id) => [
          id,
          {
            id,
            contentComponent: DOCK_PANEL_COMPONENT,
            params: { panelId: id, titleKey: `shell.panel.${id}` },
            title: id,
          },
        ]),
      ),
    },
    toolbar: { shown: [], iconOverrides: {} },
  };
}

export function seedWorkspace(id: string, name: string, panelIds: string[]): Workspace {
  return {
    id,
    name,
    isDefault: false,
    updatedAt: '2026-07-05T10:00:00Z',
    createdAt: '2026-07-05T09:00:00Z',
    snapshot: envelopeWith(panelIds),
  };
}

export function resetShellStores(): void {
  resetWorkspaceMocks();
  usePanelLayoutStore.getState().resetToDefault();
  useToolbarStore.getState().resetToDefault();
  useWorkspaceStore.setState({ activeId: BUILTIN_WORKSPACE_ID, baseline: null });
}

/**
 * Wait until the FUNCTIONAL workspace selector is mounted (feature flag resolved) and its dirty
 * baseline is seeded — its accessible name is "Workspace: <active>", unlike the inert chip's plain
 * "Workspace". Interactions that must count as "unsaved changes" belong AFTER this point.
 * Generous timeout: the flag query can be slow under full-suite parallel load (MenuBar pattern).
 */
export async function findWorkspaceTrigger(): Promise<HTMLElement> {
  return screen.findByRole('button', { name: /workspace:/i }, { timeout: 5000 });
}
