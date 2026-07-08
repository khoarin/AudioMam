import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / FR-001, FR-003: the full shell frame is on screen and landmark-labeled.
describe('WorkspaceShell structure', () => {
  it('renders both header tiers, the four dock regions and the status bar', () => {
    renderWithProviders(<WorkspaceShell />);

    // Two-tier header: banner contains the app menu (tier 1) and the toolbar row (tier 2).
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('menubar', { name: /application menu/i })).toBeInTheDocument();
    // Exact name: the File browser panel adds its own "File browser toolbar" (Sprint 9 US1).
    expect(screen.getByRole('toolbar', { name: 'Toolbar' })).toBeInTheDocument();

    // Main area hosting the four dock regions inside the Dockview engine: each region's panels render
    // as labelled landmarks. Assert one representative panel per region (left/center/right/bottom).
    expect(screen.getByRole('main', { name: /workspace/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Folders' })).toBeInTheDocument(); // left
    expect(screen.getByRole('region', { name: 'Editor' })).toBeInTheDocument(); // center
    expect(screen.getByRole('region', { name: 'Effects' })).toBeInTheDocument(); // right
    expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument(); // bottom

    // Footer status bar.
    expect(screen.getByRole('contentinfo', { name: /status bar/i })).toBeInTheDocument();
  });
});
