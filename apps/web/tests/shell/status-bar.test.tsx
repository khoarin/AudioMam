import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders, renderWithTheme } from '../test-utils';
import { StatusBar } from '@features/shell/StatusBar';

// US4 / FR-006: the footer status bar shows labeled static slots and restyles with the theme.
describe('StatusBar', () => {
  it('renders labeled static slots', () => {
    renderWithProviders(<StatusBar />);

    expect(screen.getByRole('contentinfo', { name: /status bar/i })).toBeInTheDocument();
    expect(screen.getByText(/save state/i)).toBeInTheDocument();
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('48 kHz')).toBeInTheDocument();
  });

  it('uses semantic tokens (no local data-theme) so it restyles with the theme', () => {
    const { container } = renderWithTheme(<StatusBar />, { theme: 'dark' });
    const footer = container.querySelector('[data-slot="status-bar"]');
    expect(footer?.className).toMatch(/bg-muted/);
    expect(footer).not.toHaveAttribute('data-theme');
  });
});
