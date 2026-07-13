import { useTranslation } from 'react-i18next';
import { Circle, LogIn, LogOut, Trash2 } from 'lucide-react';
import { cn } from '@lib/utils';
import { useEditorStore } from './editorStore';
import { useTransportStore } from './transportStore';
import { trackHasLockedSegments } from './engine/edlModel';
import { TrackLevels } from './TrackLevels';
import { TooltipButton } from './TooltipButton';

/** Default track-fade length in seconds (Sprint 21, US2) — clamped by the model to the segment. */
export const TRACK_FADE_DEFAULT_SECONDS = 2;

/**
 * Per-lane controls (Sprint 17, feature 025): the per-track level faders (FR-015/016) and the
 * delete-track button (FR-003). Rendered inside the lane's sticky header column. Deleting a track
 * removes it and its segments as one undoable operation. Keyboard-operable, screen-reader labeled.
 *
 * Spec 028 removed the per-track arm toggle for the (modal, capture-to-library) record dialog;
 * spec 030 brings a lane ARM toggle back for PUNCH recording — exactly one lane armed at a time
 * (arming another disarms the previous; toggling the armed lane disarms it), runtime view state in
 * `transportStore` (FR-001/FR-012).
 */
export function TrackControls({ trackIndex, trackName }: Readonly<{ trackIndex: number; trackName: string }>) {
  const { t } = useTranslation();
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const setTrackFade = useEditorStore((s) => s.setTrackFade);
  const edl = useEditorStore((s) => s.edl);
  const fadeFrames = Math.round(TRACK_FADE_DEFAULT_SECONDS * edl.timeline.sampleRate);
  const armedTrackIndex = useTransportStore((s) => s.armedTrackIndex);
  const armTrack = useTransportStore((s) => s.armTrack);
  const disarmTrack = useTransportStore((s) => s.disarmTrack);
  const isArmed = armedTrackIndex === trackIndex;

  const btn =
    'grid size-6 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  // A lane holding locked segments requires explicit confirmation before it (and they) are removed (FR-013).
  const requestDelete = (): void => {
    if (trackHasLockedSegments(edl, trackIndex) && !window.confirm(t('editor.segment.deleteTrackConfirm'))) return;
    removeTrack(trackIndex);
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <TrackLevels trackIndex={trackIndex} trackName={trackName} />
      {/* Punch arm toggle (spec 030, FR-001): exactly one lane armed; theme-token armed indication. */}
      <TooltipButton
        label={t('editor.track.arm', { name: trackName })}
        className={cn(btn, isArmed && 'text-state-record ring-state-record/60 ring-1 ring-inset')}
        aria-pressed={isArmed}
        onClick={(e) => {
          e.stopPropagation();
          if (isArmed) disarmTrack();
          else armTrack(trackIndex);
        }}
      >
        <Circle className={cn('size-3.5', isArmed && 'fill-current')} aria-hidden />
      </TooltipButton>
      {/* Track fades (Sprint 21, US2): fade-in on the earliest segment, fade-out on the latest. */}
      <TooltipButton
        label={t('editor.track.fadeIn', { name: trackName })}
        className={btn}
        onClick={(e) => {
          e.stopPropagation();
          setTrackFade(trackIndex, fadeFrames, undefined);
        }}
      >
        <LogIn className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton
        label={t('editor.track.fadeOut', { name: trackName })}
        className={btn}
        onClick={(e) => {
          e.stopPropagation();
          setTrackFade(trackIndex, undefined, fadeFrames);
        }}
      >
        <LogOut className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton
        label={t('editor.track.delete', { name: trackName })}
        className={btn}
        onClick={(e) => {
          e.stopPropagation();
          requestDelete();
        }}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </TooltipButton>
    </div>
  );
}
