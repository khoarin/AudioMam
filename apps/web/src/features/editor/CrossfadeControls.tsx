import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Blend, X } from 'lucide-react';
import {
  DEFAULT_CROSSFADE_CURVE,
  FADE_CURVES,
  type FadeCurve,
  type Segment,
  type SegmentRef,
  crossfadeOverlapFrames,
  framesToSeconds,
  secondsToFrames,
} from './engine/edlModel';
import { useEditorStore } from './editorStore';
import { TooltipButton } from './TooltipButton';

/**
 * Crossfade controls for a single selected segment (Sprint 22 US1, FR-001/FR-002): create a
 * crossfade with the PREVIOUS segment (an abutting pair auto-pulls the incoming segment earlier —
 * clarification Q4), adjust its duration (= the geometric overlap, clamped), pick the curve
 * (linear / logarithmic / sinusoidal equal-power — default sinusoidal), or remove it (re-abuts).
 * Refusals (locked / no room / no predecessor) surface as a localized live notice. Keyboard-
 * operable, screen-reader labeled, en+vi, theme tokens.
 */
export interface CrossfadeControlsProps {
  single: SegmentRef | null;
  singleSeg: Segment | undefined;
  allLocked: boolean;
  sampleRate: number;
}

/** Default duration for a NEW crossfade (0.1 s — a click-free broadcast join; adjustable after). */
export const DEFAULT_CROSSFADE_SECONDS = 0.1;

const field =
  'w-16 rounded-md border border-border bg-transparent px-1.5 py-0.5 text-xs focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';
const btn =
  'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';

export function CrossfadeControls({ single, singleSeg, allLocked, sampleRate }: Readonly<CrossfadeControlsProps>) {
  const { t } = useTranslation();
  const edl = useEditorStore((s) => s.edl);
  const store = useEditorStore.getState();
  const [notice, setNotice] = useState<string | null>(null);

  if (!single || !singleSeg) return null;
  const track = edl.tracks.find((tr) => tr.index === single.trackIndex);
  if (!track) return null;
  // A crossfade needs a predecessor on the lane (FR-001) — hide the affordance entirely without one.
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const hasPredecessor = sorted.findIndex((s) => s.id === single.segmentId) > 0;
  if (!hasPredecessor) return null;

  const overlapFrames = crossfadeOverlapFrames(track, single.segmentId);
  const active = singleSeg.crossfadeCurve !== undefined && overlapFrames > 0;
  const durationSec = framesToSeconds(overlapFrames, sampleRate);

  const create = (): void => {
    const ok = store.createCrossfade(
      single.trackIndex,
      single.segmentId,
      secondsToFrames(DEFAULT_CROSSFADE_SECONDS, sampleRate),
      DEFAULT_CROSSFADE_CURVE,
    );
    setNotice(ok ? null : t('editor.segment.crossfadeRefused'));
  };

  const resize = (seconds: number): void => {
    if (Number.isNaN(seconds)) return;
    const ok = store.setCrossfadeDuration(
      single.trackIndex,
      single.segmentId,
      secondsToFrames(Math.max(0, seconds), sampleRate),
    );
    setNotice(ok ? null : t('editor.segment.crossfadeRefused'));
  };

  return (
    <div role="group" aria-label={t('editor.segment.crossfade')} className="flex flex-wrap items-center gap-1">
      {!active && (
        <TooltipButton label={t('editor.segment.crossfadeCreate')} className={btn} disabled={allLocked} onClick={create}>
          <Blend aria-hidden className="size-3.5" /> {t('editor.segment.crossfade')}
        </TooltipButton>
      )}
      {active && (
        <>
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">{t('editor.segment.crossfadeDuration')}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.05}
              value={Number(durationSec.toFixed(2))}
              aria-label={t('editor.segment.crossfadeDuration')}
              className={field}
              disabled={allLocked}
              onChange={(e) => resize(Number(e.target.value))}
            />
          </label>
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">{t('editor.segment.crossfadeCurve')}</span>
            <select
              value={singleSeg.crossfadeCurve}
              aria-label={t('editor.segment.crossfadeCurve')}
              className={field}
              disabled={allLocked}
              onChange={(e) => store.setCrossfadeCurve(single.trackIndex, single.segmentId, e.target.value as FadeCurve)}
            >
              {FADE_CURVES.map((c) => (
                <option key={c} value={c}>
                  {t(`editor.segment.curveName.${c}`)}
                </option>
              ))}
            </select>
          </label>
          <TooltipButton
            label={t('editor.segment.crossfadeRemove')}
            className={btn}
            disabled={allLocked}
            onClick={() => {
              const ok = store.removeCrossfade(single.trackIndex, single.segmentId);
              setNotice(ok ? null : t('editor.segment.crossfadeRefused'));
            }}
          >
            <X aria-hidden className="size-3.5" />
          </TooltipButton>
        </>
      )}
      <output aria-live="polite" className="text-destructive text-xs">
        {notice}
      </output>
    </div>
  );
}
