import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewMenu } from '@features/shell/ViewMenu';
import { usePanelLayoutStore } from '@features/shell/panelLayoutStore';
import { hideablePanels } from '@features/shell/panelRegistry';

/**
 * View menu (FR-008/FR-009/FR-013). Verifies it lists EVERY panel (the editor is a normal native panel
 * now — no pinning), renders accessible checkbox state from the visibility MIRROR (013 C1: the dock
 * engine owns visibility; toggles drive the dock API and are covered end-to-end in
 * panelVisibility.test.tsx), and offers a Reset-layout command.
 */
describe('ViewMenu', () => {
  beforeEach(() => {
    usePanelLayoutStore.getState().resetToDefault();
  });

  it('lists every panel including the editor (FR-013)', async () => {
    const user = userEvent.setup();
    render(<ViewMenu />);
    await user.click(screen.getByRole('button', { name: /view/i }));

    const items = await screen.findAllByRole('menuitemcheckbox');
    expect(items).toHaveLength(hideablePanels().length); // every registry panel — editor is no longer pinned
    expect(screen.getByRole('menuitemcheckbox', { name: 'Editor' })).toBeInTheDocument();
  });

  it('offers a Reset layout command that bumps the reset signal (FR-008)', async () => {
    const user = userEvent.setup();
    render(<ViewMenu />);
    await user.click(screen.getByRole('button', { name: /view/i }));

    const before = usePanelLayoutStore.getState().resetNonce;
    await user.click(await screen.findByRole('menuitem', { name: /reset layout/i }));
    expect(usePanelLayoutStore.getState().resetNonce).toBe(before + 1);
  });

  it('renders checkbox state from the visibility mirror (FR-005 / 013 C1)', async () => {
    // The mirror says the clipbin panel is closed (as the dock's panel events would report).
    const open = hideablePanels()
      .map((panel) => panel.id)
      .filter((id) => id !== 'clipbin');
    usePanelLayoutStore.getState().syncFromDock(open);

    const user = userEvent.setup();
    render(<ViewMenu />);
    await user.click(screen.getByRole('button', { name: /view/i }));

    expect(await screen.findByRole('menuitemcheckbox', { name: 'Clipbin' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('menuitemcheckbox', { name: 'Mixer' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
