import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Undo2 } from 'lucide-react';
import { ApiError } from '@lib/apiClient';
import type { TrashEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import { useRestoreFile, useTrash } from '../api';
import { EmptyFileBadge } from './modes/shared';

/**
 * The trash view (Sprint 10 US3, feature 017 FR-011): the File browser panel renders this when the
 * Trash node is selected in the folder tree. Lists the trashed files the user may see with their
 * origin and deletion time; restore returns a file to its original folder, and a refusal (folder
 * deleted, name taken) shows its reason inline.
 */
export function TrashView() {
  const { t } = useTranslation();
  const { data, isPending, isError, error } = useTrash({ enabled: true });
  const restore = useRestoreFile();
  const [failure, setFailure] = useState<{ fileId: string; message: string } | null>(null);

  if (isPending) {
    return (
      <p role="status" className="text-muted-foreground p-3 text-sm">
        {t('catalog.loading')}
      </p>
    );
  }

  if (isError) {
    const code = error instanceof ApiError ? error.problem.code : undefined;
    return (
      <p role="alert" className="text-destructive p-3 text-sm">
        {t(errorCodeToI18nKey(code))}
      </p>
    );
  }

  if (data.length === 0) {
    return <p className="text-muted-foreground p-3 text-sm">{t('catalog.browser.trash.empty')}</p>;
  }

  const onRestore = (entry: TrashEntry) => {
    setFailure(null);
    restore.mutate(entry.fileId, {
      onError: (mutationError) => {
        const code = mutationError instanceof ApiError ? mutationError.problem.code : undefined;
        setFailure({ fileId: entry.fileId, message: t(errorCodeToI18nKey(code)) });
      },
    });
  };

  return (
    <ul aria-label={t('catalog.browser.trash.label')} className="flex list-none flex-col">
      {data.map((entry) => (
        <li key={entry.fileId} className="border-border flex flex-col gap-0.5 border-b px-2 py-1.5 text-sm">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate" title={entry.name}>
              {entry.name}
            </span>
            {!entry.hasMedia && <EmptyFileBadge />}
            <Button
              size="sm"
              variant="ghost"
              disabled={restore.isPending}
              onClick={() => onRestore(entry)}
              aria-label={t('catalog.browser.trash.restoreOf', { name: entry.name })}
            >
              <Undo2 aria-hidden /> {t('catalog.browser.trash.restore')}
            </Button>
          </div>
          <span className="text-muted-foreground text-xs">
            {t('catalog.browser.trash.origin', { folder: entry.originalFolderName })}
          </span>
          {failure?.fileId === entry.fileId && (
            <span role="alert" className="text-destructive text-xs">
              {failure.message}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
