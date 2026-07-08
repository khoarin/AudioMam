import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderPlus, Trash2 } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { useFolderRoots } from './api';
import { SearchBoxTrigger } from './search/SearchBoxTrigger';
import { FolderTree } from './FolderTree';
import { CreateFolderDialog } from './CreateFolderDialog';
import { RenameFolderDialog } from './RenameFolderDialog';
import { DeleteFolderConfirm } from './DeleteFolderConfirm';
import { useSelectedFolderStore } from './browser/selectedFolderStore';

type DialogState =
  | { type: 'none' }
  | { type: 'create'; parent: Folder | null }
  | { type: 'rename'; folder: Folder }
  | { type: 'delete'; folder: Folder };

/**
 * The dockable Folder panel (feature 016 US1): the tree and ONLY the tree — no contents pane
 * (the File browser panel owns content viewing since Sprint 9). Selection is the shared
 * `selectedFolderStore` the browser panel consumes; create/rename/delete reuse the existing
 * dialogs. The standalone Folders page keeps the tree + contents `FolderTreePanel` (clarified
 * scope). With `showFiles`, expanded folders list their files inline as display-only leaves (US2).
 */
export function FolderTreeDockPanel() {
  const { t } = useTranslation();
  const roots = useFolderRoots();
  const fileOps = useFeatureFlag('FileOps');
  const searchEnabled = useFeatureFlag('Search').enabled;
  const selectedFolder = useSelectedFolderStore((state) => state.selectedFolder);
  const trashSelected = useSelectedFolderStore((state) => state.trashSelected);
  const select = useSelectedFolderStore((state) => state.select);
  const selectTrash = useSelectedFolderStore((state) => state.selectTrash);
  const [dialog, setDialog] = useState<DialogState>({ type: 'none' });

  const closeDialog = (open: boolean) => {
    if (!open) setDialog({ type: 'none' });
  };

  return (
    <section
      aria-label={t('catalog.title')}
      className="bg-card text-card-foreground flex h-full min-h-0 flex-col"
    >
      <div className="border-border flex shrink-0 items-center justify-between gap-2 border-b px-2 py-1.5">
        <span className="text-sm font-medium">{t('catalog.title')}</span>
        <Button size="sm" variant="ghost" onClick={() => setDialog({ type: 'create', parent: null })}>
          <FolderPlus aria-hidden /> {t('catalog.newRootFolder')}
        </Button>
      </div>

      {searchEnabled && (
        <div className="border-border shrink-0 border-b p-2">
          <SearchBoxTrigger />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-1">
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
            selectedId={selectedFolder?.id ?? null}
            showFiles
            onSelect={select}
            onCreateChild={(parent) => setDialog({ type: 'create', parent })}
            onRename={(folderToRename) => setDialog({ type: 'rename', folder: folderToRename })}
            onDelete={(folderToDelete) => setDialog({ type: 'delete', folder: folderToDelete })}
          />
        )}
      </div>

      {fileOps.enabled && (
        <div className="border-border shrink-0 border-t p-1">
          <button
            type="button"
            aria-pressed={trashSelected}
            onClick={() => selectTrash()}
            className={cn(
              'flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-sm',
              'focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
              trashSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
            )}
          >
            <Trash2 aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <span>{t('catalog.browser.trash.node')}</span>
          </button>
        </div>
      )}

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
    </section>
  );
}
