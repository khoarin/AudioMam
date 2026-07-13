import { useTranslation } from 'react-i18next';
import type { StereoLevel } from '../engine/recordingSession';

/** One horizontal VU channel — a green→amber→red scale masked to the current level (§XV.a exception). */
function Channel({ level, label, tick }: Readonly<{ level: number; label: string; tick: string }>) {
  const pct = Math.max(0, Math.min(100, Math.round(level * 100)));
  return (
    <div className="flex items-center gap-2">
      <span className="text-editor-text-2 w-3 shrink-0 font-mono text-[10px]" aria-hidden>
        {tick}
      </span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        data-slot="vu-channel"
        className="bg-editor-surface-3 ring-border relative h-2.5 flex-1 overflow-hidden rounded-sm ring-1 ring-inset"
      >
        <div aria-hidden className="absolute inset-0 flex">
          <div className="bg-meter-low w-3/5" />
          <div className="bg-meter-mid w-1/4" />
          <div className="bg-meter-high flex-1" />
        </div>
        {/* Mask the portion beyond the current level with the surface tone. */}
        <div aria-hidden style={{ width: `${100 - pct}%` }} className="bg-editor-surface-3 absolute inset-y-0 right-0" />
      </div>
    </div>
  );
}

/**
 * Stereo (left/right) VU meter for the recording dialog (spec 028 rework). Two full-width horizontal
 * channels driven by the session's live input levels, so the user sees exactly what is being captured.
 */
export function StereoVuMeter({ level }: Readonly<{ level: StereoLevel }>) {
  const { t } = useTranslation();
  return (
    <div className="flex w-full flex-col gap-1" data-slot="stereo-vu-meter" aria-label={t('editor.recording.meter')}>
      <Channel level={level.left} label={t('editor.recording.meterLeft')} tick="L" />
      <Channel level={level.right} label={t('editor.recording.meterRight')} tick="R" />
    </div>
  );
}
