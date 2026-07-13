import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { AudioWaveform, CircleDot, Copy, Download, FolderInput, History, Link2, Link2Off, MoreVertical, PencilLine, Share2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, copyFile, createFileLink, downloadFileUrl, moveFile, removeFileLink, trashFile } from '@lib/apiClient';
import type { CopyMode, FileEntry, Folder } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@components/ui/alert-dialog';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { bringInFile, UnsupportedSourceError } from '@features/editor/bringIn';
import { catalogKeys } from '../api';
import { useExportFile } from '../api';
import { ChangeStatusDialog } from './ChangeStatusDialog';
import { FileHistoryDialog } from './FileHistoryDialog';
import { OpenModeMenu } from './OpenModeMenu';
import { ProductionPlaceholder } from './ProductionPlaceholder';
import { OnAirPlaceholder } from './OnAirPlaceholder';
import { DestinationPickerDialog } from './DestinationPickerDialog';
import { OutcomeReportDialog } from './OutcomeReportDialog';
import type { OperationOutcome } from './OutcomeReportDialog';
import { RenameFileDialog } from './RenameFileDialog';
import { useSelectedFolderStore } from './selectedFolderStore';
import { useFileSelectionStore } from './selectionStore';

/**
 * Per-row file operations menu (Sprint 10, feature 017) — self-contained: gates itself behind the
 * FileOps flag, owns its dialogs, and grows an item per story (US1 rename, US2 move; copy/link/
 * delete follow). Multi-file operations act on the current selection when the row belongs to it,
 * else on this row alone; `siblings` supplies the entries an outcome report needs to name. Under
 * the current single-account auth the actor owns everything (owner bypass), so no rights-based
 * item filtering is needed yet — the server remains the enforcement (plan note).
 *
 * Feature 020 makes the menu surface-agnostic so the Folder tree leaf can host it too:
 * - `singleFileOnly` makes every action target exactly this file, ignoring the File browser's
 *   multi-select store (the tree is single-focus).
 * - `containerFolderId` is the folder whose listing shows this row; used for remove-link / refresh
 *   invalidation. Omitted → falls back to the browser's viewing folder (browser call sites unchanged).
 */
