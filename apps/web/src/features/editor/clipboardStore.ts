import { create } from 'zustand';
import type { Edl, SegmentRef } from './engine/edlModel';
import { type ClipboardPayload, toClipboard } from './engine/clipboard';

/**
 * Runtime clipboard state for the editor (Sprint 18, feature 026).
 *
 * Deliberately SEPARATE from `editorStore` (edit + undo history), `selectionStore` (what's selected),
 * and `transportStore` (transport/view): the clipboard is transient VIEW state that is NEVER persisted
 * and NEVER on the undo stack (FR-005). Copy fills it; cut fills it and removes; delete never touches
 * it. Session-only — reset on New edit / load. Only the cut/paste *mutations* are undoable (in
 * `editorStore`); the buffer itself lives here.
 */
interface ClipboardState {
  /** The normalized copied segments, or null when the clipboard is empty. */
  payload: ClipboardPayload | null;

  /** Capture the given selection into the clipboard (copy / cut). No-op selection ⇒ leaves it as-is. */
  copy: (edl: Edl, refs: readonly SegmentRef[]) => void;
  /** Is there something to paste? */
  hasContent: () => boolean;
  clear: () => void;
  reset: () => void;
}

export const useClipboardStore = create<ClipboardState>((set, get) => ({
  payload: null,

  copy: (edl, refs) => {
    const payload = toClipboard(edl, refs);
    if (payload) set({ payload });
  },
  hasContent: () => get().payload !== null && get().payload!.items.length > 0,
  clear: () => set({ payload: null }),
  reset: () => set({ payload: null }),
}));
