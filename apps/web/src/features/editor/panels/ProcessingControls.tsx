import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, Wand2 } from 'lucide-react';
import {
  FADE_CURVES,
  type FadeCurve,
  SEGMENT_GAIN_MAX_DB,
  SEGMENT_GAIN_MIN_DB,
  STRETCH_MAX,
  STRETCH_MIN,
  type Segment,
  type SegmentRef,
  framesToSeconds,
  secondsToFrames,
} from '../engine/edl';
import { useEditorStore } from '../editorStore';
import { GAIN_NUDGE_DB } from '../hooks/useEditorShortcuts';
import { TooltipButton } from './TooltipButton';

/**
 * Level & time processing controls for the current selection (Sprint 21, feature 031): gain in dB
 * (nudge + typed value — US1), normalize to the 0 dBFS peak ceiling (US3), per-segment volume & pan
 * (US4 — volume writes the SAME gain attribute), fade in/out durations (US2), and the time-stretch
 * ratio (US5, with localized refusal feedback when the new length would overlap). Every control maps
 * to the identical store action as its shortcut; keyboard-operable, screen-reader labeled, en+vi.
 */
export interface ProcessingControlsProps {
  selected: readonly SegmentRef[];
  /** The single selected segment (controls needing one target render only then). */
  single: SegmentRef | null;
  singleSeg: Segment | undefined;
  allLocked: boolean;
  sampleRate: number;
  /** Decoded samples for normalize / the stretch pre-compute; omit to hide normalize (like trim). */
  getSamples?: (sourceFileId: string) => { channels: readonly Float32Array[] } | null;
  /** Async warm-up decoding the selection's sources before a sample-consuming action runs. */
  warmSamples?: (sourceFileIds: readonly string[]) => Promise<void>;
  /** Source ids of the current selection (for the warm-up). */
  selectionSourceIds: readonly string[];
}

const field =
  'w-16 rounded-md border border-border bg-transparent px-1.5 py-0.5 text-xs focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';
const btn =
  'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';

