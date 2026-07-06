import { create } from 'zustand';

/**
 * Transient UI state for the "Customize toolbar" dialog (Sprint 6). Session-only and **not persisted**
 * (only the toolbar config itself persists — `toolbarStore`). Shared so both the toolbar's customize
 * affordance and the menu bar's "Customize toolbar…" command (FR-005/FR-008) open the same dialog.
 */
interface CustomizeUiState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
}

export const useCustomizeStore = create<CustomizeUiState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
