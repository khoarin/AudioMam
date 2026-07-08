import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { useDockApiStore } from '@features/shell/dockApi';

/**
 * Dock-owned panel visibility (013 C1 inversion). The dock engine is the single source of truth for
 * which panels are open; `panelLayoutStore.visibility` is a render-only mirror fed by
 * `onDidAddPanel`/`onDidRemovePanel`. Menu toggles drive the dock API directly. This keeps the View
 * menu correct after ANY layout mutation — menu toggles, native tab closes, and wholesale
 * `fromJSON` replacement (workspace apply) alike.
 */
function dockApi() {
  const api = useDockApiStore.getState().api;
  expect(api).not.toBeNull();
  return api!;
}

describe('Panel visibility (dock-owned, mirror-follows-engine)', () => {
  afterEach(() => {
    act(() => usePanelLayoutStore.getState().resetToDefault());
  });

  it('builds the default arrangement with every panel and an all-true mirror', () => {
    renderWithProviders(<WorkspaceShell />);

    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Editor' })).toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(true);
  });

  it('hides a panel from the View menu by closing it in the dock; the mirror follows', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(screen.getByRole('button', { name: /view/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mixer' }));

    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);
  });

  it('updates the mirror when a panel is closed natively (not via the menu)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const api = dockApi();
    act(() => {
      const panel = api.getPanel('mixer');
      if (panel) api.removePanel(panel);
    });

    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);
    await user.click(screen.getByRole('button', { name: /view/i }));
    const mixer = await screen.findByRole('menuitemcheckbox', { name: 'Mixer' });
    expect(mixer).toHaveAttribute('aria-checked', 'false');
  });

  it('re-shows a natively-closed panel from the menu on the FIRST click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const api = dockApi();
    act(() => {
      const panel = api.getPanel('clipbin');
      if (panel) api.removePanel(panel);
    });
    expect(screen.queryByRole('region', { name: 'Clipbin' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Clipbin' }));
    await user.keyboard('{Escape}'); // close the menu so page content is not aria-hidden

    expect(screen.getByRole('region', { name: 'Clipbin' })).toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.clipbin).toBe(true);
  });

  it('keeps the mirror and menu correct after a wholesale fromJSON replacement (workspace apply)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    // Simulate a workspace apply: serialize, drop the mixer, re-apply.
    const api = dockApi();
    act(() => {
      const layout = api.toJSON();
      delete (layout.panels as Record<string, unknown>).mixer;
      api.fromJSON(layout);
    });

    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);

    // The View menu reflects the applied layout and re-shows on the first click.
    await user.click(screen.getByRole('button', { name: /view/i }));
    const mixer = await screen.findByRole('menuitemcheckbox', { name: 'Mixer' });
    expect(mixer).toHaveAttribute('aria-checked', 'false');
    await user.click(mixer);
    await user.keyboard('{Escape}'); // close the menu so page content is not aria-hidden
    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument();
  });

  it('reset-to-default rebuilds every panel and the mirror returns to all-true', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(screen.getByRole('button', { name: /view/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mixer' }));
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);
    await user.keyboard('{Escape}'); // close the menu before reopening it

    await user.click(screen.getByRole('button', { name: /view/i }));
    await user.click(await screen.findByRole('menuitem', { name: /reset layout/i }));

    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument();
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(true);
  });
});
