import { type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Folder as FolderIcon, MoreHorizontal } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { useFolderContents } from './api';
import { FileTreeLeaf } from './FileTreeLeaf';
import { useTreeContext } from './treeContext';

interface FolderTreeItemProps {
  folder: Folder;
  level: number;
  parentId: string | null;
}

/** One folder node: a chevron toggle, the folder name (click to open), and an actions menu. Its
 *  children are lazily fetched only while the node is expanded (FR-002, §V). With the tree's
 *  `showFiles` option, the folder's files render after its subfolders as display-only leaves
 *  (feature 016 US2) — same query, so no extra requests and browser-panel cache coherence. */
export function FolderTreeItem({ folder, level, parentId }: Readonly<FolderTreeItemProps>) {
  const { t } = useTranslation();
  const {
    expandedIds,
    selectedId,
    focusedId,
    showFiles,
    toggleExpanded,
    select,
    onCreateChild,
    onRename,
    onDelete,
  } = useTreeContext();

  const expanded = expandedIds.has(folder.id);
  const contents = useFolderContents(folder.id, { enabled: expanded });
  const children = contents.data?.folders ?? [];
  const files = showFiles ? (contents.data?.files ?? []) : [];

  // Enter/Space opens the folder; arrow/Home/End bubble to the tree's roving-focus handler.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select(folder);
    }
  };

  return (
    <li role="none">
      <div
        role="treeitem"
        data-id={folder.id}
        data-name={folder.name}
        data-parent={parentId ?? undefined}
        data-haschildren="true"
        aria-level={level}
        aria-expanded={expanded}
        aria-selected={selectedId === folder.id}
        tabIndex={focusedId === folder.id ? 0 : -1}
        onClick={() => select(folder)}
        onKeyDown={handleKeyDown}
        // Dynamic per-level indent via a CSS variable consumed by a utility (front-end §VIII).
        style={{ '--tree-indent': `${(level - 1) * 0.75 + 0.25}rem` } as CSSProperties}
        className={cn(
          'group flex items-center gap-1 rounded-md py-1 pr-1 ps-(--tree-indent) text-sm',
          'hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
          'aria-selected:bg-muted aria-selected:font-medium',
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded ? t('catalog.collapse', { name: folder.name }) : t('catalog.expand', { name: folder.name })}
          onClick={(event) => {
            event.stopPropagation();
            toggleExpanded(folder.id);
          }}
          className="hover:bg-accent grid size-5 shrink-0 place-items-center rounded"
        >
          {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>

        <FolderIcon className="text-muted-foreground size-4 shrink-0" />
        <span className="truncate" title={folder.name}>
          {folder.name}
        </span>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
              aria-label={t('catalog.actions', { name: folder.name })}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onCreateChild(folder)}>
              {t('catalog.newSubfolder')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onRename(folder)}>{t('catalog.rename')}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(folder)}>
              {t('catalog.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {expanded && (
        <ul role="group">
          {children.map((child) => (
            <FolderTreeItem key={child.id} folder={child} level={level + 1} parentId={folder.id} />
          ))}
          {files.map((file) => (
            <FileTreeLeaf key={file.id} file={file} level={level + 1} parentId={folder.id} />
          ))}
        </ul>
      )}
    </li>
  );
}
