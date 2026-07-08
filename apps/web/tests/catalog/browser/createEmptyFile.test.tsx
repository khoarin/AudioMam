import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import { CreateEmptyFileDialog } from '@features/catalog/browser/CreateEmptyFileDialog';

/**
 * Sprint 9 T046 (US4) — named empty file dialog: client validation, server duplicate/invalid
 * codes surfaced inline (explicit names do NOT auto-uniquify — clarification), success closes
 * and refreshes the folder's contents query.
 */

const base = 'http://localhost/api';

function renderDialog(onOpenChange = () => {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <CreateEmptyFileDialog open folderId="folder-1" onOpenChange={onOpenChange} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return queryClient;
}

describe('CreateEmptyFileDialog', () => {
  beforeEach(() => i18n.changeLanguage('en'));

  it('rejects an empty name client-side without calling the API', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.post(`${base}/folders/folder-1/files`, () => {
        called = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderDialog();

    await user.click(screen.getByRole('button', { name: /create/i }));

    expect(await screen.findByText(/enter a valid file name/i)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('surfaces the server duplicate-name rejection inline (no auto-uniquify for explicit names)', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${base}/folders/folder-1/files`, () =>
        HttpResponse.json(
          { status: 409, code: 'catalog.file.duplicate_name', title: 'dup' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderDialog();

    await user.type(screen.getByLabelText(/name/i), 'Ghi âm sáng thứ hai');
    await user.click(screen.getByRole('button', { name: /create/i }));

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
  });

  it('creates the entry, closes, and invalidates the folder contents on success', async () => {
    const user = userEvent.setup();
    let received: unknown;
    server.use(
      http.post(`${base}/folders/folder-1/files`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(
          { id: 'new-id', folderId: 'folder-1', name: 'Ghi âm sáng thứ hai', media: null },
          { status: 201 },
        );
      }),
    );
    let closed = false;
    const queryClient = renderDialog((open: boolean) => {
      if (!open) closed = true;
    });
    const invalidated: unknown[] = [];
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = ((filters: { queryKey?: unknown }) => {
      invalidated.push(filters?.queryKey);
      return original(filters as never);
    }) as typeof queryClient.invalidateQueries;

    await user.type(screen.getByLabelText(/name/i), 'Ghi âm sáng thứ hai');
    await user.click(screen.getByRole('button', { name: /create/i }));

    await waitFor(() => expect(closed).toBe(true));
    expect(received).toMatchObject({ name: 'Ghi âm sáng thứ hai' });
    expect(JSON.stringify(invalidated)).toContain('folder-1');
  });
});
