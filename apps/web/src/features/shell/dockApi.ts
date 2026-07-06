import { create } from 'zustand';
import type { DockviewApi } from 'dockview-react';

/**
 * The live Dockview API handle, published by the dock host on `onReady` and cleared on unmount.
 * Session-only (§III — no persistence, no server data). Everything outside the dock that needs to
 * drive the engine — View-menu panel toggles, workspace snapshot capture/apply — reads it from here,
 * keeping the engine itself the single source of truth for layout and panel visibility (013 C1).
 */
interface DockApiState {
  readonly api: DockviewApi | null;
  readonly setApi: (api: DockviewApi | null) => void;
}

export const useDockApiStore = create<DockApiState>()((set) => ({
  api: null,
  setApi: (api) => set({ api }),
}));

/** Subscribe to the dock API handle (null until the dock host is ready). */
export const useDockApi = (): DockviewApi | null => useDockApiStore((state) => state.api);
