import type { CSSProperties } from 'react';
import { FileAudio } from 'lucide-react';
import type { FileEntry } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { EmptyFileBadge, VirtualEdlBadge } from './browser/modes/shared';
import { FileActionsMenu } from './browser/FileActionsMenu';
import { LinkBadge } from './LinkBadge';
import { useTreeContext } from './treeContext';

interface FileTreeLeafProps {
  file: FileEntry;
  level: number;
  parentId: string;
}

/**
 * A file shown inline under its expanded folder (feature 016 US2). A focusable leaf treeitem that
 * keeps the empty-file distinction for entries without audio. Clicking the row body only moves tree
 * focus — it never changes the browser panel's folder or starts playback (016 clarification).
 *
 * Feature 020 adds the File browser's file-actions menu (⋯) to the row, revealed on hover / focus /
 * when its menu is open, so every file operation is reachable from the tree. The menu is reused
 * as-is in single-file mode; its trigger's tab position mirrors the leaf's roving-tabindex (0 only
 * when this row is the focused tree node) so keyboard users arrow to the row then Tab to the button,
 * without breaking tree navigation. The trigger stops click propagation so opening it never
 * triggers the leaf's 016 focus/click side effects.
 */
export function FileTreeLeaf({ file, level, parentId }: Readonly<FileTreeLeafProps>) {
  const { focusedId, focus } = useTreeContext();
  const isFocused = focusedId === file.id;

  return (
    <li role="none">
      <div
        role="treeitem"
        data-id={file.id}
        data-name={file.name}
        data-parent={parentId}
        data-haschildren="false"
        aria-level={level}
        aria-selected={isFocused}
        tabIndex={isFocused ? 0 : -1}
        onClick={(event) => {
          focus(file.id);
          event.currentTarget.focus();
        }}
        onKeyDown={(event) => {
          // Enter/Space only focus (display-only leaf); arrows bubble to the tree's handler.
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            focus(file.id);
          }
        }}
        style={{ '--tree-indent': `${(level - 1) * 0.75 + 1.5}rem` } as CSSProperties}
        className={cn(
          'group flex items-center gap-1.5 rounded-md py-1 pr-1 ps-(--tree-indent) text-sm',
          'hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
          'text-muted-foreground',
        )}
      >
        <FileAudio aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate" title={file.name}>
          {file.name}
        </span>
        {file.linkId && <LinkBadge />}
        {file.kind === 'edl' ? <VirtualEdlBadge /> : !file.media && <EmptyFileBadge />}
        {/* Revealed on hover / row-focus / menu-open; click is stopped so activating the menu never
            moves tree focus (016 row-click semantics preserved, FR-008). */}
        <span
          className={cn(
            'shrink-0 opacity-0 transition-opacity',
            'group-hover:opacity-100 group-focus-within:opacity-100 has-data-[state=open]:opacity-100',
          )}
          onClick={(event) => event.stopPropagation()}
        >
          <FileActionsMenu
            file={file}
            containerFolderId={parentId}
            singleFileOnly
            triggerTabIndex={isFocused ? 0 : -1}
          />
        </span>
      </div>
    </li>
  );
}
