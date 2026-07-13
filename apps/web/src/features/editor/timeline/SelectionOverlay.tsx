import { useTransportStore } from '../transportStore';

/**
 * The selection highlight — a translucent band over the selected timeline range (Sprint 16, feature
 * 024, FR-014). Absolutely positioned inside the timeline scroll content (offset past the track-header
 * column, like the playhead). Colour comes from the editor theme token so it is correct in dark +
 * light (FR-024). Purely presentational; bounds come from the transport store.
 */
export function SelectionOverlay({
  sampleRate,
  pxPerSecond,
  offsetPx = 0,
}: Readonly<{ sampleRate: number; pxPerSecond: number; offsetPx?: number }>) {
  const selection = useTransportStore((s) => s.selection);
  if (!selection) return null;

  const inF = Math.min(selection.inFrames, selection.outFrames);
  const outF = Math.max(selection.inFrames, selection.outFrames);
  const left = offsetPx + (inF / sampleRate) * pxPerSecond;
  const width = Math.max(1, ((outF - inF) / sampleRate) * pxPerSecond);

  return (
    <div
      aria-hidden
      data-slot="selection-overlay"
      className="pointer-events-none absolute top-0 bottom-0 z-20"
      style={{
        left: `${left}px`,
        width: `${width}px`,
        backgroundColor: 'color-mix(in oklch, var(--color-clip-selected, var(--color-clip)) 22%, transparent)',
      }}
    />
  );
}
