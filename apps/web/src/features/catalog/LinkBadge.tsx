import { useTranslation } from 'react-i18next';
import { Link2 } from 'lucide-react';

/**
 * Marks a file row as a link appearance (Sprint 10 US5, feature 017 FR-007) — shown wherever a
 * linked file is listed (browser modes and the folder tree leaves) so a link is visually distinct
 * from an ordinary file. The row's data is the root file's; this badge is the only difference.
 */
export function LinkBadge() {
  const { t } = useTranslation();
  return (
    <span
      className="text-muted-foreground inline-flex items-center gap-0.5 text-xs"
      title={t('catalog.browser.link.badge')}
    >
      <Link2 aria-hidden className="size-3" />
      <span className="sr-only">{t('catalog.browser.link.badge')}</span>
    </span>
  );
}
