import { useTranslation } from 'react-i18next';
import { STATUS_BAR_SLOTS } from './panelRegistry';

/**
 * The footer status bar (FR-006): labeled, **static** slots mirroring the mockup (save state,
 * selection, layout, format). It reserves the place for live status in later sprints and restyles
 * with the theme via semantic tokens (US4).
 */
export function StatusBar() {
  const { t } = useTranslation();

  return (
    <footer
      aria-label={t('shell.status.label')}
      data-slot="status-bar"
      className="border-border bg-muted text-muted-foreground flex h-7 shrink-0 items-center gap-4 border-t px-3 text-xs"
    >
      {STATUS_BAR_SLOTS.map((slot) => (
        <span key={slot.id} data-slot="status-slot" className="flex items-center gap-1">
          <span className="font-medium">{t(slot.labelKey)}:</span>
          <span>{t(slot.valueKey)}</span>
        </span>
      ))}
    </footer>
  );
}
