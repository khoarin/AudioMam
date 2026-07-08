import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry, MediaInfo } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 12 T011/T019 (US1 + US2) — the delivery actions (feature 019): Download and
 * Export to watch folder are present for a readable media file, disabled for an empty entry,
 * hidden when the Delivery flag is off, and export posts to the API. Written RED (Principle VIII).
 */

const base = 'http://localhost/api';

const media: MediaInfo = {
  format: 'bwf',
  durationMs: 65000,
  sampleRateHz: 48000,
  channels: 2,
  bitDepth: 16,
  bitRateKbps: null,
  sizeBytes: 6_240_000,
  sourceFileName: 'goc.wav',
};

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'ban-tin.wav',
  title: 'Bản tin buổi sáng',
  ownerId: 'u1',
  groupId: '11111111-1111-1111-1111-111111111111',
  categoryId: '22222222-2222-2222-2222-222222222222',
  statusId: 'status-new',
  media,
  keywords: [],
  ...over,
});

function renderList(files: FileEntry[] = [file()]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={files} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return queryClient;
}

async function openMenu(name: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: new RegExp(`Actions for ${name}`) }));
  return user;
}

describe('delivery actions (US1 download, US2 export)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('offers Download and Export for a readable media file', async () => {
    renderList();
    await openMenu('ban-tin.wav');

    expect(await screen.findByText('Download')).toBeEnabled();
    expect(screen.getByText('Export to watch folder')).toBeEnabled();
  });

  it('disables download and export for an empty entry', async () => {
    renderList([file({ id: 'empty-1', name: 'empty.wav', title: null, media: null })]);
    await openMenu('empty.wav');

    expect((await screen.findByText('Download')).closest('[role="menuitem"]'))
      .toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Export to watch folder').closest('[role="menuitem"]'))
      .toHaveAttribute('aria-disabled', 'true');
  });

  it('hides the delivery actions when the Delivery flag is off', async () => {
    server.use(
      http.get(`${base}/features`, () =>
        HttpResponse.json([
          { name: 'FileOps', enabled: true },
          { name: 'Metadata', enabled: true },
          { name: 'Delivery', enabled: false },
        ]),
      ),
    );
    renderList();
    await openMenu('ban-tin.wav');

    // The menu is open (Rename is always present) but delivery items are absent.
    expect(await screen.findByText('Rename…')).toBeInTheDocument();
    expect(screen.queryByText('Download')).not.toBeInTheDocument();
    expect(screen.queryByText('Export to watch folder')).not.toBeInTheDocument();
  });

  it('posts to the export endpoint when Export is chosen', async () => {
    let exported = false;
    server.use(
      http.post(`${base}/files/file-1/export`, () => {
        exported = true;
        return HttpResponse.json({ exportedAs: 'ban-tin-20260708T031530123Z', format: 'bwf' });
      }),
    );
    const user = await openMenuAfterRender();

    await user.click(await screen.findByText('Export to watch folder'));
    await waitFor(() => expect(exported).toBe(true));
  });
});

async function openMenuAfterRender() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={[file()]} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return openMenu('ban-tin.wav');
}
