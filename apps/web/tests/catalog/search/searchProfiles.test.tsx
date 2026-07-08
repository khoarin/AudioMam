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
 * Sprint 14 T036 (feature 022) — saved search profiles: saving the current search posts a definition;
 * applying a profile restores its query and is transient over the standing preference (no PUT to
 * /preferences, FR-014); deleting removes it. Profiles are loaded when the disclosure opens.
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

describe('SearchProfilesMenu', () => {
  it('saves the current search as a named profile', async () => {
    let postBody: { name: string; definition: { query: string } } | null = null;
    server.use(
      http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })),
      http.post(`${base}/search/profiles`, async ({ request }) => {
        postBody = (await request.json()) as { name: string; definition: { query: string } };
        return HttpResponse.json({ id: 'p1', name: postBody.name, definition: postBody.definition });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.type(screen.getByRole('searchbox'), 'thu');
    await user.click(screen.getByRole('button', { name: /profiles/i }));
    await user.type(screen.getByLabelText(/new profile name/i), 'Morning');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody!.name).toBe('Morning');
    expect(postBody!.definition.query).toBe('thu');
  });

  it('applies a profile transiently without overwriting the standing preference', async () => {
    let lastSearchUrl: URL | null = null;
    let prefsPutCount = 0;
    server.use(
      http.get(`${base}/search`, ({ request }) => {
        lastSearchUrl = new URL(request.url);
        return HttpResponse.json({ results: [], hasMore: false });
      }),
      http.put(`${base}/search/preferences`, async ({ request }) => {
        prefsPutCount += 1;
        return HttpResponse.json(await request.json());
      }),
      http.get(`${base}/search/profiles`, () =>
        HttpResponse.json([
          {
            id: 'p1',
            name: 'My profile',
            definition: {
              version: 1,
              query: 'bao',
              sort: { field: 'duration', direction: 'desc' },
              columns: ['name', 'duration'],
            },
            createdAt: '2026-07-08T00:00:00Z',
            updatedAt: '2026-07-08T00:00:00Z',
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: /profiles/i }));
    await user.click(await screen.findByRole('button', { name: 'My profile' }));

    // The profile's query restores and runs; the standing preference is NOT written (transient, FR-014).
    await waitFor(() => expect(lastSearchUrl?.searchParams.get('q')).toBe('bao'));
    expect(lastSearchUrl?.searchParams.get('sortField')).toBe('duration');
    expect(prefsPutCount).toBe(0);
  });

  it('deletes a profile', async () => {
    let deletedId: string | null = null;
    server.use(
      http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })),
      http.get(`${base}/search/profiles`, () =>
        HttpResponse.json([
          { id: 'p9', name: 'Trash me', definition: { version: 1, query: 'x' }, createdAt: '', updatedAt: '' },
        ]),
      ),
      http.delete(`${base}/search/profiles/:id`, ({ params }) => {
        deletedId = params.id as string;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderTrigger();

    await user.click(screen.getByRole('button', { name: /find file/i }));
    await user.click(screen.getByRole('button', { name: /profiles/i }));
    await user.click(await screen.findByRole('button', { name: /delete trash me/i }));

    await waitFor(() => expect(deletedId).toBe('p9'));
  });
});
