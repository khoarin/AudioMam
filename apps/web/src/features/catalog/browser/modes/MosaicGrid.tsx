import { useTranslation } from 'react-i18next';
import { FileAudio } from 'lucide-react';
import type { FileEntry } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { formatDurationMs } from '../format';
import { FileActionsMenu } from '../FileActionsMenu';
import { LinkBadge } from '../../LinkBadge';
import { PreviewButton } from '../PreviewButton';
import { handleRowSelection, useFileSelectionStore } from '../selectionStore';
import { EmptyFileBadge, VirtualEdlBadge, EmptyFolderMessage } from './shared';

export interface MosaicGridProps {
  /** File entries exactly as received — server-sorted (Vietnamese-aware); never re-sorted here. */
  files: FileEntry[];
}

/** Mosaic display mode (Sprint 9 US1): a flat tile grid showing each file's name and duration. */
export function MosaicGrid({ files }: MosaicGridProps) {
  const { t } = useTranslation();
  const selectedIds = useFileSelectionStore((state) => state.selectedIds);
  const orderedIds = files.map((candidate) => candidate.id);

  if (files.length === 0) return <EmptyFolderMessage />;

  return (
    <ul
      aria-label={t('catalog.browser.files')}
      className="grid list-none grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 p-2"
    >
      {files.map((file) => (
        <li
          key={file.id}
          data-selected={selectedIds.includes(file.id) ? 'true' : undefined}
          onClick={(event) => handleRowSelection(event, file.id, orderedIds)}
          className={cn(
            'border-border bg-card flex flex-col gap-1 rounded-md border p-2',
            selectedIds.includes(file.id) && 'border-ring bg-accent/50',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <FileAudio aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>
              {file.name}
            </span>
            {file.linkId && <LinkBadge />}
            <PreviewButton file={file} />
            <FileActionsMenu file={file} siblings={files} />
          </span>
          {file.media ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {formatDurationMs(file.media.durationMs)}
            </span>
          ) : file.kind === 'edl' ? (
            <VirtualEdlBadge />
          ) : (
            <EmptyFileBadge />
          )}
        </li>
      ))}
    </ul>
  );
}
