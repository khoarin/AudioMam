import { useTranslation } from 'react-i18next';
import { Pause, Play, Square } from 'lucide-react';
import { Button } from '@components/ui/button';
import { formatDurationMs } from './format';
import { usePreviewStore } from './previewStore';

/**
 * The preview transport (Sprint 9 US3): shows the playing entry, a position readout, and
 * pause/resume/stop. Linear only — no seeking this sprint (clarification; Sprint 16 owns
 * transport). Hidden while nothing previews.
 */
export function PreviewBar() {
  const { t } = useTranslation();
  const current = usePreviewStore((state) => state.current);
  const pause = usePreviewStore((state) => state.pause);
  const resume = usePreviewStore((state) => state.resume);
  const stop = usePreviewStore((state) => state.stop);

  if (!current) return null;

  const duration = current.file.media?.durationMs ?? 0;

  return (
    <div
      role="region"
      aria-label={t('catalog.browser.preview.bar')}
      className="border-border bg-card flex shrink-0 items-center gap-3 border-t px-3 py-1.5 text-sm"
    >
      <span className="min-w-0 flex-1 truncate font-medium">{current.file.name}</span>
      <span className="text-muted-foreground tabular-nums">
        {formatDurationMs(current.positionMs)} / {formatDurationMs(duration)}
      </span>
      {current.status === 'playing' ? (
        <Button size="sm" variant="ghost" onClick={pause} aria-label={t('catalog.browser.preview.pause')}>
          <Pause aria-hidden /> {t('catalog.browser.preview.pause')}
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={resume} aria-label={t('catalog.browser.preview.resume')}>
          <Play aria-hidden /> {t('catalog.browser.preview.resume')}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={stop} aria-label={t('catalog.browser.preview.stop')}>
        <Square aria-hidden /> {t('catalog.browser.preview.stop')}
      </Button>
    </div>
  );
}
