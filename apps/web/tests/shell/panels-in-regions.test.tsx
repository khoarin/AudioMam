import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US2 / FR-004, FR-014: every registered panel appears in the dock as a labelled placeholder region
// (left folder-tree/search/clipbin, center editor, right effects/info/segment, bottom mixer); the
// File browser is intentionally not a panel.
describe('WorkspaceShell panels in regions', () => {
  it('renders the registry panels in their default regions', () => {
    renderWithProviders(<WorkspaceShell />); // Editor flag off by default → editor placeholder

    // Every registered panel renders in the Dockview-hosted area as a labelled region (FR-004/FR-005).
    for (const name of [
      'Folders',
      'Search',
      'Clipbin',
      'Editor',
      'Effects',
      'Info',
      'Segment',
      'Mixer',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('does not render a separate File browser panel (FR-014)', () => {
    renderWithProviders(<WorkspaceShell />);
    expect(screen.queryByRole('region', { name: /file browser/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /file browser/i })).not.toBeInTheDocument();
  });
});
