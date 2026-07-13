import { useTranslation } from 'react-i18next';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useTransportStore } from '../transportStore';
import { fitAll, zoomIn, zoomOut } from '../engine/zoom';
import { editEndFrames } from '../engine/playbackSchedule';
import { useEditorStore } from '../editorStore';
import { TooltipButton } from './TooltipButton';

/**
 * Zoom in / out / fit-all for the timeline (Sprint 16, feature 024, FR-007). Anchor preservation
 * (scroll adjustment) is handled by the timeline; these controls only change `pxPerSecond`. Fit-all
 * needs the current viewport width, supplied by the caller. Keyboard-operable buttons (FR-022).
 */
export function ZoomControls({
  getViewportWidth,
}: Readonly<{ getViewportWidth: () => number }>) {
  const { t } = useTranslation();
  const pxPerSecond = useTransportStore((s) => s.pxPerSecond);
  const setPxPerSecond = useTransportStore((s) => s.setPxPerSecond);
  const edl = useEditorStore((s) => s.edl);

  const onFit = (): void => {
    const seconds = editEndFrames(edl) / edl.timeline.sampleRate;
    setPxPerSecond(fitAll(seconds, Math.max(1, getViewportWidth())));
  };

  const iconBtn =
    'grid size-7 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none';

  return (
    <div aria-label={t('editor.zoom.label')} className="flex items-center gap-1">
      <TooltipButton label={t('editor.zoom.out')} className={iconBtn} onClick={() => setPxPerSecond(zoomOut(pxPerSecond))}>
        <ZoomOut className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.zoom.in')} className={iconBtn} onClick={() => setPxPerSecond(zoomIn(pxPerSecond))}>
        <ZoomIn className="size-3.5" aria-hidden />
      </TooltipButton>
      <TooltipButton label={t('editor.zoom.fit')} className={iconBtn} onClick={onFit}>
        <Maximize2 className="size-3.5" aria-hidden />
      </TooltipButton>
    </div>
  );
}
