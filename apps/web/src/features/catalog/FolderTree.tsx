import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Folder } from '@lib/apiClient';
import { TreeContext, type TreeContextValue } from './treeContext';
import { FolderTreeItem } from './FolderTreeItem';

interface FolderTreeProps {
  roots: Folder[];
  selectedId: string | null;
  /** Render each expanded folder's files as inline display-only leaves (feature 016 US2).
   *  Default false — the standalone Folders page keeps its folder-only tree. */
  showFiles?: boolean;
  onSelect: (folder: Folder) => void;
  onCreateChild: (parent: Folder) => void;
  onRename: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
}

/**
 * Accessible WAI-ARIA tree (role=tree/treeitem/group). Owns expand/selection/focus UI state and the
 * keyboard model (Up/Down/Home/End move focus; Right expands/enters; Left collapses/goes to parent;
 * Enter/Space opens — handled per-item). A single tab stop via roving tabindex. No shadcn tree
 * primitive exists, so this is a recorded custom component (front-end §I). Server data comes from the
 * query hooks, never local.
 */
export function FolderTree({
  roots,
  selectedId,
  showFiles = false,
  onSelect,
  onCreateChild,
  onRename,
  onDelete,
}: Readonly<FolderTreeProps>) {
  const { t } = useTranslation();
  const treeRef = useRef<HTMLUListElement>(null);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [focusedIdState, setFocusedIdState] = useState<string | null>(null);

  // The single tab stop defaults to the first root until the user moves focus (no effect needed).
  const focusedId = focusedIdState ?? roots[0]?.id ?? null;

  const setExpanded = (id: string, expanded: boolean) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (expanded) next.add(id);
      else next.delete(id);
      return next;
    });

  const toggleExpanded = (id: string) => setExpanded(id, !expandedIds.has(id));

  const select = (folder: Folder) => {
    setFocusedIdState(folder.id);
    onSelect(folder);
  };

  const focusItem = (el: Element | null | undefined) => {
    if (el instanceof HTMLElement) {
      setFocusedIdState(el.dataset.id ?? null);
      el.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []);
    if (items.length === 0) return;
    const current = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    const index = current ? items.indexOf(current) : -1;

    switch (event.key) {
      case 'ArrowDown':
        focusItem(items[index + 1] ?? current);
        break;
      case 'ArrowUp':
        focusItem(items[index - 1] ?? current);
        break;
      case 'Home':
        focusItem(items[0]);
        break;
      case 'End':
        focusItem(items.at(-1));
        break;
      case 'ArrowRight':
        if (!current) return;
        if (current.dataset.haschildren === 'true' && current.getAttribute('aria-expanded') === 'false')
          setExpanded(current.dataset.id!, true);
        else focusItem(items[index + 1]);
        break;
      case 'ArrowLeft':
        if (!current) return;
        if (current.getAttribute('aria-expanded') === 'true') setExpanded(current.dataset.id!, false);
        else if (current.dataset.parent)
          focusItem(items.find((i) => i.dataset.id === current.dataset.parent));
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const ctx: TreeContextValue = {
    expandedIds,
    selectedId,
    focusedId,
    showFiles,
    setExpanded,
    toggleExpanded,
    select,
    focus: setFocusedIdState,
    onCreateChild,
    onRename,
    onDelete,
  };

  return (
    <TreeContext.Provider value={ctx}>
      <ul
        ref={treeRef}
        role="tree"
        aria-label={t('catalog.title')}
        className="flex flex-col"
        onKeyDown={handleKeyDown}
      >
        {roots.map((root) => (
          <FolderTreeItem key={root.id} folder={root} level={1} parentId={null} />
        ))}
      </ul>
    </TreeContext.Provider>
  );
}
