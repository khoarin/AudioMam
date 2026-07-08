import { useTranslation } from 'react-i18next';
import type { FileEntry } from '@lib/apiClient';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';

/**
 * Sprint 12 US3 — "Open On-air" surface. Playout arrives in a later sprint, so this is a
 * clearly-labelled placeholder naming the file (FR-008). Opening is status-neutral and takes no
 * lock (FR-009).
 */
export function OnAirPlaceholder({
  file,
  open,
  onOpenChange,
}: {
  file: FileEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('catalog.browser.openMode.onair.title', { name: file.title ?? file.name })}</DialogTitle>
          <DialogDescription>{t('catalog.browser.openMode.onair.body')}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}
