import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { AppBar } from '@features/shell/AppBar';

// US3 / FR-002, FR-016: the app bar shows brand, inert menu labels, a static document title, and the
// utility cluster (inert workspace selector + notifications; functional theme toggle + account menu).
describe('AppBar', () => {
  it('shows brand, menu labels, a static sample document title and the utility cluster', () => {
    renderWithProviders(<AppBar />);

    expect(screen.getByText('AudioMam')).toBeInTheDocument();
    expect(screen.getByRole('menubar', { name: /application menu/i })).toBeInTheDocument();
    for (const name of ['File', 'Edit', 'Effects']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument();
    }
    // The View menu is functional (panel show/hide, FR-004), rendered as a dropdown alongside the
    // inert menu labels rather than as one of them.
    expect(screen.getByRole('button', { name: /view/i })).toBeInTheDocument();

    // Static sample document title (FR-016) — not real document state.
    expect(screen.getByText('Evening News 19:00')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /workspace/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /notifications/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /switch to (dark|light) theme/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open account menu/i })).toBeInTheDocument();
  });

  it('the workspace selector and notifications are inert placeholders', () => {
    renderWithProviders(<AppBar />);
    expect(screen.getByRole('button', { name: /workspace/i })).toHaveAttribute(
      'data-placeholder',
      'inert',
    );
    expect(screen.getByRole('button', { name: /notifications/i })).toHaveAttribute(
      'data-placeholder',
      'inert',
    );
  });
});
