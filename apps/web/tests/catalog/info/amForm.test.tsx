import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry } from '@lib/apiClient';
import { AmForm } from '@features/catalog/info/AmForm';
import { InfoDockPanel } from '@features/catalog/info/InfoDockPanel';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';
import { useSelectedFolderStore } from '@features/catalog/browser/selectedFolderStore';

/**
 * Sprint 11 T013 (US1) — the AM form in the Info panel (feature 018 FR-001..FR-004): loads the
 * selected file's record (empty pre-feature fields empty), read-only name/owner/technical block,
 * whole-form save with invalidation, field-specific validation, flag-off placeholder, and link
 * rows resolving the root record. Written RED before the components exist (Principle VIII).
 */

const base = 'http://localhost/api';

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'Bản tin.wav',
  title: 'Tiêu đề gốc',
  ownerId: 'u1',
  groupId: '11111111-1111-1111-1111-111111111111',
  categoryId: '22222222-2222-2222-2222-222222222222',
  statusId: '33333333-3333-3333-3333-333333333301',
  media: {
    format: 'bwf',
    durationMs: 5000,
    sampleRateHz: 48000,
    channels: 2,
    bitDepth: 16,
    bitRateKbps: null,
    sizeBytes: 960654,
    sourceFileName: 'sample-bwf.wav',
  },
  description: null,
  author: null,
  editor: null,
  source: null,
  languageId: null,
  airAt: null,
  keywords: [],
  ...over,
});

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </I18nextProvider>,
  );
  return queryClient;
}

describe('AmForm (US1)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
    useSelectedFolderStore.getState().select(null);
  });

  it('shows the record: editable values loaded, empty fields empty, name/owner/technical read-only', async () => {
    renderWithProviders(<AmForm file={file({ description: 'Phóng sự', keywords: ['thời sự'] })} />);

    expect(await screen.findByRole('textbox', { name: /title/i })).toHaveValue('Tiêu đề gốc');
    expect(screen.getByRole('textbox', { name: /description/i })).toHaveValue('Phóng sự');
    expect(screen.getByRole('textbox', { name: /author/i })).toHaveValue('');
    expect(screen.getByText('thời sự')).toBeInTheDocument();

    // Read-only: the name and technical block render as text, not editable fields.
    expect(screen.getByText('Bản tin.wav')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /^name$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/48[,.]?000|48000/)).toBeInTheDocument();
  });

  it('saves the whole form and invalidates the folder contents', async () => {
    const user = userEvent.setup();
    let received: Record<string, unknown> | undefined;
    server.use(
      http.patch(`${base}/files/file-1/metadata`, async ({ request }) => {
        received = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(file({ title: 'Bản tin buổi sáng', description: 'Phóng sự' }));
      }),
    );
    const queryClient = renderWithProviders(<AmForm file={file()} />);
    const invalidated: unknown[] = [];
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = ((filters: { queryKey?: unknown }) => {
      invalidated.push(filters?.queryKey);
      return original(filters as never);
    }) as typeof queryClient.invalidateQueries;

    const title = await screen.findByRole('textbox', { name: /title/i });
    await user.clear(title);
    await user.type(title, 'Bản tin buổi sáng');
    await user.type(screen.getByRole('textbox', { name: /description/i }), 'Phóng sự');
    await user.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.title).toBe('Bản tin buổi sáng');
    expect(received!.description).toBe('Phóng sự');
    expect(received!.groupId).toBe('11111111-1111-1111-1111-111111111111');
    await waitFor(() =>
      expect(JSON.stringify(invalidated)).toContain('"contents","folder-1"'),
    );
  });

  it('rejects an over-length field with an inline message and no request', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.patch(`${base}/files/file-1/metadata`, () => {
        called = true;
        return HttpResponse.json(file());
      }),
    );
    renderWithProviders(<AmForm file={file()} />);

    const author = await screen.findByRole('textbox', { name: /author/i });
    await user.click(author);
    await user.paste('x'.repeat(201));
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText(/200/)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('surfaces a server denial as an error message', async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(toast, 'error');
    server.use(
      http.patch(`${base}/files/file-1/metadata`, () =>
        HttpResponse.json({ status: 403, code: 'catalog.access.denied' }, { status: 403 }),
      ),
    );
    renderWithProviders(<AmForm file={file()} />);

    const title = await screen.findByRole('textbox', { name: /title/i });
    await user.clear(title);
    await user.type(title, 'Mới');
    await user.click(screen.getByRole('button', { name: /save/i }));

    // Server 403 stays the enforcement (no client rights signal, 017 precedent) — surfaced as a toast.
    await waitFor(() =>
      expect(errorSpy).toHaveBeenCalledWith(expect.stringMatching(/permission/i)),
    );
  });
});

describe('InfoDockPanel (US1)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
    useSelectedFolderStore.getState().select(null);
  });

  it('renders the placeholder while the Metadata flag is off', async () => {
    server.use(
      http.get(`${base}/features`, () =>
        HttpResponse.json([
          { name: 'Catalog', enabled: true },
          { name: 'Metadata', enabled: false },
        ]),
      ),
    );
    renderWithProviders(<InfoDockPanel />);

    expect(await screen.findByText(/info/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument(),
    );
  });

  it('shows an empty state without a selected file', async () => {
    renderWithProviders(<InfoDockPanel />);

    expect(await screen.findByText(/select a file/i)).toBeInTheDocument();
  });

  it('resolves a selected link row to the root record and edits target the root id (FR-011)', async () => {
    const user = userEvent.setup();
    // The link row carries the ROOT's values: id is the root file id, linkId marks the appearance.
    const linkRow = file({ id: 'root-9', linkId: 'link-1', folderId: 'root-home', title: 'Gốc' });
    server.use(
      http.get(`${base}/folders/folder-2/contents`, () =>
        HttpResponse.json({ folders: [], files: [linkRow] }),
      ),
    );
    let patchedUrl: string | undefined;
    server.use(
      http.patch(`${base}/files/:id/metadata`, async ({ params, request }) => {
        patchedUrl = String(params.id);
        await request.json();
        return HttpResponse.json(linkRow);
      }),
    );
    useSelectedFolderStore.getState().select({
      id: 'folder-2', name: 'Elsewhere', parentId: null, ownerId: 'u1', isPersonal: false,
    });
    useFileSelectionStore.getState().selectOnly('root-9');
    renderWithProviders(<InfoDockPanel />);

    expect(await screen.findByRole('textbox', { name: /title/i })).toHaveValue('Gốc');
    const title = screen.getByRole('textbox', { name: /title/i });
    await user.clear(title);
    await user.type(title, 'Gốc mới');
    await user.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(patchedUrl).toBe('root-9'));
  });
});
