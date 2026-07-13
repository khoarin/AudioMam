import { type PointerEvent as ReactPointerEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronFirst, ChevronLast, Loader2, Lock } from 'lucide-react';
import {
  type FadeCurve,
  type Segment,
  framesToSeconds,
  secondsToFrames,
  segmentDbToGain,
  segmentLength,
} from '../engine/edl';
import { fadeTable } from '../engine/curves';

/**
 * Resolve a segment's palette-token color to its raw theme CSS variable (default ⇒ the base clip
 * color). Uses the raw `--clip-*` tokens (plain `:root`/`.dark` custom properties) rather than the
 * `@theme inline` `--color-clip-*` layer, which is not guaranteed to emit runtime `:root` vars.
 */
function clipColorVar(color?: string): string {
  return color && color !== 'clip-default' ? `var(--${color})` : 'var(--clip)';
}
import { WaveformView } from './WaveformView';
import { PhaseFixAction } from '../panels/PhaseFixAction';
import type { Peaks } from '../engine/waveform';
import type { SourceInfo } from '../editorStore';
import type { MediaFormat } from '@lib/api';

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

/** Compact readout of the segment's non-default v6 processing: gain (dB), pan (L/R %), stretch (×). */
function processingBadge(segment: Segment): string {
  const parts: string[] = [];
  const gainDb = segment.gainDb ?? 0;
  if (gainDb !== 0) parts.push(`${gainDb > 0 ? '+' : ''}${Number(gainDb.toFixed(1))} dB`);
  const pan = segment.pan ?? 0;
  if (pan < 0) parts.push(`L${Math.round(-pan * 100)}`);
  else if (pan > 0) parts.push(`R${Math.round(pan * 100)}`);
  const stretch = segment.stretch ?? 1;
  if (stretch !== 1) parts.push(`×${stretch}`);
  return parts.join(' ');
}

/**
 * CSS clip-path tracing a fade curve (Sprint 22 US1): the filled area under the ramp, shaped by the
 * actual curve table (9 points — a faithful glyph; linear degrades to the shipped v6 triangle).
 */
function curveClipPath(curve: FadeCurve, direction: 'in' | 'out'): string {
  const table = fadeTable(curve, direction, 9);
  const pts = Array.from(table, (v, i) => `${((i / (table.length - 1)) * 100).toFixed(1)}% ${((1 - v) * 100).toFixed(1)}%`);
  return direction === 'in' ? `polygon(${pts.join(', ')}, 100% 100%)` : `polygon(${pts.join(', ')}, 0% 100%)`;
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
  /** Horizontal scale (CSS px per second); defaults to the base scale. Zoom drives this (S16). */
  pxPerSecond?: number;
  /** Stereo phase inversion detected on the source (FR-018) — shows the fix marker. */
  phaseDetected?: boolean;
  /** The reversible phase fix is applied to this segment (FR-019). */
  polarityApplied?: boolean;
  /** Toggle the non-destructive phase fix (undoable). Omit → no phase affordance. */
  onTogglePolarity?: () => void;
  /** Request a new start position (frames). Returns false if rejected (overlap). Omit → read-only. */
  onRequestMove?: (positionFrames: number) => boolean;
  /** A drag ENDED with this intent (Sprint 22 US5) — lets the store park an overlap for the
   * inline chooser while the segment stays at its legal snap. Omit → snap-only (pre-032). */
  onRequestMoveCommit?: (positionFrames: number) => void;
  /** This segment is part of the current selection — rendered in the selected color (FR-005). */
  selected?: boolean;
  /** Select this segment; `additive` (modifier-click) toggles it in the multi-selection (FR-006). */
  onSelect?: (additive: boolean) => void;
  /** Seek the playhead to a marker's timeline position (Sprint 19, FR-016). Omit → static glyphs. */
  onNavigateMarker?: (projectFrame: number) => void;
  /** Audition the segment's head/tail (Sprint 19, FR-017). Omit → no per-block preview affordance. */
  onPreview?: (edge: 'head' | 'tail') => void;
  /** The segment's offline time-stretch is still computing (Sprint 21, US5) — shows a pending glyph. */
  stretchPending?: boolean;
  /**
   * Overlap (frames) with the PREVIOUS segment when this segment carries a crossfade (Sprint 22
   * US1) — the crossfade's duration, rendered as the curve-shaped join on the head. 0 ⇒ none.
   */
  crossfadeFrames?: number;
  /** Resize the crossfade by dragging the join (frames = new duration). Omit → static rendering. */
  onRequestCrossfadeDuration?: (frames: number) => boolean;
}

