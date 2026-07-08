import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { AmForm } from '@features/catalog/info/AmForm';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 11 T022 (US2) — manual status change (feature 018 FR-005/FR-006): the Change status
 * entry in the file actions menu (free-form over the seeded set), the no-op guard on the current
 * status, the status select in the AM form, and the protected-trash refusal surfaced to the user.
 * Written RED before the pieces exist (Principle VIII).
 */

const base = 'http://localhost/api';

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'status.wav',
  title: null,
  ownerId: 'u1',
  groupId: '11111111-1111-1111-1111-111111111111',
  categoryId: '22222222-2222-2222-2222-222222222222',
  statusId: 'status-new',
  media: null,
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

describe('manual status change (US2)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('changes the status from the actions menu and posts to the API', async () => {
    const user = userEvent.setup();
    let received: Record<string, unknown> | undefined;
    server.use(
      http.post(`${base}/files/file-1/status`, async ({ request }) => {
        received = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(file({ statusId: 'status-ready' }));
      }),
    );
    renderList();

    await user.click(await screen.findByRole('button', { name: /actions for status\.wav/i }));
    await user.click(await screen.findByRole('menuitem', { name: /change status/i }));
    await user.selectOptions(await screen.findByRole('combobox', { name: /status/i }), 'status-ready');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.statusId).toBe('status-ready');
  });

  it('applying the current status is a silent no-op (no request)', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.post(`${base}/files/file-1/status`, () => {
        called = true;
        return HttpResponse.json(file());
      }),
    );
    renderList();

    await user.click(await screen.findByRole('button', { name: /actions for status\.wav/i }));
    await user.click(await screen.findByRole('menuitem', { name: /change status/i }));
    // The dialog defaults to the current status — apply without changing anything.
    await screen.findByRole('combobox', { name: /status/i });
    await user.click(screen.getByRole('button', { name: /apply/i }));

    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: /status/i })).not.toBeInTheDocument(),
    );
    expect(called).toBe(false);
  });

  it('surfaces the protected-status reason when a trash is refused', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete(`${base}/files/file-1`, () =>
        HttpResponse.json({ status: 409, code: 'catalog.file.status_protected' }, { status: 409 }),
      ),
    );
    renderList([file({ statusId: 'status-onair' })]);

    await user.click(await screen.findByRole('button', { name: /actions for status\.wav/i }));
    await user.click(await screen.findByRole('menuitem', { name: /delete/i }));
    await user.click(await screen.findByRole('button', { name: /^delete$/i }));

    expect(await screen.findByText(/on air|protected/i)).toBeInTheDocument();
  });

  it('the AM form shows the status pick-list and changes post immediately', async () => {
    const user = userEvent.setup();
    let received: Record<string, unknown> | undefined;
    server.use(
      http.post(`${base}/files/file-1/status`, async ({ request }) => {
        received = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(file({ statusId: 'status-archived' }));
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <AmForm file={file()} />
        </QueryClientProvider>
      </I18nextProvider>,
    );

    const select = await screen.findByRole('combobox', { name: /status/i });
    await waitFor(() => expect(select).toHaveValue('status-new'));
    await user.selectOptions(select, 'status-archived');

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.statusId).toBe('status-archived');
  });
});
