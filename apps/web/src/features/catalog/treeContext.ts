import { createContext, useContext } from 'react';
import type { Folder } from '@lib/apiClient';

export interface TreeContextValue {
  expandedIds: ReadonlySet<string>;
  selectedId: string | null;
  focusedId: string | null;
  /** Show a folder's files as inline display-only leaves when expanded (feature 016 US2). */
  showFiles: boolean;
  setExpanded: (id: string, expanded: boolean) => void;
  toggleExpanded: (id: string) => void;
  select: (folder: Folder) => void;
  /** Move the roving tab stop (file leaves focus without selecting, feature 016). */
  focus: (id: string) => void;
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
