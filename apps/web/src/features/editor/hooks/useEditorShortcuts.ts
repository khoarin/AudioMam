import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEditorStore } from '../editorStore';
import { useTransportStore } from '../transportStore';
import { useSelectionStore } from '../selectionStore';
import { openRecordDialog, togglePunchRecord } from '../recordingController';

/** Keyboard nudge increments (Sprint-17 clarification): fine ≈10 ms, coarse ≈1 s (with modifier). */
export const NUDGE_FINE_SECONDS = 0.01;
export const NUDGE_COARSE_SECONDS = 1;

/** Exposed for tests: the refs select-all would produce for the given edl (parity with the shortcut). */
export { selectAll as shortcutSelectAll } from '../engine/selection';

interface ShortcutRule {
  when: boolean;
  run: () => void;
  prevent?: boolean;
}

interface ClipboardActions {
  copySelection: () => void;
  cutSelection: () => void;
  paste: () => void;
  splitAtPlayhead: () => void;
  dropMarkerAtPlayhead: () => void;
}

/** Clipboard/split/marker rules (Sprints 18–19) — extracted to keep the handler within budget. */
function clipboardRules(modKey: boolean, bareKey: boolean, lower: string, a: ClipboardActions): ShortcutRule[] {
  return [
    { when: modKey && lower === 'c', run: a.copySelection, prevent: true },
    { when: modKey && lower === 'x', run: a.cutSelection, prevent: true },
    { when: modKey && lower === 'v', run: a.paste, prevent: true },
    { when: modKey && lower === 'k', run: a.splitAtPlayhead, prevent: true },
    { when: bareKey && lower === 'm', run: a.dropMarkerAtPlayhead, prevent: true },
  ];
}

/**
 * Punch shortcuts (spec 030, FR-001/FR-019): I/O drop the points at the playhead (no-ops via the
 * store unless a track is armed), P arms the punch, Shift+R toggles punch record/stop. Extracted so
 * the main handler stays within its complexity budget.
 */
function punchRules(plainKey: boolean, bareKey: boolean, shift: boolean, lower: string): ShortcutRule[] {
  return [
    { when: plainKey && lower === 'i', run: () => useTransportStore.getState().setPunchIn(), prevent: true },
    { when: plainKey && lower === 'o', run: () => useTransportStore.getState().setPunchOut(), prevent: true },
    {
      when: plainKey && lower === 'p',
      run: () => {
        useTransportStore.getState().armPunch(useEditorStore.getState().edl);
      },
      prevent: true,
    },
    { when: bareKey && shift && lower === 'r', run: togglePunchRecord, prevent: true },
  ];
}

/**
 * Editor keyboard shortcuts (Sprint 17 US4 + Sprint 18 US1/US2). Returned as an `onKeyDown` handler
 * bound to the editor section, so shortcuts only fire when focus is inside the editor — and, because
 * the whole panel is behind the `Editor` flag, never when the flag is off (FR-021). Each maps to the
 * identical store action as its pointer equivalent. A rule table keeps dispatch flat and testable.
 *
 * Two focus guards: `textEntry` (real inputs) blocks the clipboard/split/delete keys so native
 * editing keeps working; `slider` additionally defers arrow-key nudging to a focused segment block.
 */
/** Gain-nudge step per keypress (Sprint 21, US1): `[` = −1 dB, `]` = +1 dB on the selection. */
export const GAIN_NUDGE_DB = 1;

export function useEditorShortcuts(): (event: ReactKeyboardEvent) => void {
  const addTrack = useEditorStore((s) => s.addTrack);
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const moveSelection = useEditorStore((s) => s.moveSelection);
  const nudgeSelectionGain = useEditorStore((s) => s.nudgeSelectionGain);
  const copySelection = useEditorStore((s) => s.copySelection);
  const cutSelection = useEditorStore((s) => s.cutSelection);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const paste = useEditorStore((s) => s.paste);
  const splitAtPlayhead = useEditorStore((s) => s.splitAtPlayhead);
  const dropMarkerAtPlayhead = useEditorStore((s) => s.dropMarkerAtPlayhead);
  const activeTrackIndex = useTransportStore((s) => s.activeTrackIndex);
  const selectAll = useSelectionStore((s) => s.selectAll);
  const clear = useSelectionStore((s) => s.clear);

  return (event: ReactKeyboardEvent) => {
    const target = event.target as HTMLElement;
    const textEntry = target.matches('input, textarea, [contenteditable="true"]');
    const slider = textEntry || target.matches('[role="slider"]');
    const mod = event.ctrlKey || event.metaKey;
    const shift = event.shiftKey;
    const key = event.key;
    const lower = key.toLowerCase();
    const del = key === 'Delete' || key === 'Backspace';
    const arrow = key === 'ArrowLeft' || key === 'ArrowRight';
    const hasSelection = useSelectionStore.getState().selected.length > 0;

    const nudge = (): void => {
      const selected = useSelectionStore.getState().selected;
      const sampleRate = useEditorStore.getState().edl.timeline.sampleRate;
      const seconds = shift ? NUDGE_COARSE_SECONDS : NUDGE_FINE_SECONDS;
      moveSelection(selected, Math.round(seconds * sampleRate) * (key === 'ArrowRight' ? 1 : -1), 0);
    };

    // Precomputed modifier combos keep each rule's `when` flat (and the handler readable).
    const modKey = mod && !textEntry;
    const bareKey = !mod && !textEntry;
    const plainKey = bareKey && !shift;

    const rules: ShortcutRule[] = [
      { when: mod && lower === 'a', run: () => selectAll(useEditorStore.getState().edl), prevent: true },
      ...clipboardRules(modKey, bareKey, lower, { copySelection, cutSelection, paste, splitAtPlayhead, dropMarkerAtPlayhead }),
      { when: plainKey && lower === 'r', run: openRecordDialog, prevent: true },
      ...punchRules(plainKey, bareKey, shift, lower),
      { when: key === 'Escape', run: clear },
      { when: !mod && shift && lower === 't', run: addTrack, prevent: true },
      { when: shift && del, run: () => removeTrack(activeTrackIndex), prevent: true },
      { when: plainKey && hasSelection && del, run: deleteSelection, prevent: true },
      { when: !slider && hasSelection && arrow, run: nudge, prevent: true },
      // Gain nudge (Sprint 21, US1): same store action as the pointer gain control (FR-018).
      { when: bareKey && hasSelection && key === ']', run: () => nudgeSelectionGain(GAIN_NUDGE_DB), prevent: true },
      { when: bareKey && hasSelection && key === '[', run: () => nudgeSelectionGain(-GAIN_NUDGE_DB), prevent: true },
    ];

    const rule = rules.find((r) => r.when);
    if (!rule) return;
    if (rule.prevent) event.preventDefault();
    rule.run();
  };
}
