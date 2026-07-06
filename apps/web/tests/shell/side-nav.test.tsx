import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { SideNav } from '@features/shell/SideNav';

// The left rail mirrors the mockup: a search box, a Folders list and a Clipbin list — all static,
// inert mock content this sprint (the real folder tree / search / clipbin fill these later).
describe('SideNav (left rail mock)', () => {
  it('shows a search box, a Folders list and a Clipbin list like the mockup', () => {
    renderWithProviders(<SideNav />);

    expect(screen.getByRole('button', { name: /search files/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Folders' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thời sự' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Âm nhạc' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Clipbin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Intro' })).toBeInTheDocument();
  });

  it('renders every item as an inert (non-functional) control', () => {
    renderWithProviders(<SideNav />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toHaveAttribute('data-placeholder', 'inert');
    }
  });

  it('marks the current folder', () => {
    renderWithProviders(<SideNav />);
    expect(screen.getByRole('button', { name: 'Thời sự' })).toHaveAttribute('aria-current', 'true');
  });
});
