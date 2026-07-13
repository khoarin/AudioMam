import { useTransportStore } from '../transportStore';

/**
 * The playhead — a thin vertical line marking the current playback position (Sprint 16, feature 024,
 * FR-002). Absolutely positioned inside the timeline's scroll content so it scrolls with the ruler
 * and lanes; its X is `playheadSeconds × pxPerSecond`. Colour comes from the editor theme token so it
 * is correct in dark + light (FR-024). Purely presentational — position comes from the store.
 */
export function Playhead({
  sampleRate,
  pxPerSecond,
  offsetPx = 0,
}: Readonly<{ sampleRate: number; pxPerSecond: number; offsetPx?: number }>) {
  const playheadFrames = useTransportStore((s) => s.playheadFrames);
  const left = offsetPx + (playheadFrames / sampleRate) * pxPerSecond;

  return (
    <div
      aria-hidden
      data-slot="playhead"
      className="pointer-events-none absolute top-0 bottom-0 z-30 w-px"
      style={{ left: `${left}px`, backgroundColor: 'var(--color-clip-selected, var(--color-clip))' }}
    />
  );
}
