import { useTranslation } from 'react-i18next';
import { File as FileIcon, Folder as FolderIcon } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { List, ListEmpty, ListItem } from '@components/ui/list';
import { useFolderContents } from './api';

/** The opened folder's direct contents: subfolders + a by-name file list (FR-002). Files are shown
 *  by name only this sprint (media/import is Sprint 4; rich display modes are Sprint 12). */
export function FolderContents({ folder }: { folder: Folder }) {
  const { t } = useTranslation();
  const { data, isPending, isError, error } = useFolderContents(folder.id, { enabled: true });

  if (isPending) {
    return (
      <p role="status" className="text-muted-foreground p-2 text-sm">
        {t('catalog.loading')}
      </p>
    );
  }

  if (isError) {
    const code = error instanceof ApiError ? error.problem.code : undefined;
    return (
      <p role="alert" className="text-destructive p-2 text-sm">
        {t(errorCodeToI18nKey(code))}
      </p>
    );
  }

  const { folders, files } = data;
  if (folders.length === 0 && files.length === 0) {
    return <List>{<ListEmpty>{t('catalog.emptyFolder')}</ListEmpty>}</List>;
  }

  return (
    <section aria-label={folder.name} className="flex flex-col gap-4">
      <h2 className="text-lg font-medium">{folder.name}</h2>
      <List>
        {folders.map((child) => (
          <ListItem key={child.id}>
            <FolderIcon className="text-muted-foreground size-4 shrink-0" />
            <span className="truncate" title={child.name}>
              {child.name}
            </span>
          </ListItem>
        ))}
        {files.map((file) => (
          <ListItem key={file.id}>
            <FileIcon className="text-muted-foreground size-4 shrink-0" />
            <span className="truncate" title={file.name}>
              {file.name}
            </span>
          </ListItem>
        ))}
      </List>
    </section>
  );
}
