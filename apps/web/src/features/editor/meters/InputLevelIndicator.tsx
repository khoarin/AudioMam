import { useTranslation } from 'react-i18next';
import { Mic } from 'lucide-react';
import type { StereoLevel } from '../engine/recordingSession';

/** Number of segments in the mic-working indicator. */
const SEGMENTS = 12;

/**
 * A compact "mic is working" input indicator for the setup dialog (spec 028 rework) — like the level
 * dots on a video-call join screen. Lights up segments proportional to the current input level (the
 * louder channel), giving the user confidence the microphone is picking up sound before they record.
 */
export function InputLevelIndicator({ level }: Readonly<{ level: StereoLevel }>) {
  const { t } = useTranslation();
  const peak = Math.max(level.left, level.right);
  const lit = Math.max(0, Math.min(SEGMENTS, Math.round(peak * SEGMENTS)));

  return (
    <div className="flex items-center gap-2" data-slot="input-level-indicator">
      <Mic className="text-editor-text-2 size-4 shrink-0" aria-hidden />
      <div
        role="meter"
        aria-label={t('editor.recording.inputLevel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(peak * 100)}
        className="flex flex-1 items-center gap-0.5"
      >
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const active = i < lit;
          const tone = i >= SEGMENTS - 2 ? 'bg-meter-high' : i >= SEGMENTS - 5 ? 'bg-meter-mid' : 'bg-meter-low';
          return (
            <span
              key={i}
              aria-hidden
              className={`h-3 flex-1 rounded-[1px] ${active ? tone : 'bg-editor-surface-3'}`}
            />
          );
        })}
      </div>
    </div>
  );
}
