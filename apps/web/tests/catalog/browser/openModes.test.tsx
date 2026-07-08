import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '@i18n';
import type { FileEntry } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { ProductionPlaceholder } from '@features/catalog/browser/ProductionPlaceholder';
import { OnAirPlaceholder } from '@features/catalog/browser/OnAirPlaceholder';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 12 T027 (US3) — the multi-mode open chooser (feature 019): the Open submenu appears in
 * the actions menu, and Production / On-air open labelled placeholders that name the file and
 * state the capability is forthcoming (FR-008). Written RED (Principle VIII).
 */

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'ban-tin.wav',
  title: 'Bản tin buổi sáng',
  ownerId: 'u1',
  groupId: '11111111-1111-1111-1111-111111111111',
  categoryId: '22222222-2222-2222-2222-222222222222',
  statusId: 'status-new',
  media: {
    format: 'bwf',
    durationMs: 65000,
    sampleRateHz: 48000,
    channels: 2,
    bitDepth: 16,
    bitRateKbps: null,
    sizeBytes: 6_240_000,
    sourceFileName: 'goc.wav',
  },
  keywords: [],
  ...over,
});

function renderList() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={[file()]} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

describe('multi-mode open (US3)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('shows the Open chooser in the actions menu', async () => {
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByRole('button', { name: /Actions for ban-tin.wav/ }));
    expect(await screen.findByText('Open')).toBeInTheDocument();
  });

  it('Production placeholder names the file and states it is forthcoming', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <ProductionPlaceholder file={file()} open onOpenChange={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Production — "Bản tin buổi sáng"/)).toBeInTheDocument();
    expect(screen.getByText(/later sprint/i)).toBeInTheDocument();
  });

  it('On-air placeholder names the file and states it is forthcoming', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <OnAirPlaceholder file={file()} open onOpenChange={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/On-air — "Bản tin buổi sáng"/)).toBeInTheDocument();
    expect(screen.getByText(/later sprint/i)).toBeInTheDocument();
  });
});
