import { useTranslation } from 'react-i18next';
import { AudioWaveform, CircleDot, Copy, Download, FolderInput, History, Link2, Link2Off, MoreVertical, PencilLine, Share2, Trash2 } from 'lucide-react';
import type { FileEntry } from '@lib/api';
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
import { ChangeStatusDialog } from './ChangeStatusDialog';
import { FileHistoryDialog } from './FileHistoryDialog';
import { OpenModeMenu } from './OpenModeMenu';
import { ProductionPlaceholder } from './ProductionPlaceholder';
import { OnAirPlaceholder } from './OnAirPlaceholder';
import { DestinationPickerDialog } from './DestinationPickerDialog';
import { OutcomeReportDialog } from './OutcomeReportDialog';
import { RenameFileDialog } from './RenameFileDialog';
import { useFileActions } from './useFileActions';

/**
 * Per-row file operations menu (Sprint 10, feature 017) — self-contained: gates itself behind the
 * FileOps flag, owns its dialogs, and grows an item per story (US1 rename, US2 move; copy/link/
 * delete follow). Multi-file operations act on the current selection when the row belongs to it,
 * else on this row alone; `siblings` supplies the entries an outcome report needs to name. Under
 * the current single-account auth the actor owns everything (owner bypass), so no rights-based
 * item filtering is needed yet — the server remains the enforcement (plan note). The stateful logic
 * lives in {@link useFileActions}; this component is the menu + dialog markup.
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
  const { flags, isLink, selectionCount, copyMode, setCopyMode, dialogs, handlers } = useFileActions({
    file,
    siblings,
    singleFileOnly,
    containerFolderId,
  });

  if (!flags.fileOps.enabled) return null;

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
          <DropdownMenuItem variant="destructive" onSelect={() => void handlers.runRemoveLink()}>
            <Link2Off aria-hidden /> {t('catalog.browser.actions.removeLink')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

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
          {flags.editor.enabled && file.media && (
            <>
              <DropdownMenuItem onSelect={() => void handlers.runOpenInEditor()}>
                <AudioWaveform aria-hidden /> {t('catalog.browser.actions.openInEditor')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {/* Feature 032 US4: a virtual EDL file reopens the exact edit (no media to preview/download). */}
          {flags.editor.enabled && file.kind === 'edl' && (
            <>
              <DropdownMenuItem onSelect={() => void handlers.runOpenVirtualEdl()}>
                <AudioWaveform aria-hidden /> {t('catalog.browser.actions.openInEditor')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => dialogs.setRenameOpen(true)}>
            <PencilLine aria-hidden /> {t('catalog.browser.actions.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => dialogs.setMoveOpen(true)}>
            <FolderInput aria-hidden /> {t('catalog.browser.actions.move')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { setCopyMode('full'); dialogs.setCopyOpen(true); }}>
            <Copy aria-hidden /> {t('catalog.browser.actions.copy')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => dialogs.setLinkOpen(true)}>
            <Link2 aria-hidden /> {t('catalog.browser.actions.link')}
          </DropdownMenuItem>
          {flags.metadata.enabled && (
            <DropdownMenuItem onSelect={() => dialogs.setStatusOpen(true)}>
              <CircleDot aria-hidden /> {t('catalog.browser.actions.changeStatus')}
            </DropdownMenuItem>
          )}
          {flags.metadata.enabled && (
            <DropdownMenuItem onSelect={() => dialogs.setHistoryOpen(true)}>
              <History aria-hidden /> {t('catalog.browser.actions.history')}
            </DropdownMenuItem>
          )}
          {flags.delivery.enabled && (
            <>
              <DropdownMenuSeparator />
              <OpenModeMenu
                file={file}
                onProduction={() => dialogs.setProductionOpen(true)}
                onOnAir={() => dialogs.setOnAirOpen(true)}
              />
              <DropdownMenuItem disabled={!file.media} onSelect={() => file.media && handlers.runDownload()}>
                <Download aria-hidden /> {t('catalog.browser.actions.download')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!file.media} onSelect={() => file.media && void handlers.runExport()}>
                <Share2 aria-hidden /> {t('catalog.browser.actions.export')}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => dialogs.setDeleteOpen(true)}>
            <Trash2 aria-hidden /> {t('catalog.browser.actions.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameFileDialog file={file} open={dialogs.renameOpen} onOpenChange={dialogs.setRenameOpen} />
      {dialogs.statusOpen && <ChangeStatusDialog file={file} open={dialogs.statusOpen} onOpenChange={dialogs.setStatusOpen} />}
      {dialogs.historyOpen && <FileHistoryDialog file={file} open={dialogs.historyOpen} onOpenChange={dialogs.setHistoryOpen} />}
      {dialogs.productionOpen && <ProductionPlaceholder file={file} open={dialogs.productionOpen} onOpenChange={dialogs.setProductionOpen} />}
      {dialogs.onAirOpen && <OnAirPlaceholder file={file} open={dialogs.onAirOpen} onOpenChange={dialogs.setOnAirOpen} />}
      <DestinationPickerDialog
        open={dialogs.moveOpen}
        onOpenChange={dialogs.setMoveOpen}
        title={t('catalog.browser.moveFile.title')}
        description={t('catalog.browser.moveFile.description')}
        confirmLabel={t('catalog.browser.moveFile.confirm')}
        onConfirm={(destination) => void handlers.runMove(destination)}
      />
      <DestinationPickerDialog
        open={dialogs.copyOpen}
        onOpenChange={dialogs.setCopyOpen}
        title={t('catalog.browser.copyFile.title')}
        description={t('catalog.browser.copyFile.description')}
        confirmLabel={t('catalog.browser.copyFile.confirm')}
        onConfirm={(destination) => void handlers.runCopy(destination)}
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
        open={dialogs.outcomes !== null}
        onOpenChange={(next) => !next && dialogs.setOutcomes(null)}
        title={dialogs.outcomeTitle}
        outcomes={dialogs.outcomes ?? []}
      />
      <DestinationPickerDialog
        open={dialogs.linkOpen}
        onOpenChange={dialogs.setLinkOpen}
        title={t('catalog.browser.linkFile.title')}
        description={t('catalog.browser.linkFile.description')}
        confirmLabel={t('catalog.browser.linkFile.confirm')}
        disabledIds={[file.folderId]}
        onConfirm={(destination) => void handlers.runLink(destination)}
      />
      {/* Feature 032 US4 (Q11): the warn-then-confirm dialog listing the referencing virtual EDLs. */}
      <AlertDialog open={dialogs.edlWarned !== null} onOpenChange={(next) => !next && dialogs.setEdlWarned(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('catalog.browser.trashReferenced.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('catalog.browser.trashReferenced.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="text-muted-foreground max-h-32 list-disc overflow-y-auto pl-5 text-sm">
            {(dialogs.edlWarned?.referrers ?? []).map((r) => (
              <li key={r.id}>{r.name}</li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('catalog.browser.trashReferenced.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handlers.runDeleteConfirmed()}>
              {t('catalog.browser.trashReferenced.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dialogs.deleteOpen} onOpenChange={dialogs.setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('catalog.browser.deleteFile.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('catalog.browser.deleteFile.description', { count: selectionCount })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('catalog.browser.deleteFile.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handlers.runDelete()}>
              {t('catalog.browser.deleteFile.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
