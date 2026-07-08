import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError } from '@lib/apiClient';
import type { FileEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Label } from '@components/ui/label';
import { useChangeFileStatus, useStatuses } from '../api';

const selectClass =
  'border-input bg-transparent h-8 w-full rounded-md border px-2 text-sm shadow-xs outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50';

/**
 * The AM form's status control (feature 018 US2): status is workflow, not description — a change
 * posts immediately (its own use case + history entry) instead of riding the form save. Free-form
 * over the fixed seeded set; picking the current status is a silent no-op (FR-007).
 */
export function StatusSelect({ file }: { file: FileEntry }) {
  const { t } = useTranslation();
  const statuses = useStatuses();
  const change = useChangeFileStatus();

  const onChange = async (statusId: string) => {
    if (statusId === file.statusId) return;
    try {
      await change.mutateAsync({ id: file.id, statusId });
      toast.success(t('catalog.info.statusChanged'));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="am-status">{t('catalog.info.fields.status')}</Label>
      <select
        id="am-status"
        className={selectClass}
        value={file.statusId}
        disabled={change.isPending}
        onChange={(event) => void onChange(event.target.value)}
      >
        {(statuses.data ?? []).map((status) => (
          <option key={status.id} value={status.id}>
            {t(`catalog.status.${status.code}`, { defaultValue: status.code })}
          </option>
        ))}
        {/* Keep the current value renderable even before the list loads. */}
        {!statuses.data?.some((status) => status.id === file.statusId) && (
          <option value={file.statusId}>…</option>
        )}
      </select>
    </div>
  );
}
