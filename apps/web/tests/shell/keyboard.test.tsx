import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / SC-006 / FR-010: every interactive header/toolbar control is keyboard-reachable, and inert
// placeholders stay in the tab order with a visible focus ring.
describe('WorkspaceShell keyboard accessibility', () => {
  it('focuses the menu, toolbar controls, theme toggle and account menu', () => {
    renderWithProviders(<WorkspaceShell />);

    const fileMenu = screen.getByRole('menuitem', { name: 'File' });
    fileMenu.focus();
    expect(fileMenu).toHaveFocus();

    for (const name of [/play/i, /switch to (dark|light) theme/i, /open account menu/i]) {
      const control = screen.getByRole('button', { name });
      control.focus();
      expect(control).toHaveFocus();
    }
  });

  it('inert placeholders are focusable (kept in tab order) and show a focus ring', () => {
    renderWithProviders(<WorkspaceShell />);
    const inert = screen
      .getAllByRole('button')
      .filter((el) => el.getAttribute('data-placeholder') === 'inert');

    expect(inert.length).toBeGreaterThan(0);
    for (const el of inert) {
      expect(el).not.toHaveAttribute('disabled');
      expect(el.className).toMatch(/focus-visible:ring/);
      el.focus();
      expect(el).toHaveFocus();
    }
  });
});
