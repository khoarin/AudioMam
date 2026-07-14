import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, copyFile, createFileLink, downloadFileUrl, edlReferrersOf, moveFile, removeFileLink, trashFile, type EdlReferrer } from '@lib/api';
import type { CopyMode, FileEntry, Folder } from '@lib/api';
import { errorCodeToI18nKey } from '@lib/errors';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { bringInFile, UnsupportedSourceError } from '@features/editor/io/bringIn';
import { openVirtualEdl } from '@features/editor/io/openEdit';
import { catalogKeys, useExportFile } from '../api';
import type { OperationOutcome } from './OutcomeReportDialog';
import { useSelectedFolderStore } from './selectedFolderStore';
import { useFileSelectionStore } from './selectionStore';

export interface UseFileActionsArgs {
  file: FileEntry;
  siblings?: FileEntry[];
  singleFileOnly: boolean;
  containerFolderId?: string;
}

/**
 * All state + async operations behind {@link FileActionsMenu} (Sprint 10+, feature 017/019/032).
 * Owns the per-action dialog open flags, the copy-mode, the outcome report, and the virtual-EDL
 * trash warning, plus every mutation handler (move/copy/link/trash/export/open). Kept as a container
 * hook so the menu component is pure markup; the update semantics are identical to the pre-split
 * single-component version.
 */
export function useFileActions({ file, siblings, singleFileOnly, containerFolderId }: UseFileActionsArgs) {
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
  /** Feature 032 US4 (Q11): targets whose trash WARNED because live virtual EDLs reference them. */
  const [edlWarned, setEdlWarned] = useState<{ targets: { id: string; name: string; folderId: string }[]; referrers: EdlReferrer[] } | null>(null);
  const [outcomes, setOutcomes] = useState<OperationOutcome[] | null>(null);
  const [outcomeTitle, setOutcomeTitle] = useState('');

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
    const warnedTargets: { id: string; name: string; folderId: string }[] = [];
    const warnedReferrers: EdlReferrer[] = [];
    for (const target of deleting) {
      try {
        await trashFile(target.id);
        affectedFolders.add(target.folderId);
        results.push({ name: target.name, ok: true, message: t('catalog.browser.outcome.done') });
      } catch (error) {
        // Feature 032 US4 (Q11): a virtual-EDL reference WARNS — aggregate and confirm once below.
        const referrers = edlReferrersOf(error);
        if (referrers) {
          warnedTargets.push({ id: target.id, name: target.name, folderId: target.folderId });
          warnedReferrers.push(...referrers.filter((r) => !warnedReferrers.some((w) => w.id === r.id)));
          continue;
        }
        const code = error instanceof ApiError ? error.problem.code : undefined;
        results.push({ name: target.name, ok: false, message: t(errorCodeToI18nKey(code)) });
      }
    }
    if (warnedTargets.length > 0) setEdlWarned({ targets: warnedTargets, referrers: warnedReferrers });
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

  /** Feature 032 US4 (Q11): the user acknowledged the warning — retry each warned target with confirm. */
  const runDeleteConfirmed = async () => {
    const warned = edlWarned;
    setEdlWarned(null);
    if (!warned) return;
    const affectedFolders = new Set<string>();
    for (const target of warned.targets) {
      try {
        await trashFile(target.id, true);
        affectedFolders.add(target.folderId);
      } catch (error) {
        const code = error instanceof ApiError ? error.problem.code : undefined;
        toast.error(t(errorCodeToI18nKey(code)));
      }
    }
    affectedFolders.forEach((folderId) =>
      queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) }),
    );
    queryClient.invalidateQueries({ queryKey: catalogKeys.trash() });
    if (affectedFolders.size > 0) toast.success(t('catalog.browser.deleteFile.deleted'));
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

  // Feature 032 US4 — reopen a virtual EDL file's exact edit in the editor.
  const runOpenVirtualEdl = async () => {
    try {
      await openVirtualEdl(file.id);
      toast.success(t('catalog.browser.actions.openedInEditor', { name: file.name }));
    } catch {
      toast.error(t('editor.edl.decodeFailed'));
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

  return {
    flags: { fileOps, metadata, delivery, editor },
    isLink,
    selectionCount,
    copyMode,
    setCopyMode,
    dialogs: {
      statusOpen, setStatusOpen,
      historyOpen, setHistoryOpen,
      productionOpen, setProductionOpen,
      onAirOpen, setOnAirOpen,
      renameOpen, setRenameOpen,
      moveOpen, setMoveOpen,
      copyOpen, setCopyOpen,
      linkOpen, setLinkOpen,
      deleteOpen, setDeleteOpen,
      edlWarned, setEdlWarned,
      outcomes, setOutcomes,
      outcomeTitle,
    },
    handlers: {
      runRemoveLink, runLink, runMove, runCopy, runDelete, runDeleteConfirmed,
      runOpenInEditor, runOpenVirtualEdl, runDownload, runExport,
    },
  };
}
