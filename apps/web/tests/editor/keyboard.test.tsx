import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// SC-006: every interactive placeholder is keyboard-reachable with a visible focus indicator.
describe('Editor keyboard accessibility', () => {
  it('focuses the menu bar trigger, transport controls and the account menu', () => {
    renderWithProviders(<EditorApp />);
    // Record is always enabled since spec 028 — it opens the record dialog (the sole entry point).

    const fileMenu = screen.getByRole('menuitem', { name: /^file$/i });
    fileMenu.focus();
    expect(fileMenu).toHaveFocus();

    for (const name of ['Play', 'Record', 'Open account menu']) {
      const control = screen.getByRole('button', { name });
      control.focus();
      expect(control).toHaveFocus();
    }
  });

  it('inert placeholders are focusable (not removed from the tab order) and show a focus ring', () => {
    renderWithProviders(<EditorApp />);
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