export function FileActionsMenu({
  file,
  siblings,
  singleFileOnly = false,
  containerFolderId,
  triggerTabIndex,
}: {
  file: FileEntry;
  siblings?: FileEntry[];
  singleFileOnly?: boolean;
  containerFolderId?: string;
  /** Overrides the ⋯ trigger's tab-order position. The Folder tree (feature 020) sets it to
   *  mirror the leaf's roving-tabindex (0 on the focused row, -1 otherwise). Omitted → default. */
  triggerTabIndex?: number;
}) {
  const { t } = useTranslation();
  const fileOps = useFeatureFlag('FileOps');
  const metadata = useFeatureFlag('Metadata');
  const delivery = useFeatureFlag('Delivery');
  const editor = useFeatureFlag('Editor');
  const exportFileMutation = useExportFile();
  const queryClient = useQueryClient();
  const [statusOpen, setStatusOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [productionOpen, setProductionOpen] = useState(false);
  const [onAirOpen, setOnAirOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyMode, setCopyMode] = useState<CopyMode>('full');
  const [linkOpen, setLinkOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [outcomes, setOutcomes] = useState<OperationOutcome[] | null>(null);
  const [outcomeTitle, setOutcomeTitle] = useState('');

  if (!fileOps.enabled) return null;

  // A link row (linkId set) offers only Remove link (clarified minimal link-row actions); its
  // preview lives on the row's own preview button. Rename/move/copy/delete happen on the root's row.
  const isLink = Boolean(file.linkId);

  const runRemoveLink = async () => {
    if (!file.linkId) return;
    const viewingFolderId = containerFolderId ?? useSelectedFolderStore.getState().selectedFolder?.id;
    try {
      await removeFileLink(file.linkId);
      if (viewingFolderId)
        void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(viewingFolderId) });
      toast.success(t('catalog.browser.link.removed'));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  const runLink = async (destination: Folder) => {
    setLinkOpen(false);
    try {
      await createFileLink(file.id, destination.id);
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(destination.id) });
      toast.success(t('catalog.browser.linkFile.linked'));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  if (isLink) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="size-6 shrink-0"
            tabIndex={triggerTabIndex}
            aria-label={t('catalog.browser.actions.menuFor', { name: file.name })}
          >
            <MoreVertical aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onSelect={() => void runRemoveLink()}>
            <Link2Off aria-hidden /> {t('catalog.browser.actions.removeLink')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  /** The entries a multi-file action targets: the selection when this row is part of it.
   * In single-file mode (e.g. the Folder tree, feature 020) it is always just this file. */
  const targets = (): FileEntry[] => {
    if (singleFileOnly) return [file];
    const selected = useFileSelectionStore.getState().selectedIds;
    const pool = siblings ?? [file];
    if (selected.includes(file.id) && selected.length > 1) {
      return selected
        .map((id) => pool.find((candidate) => candidate.id === id))
        .filter((candidate): candidate is FileEntry => candidate !== undefined);
    }
    return [file];
  };

  const runMove = async (destination: Folder) => {
    setMoveOpen(false);
    const moving = targets();
    const results: OperationOutcome[] = [];
    const affectedFolders = new Set<string>([destination.id]);
    for (const target of moving) {
      try {
        await moveFile({ id: target.id, targetFolderId: destination.id });
        affectedFolders.add(target.folderId);
        results.push({ name: target.name, ok: true, message: t('catalog.browser.outcome.done') });
      } catch (error) {
        const code = error instanceof ApiError ? error.problem.code : undefined;
        results.push({ name: target.name, ok: false, message: t(errorCodeToI18nKey(code)) });
      }
    }
    affectedFolders.forEach(
      (folderId) => void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) }),
    );
    useFileSelectionStore.getState().clear();
    if (results.length === 1 && results[0].ok) {
      toast.success(t('catalog.browser.moveFile.moved'));
    } else {
      setOutcomeTitle(t('catalog.browser.moveFile.outcomeTitle'));
      setOutcomes(results);
    }
  };

  const runCopy = async (destination: Folder) => {
    setCopyOpen(false);
    try {
      const created = await copyFile({ id: file.id, targetFolderId: destination.id, mode: copyMode });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(destination.id) });
      toast.success(t('catalog.browser.copyFile.copied', { name: created.name }));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  const runDelete = async () => {
    setDeleteOpen(false);
    const deleting = targets();
    const results: OperationOutcome[] = [];
    const affectedFolders = new Set<string>();
    for (const target of deleting) {
      try {
        await trashFile(target.id);
        affectedFolders.add(target.folderId);
        results.push({ name: target.name, ok: true, message: t('catalog.browser.outcome.done') });
      } catch (error) {
        const code = error instanceof ApiError ? error.problem.code : undefined;
        results.push({ name: target.name, ok: false, message: t(errorCodeToI18nKey(code)) });
      }
    }
    affectedFolders.forEach((folderId) =>
      queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) }),
    );
    queryClient.invalidateQueries({ queryKey: catalogKeys.trash() });
    useFileSelectionStore.getState().clear();
    if (results.length === 1 && results[0].ok) {
      toast.success(t('catalog.browser.deleteFile.deleted'));
    } else {
      setOutcomeTitle(t('catalog.browser.deleteFile.outcomeTitle'));
      setOutcomes(results);
    }
  };

  // Sprint 15 (feature 023) — bring this file into the editor as a segment and load its waveform.
  const runOpenInEditor = async () => {
    try {
      await bringInFile(file);
      toast.success(t('catalog.browser.actions.openedInEditor', { name: file.name }));
    } catch (error) {
      toast.error(
        t(error instanceof UnsupportedSourceError ? 'editor.edl.unsupported' : 'editor.edl.decodeFailed'),
      );
    }
  };

  // Sprint 12 (feature 019) — get files out. Single-file only (no batch this sprint).
  const runDownload = () => {
    const anchor = document.createElement('a');
    anchor.href = downloadFileUrl(file.id);
    anchor.rel = 'noopener';
    anchor.click();
  };

  const runExport = async () => {
    try {
      const result = await exportFileMutation.mutateAsync(file.id);
      toast.success(t('catalog.browser.export.done', { name: result.exportedAs }));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  const selectionCount = (() => {
    if (singleFileOnly) return 1;
    const selected = useFileSelectionStore.getState().selectedIds;
    return selected.includes(file.id) && selected.length > 1 ? selected.length : 1;
  })();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="size-6 shrink-0"
            tabIndex={triggerTabIndex}
            aria-label={t('catalog.browser.actions.menuFor', { name: file.name })}
          >
            <MoreVertical aria-hidden className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {editor.enabled && file.media && (
            <>
              <DropdownMenuItem onSelect={() => void runOpenInEditor()}>
                <AudioWaveform aria-hidden /> {t('catalog.browser.actions.openInEditor')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
            <PencilLine aria-hidden /> {t('catalog.browser.actions.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setMoveOpen(true)}>
            <FolderInput aria-hidden /> {t('catalog.browser.actions.move')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { setCopyMode('full'); setCopyOpen(true); }}>
            <Copy aria-hidden /> {t('catalog.browser.actions.copy')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setLinkOpen(true)}>
            <Link2 aria-hidden /> {t('catalog.browser.actions.link')}
          </DropdownMenuItem>
          {metadata.enabled && (
            <DropdownMenuItem onSelect={() => setStatusOpen(true)}>
              <CircleDot aria-hidden /> {t('catalog.browser.actions.changeStatus')}
            </DropdownMenuItem>
          )}
          {metadata.enabled && (
            <DropdownMenuItem onSelect={() => setHistoryOpen(true)}>
              <History aria-hidden /> {t('catalog.browser.actions.history')}
            </DropdownMenuItem>
          )}
          {delivery.enabled && (
            <>
              <DropdownMenuSeparator />
              <OpenModeMenu
                file={file}
                onProduction={() => setProductionOpen(true)}
                onOnAir={() => setOnAirOpen(true)}
              />
              <DropdownMenuItem disabled={!file.media} onSelect={() => file.media && runDownload()}>
                <Download aria-hidden /> {t('catalog.browser.actions.download')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!file.media} onSelect={() => file.media && void runExport()}>
                <Share2 aria-hidden /> {t('catalog.browser.actions.export')}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden /> {t('catalog.browser.actions.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameFileDialog file={file} open={renameOpen} onOpenChange={setRenameOpen} />
      {statusOpen && <ChangeStatusDialog file={file} open={statusOpen} onOpenChange={setStatusOpen} />}
      {historyOpen && <FileHistoryDialog file={file} open={historyOpen} onOpenChange={setHistoryOpen} />}
      {productionOpen && <ProductionPlaceholder file={file} open={productionOpen} onOpenChange={setProductionOpen} />}
      {onAirOpen && <OnAirPlaceholder file={file} open={onAirOpen} onOpenChange={setOnAirOpen} />}
      <DestinationPickerDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        title={t('catalog.browser.moveFile.title')}
        description={t('catalog.browser.moveFile.description')}
        confirmLabel={t('catalog.browser.moveFile.confirm')}
        onConfirm={(destination) => void runMove(destination)}
      />
      <DestinationPickerDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        title={t('catalog.browser.copyFile.title')}
        description={t('catalog.browser.copyFile.description')}
        confirmLabel={t('catalog.browser.copyFile.confirm')}
        onConfirm={(destination) => void runCopy(destination)}
      >
        <fieldset className="flex flex-col gap-1 px-1 pt-1">
          <legend className="text-muted-foreground text-xs">{t('catalog.browser.copyFile.modeLabel')}</legend>
          <div role="radiogroup" aria-label={t('catalog.browser.copyFile.modeLabel')} className="flex flex-col gap-1">
            {(['full', 'metadataOnly'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={copyMode === value}
                onClick={() => setCopyMode(value)}
                className={cn(
                  'rounded px-1.5 py-1 text-left text-sm',
                  copyMode === value ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
                )}
              >
                {t(`catalog.browser.copyFile.mode.${value}`)}
              </button>
            ))}
          </div>
        </fieldset>
      </DestinationPickerDialog>
      <OutcomeReportDialog
        open={outcomes !== null}
        onOpenChange={(next) => !next && setOutcomes(null)}
        title={outcomeTitle}
        outcomes={outcomes ?? []}
      />
      <DestinationPickerDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        title={t('catalog.browser.linkFile.title')}
        description={t('catalog.browser.linkFile.description')}
        confirmLabel={t('catalog.browser.linkFile.confirm')}
        disabledIds={[file.folderId]}
        onConfirm={(destination) => void runLink(destination)}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('catalog.browser.deleteFile.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('catalog.browser.deleteFile.description', { count: selectionCount })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('catalog.browser.deleteFile.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void runDelete()}>
              {t('catalog.browser.deleteFile.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
