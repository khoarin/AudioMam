import { useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { Input } from '@components/ui/input';

/**
 * The search popup's text field (Sprint 13, feature 021). Presentational and controlled: it owns no
 * query state — the {@link SearchDialog} debounces its value and issues the query. Autofocuses on
 * mount so the popup is type-ready, and offers a clear affordance.
 */
export function SearchInput({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Called when the user commits the search (Enter) — used to record history (Sprint 14, FR-017). */
  onSubmit?: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Search aria-hidden className="text-muted-foreground size-5 shrink-0" />
        <Input
          ref={ref}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmit?.();
          }}
          placeholder={t('catalog.search.placeholder')}
          aria-label={t('catalog.search.inputLabel')}
          aria-describedby="search-operator-hint"
          className="h-9 border-0 px-0 text-base! shadow-none focus-visible:ring-0"
        />
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('catalog.search.clear')}
            className="text-muted-foreground hover:text-foreground shrink-0 rounded-full p-0.5"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {/* Sprint 14 (feature 022): boolean operator hint — the operators are literal-text otherwise. */}
      <p id="search-operator-hint" className="text-muted-foreground pl-7.5 text-xs">
        {t('catalog.search.operatorHint')}
      </p>
    </div>
  );
}
