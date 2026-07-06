import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { useDockApiStore } from '@features/shell/dockApi';
import { useWorkspaceStore } from '@features/shell/workspaces/workspaceStore';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { findWorkspaceTrigger, resetShellStores, seedWorkspace } from './helpers';

/** Close a panel natively so the live arrangement deviates from the active baseline (dirty). */
function makeDirty() {
  const api = useDockApiStore.getState().api!;
  act(() => {
    const panel = api.getPanel('mixer');
    if (panel) api.removePanel(panel);
  });
}

async function openSelectorAndClick(user: ReturnType<typeof userEvent.setup>, itemName: RegExp) {
  await user.click(await screen.findByRole('button', { name: /workspace:/i }));
  await user.click(await screen.findByRole('menuitemcheckbox', { name: itemName }));
}

describe('Unsaved-changes guard (US1 FR-005 / U1)', () => {
  beforeEach(resetShellStores);

  it('prompts Save / Discard / Cancel when switching away with unsaved changes; Cancel stays', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await screen.findByRole('region', { name: 'Editor' });
    await findWorkspaceTrigger(); // functional selector mounted → dirty baseline seeded

    makeDirty();
    await openSelectorAndClick(user, /^Mix$/);

    const guard = await screen.findByRole('alertdialog');
    expect(within(guard).getByRole('button', { name: /save/i })).toBeInTheDocument();
    expect(within(guard).getByRole('button', { name: /discard/i })).toBeInTheDocument();

    await user.click(within(guard).getByRole('button', { name: /cancel/i }));
    expect(useWorkspaceStore.getState().activeId).not.toBe('ws-1'); // stayed put
  });

  it('Discard switches without writing the unsaved changes into the previous workspace', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    let putCount = 0;
    server.use(
      // ui-state bookkeeping is expected after the switch; only workspace saves must not happen.
      http.put('http://localhost/api/workspaces/ui-state', () => new HttpResponse(null, { status: 204 })),
      http.put('http://localhost/api/workspaces/:id', () => {
        putCount += 1;
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await screen.findByRole('region', { name: 'Editor' });
    await findWorkspaceTrigger(); // functional selector mounted → dirty baseline seeded

    makeDirty();
    await openSelectorAndClick(user, /^Mix$/);
    const guard = await screen.findByRole('alertdialog');
    await user.click(within(guard).getByRole('button', { name: /discard/i }));

    expect(putCount).toBe(0); // nothing saved
    expect(useWorkspaceStore.getState().activeId).toBe('ws-1'); // switched
  });

  it('Save updates the previous workspace in place, then switches', async () => {
    // Start FROM a saved workspace so Save has something to update.
    resetWorkspaceMocks({
      workspaces: [
        seedWorkspace('ws-1', 'Mix', ['editor', 'mixer']),
        seedWorkspace('ws-2', 'Edit', ['editor']),
      ],
    });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await screen.findByRole('region', { name: 'Editor' });

    await openSelectorAndClick(user, /^Mix$/); // activate Mix (clean switch)
    await user.keyboard('{Escape}');
    makeDirty();

    await openSelectorAndClick(user, /^Edit$/);
    const guard = await screen.findByRole('alertdialog');
    await user.click(within(guard).getByRole('button', { name: /^save$/i }));

    // Saved into ws-1 (mixer now closed in its snapshot), then switched to ws-2.
    expect(await screen.findByRole('button', { name: /edit/i })).toBeInTheDocument();
    expect(useWorkspaceStore.getState().activeId).toBe('ws-2');
  });

  it('routes Save to Save-as when the built-in default is active (U1 / FR-006)', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await screen.findByRole('region', { name: 'Editor' });
    await findWorkspaceTrigger(); // functional selector mounted → dirty baseline seeded

    makeDirty(); // dirty while the built-in default is active
    await openSelectorAndClick(user, /^Mix$/);
    const guard = await screen.findByRole('alertdialog');
    await user.click(within(guard).getByRole('button', { name: /^save$/i }));

    // The built-in default cannot be overwritten — Save opens the Save-as dialog instead.
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: /name/i })).toBeInTheDocument();
  });
});
