import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';

/**
 * The app-bar session/document title. In Sprint 2 this is a **static sample title** (FR-016) — it
 * mirrors the mockup so the header looks final, but reflects no real open document.
 */
export function DocumentTitle({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <div
      data-slot="document-title"
      className={cn('flex min-w-0 flex-col items-center leading-tight', className)}
    >
      <span className="truncate text-sm font-medium">{t('shell.documentTitle.sample')}</span>
      <span className="text-muted-foreground truncate text-xs">
        {t('shell.documentTitle.sampleMeta')}
      </span>
    </div>
  );
}
