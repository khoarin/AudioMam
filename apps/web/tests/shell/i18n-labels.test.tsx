import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import i18n from '@i18n';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / FR-010 / SC-005: shell labels resolve from shell.* in en + vi, diacritics intact, and the
// longest sample title is truncation-guarded (no layout break).
describe('Shell labels — i18n / Vietnamese', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders shell labels from the shell.* namespace (en)', () => {
    renderWithProviders(<WorkspaceShell />);
    expect(screen.getByText('Evening News 19:00')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Folders' })).toBeInTheDocument();
  });

  it('renders Vietnamese labels with diacritics and a truncation-guarded title', async () => {
    await i18n.changeLanguage('vi');
    renderWithProviders(<WorkspaceShell />);

    const title = screen.getByText('Thời sự 19h');
    expect(title).toBeInTheDocument();
    expect(title).toHaveClass('truncate');
    expect(screen.getByRole('region', { name: 'Thư mục' })).toBeInTheDocument();
  });
});
