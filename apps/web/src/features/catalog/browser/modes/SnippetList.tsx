import { useTranslation } from 'react-i18next';
import type { FileEntry } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { formatDurationMs, mediaFormatKey } from '../format';
import { FileActionsMenu } from '../FileActionsMenu';
import { LinkBadge } from '../../LinkBadge';
import { PreviewButton } from '../PreviewButton';
import { handleRowSelection, useFileSelectionStore } from '../selectionStore';
import { EmptyFileBadge, VirtualEdlBadge, EmptyFolderMessage } from './shared';

export interface SnippetListProps {
  /** File entries exactly as received — server-sorted (Vietnamese-aware); never re-sorted here. */
  files: FileEntry[];
}

/**
 * Snippet display mode (Sprint 9 US1): compact rows — file name plus a short metadata summary
 * (duration · format), with an empty marker for entries that have no imported audio yet.
 */
export function SnippetList({ files }: SnippetListProps) {
  const { t } = useTranslation();
  const selectedIds = useFileSelectionStore((state) => state.selectedIds);
  const orderedIds = files.map((candidate) => candidate.id);

  if (files.length === 0) return <EmptyFolderMessage />;

  return (
    <ul aria-label={t('catalog.browser.files')} className="flex list-none flex-col">
      {files.map((file) => (
        <li
          key={file.id}
          data-selected={selectedIds.includes(file.id) ? 'true' : undefined}
          onClick={(event) => handleRowSelection(event, file.id, orderedIds)}
          className={cn(
            'border-border flex items-center gap-2 border-b px-2 py-1 text-sm',
            selectedIds.includes(file.id) && 'bg-accent/50',
          )}
        >
          <PreviewButton file={file} />
          <span className="min-w-0 flex-1 truncate" title={file.name}>
            {file.name}
          </span>
          {file.media ? (
            <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
              {`${formatDurationMs(file.media.durationMs)} · ${t(mediaFormatKey(file.media.format))}`}
            </span>
          ) : file.kind === 'edl' ? (
            <VirtualEdlBadge />
          ) : (
            <EmptyFileBadge />
          )}
          {file.linkId && <LinkBadge />}
          <FileActionsMenu file={file} siblings={files} />
        </li>
      ))}
    </ul>
  );
}
