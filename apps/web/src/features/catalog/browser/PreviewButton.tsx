import { useTranslation } from 'react-i18next';
import { Play, Square } from 'lucide-react';
import type { FileEntry } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { usePreviewStore } from './previewStore';

/**
 * Per-entry preview affordance (Sprint 9 US3): starts playback for media-bearing entries; for
 * empty entries it is disabled with an accessible "no audio" label (clearly unavailable rather
 * than failing obscurely, FR-016). Rendered by every display mode.
 */
export function PreviewButton({ file }: { file: FileEntry }) {
  const { t } = useTranslation();
  const isCurrent = usePreviewStore((state) => state.current?.file.id === file.id);
  const play = usePreviewStore((state) => state.play);
  const stop = usePreviewStore((state) => state.stop);

  if (!file.media) {
    return (
      <button
        type="button"
        disabled
        aria-label={t('catalog.browser.preview.noAudio')}
        title={t('catalog.browser.preview.noAudio')}
        className="text-muted-foreground/40 inline-flex size-6 items-center justify-center"
      >
        <Play aria-hidden className="size-3.5" />
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={
        isCurrent
          ? t('catalog.browser.preview.stopFile', { name: file.name })
          : t('catalog.browser.preview.playFile', { name: file.name })
      }
      onClick={() => (isCurrent ? stop() : play(file))}
      className={cn(
        'hover:text-foreground inline-flex size-6 items-center justify-center rounded transition-colors',
        'focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
        isCurrent ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      {isCurrent ? <Square aria-hidden className="size-3.5" /> : <Play aria-hidden className="size-3.5" />}
    </button>
  );
}
