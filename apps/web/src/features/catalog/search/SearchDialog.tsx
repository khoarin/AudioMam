import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark, History, SlidersHorizontal } from 'lucide-react';
import {
  ApiError,
  searchFiltersActive,
  type SearchFilters,
  type SearchResult,
  type ResultViewPreference,
  type SearchDefinitionPayload,
} from '@lib/apiClient';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useSelectedFolderStore } from '../browser/selectedFolderStore';
import {
  useSearchFiles,
  useSearchPreferences,
  useSetSearchPreferences,
  useRecordSearch,
} from '../api';
import { SearchInput } from './SearchInput';
import { SearchFiltersPanel } from './SearchFiltersPanel';
import { SearchProfilesMenu } from './SearchProfilesMenu';
import { SearchHistoryView } from './SearchHistoryView';
import { ResultColumnsMenu } from './ResultColumnsMenu';
import { SearchResultList } from './SearchResultList';
import { DEFAULT_VIEW } from './resultColumns';

const DEBOUNCE_MS = 300;

/**
 * The search popup (Sprint 13, feature 021): a centered modal dialog (shared shadcn `Dialog`, so
 * focus trap + Escape + click-away come for free) hosting the as-you-type input and ranked results.
 * The input value is debounced (~300 ms) before the query runs (FR-001); activating a result closes
 * the popup and navigates to the file's folder (FR-006). A search fault is contained here (FR-014).
 */
