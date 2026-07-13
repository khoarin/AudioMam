import { useEffect, useRef, useState, type RefObject } from 'react';
import type { RecordingSession, StereoLevel } from '../engine/recordingSession';

/**
 * Poll a live recording session's input levels on each animation frame while `active` (spec 028
 * rework). Drives the mic-working indicator and the stereo VU meter. Updates state only when a
 * channel's rounded level changes, so silence never re-renders (Constitution §V).
 */
export function useSessionLevels(
  sessionRef: RefObject<RecordingSession | null>,
  active: boolean,
): StereoLevel {
  const [level, setLevel] = useState<StereoLevel>({ left: 0, right: 0 });
  const lastRef = useRef<{ left: number; right: number }>({ left: -1, right: -1 });

  useEffect(() => {
    if (!active || typeof requestAnimationFrame === 'undefined') return;
    lastRef.current = { left: -1, right: -1 };
    let raf: number | null = null;
    const tick = (): void => {
      const next = sessionRef.current?.levels() ?? { left: 0, right: 0 };
      const l = Math.round(next.left * 100);
      const r = Math.round(next.right * 100);
      if (l !== lastRef.current.left || r !== lastRef.current.right) {
        lastRef.current = { left: l, right: r };
        setLevel(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [active, sessionRef]);

  return level;
}
