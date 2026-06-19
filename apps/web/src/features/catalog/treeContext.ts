import { createContext, useContext } from 'react';
import type { Folder } from '@lib/apiClient';

export interface TreeContextValue {
  expandedIds: ReadonlySet<string>;
  selectedId: string | null;
  focusedId: string | null;
  setExpanded: (id: string, expanded: boolean) => void;
  toggleExpanded: (id: string) => void;
  select: (folder: Folder) => void;
  /** Open the per-node create-child / rename / delete actions. */
  onCreateChild: (parent: Folder) => void;
  onRename: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
}

export const TreeContext = createContext<TreeContextValue | null>(null);

export function useTreeContext(): TreeContextValue {
  const ctx = useContext(TreeContext);
  if (!ctx) throw new Error('FolderTreeItem must be rendered inside a FolderTree.');
  return ctx;
}
