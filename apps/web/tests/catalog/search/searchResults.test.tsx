import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import i18n from '@i18n';
import type { SearchResult } from '@lib/apiClient';
import { SearchResultList } from '@features/catalog/search/SearchResultList';

/**
 * Sprint 13 US2/US3 (feature 021) — result presentation: Vietnamese diacritics render intact
 * (US2/FR-008), a browse-only result withholds its title and shows the name (US3/FR-009), the
 * "more results" hint appears when the set is capped (FR-012), and rows activate on click (FR-006).
 */
function renderList(props: Partial<Parameters<typeof SearchResultList>[0]> = {}) {
  const onActivate = vi.fn();
  render(
    <I18nextProvider i18n={i18n}>
      <SearchResultList
        query="thu"
        isPending={false}
        isError={false}
        results={[]}
        hasMore={false}
        onActivate={onActivate}
        {...props}
      />
    </I18nextProvider>,
  );
  return { onActivate };
}

const result = (over: Partial<SearchResult> = {}): SearchResult => ({
  fileId: 'file-1',
  folderId: 'folder-9',
  name: 'thu-am.wav',
  title: 'Thu Âm Buổi Sáng',
  folderPath: 'Thời sự',
  ...over,
});

describe('SearchResultList', () => {
  it('renders a Vietnamese title with diacritics intact (US2)', () => {
    renderList({ results: [result()] });

    expect(screen.getByText('Thu Âm Buổi Sáng')).toBeInTheDocument();
    expect(screen.getByText('Thời sự')).toBeInTheDocument();
  });

  it('withholds the title and shows the name for a browse-only result (US3)', () => {
    renderList({ results: [result({ title: null })] });

    expect(screen.getByText('thu-am.wav')).toBeInTheDocument();
    expect(screen.queryByText('Thu Âm Buổi Sáng')).not.toBeInTheDocument();
  });

  it('shows the "more results" hint when the set is capped', () => {
    renderList({ results: [result()], hasMore: true });

    expect(screen.getByText(/more results/i)).toBeInTheDocument();
  });

  it('activates a result on click', async () => {
    const user = userEvent.setup();
    const { onActivate } = renderList({ results: [result()] });

    await user.click(screen.getByRole('button', { name: /Thu Âm Buổi Sáng/i }));

    expect(onActivate).toHaveBeenCalledWith(result());
  });

  it('shows the minimum-length hint below 3 characters', () => {
    renderList({ query: 'th' });

    expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument();
  });
});
