import { useTranslation } from 'react-i18next';
import { RotateCcw, X } from 'lucide-react';
import { errorCodeToI18nKey } from '@lib/errors';
import { useUploadQueueStore } from './uploadQueueStore';

/**
 * Per-file upload progress/outcomes (Sprint 9 US2, FR-011/FR-014): each dropped file shows its
 * own progress and terminal result — including the applied name when the server uniquified a
 * collision — independent of its siblings. Outcomes stay visible across folder navigation.
 */
export function UploadList() {
  const { t } = useTranslation();
  const items = useUploadQueueStore((state) => state.items);
  const retry = useUploadQueueStore((state) => state.retry);
  const dismiss = useUploadQueueStore((state) => state.dismiss);

  if (items.length === 0) return null;

  return (
    <div
      role="region"
      aria-label={t('catalog.browser.import.uploads')}
      className="border-border max-h-40 shrink-0 overflow-auto border-t px-2 py-1 text-xs"
    >
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 py-0.5">
            <span className="min-w-0 flex-1 truncate">{item.fileName}</span>
            {item.status === 'uploading' && (
              <progress
                max={100}
                value={item.progress}
                aria-label={t('catalog.browser.import.progressOf', { name: item.fileName })}
                className="h-1.5 w-24"
              />
            )}
            {item.status === 'queued' && (
              <span className="text-muted-foreground">{t('catalog.browser.import.queued')}</span>
            )}
            {item.status === 'succeeded' && (
              <span className="text-muted-foreground">
                {item.appliedName && item.appliedName !== item.fileName
                  ? t('catalog.browser.import.importedAs', { name: item.appliedName })
                  : t('catalog.browser.import.imported')}
              </span>
            )}
            {item.status === 'failed' && (
              <>
                <span role="alert" className="text-destructive">
                  {t(errorCodeToI18nKey(item.errorCode))}
                </span>
                <button
                  type="button"
                  onClick={() => retry(item.id)}
                  aria-label={t('catalog.browser.import.retryOf', { name: item.fileName })}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw aria-hidden className="size-3.5" />
                </button>
              </>
            )}
            {(item.status === 'succeeded' || item.status === 'failed') && (
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={t('catalog.browser.import.dismissOf', { name: item.fileName })}
                className="text-muted-foreground hover:text-foreground"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
