import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LevelMeter } from '@components/editor/LevelMeter';
import type { MeterReading } from '../mockEditorContent';
import { useTransportStore } from '../transportStore';
import { getPunchMonitor } from '../punchMonitor';
import { getPlaybackEngine } from '../engine/playbackEngine';
import type { StereoLevel } from '../engine/recordingSession';

/**
 * The LIVE level-meter bridge — the same two L/R `LevelMeter`s (§I reuse) driven by whatever is
 * audible right now: the capture session's INPUT levels during a punch ride (spec 030), the
 * engine's master OUTPUT levels while the transport plays, and silence (0) at rest. Levels are
 * polled per animation frame via mutable-ref plumbing — live telemetry never churns store
 * subscribers (§V); the poll re-renders only when a rounded level actually changes.
 */
export function MeterBridge() {
  const { t } = useTranslation();
  const punchStatus = useTransportStore((s) => s.punchStatus);
  const transportStatus = useTransportStore((s) => s.status);
  const capturing =
    (punchStatus === 'preroll' || punchStatus === 'recording' || punchStatus === 'postroll') &&
    getPunchMonitor() !== null;
  const playing = transportStatus === 'playing';
  const level = useLiveLevels(capturing || playing, capturing);

  const readings: MeterReading[] = [
    { id: 'L', level: level.left },
    { id: 'R', level: level.right },
  ];

  return (
    <section
      aria-label={t('editor.meters.label')}
      className="flex shrink-0 items-end gap-1 rounded-md bg-editor-surface-2 p-2 ring-1 ring-inset ring-border"
    >
      {readings.map((reading) => (
        <LevelMeter
          key={reading.id}
          reading={reading}
          label={t('editor.meters.channel', { name: reading.id })}
        />
      ))}
    </section>
  );
}

const SILENCE: StereoLevel = { left: 0, right: 0 };

/**
 * rAF-poll the live level source while `active` — the punch monitor's input when `capturing`, else
 * the playback engine's master output — falling back to silence when the poll goes inactive.
 */
function useLiveLevels(active: boolean, capturing: boolean): StereoLevel {
  const [level, setLevel] = useState<StereoLevel>(SILENCE);
  const lastRef = useRef<{ left: number; right: number }>({ left: -1, right: -1 });

  useEffect(() => {
    if (!active || typeof requestAnimationFrame === 'undefined') return;
    lastRef.current = { left: -1, right: -1 };
    let raf: number | null = null;
    const tick = (): void => {
      const next = (capturing ? getPunchMonitor()?.levels() : getPlaybackEngine().levels()) ?? SILENCE;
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
  }, [active, capturing]);

  // Meters sit at their floor at rest — derived, not set via an effect (react-hooks discipline).
  return active ? level : SILENCE;
}
