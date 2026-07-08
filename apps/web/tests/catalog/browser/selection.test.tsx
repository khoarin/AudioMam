import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '@i18n';
import type { FileEntry } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { useFileSelectionStore } from '@features/catalog/browser/selectionStore';

/**
 * Sprint 10 T026 (US2) — multi-select semantics in the file listing (feature 017): plain click
 * selects one, Ctrl/Cmd-click toggles, Shift-click extends a range in listing order, and the
 * store exposes the ordered selection multi-file operations act on. Written RED before the
 * selection store exists (Principle VIII).
 */

const entry = (id: string, name: string): FileEntry => ({
  id,
  folderId: 'folder-1',
  name,
  title: null,
  ownerId: 'u1',
  groupId: 'g1',
  categoryId: 'c1',
  statusId: 's1',
  media: null,
});

const FILES = [entry('f1', 'a.wav'), entry('f2', 'b.wav'), entry('f3', 'c.wav')];

function renderList() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={FILES} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

const rowOf = (name: string) => screen.getByText(name).closest('tr')!;

describe('file multi-select (US2)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useFileSelectionStore.getState().clear();
  });

  it('plain click selects exactly one row', async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByText('a.wav'));
    expect(rowOf('a.wav')).toHaveAttribute('data-selected', 'true');

    await user.click(screen.getByText('b.wav'));
    expect(rowOf('b.wav')).toHaveAttribute('data-selected', 'true');
    expect(rowOf('a.wav')).not.toHaveAttribute('data-selected', 'true');
    expect(useFileSelectionStore.getState().selectedIds).toEqual(['f2']);
  });

  it('Ctrl-click toggles rows into and out of the selection', async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByText('a.wav'));
    await user.keyboard('{Control>}');
    await user.click(screen.getByText('c.wav'));
    await user.keyboard('{/Control}');
    expect(useFileSelectionStore.getState().selectedIds).toEqual(['f1', 'f3']);

    await user.keyboard('{Control>}');
    await user.click(screen.getByText('a.wav'));
    await user.keyboard('{/Control}');
    expect(useFileSelectionStore.getState().selectedIds).toEqual(['f3']);
  });

  it('Shift-click extends the selection as a contiguous range in listing order', async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByText('a.wav'));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByText('c.wav'));
    await user.keyboard('{/Shift}');

    expect(useFileSelectionStore.getState().selectedIds).toEqual(['f1', 'f2', 'f3']);
    expect(rowOf('b.wav')).toHaveAttribute('data-selected', 'true');
  });
});