export function SegmentBlock({
  segment,
  sampleRate,
  peaks,
  label,
  info,
  pxPerSecond = EDITOR_PX_PER_SECOND,
  phaseDetected = false,
  polarityApplied = false,
  onTogglePolarity,
  onRequestMove,
  onRequestMoveCommit,
  selected = false,
  onSelect,
  onNavigateMarker,
  onPreview,
  stretchPending = false,
  crossfadeFrames = 0,
  onRequestCrossfadeDuration,
}: Readonly<SegmentBlockProps>) {
  const { t } = useTranslation();
  const dragRef = useRef<{ startX: number; startPos: number; lastDesired: number | null } | null>(null);
  const crossfadeDragRef = useRef<{ startX: number; startFrames: number } | null>(null);
  const left = framesToSeconds(segment.positionFrames, sampleRate) * pxPerSecond;
  const segFrames = segmentLength(segment); // TIMELINE length — a stretched clip is visibly longer (v6)
  const width = Math.max(8, framesToSeconds(segFrames, sampleRate) * pxPerSecond);
  const markers = segment.markers ?? [];
  const nudge = Math.max(1, Math.round(sampleRate * 0.1)); // 100 ms per arrow key press
  const interactive = Boolean(onRequestMove);
  const locked = segment.locked === true;
  // The segment's custom label (envelope v4) overrides the source name; empty falls back to it (FR-015).
  const displayLabel = segment.name && segment.name.length > 0 ? segment.name : label;
  const clipColor = clipColorVar(segment.color);
  // v6 processing (Sprint 21): waveform amplitude scales with the segment gain (US1); fade ramps
  // draw as head/tail curve overlays (US2); non-default gain/pan/stretch read out in a badge (US4/5).
  const gainDb = segment.gainDb ?? 0;
  const amplitudeScale = segmentDbToGain(gainDb);
  const fadeInPx = Math.min(width, (framesToSeconds(segment.fadeInFrames ?? 0, sampleRate)) * pxPerSecond);
  const fadeOutPx = Math.min(width, (framesToSeconds(segment.fadeOutFrames ?? 0, sampleRate)) * pxPerSecond);
  // Crossfade with the previous segment (Sprint 22 US1): the overlap renders on the HEAD as the
  // curve-shaped join (complementary in+out ramps); duration is adjustable by dragging the join.
  const crossfade = segment.crossfadeCurve !== undefined && crossfadeFrames > 0 ? segment.crossfadeCurve : undefined;
  const crossfadePx = crossfade ? Math.min(width, framesToSeconds(crossfadeFrames, sampleRate) * pxPerSecond) : 0;
  const badge = processingBadge(segment);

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
    onSelect?.(event.ctrlKey || event.metaKey);
    if (!onRequestMove) return;
    dragRef.current = { startX: event.clientX, startPos: segment.positionFrames, lastDesired: null };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !onRequestMove) return;
    const deltaSeconds = (event.clientX - drag.startX) / pxPerSecond;
    const target = Math.max(0, drag.startPos + secondsToFrames(deltaSeconds, sampleRate));
    drag.lastDesired = target;
    onRequestMove(target);
  };

  const endDrag = () => {
    // Sprint 22 US5: the drag's final INTENT (unsnapped) lets the store offer Crossfade/Overwrite
    // when it overlapped; the segment itself already sits at the legal snap from onRequestMove.
    const lastDesired = dragRef.current?.lastDesired ?? null;
    dragRef.current = null;
    if (lastDesired !== null) onRequestMoveCommit?.(lastDesired);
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
    displayLabel,
    spec,
    `Src ${timecode(srcInSec)}–${timecode(srcOutSec)} (${(srcOutSec - srcInSec).toFixed(2)}s)`,
    `@ ${timecode(posSec)}`,
    locked ? t('editor.segment.lockedTitle') : '',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div
      data-slot="segment-block"
      aria-label={t('editor.edl.segment', { name: displayLabel })}
      title={title}
      {...interactiveProps}
      data-selected={selected}
      data-locked={locked}
      className="group focus-visible:ring-ring absolute top-1 bottom-1 overflow-hidden rounded-md border-l-[3px] shadow-[0_1px_3px_rgba(0,0,0,0.35)] focus-visible:ring-2 focus-visible:outline-none data-[selected=true]:ring-primary data-[selected=true]:ring-2 data-[selected=true]:ring-inset"
      style={{
        left: `${left}px`,
        width: `${width}px`,
        borderLeftColor: selected ? 'var(--color-primary)' : clipColor,
        backgroundColor: selected
          ? 'color-mix(in oklch, var(--color-primary) 22%, transparent)'
          : `color-mix(in oklch, ${clipColor} 14%, transparent)`,
        cursor: interactive ? 'grab' : undefined,
      }}
    >
      {peaks ? (
        <WaveformView
          peaks={peaks}
          label={t('editor.waveform.label')}
          className="opacity-90"
          amplitudeScale={amplitudeScale}
        />
      ) : (
        <div aria-hidden className="bg-border pointer-events-none absolute inset-x-0 top-1/2 h-px" />
      )}
      {/* Fade curves (Sprint 21 US2, curve-shaped since Sprint 22 US1): the filled ramp areas. */}
      {fadeInPx > 0 && (
        <div
          data-slot="segment-fade-in"
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 z-1"
          style={{
            width: `${fadeInPx}px`,
            clipPath: curveClipPath(segment.fadeInCurve ?? 'linear', 'in'),
            backgroundColor: 'color-mix(in oklch, var(--waveform) 28%, transparent)',
          }}
        />
      )}
      {fadeOutPx > 0 && (
        <div
          data-slot="segment-fade-out"
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 z-1"
          style={{
            width: `${fadeOutPx}px`,
            clipPath: curveClipPath(segment.fadeOutCurve ?? 'linear', 'out'),
            backgroundColor: 'color-mix(in oklch, var(--waveform) 28%, transparent)',
          }}
        />
      )}
      {/* Crossfade join (Sprint 22 US1): complementary in+out ramp areas over the overlap region. */}
      {crossfade && (
        <div data-slot="segment-crossfade" aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-1" style={{ width: `${crossfadePx}px` }}>
          <div
            className="absolute inset-0"
            style={{
              clipPath: curveClipPath(crossfade, 'in'),
              backgroundColor: 'color-mix(in oklch, var(--color-primary) 30%, transparent)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              clipPath: curveClipPath(crossfade, 'out'),
              backgroundColor: 'color-mix(in oklch, var(--waveform) 24%, transparent)',
            }}
          />
        </div>
      )}
      {/* Crossfade duration handle (Sprint 22 US1): drag the join left/right (or arrow keys) to
          resize; semantically a slider over the crossfade's duration in frames. */}
      {crossfade && interactive && onRequestCrossfadeDuration && !locked && (
        <div
          data-slot="segment-crossfade-handle"
          aria-label={t('editor.segment.crossfadeHandle')}
          {...{
            role: 'slider' as const,
            tabIndex: 0,
            'aria-valuemin': 0,
            'aria-valuenow': crossfadeFrames,
            'aria-valuetext': `${framesToSeconds(crossfadeFrames, sampleRate).toFixed(2)}s`,
          }}
          className="absolute inset-y-0 left-0 z-2 w-1.5 cursor-ew-resize rounded-sm bg-[color-mix(in_oklch,var(--color-primary)_55%,transparent)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
          onKeyDown={(event) => {
            const step = Math.max(1, Math.round(sampleRate * 0.05)); // 50 ms per arrow press
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              event.stopPropagation();
              onRequestCrossfadeDuration(crossfadeFrames + step); // wider join
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              event.stopPropagation();
              onRequestCrossfadeDuration(Math.max(0, crossfadeFrames - step));
            }
          }}
          onPointerDown={(event) => {
            event.stopPropagation(); // never start a segment move from the join handle
            crossfadeDragRef.current = { startX: event.clientX, startFrames: crossfadeFrames };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = crossfadeDragRef.current;
            if (!drag) return;
            event.stopPropagation();
            const deltaFrames = secondsToFrames((event.clientX - drag.startX) / pxPerSecond, sampleRate);
            onRequestCrossfadeDuration(Math.max(0, drag.startFrames - deltaFrames)); // drag left ⇒ wider
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            crossfadeDragRef.current = null;
          }}
          onPointerCancel={() => {
            crossfadeDragRef.current = null;
          }}
        />
      )}
      {/* Top: segment label (custom name or source name) + technical spec + lock indicator. */}
      <div className="absolute inset-x-0 top-0 z-1 flex items-baseline gap-1 truncate px-1 pt-0.5">
        {locked && (
          <Lock aria-hidden className="text-muted-foreground mt-0.5 size-2.5 shrink-0 self-start" />
        )}
        <span className="text-foreground truncate text-[10px] font-semibold">{displayLabel}</span>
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
      {/* Bottom-right: non-default processing readout (Sprint 21 — gain dB, pan L/R, stretch ×). */}
      {badge && (
        <span
          data-slot="segment-processing-badge"
          className="text-muted-foreground absolute right-1 bottom-0.5 z-1 font-mono text-[9px] tracking-tight"
        >
          {badge}
        </span>
      )}
      {/* Offline time-stretch still computing (Sprint 21, US5) — playback is never blocked. */}
      {stretchPending && (
        <output
          data-slot="segment-stretch-pending"
          aria-label={t('editor.segment.stretchPending')}
          title={t('editor.segment.stretchPending')}
          className="bg-editor-surface-3/80 absolute top-0.5 left-1/2 z-2 grid size-4 -translate-x-1/2 place-items-center rounded"
        >
          <Loader2 aria-hidden className="text-muted-foreground size-3 animate-spin" />
        </output>
      )}
      {/* Segment-relative markers (Sprint 19): a tick at each marker; clickable to seek when wired. */}
      {markers.map((m) => {
        const frac = segFrames > 0 ? (m.frameInSource - segment.sourceInFrames) / segFrames : 0;
        const x = Math.min(width, Math.max(0, frac * width));
        const projectFrame = segment.positionFrames + (m.frameInSource - segment.sourceInFrames);
        const name = m.name && m.name.length > 0 ? m.name : t('editor.recording.markerGlyph');
        return onNavigateMarker ? (
          <button
            key={m.frameInSource}
            type="button"
            data-slot="segment-marker"
            aria-label={name}
            title={name}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onNavigateMarker(projectFrame);
            }}
            className="bg-state-arm focus-visible:ring-ring absolute top-0 z-2 h-full w-0.5 cursor-pointer focus-visible:ring-2 focus-visible:outline-none"
            style={{ left: `${x}px` }}
          />
        ) : (
          <span
            key={m.frameInSource}
            data-slot="segment-marker"
            aria-hidden
            className="bg-state-arm absolute top-0 z-2 h-full w-0.5"
            style={{ left: `${x}px` }}
          />
        );
      })}
      {onPreview && (
        <div className="absolute top-0.5 right-0.5 z-2 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 hover:opacity-100">
          <button
            type="button"
            aria-label={t('editor.recording.previewHead')}
            title={t('editor.recording.previewHead')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onPreview('head');
            }}
            className="bg-editor-surface-3/80 focus-visible:ring-ring grid size-4 place-items-center rounded hover:bg-editor-surface-1 focus-visible:ring-2 focus-visible:outline-none"
          >
            <ChevronFirst className="size-3" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={t('editor.recording.previewTail')}
            title={t('editor.recording.previewTail')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onPreview('tail');
            }}
            className="bg-editor-surface-3/80 focus-visible:ring-ring grid size-4 place-items-center rounded hover:bg-editor-surface-1 focus-visible:ring-2 focus-visible:outline-none"
          >
            <ChevronLast className="size-3" aria-hidden />
          </button>
        </div>
      )}
      {(phaseDetected || polarityApplied) && onTogglePolarity && (
        <PhaseFixAction applied={polarityApplied} onToggle={onTogglePolarity} />
      )}
    </div>
  );
}
