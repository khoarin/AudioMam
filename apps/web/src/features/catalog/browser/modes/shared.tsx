import { useTranslation } from 'react-i18next';

/**
 * Visible, i18n'd marker for a file entry with no imported audio (`media: null`) — rendered where a
 * duration/summary would otherwise appear, so empty entries are visually distinct in every mode.
 */
export function EmptyFileBadge() {
  const { t } = useTranslation();
  return (
    <span className="text-muted-foreground text-xs italic">{t('catalog.browser.emptyFile')}</span>
  );
}

/** Friendly empty state shared by the three display modes when the folder has no files. */
export function EmptyFolderMessage() {
  const { t } = useTranslation();
  return (
    <p className="text-muted-foreground p-3 text-sm">{t('catalog.browser.emptyFolder')}</p>
  );
}
