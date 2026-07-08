import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError } from '@lib/apiClient';
import type { FileEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import { Label } from '@components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useChangeFileStatus, useStatuses } from '../api';

const selectClass =
  'border-input bg-transparent h-8 w-full rounded-md border px-2 text-sm shadow-xs outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50';

/**
 * Manual status change from the file actions (feature 018 US2): free-form over the fixed seeded
 * set. Applying the current status is a silent no-op — nothing is sent and nothing is recorded
 * (FR-007).
 */
export function ChangeStatusDialog({
  file,
  open,
  onOpenChange,
}: {
  file: FileEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const statuses = useStatuses();
  const change = useChangeFileStatus();
  const [statusId, setStatusId] = useState(file.statusId);

  const apply = async () => {
    onOpenChange(false);
    if (statusId === file.statusId) return;
    try {
      await change.mutateAsync({ id: file.id, statusId });
      toast.success(t('catalog.browser.statusChange.changed'));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('catalog.browser.statusChange.title')}</DialogTitle>
          <DialogDescription>
            {t('catalog.browser.statusChange.description', { name: file.name })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <Label htmlFor="status-select">{t('catalog.info.fields.status')}</Label>
          <select
            id="status-select"
            className={selectClass}
            value={statusId}
            onChange={(event) => setStatusId(event.target.value)}
          >
            {(statuses.data ?? []).map((status) => (
              <option key={status.id} value={status.id}>
                {t(`catalog.status.${status.code}`, { defaultValue: status.code })}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t('catalog.browser.statusChange.cancel')}
          </Button>
          <Button size="sm" disabled={change.isPending} onClick={() => void apply()}>
            {t('catalog.browser.statusChange.apply')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
