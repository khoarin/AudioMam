import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';

/** Horizontal time ruler (static). Labelled as a single image so assistive tech announces the region
 *  rather than every tick; a later sprint replaces it with a zoom/scroll-synced ruler (FR-012). */
export function TimelineRuler({ className }: { className?: string }) {
  const { t } = useTranslation();
  const ticks = Array.from({ length: 16 }, (_, index) => index * 5);

  return (
    <div
      role="img"
      aria-label={t('editor.timeline.ruler')}
      data-slot="timeline-ruler"
      className={cn(
        'flex h-6 min-w-[48rem] items-end border-b border-border bg-editor-surface-2 text-[0.625rem] text-muted-foreground',
        className,
      )}
    >
      {ticks.map((seconds) => (
        <div key={seconds} className="w-[7.5rem] shrink-0 border-l border-border pb-0.5 pl-1">
          {`0:${seconds.toString().padStart(2, '0')}`}
        </div>
      ))}
    </div>
  );
}