export function ProcessingControls({
  selected,
  single,
  singleSeg,
  allLocked,
  sampleRate,
  getSamples,
  warmSamples,
  selectionSourceIds,
}: Readonly<ProcessingControlsProps>) {
  const { t } = useTranslation();
  const store = useEditorStore.getState();
  const [notice, setNotice] = useState<string | null>(null);

  if (selected.length === 0) return null;

  const gainDb = singleSeg?.gainDb ?? 0;
  const pan = singleSeg?.pan ?? 0;
  const fadeInSec = framesToSeconds(singleSeg?.fadeInFrames ?? 0, sampleRate);
  const fadeOutSec = framesToSeconds(singleSeg?.fadeOutFrames ?? 0, sampleRate);
  const stretch = singleSeg?.stretch ?? 1;

  const panValueText = (): string => {
    if (pan === 0) return t('editor.segment.panCenter');
    if (pan < 0) return t('editor.segment.panLeft', { pct: Math.round(-pan * 100) });
    return t('editor.segment.panRight', { pct: Math.round(pan * 100) });
  };

  const normalize = async (): Promise<void> => {
    if (!getSamples) return;
    await warmSamples?.(selectionSourceIds);
    store.normalizeSelection(getSamples);
  };

  const applyStretch = (ratio: number): void => {
    if (!single || Number.isNaN(ratio)) return;
    const applied = store.setSegmentStretch(single.trackIndex, single.segmentId, ratio, getSamples);
    setNotice(applied ? null : t('editor.segment.stretchRefused'));
  };

  return (
    <div role="group" aria-label={t('editor.segment.processing')} className="flex flex-wrap items-center gap-1">
      {/* Gain (US1): −/+ nudge + typed dB — the one level attribute (volume writes it too). */}
      <TooltipButton label={t('editor.segment.gainDown')} shortcut="[" className={btn} disabled={allLocked} onClick={() => store.nudgeSelectionGain(-GAIN_NUDGE_DB)}>
        <Minus aria-hidden className="size-3.5" />
      </TooltipButton>
      <input
        type="number"
        inputMode="decimal"
        step={1}
        min={SEGMENT_GAIN_MIN_DB}
        max={SEGMENT_GAIN_MAX_DB}
        value={Number(gainDb.toFixed(1))}
        aria-label={t('editor.segment.gain')}
        title={t('editor.segment.gain')}
        className={field}
        disabled={allLocked}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) store.setSelectionGain(v);
        }}
      />
      <TooltipButton label={t('editor.segment.gainUp')} shortcut="]" className={btn} disabled={allLocked} onClick={() => store.nudgeSelectionGain(GAIN_NUDGE_DB)}>
        <Plus aria-hidden className="size-3.5" />
      </TooltipButton>
      {/* Normalize (US3) — hidden without a samples provider, like trim-silence. */}
      {getSamples && (
        <TooltipButton label={t('editor.segment.normalize')} className={btn} disabled={allLocked} onClick={() => void normalize()}>
          <Wand2 aria-hidden className="size-3.5" /> {t('editor.segment.normalize')}
        </TooltipButton>
      )}
      {/* Pan (US4): equal-power stereo placement, center default. */}
      <label className="flex items-center gap-1 text-xs">
        <span className="text-muted-foreground">{t('editor.segment.pan')}</span>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.05}
          value={pan}
          aria-label={t('editor.segment.pan')}
          aria-valuetext={panValueText()}
          className="w-20 accent-(--color-primary) disabled:opacity-40"
          disabled={allLocked}
          onChange={(e) => store.setSelectionPan(Number(e.target.value))}
        />
      </label>
      {/* Volume (US4): the SAME gainDb attribute as the gain field, surfaced as a fader. */}
      <label className="flex items-center gap-1 text-xs">
        <span className="text-muted-foreground">{t('editor.segment.volume')}</span>
        <input
          type="range"
          min={SEGMENT_GAIN_MIN_DB}
          max={SEGMENT_GAIN_MAX_DB}
          step={0.5}
          value={gainDb}
          aria-label={t('editor.segment.volume')}
          aria-valuetext={`${gainDb} dB`}
          className="w-20 accent-(--color-primary) disabled:opacity-40"
          disabled={allLocked}
          onChange={(e) => store.setSelectionGain(Number(e.target.value))}
        />
      </label>
      {single && singleSeg && (
        <>
          {/* Fades (US2): durations in seconds, clamped by the model. */}
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">{t('editor.segment.fadeIn')}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={Number(fadeInSec.toFixed(2))}
              aria-label={t('editor.segment.fadeIn')}
              className={field}
              disabled={allLocked}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) store.setSegmentFade(single.trackIndex, single.segmentId, secondsToFrames(Math.max(0, v), sampleRate), undefined);
              }}
            />
          </label>
          {/* Fade-in curve shape (Sprint 22 US1, FR-003): linear / logarithmic / sinusoidal. */}
          <select
            value={singleSeg.fadeInCurve ?? 'linear'}
            aria-label={t('editor.segment.fadeInCurve')}
            title={t('editor.segment.fadeInCurve')}
            className={field}
            disabled={allLocked}
            onChange={(e) => store.setSegmentFadeCurve(single.trackIndex, single.segmentId, 'in', e.target.value as FadeCurve)}
          >
            {FADE_CURVES.map((c) => (
              <option key={c} value={c}>
                {t(`editor.segment.curveName.${c}`)}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">{t('editor.segment.fadeOut')}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={Number(fadeOutSec.toFixed(2))}
              aria-label={t('editor.segment.fadeOut')}
              className={field}
              disabled={allLocked}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) store.setSegmentFade(single.trackIndex, single.segmentId, undefined, secondsToFrames(Math.max(0, v), sampleRate));
              }}
            />
          </label>
          {/* Fade-out curve shape (Sprint 22 US1, FR-003). */}
          <select
            value={singleSeg.fadeOutCurve ?? 'linear'}
            aria-label={t('editor.segment.fadeOutCurve')}
            title={t('editor.segment.fadeOutCurve')}
            className={field}
            disabled={allLocked}
            onChange={(e) => store.setSegmentFadeCurve(single.trackIndex, single.segmentId, 'out', e.target.value as FadeCurve)}
          >
            {FADE_CURVES.map((c) => (
              <option key={c} value={c}>
                {t(`editor.segment.curveName.${c}`)}
              </option>
            ))}
          </select>
          {/* Time-stretch (US5): ratio 0.5…2 with pitch preserved; overlap is refused with feedback. */}
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">{t('editor.segment.stretch')}</span>
            <input
              type="number"
              inputMode="decimal"
              min={STRETCH_MIN}
              max={STRETCH_MAX}
              step={0.05}
              value={stretch}
              aria-label={t('editor.segment.stretch')}
              title={t('editor.segment.stretch')}
              className={field}
              disabled={allLocked}
              onChange={(e) => applyStretch(Number(e.target.value))}
            />
          </label>
        </>
      )}
      {/* Localized refusal feedback (e.g. stretch would overlap the next segment — FR-012). */}
      <output aria-live="polite" className="text-destructive text-xs">
        {notice}
      </output>
    </div>
  );
}
