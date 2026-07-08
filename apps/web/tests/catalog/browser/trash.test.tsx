import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import { TrashView } from '@features/catalog/browser/TrashView';
import { FolderTreeDockPanel } from '@features/catalog/FolderTreeDockPanel';
import { useSelectedFolderStore } from '@features/catalog/browser/selectedFolderStore';

/**
 * Sprint 10 T036 (US3) — the Trash node and trash view (feature 017 FR-011): a system Trash node
 * in the Folder panel tree selects the trash; the view lists trashed files with their origin and
 * a restore action; restore refusals surface their reason. Written RED before these exist.
 */

const base = 'http://localhost/api';

const TRASH = [
  {
    fileId: 'f1',
    name: 'Bản tin.wav',
    title: null,
    originalFolderId: 'folder-1',
    originalFolderName: 'Kho A',
    deletedAt: '2026-07-07T08:00:00Z',
    hasMedia: true,
  },
];

function renderWith(node: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    </I18nextProvider>,
  );
  return queryClient;
}

describe('trash view (US3)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useSelectedFolderStore.setState({ selectedFolder: null, trashSelected: false });
  });

  it('lists trashed files with their original folder', async () => {
    server.use(http.get(`${base}/trash`, () => HttpResponse.json(TRASH)));
    renderWith(<TrashView />);

    expect(await screen.findByText('Bản tin.wav')).toBeInTheDocument();
    expect(screen.getByText(/Kho A/)).toBeInTheDocument();
  });

  it('restores a file and refreshes the trash list', async () => {
    let restored: string | null = null;
    server.use(
      http.get(`${base}/trash`, () => HttpResponse.json(restored ? [] : TRASH)),
      http.post(`${base}/files/f1/restore`, () => {
        restored = 'f1';
        return HttpResponse.json({ id: 'f1', folderId: 'folder-1', name: 'Bản tin.wav', media: null });
      }),
    );
    renderWith(<TrashView />);

    await user_click(await screen.findByRole('button', { name: /restore Bản tin\.wav/i }));

    await waitFor(() => expect(restored).toBe('f1'));
    await waitFor(() => expect(screen.queryByText('Bản tin.wav')).not.toBeInTheDocument());
  });

  it('surfaces a restore refusal reason', async () => {
    server.use(
      http.get(`${base}/trash`, () => HttpResponse.json(TRASH)),
      http.post(`${base}/files/f1/restore`, () =>
        HttpResponse.json(
          { status: 409, code: 'catalog.file.restore_folder_deleted', title: 'gone' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderWith(<TrashView />);

    await user_click(await screen.findByRole('button', { name: /restore Bản tin\.wav/i }));

    expect(await screen.findByText(/original folder is deleted/i)).toBeInTheDocument();
  });

  it('exposes a Trash node in the dock panel tree that selects the trash', async () => {
    server.use(
      http.get(`${base}/folders`, () => HttpResponse.json([])),
    );
    renderWith(<FolderTreeDockPanel />);

    await user_click(await screen.findByRole('button', { name: /^trash$/i }));

    expect(useSelectedFolderStore.getState().trashSelected).toBe(true);
  });
});

async function user_click(element: HTMLElement) {
  const user = userEvent.setup();
  await user.click(element);
}
