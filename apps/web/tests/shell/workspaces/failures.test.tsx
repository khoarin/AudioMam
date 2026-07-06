import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { useWorkspaceStore, BUILTIN_WORKSPACE_ID } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { findWorkspaceTrigger, resetShellStores, seedWorkspace } from './helpers';

const API = 'http://localhost/api';

/**
 * Failure paths (013 FR-010/FR-012, T040): every failed save/switch/delete leaves the on-screen
 * arrangement untouched, and a stale/invalid snapshot degrades along the fallback chain — the
 * shell is never broken or empty (SC-006).
 */
describe('Workspaces failure paths', () => {
  beforeEach(resetShellStores);

  it('a failed switch (fetch 500) leaves the current arrangement untouched (FR-012)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    server.use(
      http.get(`${API}/workspaces/:id`, () =>
        HttpResponse.json({ title: 'boom', status: 500, code: 'server.unexpected_error' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));

    // Still on the built-in default with every panel present — nothing was torn down.
    expect(useWorkspaceStore.getState().activeId).toBe(BUILTIN_WORKSPACE_ID);
    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(true);
  });

  it('an invalid snapshot falls back along the chain — never a broken shell (FR-010/SC-006)', async () => {
    const broken = seedWorkspace('ws-1', 'Broken', ['editor']);
    // Corrupt the envelope: an unsupported version must be rejected at apply time.
    broken.snapshot = { ...broken.snapshot, version: 99 };
    resetWorkspaceMocks({ workspaces: [broken] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Broken' }));
    await user.keyboard('{Escape}');

    // No designated default exists → the built-in default applies; the shell stays usable.
    expect(useWorkspaceStore.getState().activeId).toBe(BUILTIN_WORKSPACE_ID);
    expect(await screen.findByRole('region', { name: 'Editor' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument();
  });

  it('a failed delete keeps the workspace listed (FR-012)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    server.use(
      http.delete(`${API}/workspaces/:id`, () =>
        HttpResponse.json({ title: 'boom', status: 500, code: 'server.unexpected_error' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitem', { name: /manage workspaces/i }));
    const manage = await screen.findByRole('dialog', { name: /manage workspaces/i });
    await user.click(within(manage).getByRole('button', { name: /delete mix/i }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^delete$/i }),
    );

    // The row is still there — nothing was optimistically removed.
    expect(await within(manage).findByText('Mix')).toBeInTheDocument();
  });

  it('a failed in-place save keeps the dirty state and stays put (FR-012)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor', 'mixer'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    // Activate Mix, then make its arrangement dirty and try to save while the server fails.
    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));
    await user.keyboard('{Escape}');
    server.use(
      http.put(`${API}/workspaces/:id`, () =>
        HttpResponse.json({ title: 'boom', status: 500, code: 'server.unexpected_error' }, { status: 500 }),
      ),
    );
    await user.click(screen.getByRole('button', { name: /view/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mixer' }));
    await user.keyboard('{Escape}');

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitem', { name: /^save workspace$/i }));

    // Still the active workspace, arrangement untouched (mixer stays closed as the user left it).
    expect(useWorkspaceStore.getState().activeId).toBe('ws-1');
    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
  });
});
