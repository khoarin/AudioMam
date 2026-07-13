import { useEffect, useRef, useState, type RefObject } from 'react';
import { emptyLivePeaks, toPeaks, type LivePeaks } from '../engine/liveMeter';
import type { Peaks } from '../engine/waveform';

/**
 * Poll a rolling scrolling-peaks accumulator (grown by the session's capture tap) into a `Peaks` for
 * the live waveform, on each animation frame while `active` (spec 028 rework). Re-renders only when a
 * new column has arrived, so idle/paused capture never churns (Constitution §V).
 */
export function useLivePeaks(peaksRef: RefObject<LivePeaks>, active: boolean): Peaks {
  const [peaks, setPeaks] = useState<Peaks>(() => toPeaks(emptyLivePeaks()));
  const renderedRef = useRef(-1);

  useEffect(() => {
    if (!active || typeof requestAnimationFrame === 'undefined') return;
    renderedRef.current = -1;
    let raf: number | null = null;
    const tick = (): void => {
      const columns = peaksRef.current?.min.length ?? 0;
      if (columns !== renderedRef.current) {
        renderedRef.current = columns;
        setPeaks(toPeaks(peaksRef.current ?? emptyLivePeaks()));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [active, peaksRef]);

  return peaks;
}
