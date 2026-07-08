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
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 10 T017 (US1) — file row actions + rename dialog (feature 017 FR-001/FR-002): the
 * FileOps-flagged actions menu on every row, the rename dialog prefilled with the current name,
 * PATCH /files/{id} on confirm, folder-contents invalidation on success, and the duplicate-name
 * server code surfaced inline. Written RED before FileActionsMenu exists (Principle VIII).
 */

const base = 'http://localhost/api';

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'original.wav',
  title: 'Bản tin',
  ownerId: 'u1',
  groupId: 'g1',
  categoryId: 'c1',
  statusId: 's1',
  media: null,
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

async function openActionsMenu(user: ReturnType<typeof userEvent.setup>, name = 'original.wav') {
  const trigger = await screen.findByRole('button', { name: new RegExp(`actions for ${name}`, 'i') });
  await user.click(trigger);
}

describe('file actions — rename (US1)', () => {
  beforeEach(() => i18n.changeLanguage('en'));

  it('offers a Rename action on a file row while FileOps is enabled', async () => {
    const user = userEvent.setup();
    renderList();

    await openActionsMenu(user);

    expect(await screen.findByRole('menuitem', { name: /rename/i })).toBeInTheDocument();
  });

  it('hides the actions menu entirely while FileOps is disabled', async () => {
    server.use(
      http.get(`${base}/features`, () =>
        HttpResponse.json([
          { name: 'Catalog', enabled: true },
          { name: 'FileOps', enabled: false },
        ]),
      ),
    );
    renderList();

    // The row renders, but no actions trigger appears for it.
    expect(await screen.findByText('original.wav')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /actions for original\.wav/i })).not.toBeInTheDocument(),
    );
  });

  it('renames via the dialog: prefilled name, PATCH to the API, contents invalidated', async () => {
    const user = userEvent.setup();
    let received: unknown;
    server.use(
      http.patch(`${base}/files/file-1`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(file({ name: 'Bản tin sáng.wav' }));
      }),
    );
    const queryClient = renderList();
    const invalidated: unknown[] = [];
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = ((filters: { queryKey?: unknown }) => {
      invalidated.push(filters?.queryKey);
      return original(filters as never);
    }) as typeof queryClient.invalidateQueries;

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /rename/i }));

    const input = await screen.findByLabelText(/new name/i);
    expect(input).toHaveValue('original.wav');
    await user.clear(input);
    await user.type(input, 'Bản tin sáng.wav');
    await user.click(screen.getByRole('button', { name: /^rename$/i }));

    await waitFor(() => expect(received).toMatchObject({ name: 'Bản tin sáng.wav' }));
    expect(JSON.stringify(invalidated)).toContain('folder-1');
  });

  it('surfaces the duplicate-name rejection inline and keeps the dialog open', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${base}/files/file-1`, () =>
        HttpResponse.json(
          { status: 409, code: 'catalog.file.duplicate_name', title: 'dup' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderList();

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /rename/i }));
    const input = await screen.findByLabelText(/new name/i);
    await user.clear(input);
    await user.type(input, 'taken.wav');
    await user.click(screen.getByRole('button', { name: /^rename$/i }));

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/new name/i)).toBeInTheDocument();
  });

  it('rejects an empty name client-side without calling the API', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.patch(`${base}/files/file-1`, () => {
        called = true;
        return HttpResponse.json(file());
      }),
    );
    renderList();

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /rename/i }));
    await user.clear(await screen.findByLabelText(/new name/i));
    await user.click(screen.getByRole('button', { name: /^rename$/i }));

    expect(await screen.findByText(/enter a valid file name/i)).toBeInTheDocument();
    expect(called).toBe(false);
  });
});

/**
 * Sprint 10 T027 (US2) — move flow (feature 017 FR-003/FR-004): destination picker over the
 * folder tree, POST /files/{id}/move per file, both folders' contents invalidated, and the
 * per-file outcome report for a multi-move with a blocked file. Written RED before the move
 * action exists.
 */
describe('file actions — move (US2)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('moves a single file to the picked destination and refreshes both folders', async () => {
    const user = userEvent.setup();
    let received: unknown;
    server.use(
      http.post(`${base}/files/file-1/move`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ ...file(), folderId: 'root-1', replacedLink: false });
      }),
    );
    const queryClient = renderList();
    const invalidated: unknown[] = [];
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = ((filters: { queryKey?: unknown }) => {
      invalidated.push(filters?.queryKey);
      return original(filters as never);
    }) as typeof queryClient.invalidateQueries;

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /move/i }));

    // The default MSW tree serves one root folder ("Newsroom") — pick it and confirm.
    await user.click(await screen.findByRole('button', { name: 'Newsroom' }));
    await user.click(screen.getByRole('button', { name: /^move$/i }));

    await waitFor(() => expect(received).toMatchObject({ targetFolderId: 'root-1' }));
    await waitFor(() => {
      const keys = JSON.stringify(invalidated);
      expect(keys).toContain('folder-1');
      expect(keys).toContain('root-1');
    });
  });

  it('reports per-file outcomes when a multi-move hits a blocked file', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${base}/files/file-1/move`, () =>
        HttpResponse.json({ ...file(), folderId: 'root-1', replacedLink: false }),
      ),
      http.post(`${base}/files/file-2/move`, () =>
        HttpResponse.json(
          { status: 409, code: 'catalog.file.duplicate_name', title: 'dup' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderList([file(), file({ id: 'file-2', name: 'blocked.wav' })]);

    // Both rows selected (modifier-click semantics are covered in selection.test.tsx); act on the
    // selection from the first row's menu.
    useFileSelectionStore.setState({ selectedIds: ['file-1', 'file-2'], anchorId: 'file-1' });
    expect(useFileSelectionStore.getState().selectedIds).toEqual(['file-1', 'file-2']);

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /move/i }));
    await user.click(await screen.findByRole('button', { name: 'Newsroom' }));
    expect(useFileSelectionStore.getState().selectedIds).toEqual(['file-1', 'file-2']);
    await user.click(screen.getByRole('button', { name: /^move$/i }));

    // The outcome report lists the blocked file with its localized reason.
    expect(await screen.findByText(/move outcome/i)).toBeInTheDocument();
    const report = screen.getByRole('dialog');
    expect(report).toHaveTextContent('blocked.wav');
    expect(report).toHaveTextContent(/already exists/i);
    expect(report).toHaveTextContent('original.wav');
  });
});

