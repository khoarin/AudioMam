import { create } from 'zustand';
import type { Folder } from '@lib/apiClient';

/**
 * Session-only client state: what the File browser panel is showing. Normally the folder the user
 * last selected in the tree (Sprint 9 US1); since Sprint 10 the tree also has a Trash pseudo-node,
 * and selecting it switches the browser to the trash view (`trashSelected`). The two are mutually
 * exclusive. Pure UI selection — contents stay in TanStack Query (§III).
 */
interface SelectedFolderState {
  readonly selectedFolder: Folder | null;
  readonly trashSelected: boolean;
  readonly select: (folder: Folder | null) => void;
  readonly selectTrash: () => void;
}

export const useSelectedFolderStore = create<SelectedFolderState>()((set) => ({
  selectedFolder: null,
  trashSelected: false,
  select: (folder) => set({ selectedFolder: folder, trashSelected: false }),
  selectTrash: () => set({ selectedFolder: null, trashSelected: true }),
}));
