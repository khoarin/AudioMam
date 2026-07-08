import { useTranslation } from 'react-i18next';
import type { FieldChange, FileEntry, FileHistoryEntry } from '@lib/apiClient';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useFileHistory } from '../api';

/** One human line per entry, kind-specific (data-model §5 details → i18n templates). */
function EntryLine({ entry }: { entry: FileHistoryEntry }) {
  const { t } = useTranslation();
  const detail = entry.detail;

  switch (entry.kind) {
    case 'metadataEdited': {
      const changes = (detail.changes ?? []) as FieldChange[];
      return (
        <span>
          {t('catalog.browser.history.kind.metadataEdited')}
          <span className="text-muted-foreground">
            {' — '}
            {changes
              .map((change) =>
                t('catalog.browser.history.fieldChange', {
                  field: t(`catalog.info.fields.${change.field}`, { defaultValue: change.field }),
                  previous: formatValue(change.previous, t('catalog.browser.history.emptyValue')),
                  new: formatValue(change.new, t('catalog.browser.history.emptyValue')),
                }),
              )
              .join('; ')}
          </span>
        </span>
      );
    }
    case 'statusChanged':
      return <span>{t('catalog.browser.history.kind.statusChanged')}</span>;
    case 'renamed':
      return (
        <span>
          {t('catalog.browser.history.kind.renamed', {
            previous: String(detail.previous ?? ''),
            new: String(detail.new ?? ''),
          })}
        </span>
      );
    case 'moved':
      return (
        <span>
          {t('catalog.browser.history.kind.moved', {
            from: String(detail.fromFolderName ?? detail.fromFolderId ?? ''),
            to: String(detail.toFolderName ?? detail.toFolderId ?? ''),
          })}
        </span>
      );
    case 'trashed':
      return <span>{t('catalog.browser.history.kind.trashed')}</span>;
    case 'restored':
      return <span>{t('catalog.browser.history.kind.restored')}</span>;
    default:
      return (
        <span>
          {detail.copiedFromFileId
            ? t('catalog.browser.history.kind.copied')
            : t('catalog.browser.history.kind.created')}
        </span>
      );
  }
}

function formatValue(value: string | string[] | null, empty: string): string {
  if (value === null || value === undefined) return empty;
  return Array.isArray(value) ? value.join(', ') : value;
}

/**
 * The file's history in a dialog opened from the file actions (feature 018 US3, clarified
 * surface — not part of the Info panel): every change newest first with the acting user and the
 * local-time stamp. Entries are read-only by construction.
 */
export function FileHistoryDialog({
  file,
  open,
  onOpenChange,
}: {
  file: FileEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const history = useFileHistory(file.id, { enabled: open });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('catalog.browser.history.title')}</DialogTitle>
          <DialogDescription>
            {t('catalog.browser.history.description', { name: file.name })}
          </DialogDescription>
        </DialogHeader>
        {history.isPending && (
          <p className="text-muted-foreground text-sm">{t('catalog.loading')}</p>
        )}
        {history.data?.length === 0 && (
          <p className="text-muted-foreground text-sm">{t('catalog.browser.history.empty')}</p>
        )}
        {history.data && history.data.length > 0 && (
          <ol className="flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
            {history.data.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-0.5">
                <EntryLine entry={entry} />
                <span className="text-muted-foreground text-xs">
                  {entry.actorName}
                  {' · '}
                  {new Date(entry.occurredAt).toLocaleString(i18n.language)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
