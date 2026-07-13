import { useTranslation } from 'react-i18next';
import type { FileEntry } from '@lib/api';
import { cn } from '@lib/utils';
import { formatDurationMs, mediaFormatKey } from '../format';
import { FileActionsMenu } from '../FileActionsMenu';
import { LinkBadge } from '../../LinkBadge';
import { PreviewButton } from '../PreviewButton';
import { handleRowSelection, useFileSelectionStore } from '../selectionStore';
import { setFileDragData } from '@features/editor/timeline/dnd';
import { EmptyFileBadge, VirtualEdlBadge, EmptyFolderMessage } from './shared';

const COLUMNS = ['name', 'title', 'duration', 'format', 'status', 'category', 'owner'] as const;

export interface DetailListProps {
  /** File entries exactly as received — server-sorted (Vietnamese-aware); never re-sorted here. */
  files: FileEntry[];
}

/**
 * Detail display mode (Sprint 9 US1): one row per file with name/title/duration/format/status/
 * category/owner columns. Reference cells show raw ids for now — display-name resolution is a later
 * sprint's concern; the columns stay present so the layout is stable.
 */
export function DetailList({ files }: DetailListProps) {
  const { t } = useTranslation();
  const selectedIds = useFileSelectionStore((state) => state.selectedIds);
  const orderedIds = files.map((candidate) => candidate.id);

  if (files.length === 0) return <EmptyFolderMessage />;

  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-border border-b text-left">
          {COLUMNS.map((column) => (
            <th
              key={column}
              scope="col"
              className="text-muted-foreground px-2 py-1.5 text-xs font-medium"
            >
              {t(`catalog.browser.columns.${column}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {files.map((file) => (
          <tr
            key={file.id}
            data-selected={selectedIds.includes(file.id) ? 'true' : undefined}
            onClick={(event) => handleRowSelection(event, file.id, orderedIds)}
            draggable={file.media ? true : undefined}
            onDragStart={
              file.media ? (event) => setFileDragData(event.dataTransfer, file) : undefined
            }
            className={cn(
              'border-border border-b',
              selectedIds.includes(file.id) && 'bg-accent/50',
            )}
          >
            <td className="max-w-64 px-2 py-1.5" title={file.name}>
              <span className="flex min-w-0 items-center gap-1">
                <PreviewButton file={file} />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                {file.linkId && <LinkBadge />}
                <FileActionsMenu file={file} siblings={files} />
              </span>
            </td>
            <td className="text-muted-foreground max-w-48 truncate px-2 py-1.5">
              {file.title ?? ''}
            </td>
            <td className="px-2 py-1.5 tabular-nums">
              {file.media ? formatDurationMs(file.media.durationMs) : file.kind === 'edl' ? <VirtualEdlBadge /> : <EmptyFileBadge />}
            </td>
            <td className="text-muted-foreground px-2 py-1.5">
              {file.media ? t(mediaFormatKey(file.media.format)) : ''}
            </td>
            <td className="text-muted-foreground px-2 py-1.5">{file.statusId}</td>
            <td className="text-muted-foreground px-2 py-1.5">{file.categoryId}</td>
            <td className="text-muted-foreground px-2 py-1.5">{file.ownerId}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
