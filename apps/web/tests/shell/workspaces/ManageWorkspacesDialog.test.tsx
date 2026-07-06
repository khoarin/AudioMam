import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { useWorkspaceStore } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { findWorkspaceTrigger, resetShellStores, seedWorkspace } from './helpers';

async function openManage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await findWorkspaceTrigger());
  await user.click(await screen.findByRole('menuitem', { name: /manage workspaces/i }));
  return screen.findByRole('dialog', { name: /manage workspaces/i });
}

describe('ManageWorkspacesDialog (US3 — rename, delete, set default)', () => {
  beforeEach(resetShellStores);

  it('renames a workspace (incl. Vietnamese) keeping its arrangement', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix 2', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const manage = await openManage(user);
    await user.click(within(manage).getByRole('button', { name: /rename mix 2/i }));

    const rename = await screen.findByRole('dialog', { name: /rename workspace/i });
    const input = within(rename).getByRole('textbox', { name: /name/i });
    await user.clear(input);
    await user.type(input, 'Phát sóng');
    await user.click(within(rename).getByRole('button', { name: /^rename$/i }));

    expect(await within(manage).findByText('Phát sóng')).toBeInTheDocument();
    expect(within(manage).queryByText('Mix 2')).not.toBeInTheDocument();
  });

  it('deletes a workspace after confirmation', async () => {
    resetWorkspaceMocks({
      workspaces: [seedWorkspace('ws-1', 'Mix', ['editor']), seedWorkspace('ws-2', 'Edit', ['editor'])],
    });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const manage = await openManage(user);
    await user.click(within(manage).getByRole('button', { name: /delete edit/i }));

    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: /^delete$/i }));

    await waitFor(() => expect(within(manage).queryByText('Edit')).not.toBeInTheDocument());
    expect(within(manage).getByText('Mix')).toBeInTheDocument(); // others unaffected
  });

  it('moves the default marker between workspaces', async () => {
    resetWorkspaceMocks({
      workspaces: [
        { ...seedWorkspace('ws-1', 'Mix', ['editor']), isDefault: true },
        seedWorkspace('ws-2', 'Edit', ['editor']),
      ],
    });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const manage = await openManage(user);
    await user.click(within(manage).getByRole('button', { name: /set edit as default/i }));

    // The single marker moves: Edit gains the badge, Mix loses it. Three "Default" texts total:
    // the built-in row's NAME + the built-in row's badge + the newly designated workspace's badge.
    await waitFor(() => {
      const badges = within(manage).getAllByText(/^default$/i);
      expect(badges).toHaveLength(3);
    });
    expect(within(manage).queryByRole('button', { name: /set edit as default/i })).toBeNull();
    expect(within(manage).getByRole('button', { name: /set mix as default/i })).toBeInTheDocument();
  });

  it('offers no rename/delete/set-default for the built-in default row', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const manage = await openManage(user);

    expect(within(manage).queryByRole('button', { name: /rename default/i })).toBeNull();
    expect(within(manage).queryByRole('button', { name: /delete default/i })).toBeNull();
    expect(within(manage).queryByRole('button', { name: /set default as default/i })).toBeNull();
  });

  it('deleting the ACTIVE workspace applies the designated default (unified fallback chain)', async () => {
    resetWorkspaceMocks({
      workspaces: [
        seedWorkspace('ws-1', 'Mix', ['editor']),
        { ...seedWorkspace('ws-2', 'Edit', ['editor', 'mixer']), isDefault: true },
      ],
      uiState: { activeWorkspaceId: 'ws-1', activeIsBuiltin: false },
    });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await waitFor(() => expect(useWorkspaceStore.getState().activeId).toBe('ws-1'));

    const manage = await openManage(user);
    await user.click(within(manage).getByRole('button', { name: /delete mix/i }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^delete$/i }),
    );

    // The active workspace is gone → the designated default ("Edit") applies.
    await waitFor(() => expect(useWorkspaceStore.getState().activeId).toBe('ws-2'));
  });
});
