import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US2 / FR-004: every registered panel appears in the dock as a labelled region (left
// folder-tree/search/clipbin, center browser+editor, right effects/info/segment, bottom mixer).
// Since Sprint 9 (spec 015 US1) the File browser IS a registered center panel.
describe('WorkspaceShell panels in regions', () => {
  it('renders the registry panels in their default regions', () => {
    renderWithProviders(<WorkspaceShell />); // Editor flag off by default → editor placeholder

    // Every registered panel renders in the Dockview-hosted area as a labelled region (FR-004/FR-005).
    for (const name of [
      'Folders',
      'Clipbin',
      'File browser',
      'Editor',
      'Effects',
      'Info',
      'Segment',
      'Mixer',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('renders the File browser panel with its display-mode switcher (Sprint 9 US1)', () => {
    renderWithProviders(<WorkspaceShell />);
    const browser = screen.getByRole('region', { name: 'File browser' });
    expect(within(browser).getByRole('radiogroup', { name: 'Display mode' })).toBeInTheDocument();
  });
});
