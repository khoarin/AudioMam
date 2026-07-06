import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// S3 / FR-003: the S2 right-inspector tab strip is SUPERSEDED — Effects/Info/Segment are now separate
// stacked dock panels (functional tab grouping is deferred to S4). They render as labelled regions,
// and no inspector tab strip remains in the shell.
describe('Inspector panels (superseded tab strip → separate dock panels, FR-003)', () => {
  it('renders Effects/Info/Segment as separate panels, not a tab strip', () => {
    renderWithProviders(<WorkspaceShell />);

    for (const name of ['Effects', 'Info', 'Segment']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }

    // The S2 inspector tab strip is gone; functional tab grouping arrives in S4.
    expect(screen.queryByRole('tablist', { name: /inspector/i })).not.toBeInTheDocument();
  });
});
