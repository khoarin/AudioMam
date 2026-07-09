import { type PointerEvent as ReactPointerEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type Segment, framesToSeconds, secondsToFrames, segmentLength } from './engine/edlModel';
import { WaveformView } from './WaveformView';
import type { Peaks } from './engine/waveform';
import type { SourceInfo } from './editorStore';
import type { MediaFormat } from '@lib/apiClient';

/** Horizontal scale: CSS pixels per second of timeline (fixed default; zoom is Sprint 16). */
export const EDITOR_PX_PER_SECOND = 50;

const FORMAT_LABEL: Record<MediaFormat, string> = {
  pcm_wav: 'WAV',
  bwf: 'BWF',
  mpeg1_layer2: 'MP2',
};

function kHz(hz?: number): string {
  if (!hz) return '';
  const k = hz / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)} kHz`;
}

function channelsLabel(n?: number): string {
  if (!n) return '';
  if (n === 1) return 'mono';
  if (n === 2) return 'stereo';
  return `${n}ch`;
}

/** Timecode m:ss.mmm from seconds — the source/record points in an EDL event read this way. */
function timecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/**
 * One segment on a track lane (Sprint 15, feature 023). Reproduces the mockup `.clip` look
 * (FR-022): a rounded, tinted block with a colored accent edge and a name label, hosting the
 * mirrored waveform. Colors come from the editor theme tokens (`--color-clip`, `--color-waveform`)
 * so it is correct in dark + light. Positioned by sample-accurate frames.
 */
export interface SegmentBlockProps {
  segment: Segment;
  sampleRate: number;
  peaks?: Peaks;
  label: string;
  /** Technical facts about the source, shown as an EDL-style readout. */
  info?: SourceInfo;
  /** Request a new start position (frames). Returns false if rejected (overlap). Omit → read-only. */
  onRequestMove?: (positionFrames: number) => boolean;
}

export function SegmentBlock({
  segment,
  sampleRate,
  peaks,
  label,
  info,
  onRequestMove,
}: Readonly<SegmentBlockProps>) {
  const { t } = useTranslation();
  const dragRef = useRef<{ startX: number; startPos: number } | null>(null);
  const left = framesToSeconds(segment.positionFrames, sampleRate) * EDITOR_PX_PER_SECOND;
  const width = Math.max(
    8,
    framesToSeconds(segmentLength(segment), sampleRate) * EDITOR_PX_PER_SECOND,
  );
  const nudge = Math.max(1, Math.round(sampleRate * 0.1)); // 100 ms per arrow key press
  const interactive = Boolean(onRequestMove);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!onRequestMove) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      onRequestMove(segment.positionFrames + nudge);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onRequestMove(Math.max(0, segment.positionFrames - nudge));
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onRequestMove) return;
    dragRef.current = { startX: event.clientX, startPos: segment.positionFrames };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !onRequestMove) return;
    const deltaSeconds = (event.clientX - drag.startX) / EDITOR_PX_PER_SECOND;
    const target = Math.max(0, drag.startPos + secondsToFrames(deltaSeconds, sampleRate));
    onRequestMove(target);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // A segment adjustable by arrow keys / drag is semantically a slider over its start position.
  const interactiveProps = interactive
    ? {
        role: 'slider' as const,
        tabIndex: 0,
        'aria-valuemin': 0,
        'aria-valuenow': segment.positionFrames,
        'aria-valuetext': `${framesToSeconds(segment.positionFrames, sampleRate).toFixed(2)}s`,
        onKeyDown,
        onPointerDown,
        onPointerMove,
        onPointerUp: endDrag,
        onPointerCancel: endDrag,
      }
    : {};

  // EDL-style readout: source spec, source in/out and record (timeline) point.
  const sourceRate = info?.sampleRateHz ?? sampleRate;
  const spec = [
    info?.format ? FORMAT_LABEL[info.format] : undefined,
    kHz(info?.sampleRateHz),
    channelsLabel(info?.channels),
  ]
    .filter(Boolean)
    .join(' · ');
  const srcInSec = framesToSeconds(segment.sourceInFrames, sourceRate);
  const srcOutSec = framesToSeconds(segment.sourceOutFrames, sourceRate);
  const posSec = framesToSeconds(segment.positionFrames, sampleRate);
  const title = [
    label,
    spec,
    `Src ${timecode(srcInSec)}–${timecode(srcOutSec)} (${(srcOutSec - srcInSec).toFixed(2)}s)`,
    `@ ${timecode(posSec)}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div
      data-slot="segment-block"
      aria-label={t('editor.edl.segment', { name: label })}
      title={title}
      {...interactiveProps}
      className="focus-visible:ring-ring absolute top-1 bottom-1 overflow-hidden rounded-md border-l-[3px] shadow-[0_1px_3px_rgba(0,0,0,0.35)] focus-visible:ring-2 focus-visible:outline-none"
      style={{
        left: `${left}px`,
        width: `${width}px`,
        borderLeftColor: 'var(--color-clip)',
        backgroundColor: 'color-mix(in oklch, var(--color-clip) 14%, transparent)',
        cursor: interactive ? 'grab' : undefined,
      }}
    >
      {peaks ? (
        <WaveformView peaks={peaks} label={t('editor.waveform.label')} className="opacity-90" />
      ) : (
        <div aria-hidden className="bg-border pointer-events-none absolute inset-x-0 top-1/2 h-px" />
      )}
      {/* Top: source name + technical spec (the EDL event's reel + format). */}
      <div className="absolute inset-x-0 top-0 z-1 flex items-baseline gap-1 truncate px-1 pt-0.5">
        <span className="text-foreground truncate text-[10px] font-semibold">{label}</span>
        {spec && (
          <span className="text-muted-foreground shrink-0 font-mono text-[9px] tracking-tight">
            {spec}
          </span>
        )}
      </div>
      {/* Bottom: source in–out / record point (the EDL timing). */}
      <span className="text-muted-foreground absolute bottom-0.5 left-1 z-1 font-mono text-[9px]">
        {timecode(srcInSec)}–{timecode(srcOutSec)}
      </span>
    </div>
  );
}
