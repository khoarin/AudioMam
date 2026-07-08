import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry } from '@lib/apiClient';
import { FileTreeLeaf } from '@features/catalog/FileTreeLeaf';
import { FileActionsMenu } from '@features/catalog/browser/FileActionsMenu';
import { TreeContext, type TreeContextValue } from '@features/catalog/treeContext';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Feature 020 — file actions from the Folder tree leaf. Covers the reused-menu single-file props
 * (T002), the leaf's revealed ⋯ menu + single-file targeting + link/empty/flag parity + preserved
 * 016 click (T004), and the roving-tabindex accessibility of the trigger (T006). Written RED
 * before the leaf/menu changes (Principle VIII).
 */

const base = 'http://localhost/api';

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'parent-1',
  name: 'ban-tin.wav',
  title: 'Bản tin',
  ownerId: 'u1',
  groupId: 'g1',
  categoryId: 'c1',
  statusId: 's1',
  media: {
    format: 'bwf',
    durationMs: 5000,
    sampleRateHz: 48000,
    channels: 2,
    bitDepth: 16,
    bitRateKbps: null,
    sizeBytes: 960044,
    sourceFileName: 'src.wav',
  },
  keywords: [],
  ...over,
});

function Providers({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </I18nextProvider>
  );
}

function treeContext(over: Partial<TreeContextValue> = {}): TreeContextValue {
  return {
    expandedIds: new Set(),
    selectedId: null,
    focusedId: null,
    showFiles: true,
    setExpanded: vi.fn(),
    toggleExpanded: vi.fn(),
    select: vi.fn(),
    focus: vi.fn(),
    onCreateChild: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    ...over,
  };
}

function renderLeaf(f: FileEntry = file(), ctx: Partial<TreeContextValue> = {}) {
  const value = treeContext(ctx);
  render(
    <Providers>
      <TreeContext.Provider value={value}>
        <ul role="tree" aria-label="Folders">
          <FileTreeLeaf file={f} level={2} parentId="parent-1" />
        </ul>
      </TreeContext.Provider>
    </Providers>,
  );
  return value;
}

// The menu is gated by the FileOps flag (async /features query) → await it.
const menuButton = () => screen.findByRole('button', { name: /Actions for ban-tin.wav/ });

describe('file actions menu — single-file props (T002)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('targets only this file in singleFileOnly mode, ignoring the browser multi-select', async () => {
    const user = userEvent.setup();
    // A browser multi-selection of two files exists…
    useFileSelectionStore.setState({ selectedIds: ['file-1', 'file-2'], anchorId: 'file-1' });
    render(
      <Providers>
        <FileActionsMenu file={file()} singleFileOnly containerFolderId="parent-1" />
      </Providers>,
    );
    await user.click(await menuButton());
    await user.click(await screen.findByText('Delete'));
    // …but the single-file menu confirms deleting exactly ONE file (the singular copy), not two.
    expect(await screen.findByText('The file will be moved to the trash. You can restore it later.'))
      .toBeInTheDocument();
    expect(screen.queryByText(/2 files will be moved/)).not.toBeInTheDocument();
  });
});

describe('file tree leaf — revealed actions (T004)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('renders the ⋯ actions button, recessed and non-tabbable at rest', async () => {
    renderLeaf(); // focusedId null → row not focused
    const button = await menuButton();
    expect(button).toHaveAttribute('tabindex', '-1'); // not a tab stop when the row isn't focused
    // Recessed at rest: the reveal wrapper starts opacity-0 (shown on hover/focus/menu-open).
    expect(button.closest('span')?.className).toContain('opacity-0');
  });

  it('opens the same file-actions menu and acts on this file', async () => {
    const user = userEvent.setup();
    renderLeaf();
    await user.click(await menuButton());
    expect(await screen.findByText('Rename…')).toBeInTheDocument();
    expect(screen.getByText('Download')).toBeInTheDocument();
    expect(screen.getByText('Export to watch folder')).toBeInTheDocument();
  });

  it('shows only link-appropriate actions on a link leaf', async () => {
    const user = userEvent.setup();
    renderLeaf(file({ linkId: 'link-9' }));
    await user.click(await menuButton());
    expect(await screen.findByText('Remove link')).toBeInTheDocument();
    expect(screen.queryByText('Rename…')).not.toBeInTheDocument();
  });

  it('disables media actions on an empty leaf', async () => {
    const user = userEvent.setup();
    renderLeaf(file({ id: 'empty-1', media: null }));
    await user.click(await menuButton());
    expect((await screen.findByText('Download')).closest('[role="menuitem"]'))
      .toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Export to watch folder').closest('[role="menuitem"]'))
      .toHaveAttribute('aria-disabled', 'true');
  });

  it('hides items the browser would hide when their flag is off', async () => {
    server.use(
      http.get(`${base}/features`, () =>
        HttpResponse.json([
          { name: 'FileOps', enabled: true },
          { name: 'Metadata', enabled: true },
          { name: 'Delivery', enabled: false },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderLeaf();
    await user.click(await menuButton());
    expect(await screen.findByText('Rename…')).toBeInTheDocument();
    expect(screen.queryByText('Download')).not.toBeInTheDocument();
    expect(screen.queryByText('Export to watch folder')).not.toBeInTheDocument();
  });

  it('preserves the 016 row-click: body click focuses, ⋯ click does not', async () => {
    const user = userEvent.setup();
    const ctx = renderLeaf();
    // Clicking the row body (the name) moves tree focus (016).
    await user.click(screen.getByText('ban-tin.wav'));
    expect(ctx.focus).toHaveBeenCalledWith('file-1');
    // Clicking the ⋯ button does NOT also move tree focus (stopPropagation, FR-008).
    (ctx.focus as ReturnType<typeof vi.fn>).mockClear();
    await user.click(await menuButton());
    expect(ctx.focus).not.toHaveBeenCalled();
  });
});

describe('file tree leaf — keyboard & roving-tabindex (T006)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('makes the ⋯ trigger a tab stop only when its row is the focused tree node', async () => {
    renderLeaf(file(), { focusedId: 'file-1' });
    expect(await menuButton()).toHaveAttribute('tabindex', '0');
  });

  it('keeps the trigger out of the tab order when another row is focused', async () => {
    renderLeaf(file(), { focusedId: 'other-row' });
    expect(await menuButton()).toHaveAttribute('tabindex', '-1');
  });
});
