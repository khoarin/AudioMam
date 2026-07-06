import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';

describe('PanelPlaceholder', () => {
  it('renders the panel title and a neutral "not yet available" state', () => {
    renderWithProviders(<PanelPlaceholder titleKey="shell.panel.folderTree" />);

    expect(screen.getByRole('region', { name: 'Folders' })).toBeInTheDocument();
    expect(screen.getByText('Folders')).toBeInTheDocument();
    expect(screen.getByText(/not yet available/i)).toBeInTheDocument();
  });

  it('exposes no working data or controls (FR-005)', () => {
    renderWithProviders(<PanelPlaceholder titleKey="shell.panel.mixer" />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
