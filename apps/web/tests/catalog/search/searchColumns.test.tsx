import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import { SearchBoxTrigger } from '@features/catalog/search/SearchBoxTrigger';
import { useSelectedFolderStore } from '@features/catalog/browser/selectedFolderStore';

/**
 * Sprint 14 T025 (feature 022) — result columns and sort: sorting by a column sends the sort to the
 * API and persists the standing preference; toggling a column shows its cell and persists (FR-010–FR-012).
 */
const base = 'http://localhost/api';

const oneResult = {
  fileId: 'f1',
  folderId: 'fo1',
  name: 'thu-am.wav',
  title: 'Thu Âm',
  folderPath: 'News',
  statusCode: 'new',
  durationMs: 630_000, // 10:30
};

function renderTrigger() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <SearchBoxTrigger />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  useSelectedFolderStore.setState({ selectedFolder: null, trashSelected: false });
});

describe('Result columns & sort', () => {
  it('sorts by a column and persists the standing preference', async () => {
    let lastSearchUrl: URL | null = null;
    const putBodies: Array<{ sort: { field: string; direction: string } }> = [];
    server.use(
      http.get(`${base}/search`, ({ request }) => {
        lastSearchUrl = new URL(request.url);
        return HttpResponse.json({ results: [oneResult], hasMore: false });
      }),
      http.get(`${base}/search/preferences`, () =>
        HttpResponse.json({ columns: ['name', 'title', 'folder'], sort: { field: 'relevance', direction: 'asc' } }),
      ),
      http.put(`${base}/search/preferences`, async ({ request }) => {
        const body = (await request.json()) as { sort: { field: string; direction: string } };
        putBodies.push(body);
        return HttpResponse.json(body);
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu');
    await screen.findByRole('button', { name: 'Thu Âm' }); // results (table) rendered

    await user.click(screen.getByRole('button', { name: 'Name' })); // sort by the Name column header

    await waitFor(() => expect(lastSearchUrl?.searchParams.get('sortField')).toBe('name'));
    expect(lastSearchUrl?.searchParams.get('sortDirection')).toBe('asc');
    expect(putBodies.at(-1)?.sort).toEqual({ field: 'name', direction: 'asc' });
  });

  it('toggles a column on and persists the selection', async () => {
    const putBodies: Array<{ columns: string[] }> = [];
    server.use(
      http.get(`${base}/search`, () => HttpResponse.json({ results: [oneResult], hasMore: false })),
      http.get(`${base}/search/preferences`, () =>
        HttpResponse.json({ columns: ['name', 'title', 'folder'], sort: { field: 'relevance', direction: 'asc' } }),
      ),
      http.put(`${base}/search/preferences`, async ({ request }) => {
        const body = (await request.json()) as { columns: string[] };
        putBodies.push(body);
        return HttpResponse.json(body);
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu');
    await screen.findByRole('button', { name: 'Thu Âm' });

    await user.click(screen.getByRole('button', { name: /columns/i }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Duration' }));

    await waitFor(() => expect(putBodies.at(-1)?.columns).toContain('duration'));
    expect(await screen.findByText('10:30')).toBeInTheDocument(); // the duration cell now renders
  });
});
