import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { useWorkspaceStore } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { resetShellStores, seedWorkspace } from './helpers';

describe('WorkspaceSelector (US1 — list, save, switch)', () => {
  beforeEach(resetShellStores);

  it('lists the built-in default plus the saved workspaces from the server', async () => {
    resetWorkspaceMocks({
      workspaces: [seedWorkspace('ws-1', 'Mix', ['editor']), seedWorkspace('ws-2', 'Edit', ['editor', 'mixer'])],
    });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await screen.findByRole('button', { name: /workspace:/i }));

    expect(await screen.findByRole('menuitemcheckbox', { name: /default/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Mix' })).toBeInTheDocument();
    // The built-in default is the active workspace before anything is applied.
    expect(screen.getByRole('menuitemcheckbox', { name: /default/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('saves the current arrangement as a new named workspace (save-as flow)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await screen.findByRole('button', { name: /workspace:/i }));
    await user.click(await screen.findByRole('menuitem', { name: /save workspace as/i }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: /name/i }), 'Phát sóng');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));

    // The new workspace becomes the active one, shown on the selector trigger.
    expect(await screen.findByRole('button', { name: /phát sóng/i })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe('ws-1');
  });

  it('surfaces a duplicate-name error inside the save dialog (problem-code i18n)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await screen.findByRole('button', { name: /workspace:/i }));
    await user.click(await screen.findByRole('menuitem', { name: /save workspace as/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: /name/i }), 'mix');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));

    expect(
      await within(dialog).findByText(/workspace with this name already exists/i),
    ).toBeInTheDocument();
  });

  it('switching applies the snapshot and the View menu matches the restored layout (C1)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor', 'folderTree'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await screen.findByRole('button', { name: /workspace:/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));
    await user.keyboard('{Escape}');

    // The applied layout has only editor + folderTree — everything else is closed.
    expect(await screen.findByRole('region', { name: 'Editor' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);
    expect(useWorkspaceStore.getState().activeId).toBe('ws-1');

    // View-menu checkmarks reflect the restored layout (C1).
    await user.click(screen.getByRole('button', { name: /view/i }));
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Mixer' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('switches immediately with no prompt when there are no unsaved changes', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await screen.findByRole('button', { name: /workspace:/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe('ws-1');
  });
});
