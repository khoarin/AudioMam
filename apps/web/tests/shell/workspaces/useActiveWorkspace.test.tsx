import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { useWorkspaceStore, BUILTIN_WORKSPACE_ID } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { findWorkspaceTrigger, resetShellStores, seedWorkspace } from './helpers';

/**
 * Sign-in / reload bootstrap (US2 / FR-007 / FR-013): the shell applies the last-active workspace;
 * when unset, the designated default; else the built-in default. A failed fetch leaves the built-in
 * arrangement (never a broken shell — SC-006), and every successful switch records ui-state.
 */
describe('useActiveWorkspace bootstrap chain', () => {
  beforeEach(resetShellStores);

  it('applies the recorded last-active workspace at start', async () => {
    resetWorkspaceMocks({
      workspaces: [seedWorkspace('ws-1', 'Mix', ['editor', 'folderTree'])],
      uiState: { activeWorkspaceId: 'ws-1', activeIsBuiltin: false },
    });
    renderWithProviders(<WorkspaceShell />);

    await waitFor(() => expect(useWorkspaceStore.getState().activeId).toBe('ws-1'));
    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Editor' })).toBeInTheDocument();
  });

  it('falls back to the designated default when no last-active is recorded', async () => {
    const designated = { ...seedWorkspace('ws-2', 'Edit', ['editor']), isDefault: true };
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor', 'mixer']), designated] });
    renderWithProviders(<WorkspaceShell />);

    await waitFor(() => expect(useWorkspaceStore.getState().activeId).toBe('ws-2'));
    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
  });

  it('keeps the built-in default when nothing is recorded and no default is designated', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    // Every default panel is present; the built-in default stays active.
    expect(await screen.findByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe(BUILTIN_WORKSPACE_ID);
  });

  it('honours an explicitly-chosen built-in default (null + activeIsBuiltin)', async () => {
    resetWorkspaceMocks({
      workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])],
      uiState: { activeWorkspaceId: null, activeIsBuiltin: true },
    });
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    expect(await screen.findByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe(BUILTIN_WORKSPACE_ID);
  });

  it('leaves the built-in arrangement when the ui-state fetch fails (SC-006)', async () => {
    server.use(
      http.get('http://localhost/api/workspaces/ui-state', () =>
        HttpResponse.json({ title: 'boom', status: 500, code: 'server.unexpected_error' }, { status: 500 }),
      ),
    );
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    expect(await screen.findByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe(BUILTIN_WORKSPACE_ID);
  });

  it('records ui-state after a successful user switch (FR-013)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const recorded: Array<{ activeWorkspaceId: string | null; activeIsBuiltin: boolean }> = [];
    server.use(
      http.put('http://localhost/api/workspaces/ui-state', async ({ request }) => {
        recorded.push((await request.json()) as (typeof recorded)[number]);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));

    await waitFor(() =>
      // The recorded pointer carries the browser display mode through (whole-state PUT, Sprint 9).
      expect(recorded).toContainEqual({
        activeWorkspaceId: 'ws-1',
        activeIsBuiltin: false,
        browserDisplayMode: null,
      }),
    );
  });
});
