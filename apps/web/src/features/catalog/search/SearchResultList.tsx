import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ResultSort, SearchResult } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { SEARCH_MIN_LENGTH } from '../api';
import { DEFAULT_VIEW, visibleColumns } from './resultColumns';

interface SearchResultListProps {
  /** The trimmed query text driving the current view. */
  query: string;
  /** Whether any structured filter is active — a filters-only search runs below the query minimum. */
  filtersActive?: boolean;
  /** Visible column keys (Sprint 14 FR-010); defaults to the fixed name/title/folder view. */
  columns?: readonly string[];
  /** The active sort (Sprint 14 FR-011); relevance when omitted. */
  sort?: ResultSort;
  /** Toggle the sort by a column's field; the parent flips direction and persists. */
  onSort?: (field: string) => void;
  isPending: boolean;
  isError: boolean;
  errorCode?: string;
  results: readonly SearchResult[];
  hasMore: boolean;
  onActivate: (result: SearchResult) => void;
}

/**
 * The search popup's body (Sprint 13, feature 021; extended by Sprint 14). Below-minimum hint,
 * loading, error and empty states, then the results as a customizable, sortable table: the user's
 * chosen columns (FR-010) with sortable headers (FR-011). The first cell of each row is an activate
 * button labelled by the file's title/name so a match is reachable by pointer and keyboard, and the
 * containing folder identifies it (FR-005/FR-006/FR-012/FR-014/FR-018).
 */
export function SearchResultList({
  query,
  filtersActive = false,
  columns = DEFAULT_VIEW.columns,
  sort,
  onSort,
  isPending,
  isError,
  errorCode,
  results,
  hasMore,
  onActivate,
}: SearchResultListProps) {
  const { t } = useTranslation();

  if (query.length < SEARCH_MIN_LENGTH && !filtersActive) {
    return (
      <p role="note" className="text-muted-foreground px-4 py-10 text-center text-sm">
        {t('catalog.search.minLengthHint', { count: SEARCH_MIN_LENGTH })}
      </p>
    );
  }

  if (isPending) {
    return (
      <p role="status" className="text-muted-foreground px-4 py-10 text-center text-sm">
        {t('catalog.search.loading')}
      </p>
    );
  }

  if (isError) {
    return (
      <p role="alert" className="text-destructive px-4 py-10 text-center text-sm">
        {t(errorCodeToI18nKey(errorCode))}
      </p>
    );
  }

  if (results.length === 0) {
    return (
      <p role="status" className="text-muted-foreground px-4 py-10 text-center text-sm">
        {t('catalog.search.noResults')}
      </p>
    );
  }

  const cols = visibleColumns(columns);

  return (
    <div>
      <div>
        <table className="w-full text-sm" aria-label={t('catalog.search.resultsLabel')}>
          <thead className="bg-muted/60 text-muted-foreground sticky top-0 z-10 backdrop-blur">
            <tr>
              {cols.map((column) => {
                // Hoist so the narrowing (string, not string | undefined) holds inside the onClick
                // closure — otherwise `tsc -b` fails to build the app (pre-existing, unrelated to S16).
                const sortField = column.sortField;
                const isSorted = sort && sortField && sort.field === sortField;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className="px-4 py-2 text-left text-[11px] font-semibold tracking-wide uppercase"
                  >
                    {sortField && onSort ? (
                      <button
                        type="button"
                        onClick={() => onSort(sortField)}
                        className="hover:text-foreground flex items-center gap-1 uppercase"
                      >
                        {t(`catalog.search.columns.${column.key}`)}
                        {isSorted &&
                          (sort.direction === 'asc' ? (
                            <ChevronUp aria-hidden className="size-3" />
                          ) : (
                            <ChevronDown aria-hidden className="size-3" />
                          ))}
                      </button>
                    ) : (
                      t(`catalog.search.columns.${column.key}`)
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.fileId} className="hover:bg-accent/60 border-border/60 border-t">
                {cols.map((column, index) => (
                  <td key={column.key} className="text-foreground/90 px-4 py-2 align-middle">
                    {index === 0 ? (
                      <button
                        type="button"
                        onClick={() => onActivate(result)}
                        aria-label={result.title ?? result.name}
                        className="text-foreground text-left font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                      >
                        {column.render(result) || result.name}
                      </button>
                    ) : (
                      column.render(result)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <p role="note" className="text-muted-foreground bg-muted/30 border-t px-4 py-2 text-center text-xs">
          {t('catalog.search.moreResults')}
        </p>
      )}
    </div>
  );
}
