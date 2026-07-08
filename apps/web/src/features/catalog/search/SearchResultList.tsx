import { useTranslation } from 'react-i18next';
import { Folder as FolderIcon } from 'lucide-react';
import type { SearchResult } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { SEARCH_MIN_LENGTH } from '../api';

interface SearchResultListProps {
  /** The trimmed query text driving the current view. */
  query: string;
  isPending: boolean;
  isError: boolean;
  errorCode?: string;
  results: readonly SearchResult[];
  hasMore: boolean;
  onActivate: (result: SearchResult) => void;
}

/**
 * The search popup's body (Sprint 13, feature 021): the below-minimum hint, loading, error, empty,
 * and the ranked result rows with the "more results" affordance (FR-005/FR-012/FR-014). Rows are
 * buttons so activation works by pointer and keyboard; the containing folder identifies each match.
 */
export function SearchResultList({
  query,
  isPending,
  isError,
  errorCode,
  results,
  hasMore,
  onActivate,
}: SearchResultListProps) {
  const { t } = useTranslation();

  if (query.length < SEARCH_MIN_LENGTH) {
    return (
      <p role="note" className="text-muted-foreground p-3 text-sm">
        {t('catalog.search.minLengthHint', { count: SEARCH_MIN_LENGTH })}
      </p>
    );
  }

  if (isPending) {
    return (
      <p role="status" className="text-muted-foreground p-3 text-sm">
        {t('catalog.search.loading')}
      </p>
    );
  }

  if (isError) {
    return (
      <p role="alert" className="text-destructive p-3 text-sm">
        {t(errorCodeToI18nKey(errorCode))}
      </p>
    );
  }

  if (results.length === 0) {
    return (
      <p role="status" className="text-muted-foreground p-3 text-sm">
        {t('catalog.search.noResults')}
      </p>
    );
  }

  return (
    <div>
      <ul className="max-h-80 overflow-auto" aria-label={t('catalog.search.resultsLabel')}>
        {results.map((result) => (
          <li key={result.fileId}>
            <button
              type="button"
              onClick={() => onActivate(result)}
              className="hover:bg-accent focus-visible:bg-accent flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left focus-visible:outline-none"
            >
              <span className="text-sm font-medium">{result.title ?? result.name}</span>
              <span className="text-muted-foreground flex items-center gap-1 text-xs">
                <FolderIcon aria-hidden className="size-3" />
                {result.folderPath}
                {result.title && <span className="opacity-70">· {result.name}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {hasMore && (
        <p role="note" className="text-muted-foreground border-t px-3 py-2 text-xs">
          {t('catalog.search.moreResults')}
        </p>
      )}
    </div>
  );
}
