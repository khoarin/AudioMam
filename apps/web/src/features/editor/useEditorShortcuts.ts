import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEditorStore } from './editorStore';
import { useTransportStore } from './transportStore';
import { useSelectionStore } from './selectionStore';
import { selectAll as selectAllIn } from './engine/selection';

/** Keyboard nudge increments (Sprint-17 clarification): fine ≈10 ms, coarse ≈1 s (with modifier). */
export const NUDGE_FINE_SECONDS = 0.01;
export const NUDGE_COARSE_SECONDS = 1;

/**
 * Editor keyboard shortcuts (Sprint 17, feature 025, FR-013/FR-014). Returned as an `onKeyDown`
 * handler bound to the editor section, so shortcuts only fire when focus is inside the editor — and,
 * because the whole panel is behind the `Editor` flag, never when the flag is off. Each shortcut maps
 * to the identical store action as its pointer equivalent; nudges route through `moveSelection`
 * (rigid group, snapping, undoable). Keys typed into a slider/input/textarea are left alone.
 */
export function useEditorShortcuts(): (event: ReactKeyboardEvent) => void {
  const addTrack = useEditorStore((s) => s.addTrack);
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const moveSelection = useEditorStore((s) => s.moveSelection);
  const activeTrackIndex = useTransportStore((s) => s.activeTrackIndex);
  const selectAll = useSelectionStore((s) => s.selectAll);
  const clear = useSelectionStore((s) => s.clear);

  return (event: ReactKeyboardEvent) => {
    const target = event.target as HTMLElement;
    const typing = target.matches('input, textarea, [role="slider"], [contenteditable="true"]');
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key;

    if (mod && key.toLowerCase() === 'a') {
      event.preventDefault();
      selectAll(useEditorStore.getState().edl);
    } else if (key === 'Escape') {
      clear();
    } else if (!mod && event.shiftKey && key.toLowerCase() === 't') {
      event.preventDefault();
      addTrack();
    } else if (event.shiftKey && (key === 'Delete' || key === 'Backspace')) {
      event.preventDefault();
      removeTrack(activeTrackIndex);
    } else if (!typing && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      const selected = useSelectionStore.getState().selected;
      if (selected.length === 0) return;
      event.preventDefault();
      const sampleRate = useEditorStore.getState().edl.timeline.sampleRate;
      const seconds = event.shiftKey ? NUDGE_COARSE_SECONDS : NUDGE_FINE_SECONDS;
      const frames = Math.round(seconds * sampleRate) * (key === 'ArrowRight' ? 1 : -1);
      moveSelection(selected, frames, 0);
    }
  };
}

/** Exposed for tests: the refs select-all would produce for the given edl (parity with the shortcut). */
export const shortcutSelectAll = selectAllIn;
