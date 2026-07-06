import { create } from 'zustand';
import { PANEL_REGISTRY } from './panelRegistry';
import type { PanelId } from './types';

/**
 * Session-only panel-visibility **mirror** (013 C1 inversion). The dock engine is the single source
 * of truth for which panels are open (§III); this store only reflects it so menus can render
 * checkmarks. It is fed exclusively by the dock host's `onDidAddPanel`/`onDidRemovePanel`
 * subscriptions (`syncFromDock`) — menu toggles call the dock API directly (`panelVisibility.ts`),
 * never this store. `resetNonce` signals the dock host to rebuild the default arrangement.
 *
 * It is **not persisted** — cross-reload restoration is the Workspaces feature's job (snapshot
 * capture/apply), not a client-side preference.
 */
export type PanelVisibility = Record<PanelId, boolean>;

/** Default visibility: every panel shown (the default arrangement builds all panels). */
export function defaultVisibility(): PanelVisibility {
  return Object.fromEntries(PANEL_REGISTRY.map((panel) => [panel.id, true])) as PanelVisibility;
}

interface PanelLayoutState {
  /** Read-only mirror of the dock: which registry panels are currently open. */
  readonly visibility: PanelVisibility;
  /** Bumped by `resetToDefault`; the dock host rebuilds the default arrangement when it changes. */
  readonly resetNonce: number;
  /** Dock-host only: refresh the mirror from the engine's current panel set. */
  readonly syncFromDock: (openPanelIds: readonly PanelId[]) => void;
  /** Restore the default arrangement: signal the dock host to rebuild (all panels shown). */
  readonly resetToDefault: () => void;
}

export const usePanelLayoutStore = create<PanelLayoutState>()((set) => ({
  visibility: defaultVisibility(),
  resetNonce: 0,

  syncFromDock: (openPanelIds) =>
    set(() => ({
      visibility: Object.fromEntries(
        PANEL_REGISTRY.map((panel) => [panel.id, openPanelIds.includes(panel.id)]),
      ) as PanelVisibility,
    })),

  resetToDefault: () =>
    set((state) => ({ visibility: defaultVisibility(), resetNonce: state.resetNonce + 1 })),
}));
