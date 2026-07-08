import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { searchFiltersActive, type SearchFilters } from '@lib/apiClient';
import { formatMmSs, parseMmSs } from './duration';

/**
 * The advanced-search filters (Sprint 14, feature 022 FR-005–FR-008): name/title substrings, a date
 * range over a user-selectable date field (import or air), and a duration range entered as mm:ss.
 * Filters combine with the boolean query and with each other; an active-filter indicator and a
 * "clear all" affordance let the user widen the search again. Native inputs keep the popup minimal
 * and accessible; the panel owns no server state — it lifts its filter object to the {@link SearchDialog}.
 */
export function SearchFiltersPanel({
  filters,
  onChange,
}: {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
}) {
  const { t } = useTranslation();
  const ids = useId();
  const [durationFrom, setDurationFrom] = useState(formatMmSs(filters.durationFromSec));
  const [durationTo, setDurationTo] = useState(formatMmSs(filters.durationToSec));

  const active = searchFiltersActive(filters);
  const set = (patch: Partial<SearchFilters>) => onChange({ ...filters, ...patch });

  const clearAll = () => {
    setDurationFrom('');
    setDurationTo('');
    onChange({});
  };

  return (
    <section aria-label={t('catalog.search.filters.title')} className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-name`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.name')}
          </Label>
          <Input
            id={`${ids}-name`}
            value={filters.nameContains ?? ''}
            onChange={(e) => set({ nameContains: e.target.value || undefined })}
            className="h-9"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-title`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.titleField')}
          </Label>
          <Input
            id={`${ids}-title`}
            value={filters.titleContains ?? ''}
            onChange={(e) => set({ titleContains: e.target.value || undefined })}
            className="h-9"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-datefield`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.dateField')}
          </Label>
          <select
            id={`${ids}-datefield`}
            aria-label={t('catalog.search.filters.dateField')}
            value={filters.dateField ?? ''}
            onChange={(e) =>
              set({ dateField: (e.target.value || undefined) as SearchFilters['dateField'] })
            }
            className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          >
            <option value="">{t('catalog.search.filters.dateNone')}</option>
            <option value="import">{t('catalog.search.filters.dateImport')}</option>
            <option value="air">{t('catalog.search.filters.dateAir')}</option>
          </select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-datefrom`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.from')}
          </Label>
          <Input
            id={`${ids}-datefrom`}
            type="date"
            disabled={!filters.dateField}
            value={filters.dateFrom ?? ''}
            onChange={(e) => set({ dateFrom: e.target.value || undefined })}
            className="h-9"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-dateto`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.to')}
          </Label>
          <Input
            id={`${ids}-dateto`}
            type="date"
            disabled={!filters.dateField}
            value={filters.dateTo ?? ''}
            onChange={(e) => set({ dateTo: e.target.value || undefined })}
            className="h-9"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-durfrom`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.durationFrom')}
          </Label>
          <Input
            id={`${ids}-durfrom`}
            inputMode="numeric"
            placeholder={t('catalog.search.filters.durationPlaceholder')}
            value={durationFrom}
            onChange={(e) => {
              setDurationFrom(e.target.value);
              set({ durationFromSec: parseMmSs(e.target.value) });
            }}
            className="h-9"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${ids}-durto`} className="text-muted-foreground text-xs">
            {t('catalog.search.filters.durationTo')}
          </Label>
          <Input
            id={`${ids}-durto`}
            inputMode="numeric"
            placeholder={t('catalog.search.filters.durationPlaceholder')}
            value={durationTo}
            onChange={(e) => {
              setDurationTo(e.target.value);
              set({ durationToSec: parseMmSs(e.target.value) });
            }}
            className="h-9"
          />
        </div>
      </div>

      {active && (
        <div className="flex items-center justify-between">
          <span role="status" className="text-muted-foreground text-xs">
            {t('catalog.search.filters.active')}
          </span>
          <button
            type="button"
            onClick={clearAll}
            className="text-muted-foreground hover:text-foreground text-xs underline"
          >
            {t('catalog.search.filters.clearAll')}
          </button>
        </div>
      )}
    </section>
  );
}
