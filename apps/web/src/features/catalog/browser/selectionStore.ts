import type { MouseEvent as ReactMouseEvent } from 'react';
import { create } from 'zustand';

/**
 * Multi-select state for the file listing (Sprint 10 US2, feature 017). UI-only state (front-end
 * §III): an insertion-ordered id list plus the Shift-range anchor. All three display modes share
 * one selection; the BrowserPanel clears it when the listed folder changes. Multi-file operations
 * (move, delete) act on this ordered selection.
 */
interface FileSelectionState {
  readonly selectedIds: readonly string[];
  readonly anchorId: string | null;
  readonly selectOnly: (id: string) => void;
  readonly toggle: (id: string) => void;
  readonly rangeTo: (id: string, orderedIds: readonly string[]) => void;
  readonly clear: () => void;
}

export const useFileSelectionStore = create<FileSelectionState>((set) => ({
  selectedIds: [],
  anchorId: null,
  selectOnly: (id) => set({ selectedIds: [id], anchorId: id }),
  toggle: (id) =>
    set((state) => {
      const has = state.selectedIds.includes(id);
      return {
        selectedIds: has
          ? state.selectedIds.filter((candidate) => candidate !== id)
          : [...state.selectedIds, id],
        anchorId: has ? state.anchorId : id,
      };
    }),
  rangeTo: (id, orderedIds) =>
    set((state) => {
      const anchor = state.anchorId ?? id;
      const from = orderedIds.indexOf(anchor);
      const to = orderedIds.indexOf(id);
      if (from === -1 || to === -1) return { selectedIds: [id], anchorId: id };
      const [lo, hi] = from <= to ? [from, to] : [to, from];
      return { selectedIds: orderedIds.slice(lo, hi + 1), anchorId: anchor };
    }),
  clear: () => set({ selectedIds: [], anchorId: null }),
}));

/**
 * Shared row-click semantics for every display mode: plain click selects one, Ctrl/Cmd toggles,
 * Shift extends the range in listing order. Clicks that originate on a button inside the row
 * (preview, actions menu) never change the selection.
 */
export function handleRowSelection(
  event: ReactMouseEvent,
  id: string,
  orderedIds: readonly string[],
): void {
  // Ignore clicks that originate on an interactive control inside the row (preview, actions menu,
  // and any portal content those open) — only a click on the row body itself changes selection.
  const target = event.target as HTMLElement;
  if (target.closest('button, a, [role="menuitem"], [role="menu"], [role="dialog"]')) return;
  const selection = useFileSelectionStore.getState();
  if (event.shiftKey) selection.rangeTo(id, orderedIds);
  else if (event.ctrlKey || event.metaKey) selection.toggle(id);
  else selection.selectOnly(id);
}
