import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry, Folder } from '@lib/apiClient';
import { catalogKeys } from '@features/catalog/api';
import { useSelectedFolderStore } from '@features/catalog/browser/selectedFolderStore';
import { FolderTreeDockPanel } from '@features/catalog/FolderTreeDockPanel';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';

/**
 * Feature 016 T004 (US1) — the dockable Folder panel is tree-only (no contents pane), selection
 * drives the shared selectedFolderStore, and the standalone FolderTreePanel keeps its contents
 * pane (clarified scope guard). Written first (Principle VIII).
 */

const base = 'http://localhost/api';

const root: Folder = { id: 'root-1', name: 'Kho lưu trữ', parentId: null, ownerId: 'u', isPersonal: false };

function folder(id: string, name: string): Folder {
  return { id, name, parentId: root.id, ownerId: 'u', isPersonal: false };
}

function file(id: string, name: string, hasMedia: boolean): FileEntry {
  return {
    id,
    folderId: root.id,
    name,
    title: null,
    ownerId: 'u',
    groupId: 'g',
    categoryId: 'c',
    statusId: 's',
    media: hasMedia
      ? {
          format: 'pcm_wav',
          durationMs: 5000,
          sampleRateHz: 48000,
          channels: 2,
          bitDepth: 16,
          bitRateKbps: null,
          sizeBytes: 960044,
          sourceFileName: `${name}`,
        }
      : null,
  };
}

// Server-sorted (vi-aware) — subfolders and files each arrive in display order.
const childFolders = [folder('f-duong', 'dương cầm'), folder('f-dan', 'đàn tranh')];
const files = [file('a-ban', 'bản tin.wav', true), file('a-dan', 'đàn bầu.wav', true), file('a-empty', 'Tệp rỗng', false)];

function useHandlers(contents: { folders: Folder[]; files: FileEntry[] }) {
  server.use(
    http.get(`${base}/folders`, () => HttpResponse.json([root])),
    http.get(`${base}/folders/${root.id}/contents`, () => HttpResponse.json(contents)),
  );
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </I18nextProvider>,
  );
  return queryClient;
}

beforeEach(() => {
  i18n.changeLanguage('en');
  useSelectedFolderStore.setState({ selectedFolder: null });
});

describe('FolderTreeDockPanel — tree only (US1)', () => {
  it('renders the tree without any contents pane, and selection drives the shared store', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: childFolders, files });
    renderWithProviders(<FolderTreeDockPanel />);

    const rootItem = await screen.findByRole('treeitem', { name: /Kho lưu trữ/ });
    await user.click(rootItem);

    expect(useSelectedFolderStore.getState().selectedFolder?.id).toBe(root.id);
    // The contents pane (FolderContents) renders an h2 with the folder name — it must NOT exist here.
    expect(screen.queryByRole('heading', { level: 2, name: 'Kho lưu trữ' })).not.toBeInTheDocument();
  });

  it('keeps the new-folder action available in the header', async () => {
    useHandlers({ folders: [], files: [] });
    renderWithProviders(<FolderTreeDockPanel />);

    await screen.findByRole('treeitem', { name: /Kho lưu trữ/ });
    expect(screen.getByRole('button', { name: /new folder/i })).toBeInTheDocument();
  });
});

describe('FolderTreePanel — standalone page unchanged (US1 guard)', () => {
  it('still shows the contents pane for the selected folder', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: childFolders, files: [] });
    renderWithProviders(<FolderTreePanel />);

    await user.click(await screen.findByRole('treeitem', { name: /Kho lưu trữ/ }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Kho lưu trữ' })).toBeInTheDocument();
  });

  it('does NOT show inline file leaves (showFiles is dock-only)', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: childFolders, files });
    renderWithProviders(<FolderTreePanel />);

    const rootItem = await screen.findByRole('treeitem', { name: /Kho lưu trữ/ });
    await user.click(within(rootItem).getAllByRole('button')[0]); // chevron

    await screen.findByRole('treeitem', { name: /dương cầm/ });
    expect(screen.queryByRole('treeitem', { name: /bản tin\.wav/ })).not.toBeInTheDocument();
  });
});

