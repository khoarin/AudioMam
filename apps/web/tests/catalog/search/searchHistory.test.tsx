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
 * Sprint 14 T045 (feature 022) — search history: entries render in their buckets and re-run on click
 * (restoring the query), committing a search records it (FR-017), and clear empties the history (FR-016).
 */
const base = 'http://localhost/api';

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

describe('SearchHistoryView', () => {
  it('shows bucketed history and re-runs an entry on click', async () => {
    let lastSearchUrl: URL | null = null;
    server.use(
      http.get(`${base}/search`, ({ request }) => {
        lastSearchUrl = new URL(request.url);
        return HttpResponse.json({ results: [], hasMore: false });
      }),
      http.get(`${base}/search/history`, () =>
        HttpResponse.json({
          today: [{ id: 'h1', definition: { version: 1, query: 'bao' }, executedAt: '2026-07-08T10:00:00Z' }],
          last7Days: [{ id: 'h2', definition: { version: 1, query: 'lu' }, executedAt: '2026-07-04T10:00:00Z' }],
          last30Days: [],
        }),
      ),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: /history/i }));

    expect(await screen.findByText(/today/i)).toBeInTheDocument();
    expect(screen.getByText(/last 7 days/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'bao' }));

    // Re-running restores the query and runs the search.
    expect(screen.getByRole('searchbox')).toHaveValue('bao');
    await waitFor(() => expect(lastSearchUrl?.searchParams.get('q')).toBe('bao'));
  });

  it('records a committed search on Enter', async () => {
    const recorded: Array<{ query: string }> = [];
    server.use(
      http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })),
      http.post(`${base}/search/history`, async ({ request }) => {
        recorded.push((await request.json()) as { query: string });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu{Enter}');

    await waitFor(() => expect(recorded.at(-1)?.query).toBe('thu'));
  });

  it('clears the history', async () => {
    let cleared = false;
    server.use(
      http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })),
      http.get(`${base}/search/history`, () =>
        HttpResponse.json({
          today: [{ id: 'h1', definition: { version: 1, query: 'bao' }, executedAt: '2026-07-08T10:00:00Z' }],
          last7Days: [],
          last30Days: [],
        }),
      ),
      http.delete(`${base}/search/history`, () => {
        cleared = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: /history/i }));
    await user.click(await screen.findByRole('button', { name: /clear history/i }));

    await waitFor(() => expect(cleared).toBe(true));
  });
});
