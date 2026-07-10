import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { useEditorStore } from './editorStore';
import { TrackLevels } from './TrackLevels';

/**
 * Per-lane controls (Sprint 17, feature 025): the per-track level faders (FR-015/FR-016) and the
 * delete-track button (FR-003). Rendered inside the lane's sticky header column. Deleting a track
 * removes it and its segments as one undoable operation. Keyboard-operable, screen-reader labeled
 * (FR-014).
 */
export function TrackControls({ trackIndex, trackName }: Readonly<{ trackIndex: number; trackName: string }>) {
  const { t } = useTranslation();
  const removeTrack = useEditorStore((s) => s.removeTrack);

  const btn =
    'grid size-6 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  return (
    <div className="flex items-center gap-2">
      <TrackLevels trackIndex={trackIndex} trackName={trackName} />
      <button
        type="button"
        aria-label={t('editor.track.delete', { name: trackName })}
        title={t('editor.track.delete', { name: trackName })}
        className={btn}
        onClick={(e) => {
          e.stopPropagation();
          removeTrack(trackIndex);
        }}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}
