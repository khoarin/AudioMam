import { useEffect, useRef, useState } from 'react';
import type { ComponentType, KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { FilePlus, RefreshCw } from 'lucide-react';
import { ApiError } from '@lib/apiClient';
import type { BrowserDisplayMode, FileEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { catalogKeys, useFolderContents } from '../api';
import { useSelectedFolderStore } from './selectedFolderStore';
import { useFileSelectionStore } from './selectionStore';
import { BROWSER_DISPLAY_MODES, useBrowserDisplayMode } from './displayMode';
import { CreateEmptyFileDialog } from './CreateEmptyFileDialog';
import { TrashView } from './TrashView';
import { ImportDropZone, ImportFilePicker } from './ImportDropZone';
import { PreviewBar } from './PreviewBar';
import { UploadList } from './UploadList';
import { configureUploadQueue } from './uploadQueueStore';
import { uploadFileWithProgress } from './importUpload';
import { DetailList } from './modes/DetailList';
import { MosaicGrid } from './modes/MosaicGrid';
import { SnippetList } from './modes/SnippetList';

const MODE_COMPONENTS: Record<BrowserDisplayMode, ComponentType<{ files: FileEntry[] }>> = {
  detail: DetailList,
  mosaic: MosaicGrid,
  snippet: SnippetList,
};

interface ModeSwitcherProps {
  mode: BrowserDisplayMode;
  onChange: (mode: BrowserDisplayMode) => void;
}

/** Accessible display-mode switcher: a radiogroup of three buttons with roving tabindex + arrows. */
function ModeSwitcher({ mode, onChange }: ModeSwitcherProps) {
  const { t } = useTranslation();
  const buttonsRef = useRef<Map<BrowserDisplayMode, HTMLButtonElement>>(new Map());

  // Roving tabindex: focus lives on the radios themselves, so the arrow-key handler is attached to
  // each button (the group container stays non-focusable, per the radiogroup pattern).
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const delta =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const count = BROWSER_DISPLAY_MODES.length;
    const next = BROWSER_DISPLAY_MODES[(BROWSER_DISPLAY_MODES.indexOf(mode) + delta + count) % count];
    onChange(next);
    buttonsRef.current.get(next)?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={t('catalog.browser.modes')}
      className="flex items-center gap-1"
    >
      {BROWSER_DISPLAY_MODES.map((candidate) => (
        <button
          key={candidate}
          type="button"
          role="radio"
          aria-checked={mode === candidate}
          tabIndex={mode === candidate ? 0 : -1}
          onClick={() => onChange(candidate)}
          onKeyDown={handleKeyDown}
          ref={(element) => {
            if (element) buttonsRef.current.set(candidate, element);
            else buttonsRef.current.delete(candidate);
          }}
          className={cn(
            'rounded-md px-2 py-1 text-xs font-medium transition-colors',
            'focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
            mode === candidate
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t(`catalog.browser.mode.${candidate}`)}
        </button>
      ))}
    </div>
  );
}

/** The selected folder's files in the active display mode, with loading/error states. */
function BrowserContents({ folderId, mode }: { folderId: string; mode: BrowserDisplayMode }) {
  const { t } = useTranslation();
  const { data, isPending, isError, error } = useFolderContents(folderId, { enabled: true });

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

  const Mode = MODE_COMPONENTS[mode];
  // Files render exactly as received — server-sorted (Vietnamese-aware), never re-sorted client-side.
  return <Mode files={data.files} />;
}

/**
 * The File browser panel (Sprint 9 US1): a toolbar (display-mode radiogroup + explicit refresh) over
 * the selected folder's files rendered in the active mode. Folder selection comes from the shared
 * `selectedFolderStore` (written by the folder tree); the display mode persists via the workspaces
 * ui-state. Loading/error/empty states follow the folder tree's patterns.
 */
export function BrowserPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const selectedFolder = useSelectedFolderStore((state) => state.selectedFolder);
  const trashSelected = useSelectedFolderStore((state) => state.trashSelected);
  const [mode, setMode] = useBrowserDisplayMode();
  const media = useFeatureFlag('Media');
  const [createOpen, setCreateOpen] = useState(false);

  // The multi-select belongs to one listing — leaving the folder abandons it (Sprint 10 US2).
  useEffect(() => {
    useFileSelectionStore.getState().clear();
  }, [selectedFolder?.id]);

  // Wire the real uploader once; each success refreshes the DROPPED-ON folder's contents so
  // imports appear without a reload (FR-014) even after the user navigates away.
  useEffect(() => {
    configureUploadQueue({
      uploader: uploadFileWithProgress,
      onFileImported: (folderId) =>
        void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) }),
    });
  }, [queryClient]);

  // Trash node selected → the browser panel becomes the trash view (Sprint 10 US3).
  if (trashSelected) {
    return (
      <section
        aria-label={t('shell.panel.browser')}
        className="bg-card text-card-foreground flex h-full min-h-0 flex-col"
      >
        <div className="border-border flex shrink-0 items-center gap-2 border-b px-2 py-1.5">
          <span className="text-sm font-medium">{t('catalog.browser.trash.node')}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <TrashView />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={t('shell.panel.browser')}
      className="bg-card text-card-foreground flex h-full min-h-0 flex-col"
    >
      <div
        role="toolbar"
        aria-label={t('catalog.browser.toolbar')}
        className="border-border flex shrink-0 items-center justify-between gap-2 border-b px-2 py-1.5"
      >
        <ModeSwitcher mode={mode} onChange={setMode} />
        <div className="flex items-center gap-1">
          {media.enabled && selectedFolder && (
            <ImportFilePicker folderId={selectedFolder.id} disabled={!selectedFolder} />
          )}
          <Button size="sm" variant="ghost" disabled={!selectedFolder} onClick={() => setCreateOpen(true)}>
            <FilePlus aria-hidden /> {t('catalog.browser.newFile.action')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!selectedFolder}
            onClick={() =>
              selectedFolder &&
              queryClient.invalidateQueries({ queryKey: catalogKeys.contents(selectedFolder.id) })
            }
          >
            <RefreshCw aria-hidden /> {t('catalog.browser.refresh')}
          </Button>
        </div>
      </div>
      {selectedFolder ? (
        <ImportDropZone folderId={selectedFolder.id} enabled={media.enabled}>
          <div className="min-h-0 flex-1 overflow-auto">
            <BrowserContents folderId={selectedFolder.id} mode={mode} />
          </div>
        </ImportDropZone>
      ) : (
        <p className="text-muted-foreground p-3 text-sm">{t('catalog.browser.noFolderSelected')}</p>
      )}
      <UploadList />
      {media.enabled && <PreviewBar />}
      {selectedFolder && (
        <CreateEmptyFileDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          folderId={selectedFolder.id}
        />
      )}
    </section>
  );
}
