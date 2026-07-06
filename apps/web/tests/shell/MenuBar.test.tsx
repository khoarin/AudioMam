import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../test-utils';
import { AppBar } from '@features/shell/AppBar';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { useCustomizeStore } from '@features/shell/customizeStore';

const flagOn = http.get('http://localhost/api/features', () =>
  HttpResponse.json([
    { name: 'ToolbarCustomization', enabled: true },
    { name: 'Catalog', enabled: true },
  ]),
);

/**
 * Functional main menu bar (Sprint 6, FR-008/009/010/015). Grouped commands, disabled placeholders, the
 * View menu folded in (no S3 regression), the Customize action, and a fixed (non-customizable) structure.
 */
describe('Functional menu bar (flag on)', () => {
  beforeEach(() => {
    usePanelLayoutStore.getState().resetToDefault();
    useCustomizeStore.getState().setOpen(false);
    server.use(flagOn);
  });

  it('renders the fixed top-level menus incl. View and Tools, with no customize affordance (FR-008/FR-015)', async () => {
    renderWithProviders(<AppBar />);
    // Anchor on a functional-only trigger so we assert after the flag query resolves the functional bar.
    // Generous timeout: the flag query can be slow under full-suite parallel load.
    await screen.findByRole('menuitem', { name: 'Tools' }, { timeout: 5000 });
    for (const name of ['File', 'Edit', 'Effects', 'View', 'Tools']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('menuitem', { name: /move .*(up|down)/i })).toBeNull();
  });

  it('Tools menu shows disabled placeholders and the Customize action (FR-010)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppBar />);
    await user.click(await screen.findByRole('menuitem', { name: 'Tools' }, { timeout: 5000 }));
    expect(await screen.findByRole('menuitem', { name: 'Play' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: /customize toolbar/i })).toBeInTheDocument();
  });

  it('Customize command opens the shared dialog state (FR-008)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppBar />);
    await user.click(await screen.findByRole('menuitem', { name: 'Tools' }, { timeout: 5000 }));
    await user.click(screen.getByRole('menuitem', { name: /customize toolbar/i }));
    expect(useCustomizeStore.getState().open).toBe(true);
  });

  it('View menu folds in panel show/hide without regression (FR-009)', async () => {
    // Rendered inside the shell: the toggle drives the DOCK api directly and the visibility
    // mirror follows the engine (013 C1 inversion) — so the dock must be mounted.
    const user = userEvent.setup();
    renderWithProviders(<WorkspaceShell />);
    await user.click(await screen.findByRole('menuitem', { name: 'View' }, { timeout: 5000 }));
    const mixer = await screen.findByRole('menuitemcheckbox', { name: 'Mixer' });
    expect(mixer).toHaveAttribute('aria-checked', 'true');
    await user.click(mixer);
    expect(usePanelLayoutStore.getState().visibility.mixer).toBe(false);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument();
  });
});
