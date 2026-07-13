import { useTranslation } from 'react-i18next';
import { ListPlus } from 'lucide-react';
import { useEditorStore } from '../editorStore';
import { TooltipButton } from './TooltipButton';

/**
 * Add-track control (Sprint 17, feature 025, FR-001). Appends a new empty lane to the edit (undoable
 * via the editor store's history) and makes it the active track. Keyboard-operable (FR-014); shows a
 * hover tooltip with its Shift+T shortcut.
 */
export function AddTrackControl() {
  const { t } = useTranslation();
  const addTrack = useEditorStore((s) => s.addTrack);

  const btn =
    'grid size-7 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  return (
    <TooltipButton label={t('editor.track.add')} shortcut="Shift+T" className={btn} onClick={addTrack}>
      <ListPlus className="size-3.5" aria-hidden />
    </TooltipButton>
  );
}
