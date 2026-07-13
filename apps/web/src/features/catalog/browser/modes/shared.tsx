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

/**
 * Visible, i18n'd marker for a VIRTUAL EDL file (feature 032 US4): a catalog file whose content is
 * the edit decisions, not audio — rendered wherever the empty-file badge would appear, so virtual
 * files are visually distinct from both audio files and empty placeholders in every mode.
 */
export function VirtualEdlBadge() {
  const { t } = useTranslation();
  return (
    <span
      data-slot="virtual-edl-badge"
      className="border-border text-muted-foreground rounded-sm border px-1 text-[10px] font-medium tracking-wide uppercase"
      title={t('catalog.browser.virtualEdlTitle')}
    >
      {t('catalog.browser.virtualEdl')}
    </span>
  );
}

/** Friendly empty state shared by the three display modes when the folder has no files. */
export function EmptyFolderMessage() {
  const { t } = useTranslation();
  return (
    <p className="text-muted-foreground p-3 text-sm">{t('catalog.browser.emptyFolder')}</p>
  );
}
