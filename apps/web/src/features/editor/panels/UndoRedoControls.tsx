import { useTranslation } from 'react-i18next';
import { Redo2, Undo2 } from 'lucide-react';
import { useEditorStore } from '../editorStore';
import { canRedo, canUndo } from '../engine/history';
import { TooltipButton } from './TooltipButton';

/**
 * Undo / redo controls (Sprint 16, feature 024, FR-010). Reads the editor store's history and drives
 * `undo`/`redo`, which restore the exact prior EDL state. Transport/view actions never reach the
 * history, so they are not undone here (FR-013). Keyboard-operable buttons (FR-022).
 */
export function UndoRedoControls() {
  const { t } = useTranslation();
  const history = useEditorStore((s) => s.history);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const btn =
    'grid size-7 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none ' +
    'disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div aria-label={t('editor.menubar.edit')} className="flex items-center gap-1">
      <TooltipButton label={t('editor.history.undo')} className={btn} disabled={!canUndo(history)} onClick={undo}>
        <Undo2 className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.history.redo')} className={btn} disabled={!canRedo(history)} onClick={redo}>
        <Redo2 className="size-3.5" aria-hidden />
      </TooltipButton>
    </div>
  );
}