/**
 * Sprint 10 T046 (US4) — copy flow (feature 017 FR-005): the actions menu offers Copy, which opens
 * the destination picker with a full / metadata-only mode choice; on confirm it POSTs to the copy
 * endpoint with the chosen mode and reports the name used. Written RED before the copy action exists.
 */
describe('file actions — copy (US4)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('copies with the chosen mode and toasts the derived name', async () => {
    const user = userEvent.setup();
    let received: unknown;
    server.use(
      http.post(`${base}/files/file-1/copy`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(file({ id: 'copy-1', folderId: 'root-1', name: 'original (2).wav' }), { status: 201 });
      }),
    );
    renderList();

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /copy/i }));
    // Choose metadata-only, then the destination, then confirm.
    await user.click(await screen.findByRole('radio', { name: /metadata only/i }));
    await user.click(await screen.findByRole('button', { name: 'Newsroom' }));
    await user.click(screen.getByRole('button', { name: /^copy$/i }));

    await waitFor(() =>
      expect(received).toMatchObject({ targetFolderId: 'root-1', mode: 'metadataOnly' }),
    );
    // The picker closes on success (the derived name is surfaced via a toast, not asserted here
    // since the sonner Toaster is not mounted in this harness).
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^copy$/i })).not.toBeInTheDocument(),
    );
  });
});

/**
 * Sprint 10 T054 (US5) — links (feature 017 FR-007/FR-008): a link row shows the link badge and a
 * MINIMAL menu (Remove link only, no rename/move/copy/delete); a normal row offers Link, which
 * links into the picked folder (the file's own folder disabled). Written RED before the link
 * handling exists.
 */
describe('file actions — links (US5)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('renders a link badge and a minimal menu for a link row', async () => {
    const user = userEvent.setup();
    renderList([file({ id: 'file-1', name: 'shared.wav', linkId: 'link-9' })]);

    // The badge marks the row as a link.
    expect(screen.getAllByText(/link/i).length).toBeGreaterThan(0);

    await openActionsMenu(user, 'shared.wav');
    expect(await screen.findByRole('menuitem', { name: /remove link/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /rename/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /^move/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('links a file into the picked destination', async () => {
    const user = userEvent.setup();
    let received: unknown;
    server.use(
      http.post(`${base}/files/file-1/links`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ id: 'link-1', fileId: 'file-1', folderId: 'root-1' }, { status: 201 });
      }),
    );
    renderList();

    await openActionsMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: /link to/i }));
    await user.click(await screen.findByRole('button', { name: 'Newsroom' }));
    await user.click(screen.getByRole('button', { name: /^link$/i }));

    await waitFor(() => expect(received).toMatchObject({ folderId: 'root-1' }));
  });
});
