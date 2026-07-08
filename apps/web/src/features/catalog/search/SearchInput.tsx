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
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div className="flex items-center gap-2">
      <Search aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <Input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t('catalog.search.placeholder')}
        aria-label={t('catalog.search.inputLabel')}
        className="border-0 shadow-none focus-visible:ring-0"
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={t('catalog.search.clear')}
          className="text-muted-foreground hover:text-foreground shrink-0"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}
