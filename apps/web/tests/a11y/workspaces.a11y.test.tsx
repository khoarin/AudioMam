import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { useDockApiStore } from '@features/shell/dockApi';
import { resetShellStores, seedWorkspace, findWorkspaceTrigger } from '../shell/workspaces/helpers';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import { expectNoA11yViolations } from './axe-helper';

/**
 * Accessibility of the new Workspaces surfaces (013, frontend §VI): the selector is a real menu
 * with checkbox items, the dialogs are focus-trapped with accessible names, and everything passes
 * an axe audit (roles/labels/names — contrast runs in the Playwright audit).
 */
describe('Workspaces a11y', () => {
  beforeEach(resetShellStores);

  it('selector menu: accessible trigger, menu semantics, checkbox state — axe clean', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    const trigger = await findWorkspaceTrigger();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    await user.click(trigger);

    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitemcheckbox').length).toBeGreaterThanOrEqual(2);

    // Radix portals a popup menu outside the landmark tree (axe `region` is a false positive
    // for transient popups) — assert the menu semantics above, audit the page with it closed.
    await user.keyboard('{Escape}');
    await expectNoA11yViolations(document.body);
  });

  it('save-as dialog: named dialog, labelled field, accessible error — axe clean', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitem', { name: /save workspace as/i }));

    const dialog = await screen.findByRole('dialog', { name: /save workspace as/i });
    const input = within(dialog).getByRole('textbox', { name: /name/i });
    expect(input).toBeInTheDocument();

    // Submit empty → the validation error is tied to the field (aria-invalid + described-by).
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    expect(await within(dialog).findByText(/between 1 and 60/i)).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby');

    await expectNoA11yViolations(document.body);
  });

  it('unsaved-changes guard: alertdialog role with accessible name — axe clean', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Mix', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await findWorkspaceTrigger();

    // Deviate from the baseline, then try to switch — the guard must be an alertdialog.
    const api = useDockApiStore.getState().api!;
    act(() => {
      const panel = api.getPanel('mixer');
      if (panel) api.removePanel(panel);
    });
    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Mix' }));

    const guard = await screen.findByRole('alertdialog', { name: /unsaved layout changes/i });
    expect(within(guard).getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);
  });

  it('manage dialog: named dialog, per-row action names carry the workspace name — axe clean', async () => {
    resetWorkspaceMocks({ workspaces: [seedWorkspace('ws-1', 'Phát sóng', ['editor'])] });
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);

    await user.click(await findWorkspaceTrigger());
    await user.click(await screen.findByRole('menuitem', { name: /manage workspaces/i }));

    const manage = await screen.findByRole('dialog', { name: /manage workspaces/i });
    expect(within(manage).getByRole('button', { name: 'Rename Phát sóng' })).toBeInTheDocument();
    expect(within(manage).getByRole('button', { name: 'Delete Phát sóng' })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);
  });
});
