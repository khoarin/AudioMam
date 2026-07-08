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
 * Sprint 12 US3 — "Open in Production" surface. The multitrack editor arrives in a later sprint
 * (S15), so this is a clearly-labelled placeholder that names the file and states the capability
 * is forthcoming — a real destination, never a dead end (FR-008).
 */
export function ProductionPlaceholder({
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
          <DialogTitle>{t('catalog.browser.openMode.production.title', { name: file.title ?? file.name })}</DialogTitle>
          <DialogDescription>{t('catalog.browser.openMode.production.body')}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}
