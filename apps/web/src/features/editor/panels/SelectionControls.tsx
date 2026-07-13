import { useTranslation } from 'react-i18next';
import { ChevronFirst, ChevronLast, Disc, Play, X } from 'lucide-react';
import { useTransportStore } from '../transportStore';
import { useEditorStore } from '../editorStore';
import { useTransport } from '../hooks/useTransport';
import { type PlayAroundMode, editEndFrames, playAroundRange } from '../engine/playbackSchedule';
import { startPunchRerecord } from '../punchRerecord';
import { TooltipButton } from './TooltipButton';

/**
 * Play-around-selection controls (Sprint 16, feature 024, FR-015): given the current selection, play
 * ~2 s before it, ~2 s after it, from its start, or up to its end — clamped to the edit bounds and
 * non-destructive. Shown only when a selection exists. Keyboard-operable buttons (FR-022).
 */
export function SelectionControls() {
  const { t } = useTranslation();
  const selection = useTransportStore((s) => s.selection);
  const edl = useEditorStore((s) => s.edl);
  const { playRange } = useTransport();

  if (!selection) return null;

  const around = (mode: PlayAroundMode): void => {
    const range = playAroundRange(selection, mode, edl.timeline.sampleRate, editEndFrames(edl));
    playRange(range.startFrames, range.endFrames);
  };
  const clear = (): void => useTransportStore.getState().setSelection(null);

  const btn =
    'grid size-7 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  return (
    <div aria-label={t('editor.selection.label')} className="flex items-center gap-1">
      <TooltipButton label={t('editor.selection.playBefore')} className={btn} onClick={() => around('before')}>
        <ChevronFirst className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.selection.playStart')} className={btn} onClick={() => around('start')}>
        <Play className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.selection.playEnd')} className={btn} onClick={() => around('end')}>
        <Play className="size-3.5 -scale-x-100" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.selection.playAfter')} className={btn} onClick={() => around('after')}>
        <ChevronLast className="size-3.5" aria-hidden />
      </TooltipButton>
      {/* Sentence re-record (spec 030, US2): punch the selected range on the active track — one
          gesture, auto-arming; disabled for a zero-length point selection (FR-009). */}
      <TooltipButton
        label={t('editor.punch.rerecord')}
        className={btn}
        disabled={selection.inFrames === selection.outFrames}
        onClick={() =>
          startPunchRerecord(
            useTransportStore.getState().activeTrackIndex,
            Math.min(selection.inFrames, selection.outFrames),
            Math.max(selection.inFrames, selection.outFrames),
          )
        }
      >
        <Disc className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.selection.clear')} className={btn} onClick={clear}>
        <X className="size-3.5" aria-hidden />
      </TooltipButton>
    </div>
  );
}
