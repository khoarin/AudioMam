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
 * Sprint 13 US1 (feature 021) — the folder-panel search box → modal popup → ranked results →
 * navigate flow: the box opens a dialog, the 3-char minimum gates the query, results render, and
 * activating one closes the popup and selects the file's folder (FR-001/FR-005/FR-006/FR-013).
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

describe('SearchBoxTrigger + SearchDialog', () => {
  it('opens the popup and shows the minimum-length hint before 3 characters', async () => {
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));

    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument();
  });

  it('runs the search once 3 characters are typed and shows no-results state', async () => {
    server.use(http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })));
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu');

    expect(await screen.findByText(/no files match/i)).toBeInTheDocument();
  });

  it('renders ranked results and navigates to the folder on activation, closing the popup', async () => {
    server.use(
      http.get(`${base}/search`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('q');
        expect(q).toBe('thu');
        return HttpResponse.json({
          results: [
            {
              fileId: 'file-1',
              folderId: 'folder-9',
              name: 'thu-am.wav',
              title: 'Thu Âm Buổi Sáng',
              folderPath: 'Thời sự',
            },
          ],
          hasMore: false,
        });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu');

    const result = await screen.findByRole('button', { name: /Thu Âm Buổi Sáng/i });
    await user.click(result);

    await waitFor(() => {
      expect(useSelectedFolderStore.getState().selectedFolder?.id).toBe('folder-9');
    });
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});
