import { useTranslation } from 'react-i18next';
import type { SearchDefinitionPayload, SearchHistoryEntry } from '@lib/apiClient';
import { useClearHistory, useSearchHistory } from '../api';

/**
 * The search-history view (Sprint 14, feature 022 FR-016/FR-017): the caller's recent searches bucketed
 * into rolling Today / Last 7 days / Last 30 days, most-recent first. Selecting an entry re-runs its
 * query and filters (the {@link SearchDialog} restores them; columns/sort stay on the standing view).
 * Content-only panel — the {@link SearchDialog} toolbar owns the toggle and mounts this when active.
 */
export function SearchHistoryView({
  onRerun,
}: {
  onRerun: (definition: SearchDefinitionPayload) => void;
}) {
  const { t } = useTranslation();
  const history = useSearchHistory();
  const clear = useClearHistory();

  const buckets: Array<{ key: string; entries: SearchHistoryEntry[] }> = [
    { key: 'today', entries: history.data?.today ?? [] },
    { key: 'last7Days', entries: history.data?.last7Days ?? [] },
    { key: 'last30Days', entries: history.data?.last30Days ?? [] },
  ];
  const isEmpty = buckets.every((bucket) => bucket.entries.length === 0);

  const label = (entry: SearchHistoryEntry) =>
    entry.definition.query?.trim() || t('catalog.search.history.filtersOnly');

  return (
    <section aria-label={t('catalog.search.history.menu')} className="grid gap-2">
      {isEmpty ? (
        <p className="text-muted-foreground py-1 text-xs">{t('catalog.search.history.empty')}</p>
      ) : (
        <>
          {buckets.map(
            (bucket) =>
              bucket.entries.length > 0 && (
                <div key={bucket.key} className="grid gap-0.5">
                  <p className="text-muted-foreground px-1 text-[11px] font-semibold tracking-wide uppercase">
                    {t(`catalog.search.history.${bucket.key}`)}
                  </p>
                  <ul className="grid gap-0.5">
                    {bucket.entries.map((entry) => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => onRerun(entry.definition)}
                          className="hover:bg-accent w-full rounded-md px-2 py-1.5 text-left text-sm"
                        >
                          {label(entry)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          <button
            type="button"
            onClick={() => clear.mutate()}
            className="text-muted-foreground hover:text-destructive justify-self-start px-1 text-xs underline"
          >
            {t('catalog.search.history.clear')}
          </button>
        </>
      )}
    </section>
  );
}
