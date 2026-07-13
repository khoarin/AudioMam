import { useTranslation } from 'react-i18next';
import { useTransportStore } from '../transportStore';
import { getPunchMonitor } from '../punchMonitor';
import { useLivePeaks } from '../hooks/useLivePeaks';
import { emptyLivePeaks } from '../engine/liveMeter';
import { WaveformView } from './WaveformView';

/** Stable empty feed for renders with no active punch monitor (keeps the poll hook's deps stable). */
const EMPTY_PEAKS_REF = { current: emptyLivePeaks() };

/**
 * The punch region highlight + in/out bound markers (Sprint 20, feature 030 — FR-001/FR-022).
 * Absolutely positioned inside the timeline scroll content like `SelectionOverlay`/`Playhead`
 * (offset past the track-header column). The region reads from the RAW pending points so a single
 * dropped point is visible immediately; colours come from the record-state theme token so the
 * overlay is correct in dark + light and visually DISTINCT from both the selection band and the
 * Sprint-19 segment markers (which are segment-relative cue points — a different concept).
 */
export function PunchRegionOverlay({
  sampleRate,
  pxPerSecond,
  offsetPx = 0,
}: Readonly<{ sampleRate: number; pxPerSecond: number; offsetPx?: number }>) {
  const { t } = useTranslation();
  const punchInFrames = useTransportStore((s) => s.punchInFrames);
  const punchOutFrames = useTransportStore((s) => s.punchOutFrames);
  const punchStatus = useTransportStore((s) => s.punchStatus);
  // Live waveform of the take-so-far while a ride is in flight (fed by the punch monitor feed).
  const monitor = getPunchMonitor();
  const liveActive =
    monitor !== null && (punchStatus === 'recording' || punchStatus === 'postroll' || punchStatus === 'review');
  const livePeaks = useLivePeaks(monitor?.peaksRef ?? EMPTY_PEAKS_REF, liveActive);
  if (punchInFrames === null && punchOutFrames === null) return null;

  const px = (frames: number): number => offsetPx + (frames / sampleRate) * pxPerSecond;
  const recording = punchStatus === 'recording';

  const bound = (frames: number, label: string): React.JSX.Element => (
    <div
      role="img"
      aria-label={label}
      data-slot="punch-bound"
      className="border-state-record absolute top-0 bottom-0 z-20 w-0 border-l-2 border-dashed"
      style={{ left: `${px(frames)}px` }}
    >
      <span className="bg-state-record absolute top-0 left-0 size-2 rounded-br" aria-hidden />
    </div>
  );

  const inF = punchInFrames !== null && punchOutFrames !== null ? Math.min(punchInFrames, punchOutFrames) : null;
  const outF = punchInFrames !== null && punchOutFrames !== null ? Math.max(punchInFrames, punchOutFrames) : null;

  return (
    <div aria-label={t('editor.punch.regionLabel')} role="group" data-slot="punch-region-overlay">
      {inF !== null && outF !== null && outF > inF && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 z-10"
          data-recording={recording}
          style={{
            left: `${px(inF)}px`,
            width: `${Math.max(1, ((outF - inF) / sampleRate) * pxPerSecond)}px`,
            backgroundColor: `color-mix(in oklch, var(--color-state-record) ${recording ? 18 : 10}%, transparent)`,
          }}
        >
          {/* Live scrolling waveform of the capture (like the 028 recorder), drawn inside the region. */}
          {liveActive && (
            <div
              data-slot="punch-live-waveform"
              className="ring-state-record/40 absolute inset-x-0 top-1/2 h-16 -translate-y-1/2 overflow-hidden ring-1 ring-inset"
            >
              <WaveformView peaks={livePeaks} label={t('editor.punch.liveWaveform')} />
            </div>
          )}
        </div>
      )}
      {punchInFrames !== null && bound(punchInFrames, t('editor.punch.inMarker'))}
      {punchOutFrames !== null && bound(punchOutFrames, t('editor.punch.outMarker'))}
    </div>
  );
}
