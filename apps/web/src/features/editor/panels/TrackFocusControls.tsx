import { useTranslation } from 'react-i18next';
import { Rows3, StretchVertical } from 'lucide-react';
import { useTransportStore } from '../transportStore';
import { TooltipButton } from './TooltipButton';

/**
 * Track-focus controls (Sprint 16, feature 024, FR-017): expand the active track (this sprint the
 * single track, index 0) so it grows taller while the others shrink, and reset all heights. Purely a
 * view concern — never mutates the EDL (so it is not on the undo stack). Keyboard-operable (FR-022).
 */
export function TrackFocusControls({ trackIndex = 0 }: Readonly<{ trackIndex?: number }>) {
  const { t } = useTranslation();
  const expandedTrackIndex = useTransportStore((s) => s.expandedTrackIndex);
  const toggle = useTransportStore((s) => s.toggleExpandedTrack);
  const reset = useTransportStore((s) => s.resetTrackHeights);
  const expanded = expandedTrackIndex === trackIndex;

  const btn =
    'grid size-7 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  return (
    <div aria-label={t('editor.trackFocus.expand')} className="flex items-center gap-1">
      <TooltipButton
        label={t('editor.trackFocus.expand')}
        className={btn}
        data-active={expanded}
        onClick={() => toggle(trackIndex)}
      >
        <StretchVertical className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.trackFocus.reset')} className={btn} onClick={reset}>
        <Rows3 className="size-3.5" aria-hidden />
      </TooltipButton>
    </div>
  );
}
