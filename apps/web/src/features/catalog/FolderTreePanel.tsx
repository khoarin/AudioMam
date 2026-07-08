import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderPlus } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { useFolderRoots } from './api';
import { useSelectedFolderStore } from './browser/selectedFolderStore';
import { SearchBoxTrigger } from './search/SearchBoxTrigger';
import { FolderTree } from './FolderTree';
import { FolderContents } from './FolderContents';
import { CreateFolderDialog } from './CreateFolderDialog';
import { RenameFolderDialog } from './RenameFolderDialog';
import { DeleteFolderConfirm } from './DeleteFolderConfirm';

type DialogState =
  | { type: 'none' }
  | { type: 'create'; parent: Folder | null }
  | { type: 'rename'; folder: Folder }
  | { type: 'delete'; folder: Folder };

/** The folder-management screen: a navigable tree on the left, the opened folder's contents on the
 *  right, plus create/rename/delete dialogs. Composed only from shared components and the tree (§I). */
export function FolderTreePanel() {
  const { t } = useTranslation();
  const roots = useFolderRoots();
  const searchEnabled = useFeatureFlag('Search').enabled;
  const [selected, setSelected] = useState<Folder | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ type: 'none' });
  const selectForBrowser = useSelectedFolderStore((state) => state.select);

  /** Select locally and publish to the shared store so the File browser panel follows (Sprint 9). */
  const selectFolder = (folder: Folder | null) => {
    setSelected(folder);
    selectForBrowser(folder);
  };

  const closeDialog = (open: boolean) => {
    if (!open) setDialog({ type: 'none' });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* A div, not <header>: mounted inside the dock this must not add a second banner landmark. */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('catalog.title')}</h1>
        <Button size="sm" onClick={() => setDialog({ type: 'create', parent: null })}>
          <FolderPlus /> {t('catalog.newRootFolder')}
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(12rem,18rem)_1fr]">
        <nav aria-label={t('catalog.title')} className="border-border min-h-40 rounded-lg border p-2">
          {searchEnabled && (
            <div className="mb-2">
              <SearchBoxTrigger />
            </div>
          )}
          {roots.isPending && (
            <p role="status" className="text-muted-foreground p-2 text-sm">
              {t('catalog.loading')}
            </p>
          )}
          {roots.isError && (
            <p role="alert" className="text-destructive p-2 text-sm">
              {t(errorCodeToI18nKey(roots.error instanceof ApiError ? roots.error.problem.code : undefined))}
            </p>
          )}
          {roots.isSuccess && roots.data.length === 0 && (
            <div className="text-muted-foreground flex flex-col items-start gap-2 p-2 text-sm">
              <p>{t('catalog.emptyTree')}</p>
              <Button size="sm" variant="outline" onClick={() => setDialog({ type: 'create', parent: null })}>
                {t('catalog.emptyTreeAction')}
              </Button>
            </div>
          )}
          {roots.isSuccess && roots.data.length > 0 && (
            <FolderTree
              roots={roots.data}
              selectedId={selected?.id ?? null}
              onSelect={selectFolder}
              onCreateChild={(parent) => setDialog({ type: 'create', parent })}
              onRename={(folder) => setDialog({ type: 'rename', folder })}
              onDelete={(folder) => setDialog({ type: 'delete', folder })}
            />
          )}
        </nav>

        <div>
          {selected ? (
            <FolderContents folder={selected} />
          ) : (
            <p className="text-muted-foreground p-2 text-sm">{t('catalog.emptyFolder')}</p>
          )}
        </div>
      </div>

      <CreateFolderDialog
        open={dialog.type === 'create'}
        onOpenChange={closeDialog}
        parent={dialog.type === 'create' ? dialog.parent : null}
      />
      <RenameFolderDialog
        open={dialog.type === 'rename'}
        onOpenChange={closeDialog}
        folder={dialog.type === 'rename' ? dialog.folder : null}
      />
      <DeleteFolderConfirm
        open={dialog.type === 'delete'}
        onOpenChange={closeDialog}
        folder={dialog.type === 'delete' ? dialog.folder : null}
      />
    </div>
  );
}
