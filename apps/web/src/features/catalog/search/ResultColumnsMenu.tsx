import { useTranslation } from 'react-i18next';
import { Columns3 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from '@components/ui/dropdown-menu';
import { RESULT_COLUMNS } from './resultColumns';

/**
 * Choose which result columns are shown (Sprint 14, feature 022 FR-010). Toggling persists the user's
 * standing preference via the {@link SearchDialog}. At least one column must stay visible (the server
 * rejects an empty selection), so the last remaining column cannot be unchecked. The canonical column
 * order is preserved regardless of toggle order.
 */
export function ResultColumnsMenu({
  columns,
  onChange,
}: {
  columns: readonly string[];
  onChange: (columns: string[]) => void;
}) {
  const { t } = useTranslation();

  const toggle = (key: string, checked: boolean) => {
    if (checked) {
      if (columns.includes(key)) return;
      onChange(RESULT_COLUMNS.map((c) => c.key).filter((k) => columns.includes(k) || k === key));
    } else {
      const next = columns.filter((c) => c !== key);
      if (next.length === 0) return; // keep at least one column
      onChange(next);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('catalog.search.columns.menu')}
        className="text-muted-foreground hover:bg-accent/60 hover:text-foreground flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium"
      >
        <Columns3 aria-hidden className="size-3.5" />
        {t('catalog.search.columns.menu')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('catalog.search.columns.menu')}</DropdownMenuLabel>
        {RESULT_COLUMNS.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.key}
            checked={columns.includes(column.key)}
            onCheckedChange={(checked) => toggle(column.key, Boolean(checked))}
            onSelect={(event) => event.preventDefault()}
          >
            {t(`catalog.search.columns.${column.key}`)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