/**
 * Feature 016 T007 (US2) — inline file leaves under an expanded folder in the dock tree:
 * subfolders first then files in received (server-sorted) order; leaves are display-only
 * focusable treeitems (no aria-expanded, no action menu, click = tree focus only, no store
 * change); empty-file badge preserved; collapse hides; keyboard traverses; and cache-driven
 * freshness — invalidating the folder's contents query re-renders the leaves (FR-005,
 * analysis C1). Written before FileTreeLeaf/showFiles exist (Principle VIII).
 */
describe('FolderTreeDockPanel — inline file leaves (US2)', () => {
  async function expandRoot(user: ReturnType<typeof userEvent.setup>) {
    const rootItem = await screen.findByRole('treeitem', { name: /Kho lưu trữ/ });
    await user.click(within(rootItem).getAllByRole('button')[0]); // chevron toggle
    return rootItem;
  }

  it('renders child folders first, then file leaves, in received order', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: childFolders, files });
    renderWithProviders(<FolderTreeDockPanel />);
    await expandRoot(user);

    await screen.findByRole('treeitem', { name: /bản tin\.wav/ });
    const names = screen
      .getAllByRole('treeitem')
      .slice(1) // drop the root
      .map((item) => item.getAttribute('data-name'));
    expect(names).toEqual(['dương cầm', 'đàn tranh', 'bản tin.wav', 'đàn bầu.wav', 'Tệp rỗng']);
  });

  it('file leaves are non-expandable and store-neutral on row click, and carry the actions menu (016 + 020)', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: [], files });
    renderWithProviders(<FolderTreeDockPanel />);
    await expandRoot(user);

    const leaf = await screen.findByRole('treeitem', { name: /bản tin\.wav/ });
    expect(leaf).not.toHaveAttribute('aria-expanded'); // leaves are not expandable
    // Feature 020: the leaf now exposes the reused file actions menu (⋯).
    expect(await within(leaf).findByRole('button', { name: /Actions for/ })).toBeInTheDocument();

    // 016 preserved: clicking the row body only moves tree focus — it does not change the store.
    const before = useSelectedFolderStore.getState().selectedFolder;
    await user.click(leaf);
    expect(useSelectedFolderStore.getState().selectedFolder).toBe(before);
  });

  it('keeps the empty-file badge on media-less entries', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: [], files });
    renderWithProviders(<FolderTreeDockPanel />);
    await expandRoot(user);

    const emptyLeaf = await screen.findByRole('treeitem', { name: /Tệp rỗng/ });
    expect(within(emptyLeaf).getByText(i18n.t('catalog.browser.emptyFile'))).toBeInTheDocument();
  });

  it('collapse hides the leaves and re-expand shows them', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: [], files });
    renderWithProviders(<FolderTreeDockPanel />);
    const rootItem = await expandRoot(user);
    await screen.findByRole('treeitem', { name: /bản tin\.wav/ });

    await user.click(within(rootItem).getAllByRole('button')[0]);
    expect(screen.queryByRole('treeitem', { name: /bản tin\.wav/ })).not.toBeInTheDocument();

    await user.click(within(rootItem).getAllByRole('button')[0]);
    expect(await screen.findByRole('treeitem', { name: /bản tin\.wav/ })).toBeInTheDocument();
  });

  it('keyboard arrows traverse folder and file nodes', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: childFolders, files });
    renderWithProviders(<FolderTreeDockPanel />);
    const rootItem = await expandRoot(user);
    await screen.findByRole('treeitem', { name: /bản tin\.wav/ });

    rootItem.focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');

    expect(document.activeElement).toHaveAttribute('data-name', 'bản tin.wav');
  });

  it('reflects cache invalidation: a newly imported file appears without remount (FR-005)', async () => {
    const user = userEvent.setup();
    useHandlers({ folders: [], files });
    const queryClient = renderWithProviders(<FolderTreeDockPanel />);
    await expandRoot(user);
    await screen.findByRole('treeitem', { name: /bản tin\.wav/ });

    const withNewFile = [...files, file('a-new', 'nhạc hiệu.wav', true)];
    server.use(
      http.get(`${base}/folders/${root.id}/contents`, () =>
        HttpResponse.json({ folders: [], files: withNewFile }),
      ),
    );
    await queryClient.invalidateQueries({ queryKey: catalogKeys.contents(root.id) });

    expect(await screen.findByRole('treeitem', { name: /nhạc hiệu\.wav/ })).toBeInTheDocument();
  });
});
