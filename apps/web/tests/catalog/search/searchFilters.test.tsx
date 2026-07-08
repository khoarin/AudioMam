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
import { parseMmSs } from '@features/catalog/search/duration';

/**
 * Sprint 14 T014 (feature 022) — the advanced-search filters and operator hint: the boolean-operator
 * hint is shown; a duration filter runs a filters-only search (below the query minimum) and reaches
 * the API as whole seconds; the active-filter indicator and clear-all widen the search again.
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

describe('parseMmSs', () => {
  it('parses mm:ss to whole seconds and a bare number as minutes', () => {
    expect(parseMmSs('10:30')).toBe(630);
    expect(parseMmSs('10')).toBe(600);
    expect(parseMmSs('')).toBeUndefined();
    expect(parseMmSs('abc')).toBeUndefined();
  });
});

describe('SearchFiltersPanel', () => {
  it('shows the boolean operator hint', async () => {
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));

    expect(screen.getByText(/AND, OR, NOT/i)).toBeInTheDocument();
  });

  it('runs a filters-only search and sends the duration as whole seconds', async () => {
    let lastUrl: URL | null = null;
    server.use(
      http.get(`${base}/search`, ({ request }) => {
        lastUrl = new URL(request.url);
        return HttpResponse.json({
          results: [
            { fileId: 'f1', folderId: 'fo1', name: 'long.wav', title: 'Long', folderPath: 'News' },
          ],
          hasMore: false,
        });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    // No query text typed — a filters-only search must still run (FR-008).
    await user.type(screen.getByLabelText(/min duration/i), '10:00');

    await waitFor(() => {
      expect(lastUrl?.searchParams.get('durationFromSec')).toBe('600');
    });
    expect(lastUrl?.searchParams.get('q')).toBeNull();
    expect(await screen.findByRole('button', { name: /Long/i })).toBeInTheDocument();
  });

  it('clears all filters and returns to the minimum-length hint', async () => {
    server.use(http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })));
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.type(screen.getByLabelText(/min duration/i), '10:00');

    const clear = await screen.findByRole('button', { name: /clear all filters/i });
    await user.click(clear);

    // With no query and no filters, the popup returns to the below-minimum hint.
    expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument();
  });
});