export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({});
  const [viewOverride, setViewOverride] = useState<ResultViewPreference>();
  const [panel, setPanel] = useState<'filters' | 'profiles' | 'history' | null>(null);
  const selectFolder = useSelectedFolderStore((state) => state.select);

  // The standing column/sort preference (FR-012), loaded when the popup opens. A local override holds
  // the user's in-session change; a persisted profile apply would set the override transiently (FR-014).
  const preferences = useSearchPreferences(open);
  const savePreferences = useSetSearchPreferences();
  const recordSearch = useRecordSearch();
  const view = viewOverride ?? preferences.data ?? DEFAULT_VIEW;
  const filtersActive = searchFiltersActive(filters);

  const updateView = (next: ResultViewPreference) => {
    setViewOverride(next);
    savePreferences.mutate(next);
  };
  const onSort = (field: string) => {
    const direction = view.sort.field === field && view.sort.direction === 'asc' ? 'desc' : 'asc';
    updateView({ ...view, sort: { field, direction } });
  };

  // The current search, capturable as a profile (FR-013).
  const currentDefinition: SearchDefinitionPayload = {
    version: 1,
    query: value,
    filters,
    sort: view.sort,
    columns: view.columns,
  };

  // Applying a profile restores its query/filters/view TRANSIENTLY — the standing preference is never
  // written (FR-014); typing a plain query afterwards reverts the view to the standing preference.
  const applyProfile = (definition: SearchDefinitionPayload) => {
    setValue(definition.query ?? '');
    setDebounced(definition.query ?? '');
    setFilters(definition.filters ?? {});
    setViewOverride({
      columns: definition.columns ?? DEFAULT_VIEW.columns,
      sort: definition.sort ?? DEFAULT_VIEW.sort,
    });
    recordSearch.mutate(definition); // applying is a committed search (FR-017)
  };
  const onChangeQuery = (next: string) => {
    setValue(next);
    setViewOverride(undefined); // a plain query reverts to the standing view (FR-014)
  };

  // Re-running a history entry restores its query + filters only; columns/sort stay on the standing
  // view (T048 note). It is itself a committed search, so it is (re-)recorded — the server coalesces.
  const rerunHistory = (definition: SearchDefinitionPayload) => {
    setValue(definition.query ?? '');
    setDebounced(definition.query ?? '');
    setFilters(definition.filters ?? {});
    setViewOverride(undefined);
    recordSearch.mutate(definition);
  };

  // Record a committed search (Enter / result activation) — never per keystroke (FR-017). Only a real
  // search (query at the minimum, or an active filter) is recorded.
  const recordCurrentSearch = () => {
    if (value.trim().length >= 3 || filtersActive) recordSearch.mutate(currentDefinition);
  };

  // Debounce the input before it drives the query key (bounds as-you-type request volume).
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [value]);

  // Reset on close so each opening starts fresh (done in the change handler, not an effect).
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setValue('');
      setDebounced('');
      setFilters({});
      setViewOverride(undefined);
      setPanel(null);
    }
    onOpenChange(next);
  };

  const togglePanel = (next: 'filters' | 'profiles' | 'history') =>
    setPanel((current) => (current === next ? null : next));

  const query = useSearchFiles(debounced, filters, view.sort);
  const trimmed = debounced.trim();

  const activate = (result: SearchResult) => {
    recordCurrentSearch(); // activating a result commits the search (FR-017)
    // The browser panel keys off the folder id; parentId/ownerId are not consulted for navigation.
    selectFolder({
      id: result.folderId,
      name: result.folderPath,
      parentId: null,
      ownerId: '',
      isPersonal: false,
    });
    handleOpenChange(false);
  };

  const toggleClass = (active: boolean) =>
    `flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
      active
        ? 'bg-accent text-accent-foreground'
        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
    }`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="top-[10vh] flex max-h-[80vh] translate-y-0 flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-2xl sm:max-w-3xl">
        <DialogHeader className="shrink-0 space-y-0 border-b px-4 pt-3.5 pb-2.5">
          <DialogTitle className="sr-only">{t('catalog.search.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('catalog.search.description')}</DialogDescription>
          <SearchInput value={value} onChange={onChangeQuery} onSubmit={recordCurrentSearch} />
        </DialogHeader>

        {/* Toolbar: one open panel at a time keeps the popup calm; columns sits on the right. */}
        <div className="bg-muted/40 flex shrink-0 items-center gap-1 border-b px-2.5 py-1.5">
          <button type="button" onClick={() => togglePanel('filters')} className={toggleClass(panel === 'filters')}>
            <SlidersHorizontal aria-hidden className="size-3.5" />
            {t('catalog.search.filters.title')}
            {filtersActive && <span className="bg-primary size-1.5 rounded-full" aria-hidden />}
          </button>
          <button type="button" onClick={() => togglePanel('profiles')} className={toggleClass(panel === 'profiles')}>
            <Bookmark aria-hidden className="size-3.5" />
            {t('catalog.search.profiles.menu')}
          </button>
          <button type="button" onClick={() => togglePanel('history')} className={toggleClass(panel === 'history')}>
            <History aria-hidden className="size-3.5" />
            {t('catalog.search.history.menu')}
          </button>
          <div className="ml-auto">
            <ResultColumnsMenu
              columns={view.columns}
              onChange={(columns) => updateView({ ...view, columns })}
            />
          </div>
        </div>

        {/* Body scrolls (both axes for wide column sets); header + toolbar stay pinned. */}
        <div className="min-h-0 flex-1 overflow-auto">
          {panel && (
            <div className="bg-muted/20 border-b px-4 py-3">
              {panel === 'filters' && <SearchFiltersPanel filters={filters} onChange={setFilters} />}
              {panel === 'profiles' && <SearchProfilesMenu current={currentDefinition} onApply={applyProfile} />}
              {panel === 'history' && <SearchHistoryView onRerun={rerunHistory} />}
            </div>
          )}

          <SearchResultList
            query={trimmed}
            filtersActive={filtersActive}
            columns={view.columns}
            sort={view.sort}
            onSort={onSort}
            isPending={query.isPending}
            isError={query.isError}
            errorCode={query.error instanceof ApiError ? query.error.problem.code : undefined}
            results={query.data?.results ?? []}
            hasMore={query.data?.hasMore ?? false}
            onActivate={activate}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
