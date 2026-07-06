import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';

interface PanelPlaceholderProps {
  /** i18n key for the panel title (`shell.panel.*`). */
  titleKey: string;
  className?: string;
}

/**
 * The shared empty-panel body shown for every registered panel this sprint (FR-005): a recognizable
 * title and a neutral "not yet available" state, with no working data or controls. Built from
 * semantic tokens only (FR-007/§VIII). Later sprints replace the placeholder body in place.
 */
export function PanelPlaceholder({ titleKey, className }: PanelPlaceholderProps) {
  const { t } = useTranslation();
  const title = t(titleKey);

  return (
    <section
      aria-label={title}
      className={cn('flex h-full min-h-0 flex-col bg-card text-card-foreground', className)}
    >
      <div className="text-muted-foreground border-border border-b px-3 py-2 text-xs font-medium tracking-wide uppercase">
        {title}
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-4 text-center">
        <p className="text-muted-foreground text-sm font-medium">
          {t('shell.placeholder.notAvailable')}
        </p>
        <p className="text-muted-foreground/70 text-xs">{t('shell.placeholder.hint')}</p>
      </div>
    </section>
  );
}
