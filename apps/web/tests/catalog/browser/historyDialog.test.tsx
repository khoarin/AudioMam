import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry, FileHistoryEntry } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 11 T029 (US3) — the History dialog from the file actions (feature 018 FR-009/FR-010,
 * clarified surface): kind-specific lines newest first with actor and local-time stamp,
 * Vietnamese values intact, and the empty state. Written RED before the dialog exists
 * (Principle VIII).
 */

const base = 'http://localhost/api';

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'trail.wav',
  title: null,
  ownerId: 'u1',
  groupId: 'g1',
  categoryId: 'c1',
  statusId: 'status-new',
  media: null,
  keywords: [],
  ...over,
});

const entries: FileHistoryEntry[] = [
  {
    id: 'h4',
    kind: 'moved',
    actorId: 'u1',
    actorName: 'admin',
    occurredAt: '2026-07-07T04:00:00Z',
    detail: {
      fromFolderId: 'folder-0',
      toFolderId: 'folder-1',
      fromFolderName: 'Kho A',
      toFolderName: 'Bản tin',
    },
  },
  {
    id: 'h3',
    kind: 'renamed',
    actorId: 'u1',
    actorName: 'admin',
    occurredAt: '2026-07-07T03:00:00Z',
    detail: { previous: 'cũ.wav', new: 'trail.wav' },
  },
  {
    id: 'h2',
    kind: 'statusChanged',
    actorId: 'u1',
    actorName: 'admin',
    occurredAt: '2026-07-07T02:00:00Z',
    detail: { previousStatusId: 'status-new', newStatusId: 'status-ready' },
  },
  {
    id: 'h1',
    kind: 'metadataEdited',
    actorId: 'u1',
    actorName: 'admin',
    occurredAt: '2026-07-07T01:00:00Z',
    detail: { changes: [{ field: 'title', previous: null, new: 'Bản tin buổi sáng' }] },
  },
];

function renderList(files: FileEntry[] = [file()]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={files} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

async function openHistory(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /actions for trail\.wav/i }));
  await user.click(await screen.findByRole('menuitem', { name: /history/i }));
}

describe('FileHistoryDialog (US3)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('lists kind-specific lines newest first with actor names and Vietnamese values intact', async () => {
    const user = userEvent.setup();
    server.use(http.get(`${base}/files/file-1/history`, () => HttpResponse.json(entries)));
    renderList();

    await openHistory(user);

    const dialog = await screen.findByRole('dialog');
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(4);
    // Newest first: the move renders its folder-name snapshots.
    expect(items[0].textContent).toMatch(/Kho A/);
    expect(items[0].textContent).toMatch(/Bản tin/);
    expect(items[1].textContent).toMatch(/cũ\.wav/);
    expect(items[1].textContent).toMatch(/trail\.wav/);
    // The metadata edit shows the changed field with its previous → new value.
    expect(items[3].textContent).toMatch(/title/i);
    expect(items[3].textContent).toMatch(/Bản tin buổi sáng/);
    expect(dialog.textContent).toMatch(/admin/);
  });

  it('shows an empty state for a file without history', async () => {
    const user = userEvent.setup();
    server.use(http.get(`${base}/files/file-1/history`, () => HttpResponse.json([])));
    renderList();

    await openHistory(user);

    expect(await screen.findByText(/no history/i)).toBeInTheDocument();
  });
});
