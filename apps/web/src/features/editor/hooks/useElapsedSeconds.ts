import { useEffect, useRef, useState, type RefObject } from 'react';
import type { RecordingSession } from '../engine/recordingSession';

/**
 * Poll the captured length of a recording session as whole seconds while `active` (spec 028 rework),
 * for the recording dialog's elapsed-time readout. Updates only when the second changes.
 */
export function useElapsedSeconds(sessionRef: RefObject<RecordingSession | null>, active: boolean): number {
  const [seconds, setSeconds] = useState(0);
  const lastRef = useRef(-1);

  useEffect(() => {
    if (!active || typeof requestAnimationFrame === 'undefined') return;
    let raf: number | null = null;
    const tick = (): void => {
      const session = sessionRef.current;
      const value = session ? Math.floor(session.capturedFrames() / session.sampleRate) : 0;
      if (value !== lastRef.current) {
        lastRef.current = value;
        setSeconds(value);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [active, sessionRef]);

  return seconds;
}

/** Format whole seconds as m:ss (pure). */
export function formatElapsed(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
