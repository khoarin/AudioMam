import { type PointerEvent as ReactPointerEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioWaveform } from 'lucide-react';
import { TrackHeader } from '@components/editor/TrackHeader';
import { TrackLane } from '@components/editor/TrackLane';
import type { EditorTrack } from '../mockEditorContent';
import { type Edl, type Track, crossfadeOverlapFrames, segmentLength } from '../engine/edl';
import { ensureSamples, getCachedSamples } from '../engine/sampleCache';
import { PREVIEW_WINDOW_SECONDS, headTailRange } from '../engine/headTailPreview';
import { useEditorStore } from '../editorStore';
import { useTransportStore } from '../transportStore';
import { useSelectionStore } from '../selectionStore';
import { useTransport } from '../hooks/useTransport';
import { EditorRuler } from './EditorRuler';
import { SegmentBlock } from './SegmentBlock';
import { Playhead } from './Playhead';
import { PunchRegionOverlay } from './PunchRegionOverlay';
import { SelectionOverlay } from './SelectionOverlay';
import { SelectionControls } from '../panels/SelectionControls';
import { ZoomControls } from '../panels/ZoomControls';
import { UndoRedoControls } from '../panels/UndoRedoControls';
import { TrackFocusControls } from '../panels/TrackFocusControls';
import { AddTrackControl } from '../panels/AddTrackControl';
import { TrackControls } from '../panels/TrackControls';
import { LassoOverlay } from './LassoOverlay';
import { SegmentActions } from '../panels/SegmentActions';
import { OverlapChooser } from '../dialogs/OverlapChooser';
import { useEditorShortcuts } from '../hooks/useEditorShortcuts';
import type { LaneGeometry } from '../engine/selection';

/** Minimum visible timeline, and padding after the last segment (seconds). */
const MIN_TIMELINE_SECONDS = 15;
const TIMELINE_PAD_SECONDS = 4;
/**
 * Track-header column width in px (matches the `w-52` header column). Sized so the full control row
 * (levels + arm + delete, spec 030) fits on ONE line — no wrap, no horizontal squeeze.
 */
const HEADER_PX = 208;

/** Total timeline length in seconds — the last segment's end (+ padding), floored at a minimum. */
function timelineSeconds(edl: Edl): number {
  let endFrames = 0;
  for (const track of edl.tracks) {
    for (const segment of track.segments) {
      const end = segment.positionFrames + segmentLength(segment);
      if (end > endFrames) endFrames = end;
    }
  }
  const contentSeconds = endFrames / edl.timeline.sampleRate;
  return Math.max(MIN_TIMELINE_SECONDS, Math.ceil(contentSeconds) + TIMELINE_PAD_SECONDS);
}

/**
 * Lane height (px) given which track (if any) is expanded (FR-017). The DEFAULT height fits the
 * whole header stack (name + state chips + levels + arm + delete) without the column scrolling
 * (spec 030); shrunk lanes in focus mode stay compact and may scroll internally.
 */
function laneHeight(index: number, expanded: number | null): number {
  if (expanded === null) return 120;
  return expanded === index ? 176 : 64;
}

/** Adapt a live EDL track to the shared TrackHeader view-model (states inert until S17). */
function toHeaderModel(track: Track, name: string): EditorTrack {
  return {
    id: track.id,
    name,
    clips: [],
    states: { arm: false, solo: false, mute: false, record: false },
  };
}

export function EditTimeline() {
  const { t } = useTranslation();
  const edl = useEditorStore((s) => s.edl);
  const peaksBySource = useEditorStore((s) => s.peaksBySource);
  const sourceNames = useEditorStore((s) => s.sourceNames);
  const sourceInfo = useEditorStore((s) => s.sourceInfo);
  const sourcePhase = useEditorStore((s) => s.sourcePhase);
  const stretchPendingIds = useEditorStore((s) => s.stretchPendingIds);
  const moveSegmentToTrack = useEditorStore((s) => s.moveSegmentToTrack);
  const setSegmentPolarity = useEditorStore((s) => s.setSegmentPolarity);
  const pxPerSecond = useTransportStore((s) => s.pxPerSecond);
  const expandedTrackIndex = useTransportStore((s) => s.expandedTrackIndex);
  const activeTrackIndex = useTransportStore((s) => s.activeTrackIndex);
  const setActiveTrack = useTransportStore((s) => s.setActiveTrack);
  const seek = useTransportStore((s) => s.seek);
  const setSelection = useTransportStore((s) => s.setSelection);
  const selected = useSelectionStore((s) => s.selected);
  const selectOnly = useSelectionStore((s) => s.selectOnly);
  const toggleSelect = useSelectionStore((s) => s.toggle);
  const setLasso = useSelectionStore((s) => s.setLasso);
  const commitLasso = useSelectionStore((s) => s.commitLasso);
  const onShortcutKeyDown = useEditorShortcuts();
  const { scrub, playRange } = useTransport();
  const scrollRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLUListElement>(null);
  const lassoActiveRef = useRef(false);
  /** Ruler drag: the frame where the pointer went down (null when not dragging). */
  const selectDragRef = useRef<number | null>(null);

  /** Lane top/bottom rectangles in the lanes' y-space (for lasso hit-testing across tracks, FR-011). */
  const laneGeometry = (): LaneGeometry[] => {
    const ul = lanesRef.current;
    if (!ul) return [];
    const ulTop = ul.getBoundingClientRect().top;
    return Array.from(ul.querySelectorAll<HTMLElement>('[data-slot="track-lane-area"]')).map((el, i) => {
      const r = el.getBoundingClientRect();
      return { trackIndex: edl.tracks[i].index, top: r.top - ulTop, bottom: r.bottom - ulTop };
    });
  };

  /** Begin a lasso on empty lane space (not a segment, not the header column). */
  const onLassoDown = (event: ReactPointerEvent<HTMLUListElement>): void => {
    const target = event.target as HTMLElement;
    if (!target.closest('[data-slot="track-lane-area"]') || target.closest('[data-slot="segment-block"]')) return;
    const ul = lanesRef.current;
    if (!ul) return;
    const rect = ul.getBoundingClientRect();
    const x = event.clientX - rect.left - HEADER_PX;
    const y = event.clientY - rect.top;
    lassoActiveRef.current = true;
    setLasso({ x0: x, y0: y, x1: x, y1: y });
    ul.setPointerCapture?.(event.pointerId);
  };

  const onLassoMove = (event: ReactPointerEvent<HTMLUListElement>): void => {
    if (!lassoActiveRef.current) return;
    const ul = lanesRef.current;
    const current = useSelectionStore.getState().lasso;
    if (!ul || !current) return;
    const rect = ul.getBoundingClientRect();
    setLasso({ ...current, x1: event.clientX - rect.left - HEADER_PX, y1: event.clientY - rect.top });
  };

  const onLassoUp = (): void => {
    if (!lassoActiveRef.current) return;
    lassoActiveRef.current = false;
    commitLasso(edl, pxPerSecond, laneGeometry()); // selects intersected segments, then clears the rect
  };

  /** Live within-track drag: snap to the nearest legal position (FR-007). */
  const requestMove = (trackIndex: number, segmentId: string, positionFrames: number): boolean => {
    moveSegmentToTrack(trackIndex, segmentId, trackIndex, positionFrames);
    return true;
  };

  const isSegmentSelected = (trackIndex: number, segmentId: string): boolean =>
    selected.some((r) => r.trackIndex === trackIndex && r.segmentId === segmentId);

  /**
   * Decoded-samples provider for the sample-consuming actions (trim-silence, normalize, and the
   * time-stretch pre-compute — Sprint 21): synchronous reads come from the shared cache, and
   * `warmSamples` decodes a selection's sources into it first (formats from the resolved source info).
   */
  const getSamples = (sourceFileId: string): { channels: readonly Float32Array[] } | null =>
    getCachedSamples(sourceFileId);
  const warmSamples = async (sourceFileIds: readonly string[]): Promise<void> => {
    await Promise.all(sourceFileIds.map((id) => ensureSamples(id, sourceInfo[id]?.format)));
  };

  const sampleRate = edl.timeline.sampleRate;
  const totalSeconds = timelineSeconds(edl);
  const timelineWidth = totalSeconds * pxPerSecond;

  /** Frame at a pointer x within the ruler element. */
  const frameAt = (event: ReactPointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, event.clientX - rect.left);
    return Math.round((x / pxPerSecond) * sampleRate);
  };

  /**
   * Ruler pointer-down: seek here, set a **point selection** at the cursor, and arm a possible drag
   * (FR-004/FR-014). A plain click leaves a zero-length selection (in === out) so the play-around
   * controls appear and operate on the cursor (play from / up to it); a drag past the threshold in
   * `onRulerMove` widens it into a range.
   */
  const onRulerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const frame = frameAt(event);
    selectDragRef.current = frame;
    seek(frame);
    setSelection({ inFrames: frame, outFrames: frame });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  /**
   * Ruler drag → audition the audio under the pointer (scrub, FR-009) with the playhead following,
   * and once past a small threshold set a sample-accurate selection (FR-014).
   */
  const onRulerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = selectDragRef.current;
    if (start === null) return;
    const current = frameAt(event);
    scrub(current); // playhead + audio follow the pointer
    if (Math.abs(current - start) * (pxPerSecond / sampleRate) < 3) return; // ignore < 3px jitter
    setSelection({ inFrames: Math.min(start, current), outFrames: Math.max(start, current) });
  };

  const onRulerUp = (): void => {
    selectDragRef.current = null;
  };

  return (
    // The editor section hosts keyboard shortcuts (FR-013/FR-014) — a deliberate container listener.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label={t('editor.timeline.label')}
      className="bg-editor-surface-1 ring-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-md ring-1 ring-inset"
      onKeyDown={onShortcutKeyDown}
    >
      {/* Timeline controls: undo/redo, zoom, track focus. */}
      <div className="border-border flex items-center gap-3 border-b px-2 py-1">
        <UndoRedoControls />
        <ZoomControls getViewportWidth={() => scrollRef.current?.clientWidth ?? 0} />
        <TrackFocusControls trackIndex={activeTrackIndex} />
        <AddTrackControl />
        <SelectionControls />
        {/* Sprint 22 US5: the inline overlap chooser floats over the timeline while parked. */}
      <OverlapChooser />
      <SegmentActions getSamples={getSamples} warmSamples={warmSamples} />
      </div>

      {/* One scroll region: ruler + every lane scroll together (single bottom scrollbar). */}
      <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 overflow-auto">
        <div className="relative w-max min-w-full">
          {/* Ruler row — sticky top; the corner spacer is sticky both ways. */}
          <div className="sticky top-0 z-20 flex">
            <div
              aria-hidden
              className="border-border bg-editor-surface-2 sticky left-0 z-30 w-52 shrink-0 border-r border-b"
            />
            <div
              onPointerDown={onRulerDown}
              onPointerMove={onRulerMove}
              onPointerUp={onRulerUp}
              onPointerCancel={onRulerUp}
              className="cursor-text"
            >
              <EditorRuler seconds={totalSeconds} pxPerSecond={pxPerSecond} />
            </div>
          </div>

          {/* Selection highlight + playhead overlays — offset past the header column (FR-002/FR-014). */}
          <SelectionOverlay sampleRate={sampleRate} pxPerSecond={pxPerSecond} offsetPx={HEADER_PX} />
          {/* Punch region + in/out bounds (spec 030, FR-001/FR-022). */}
          <PunchRegionOverlay sampleRate={sampleRate} pxPerSecond={pxPerSecond} offsetPx={HEADER_PX} />
          <Playhead sampleRate={sampleRate} pxPerSecond={pxPerSecond} offsetPx={HEADER_PX} />
          <LassoOverlay offsetPx={HEADER_PX} />

          {/* Track rows. The lanes host the lasso gesture (FR-011) — a deliberate container listener. */}
          <ul
            ref={lanesRef}
            aria-label={t('editor.timeline.tracks')}
            className="divide-border divide-y"
            onPointerDown={onLassoDown}
            onPointerMove={onLassoMove}
            onPointerUp={onLassoUp}
            onPointerCancel={onLassoUp}
          >
            {edl.tracks.map((track, index) => (
              <li key={track.id} className="flex">
                <div
                  data-slot="track-header-column"
                  className="border-border bg-editor-surface-2 scrollbar-thin sticky left-0 z-10 flex w-52 shrink-0 flex-col overflow-y-auto border-r data-[active=true]:ring-primary/60 data-[active=true]:ring-1 data-[active=true]:ring-inset"
                  style={{ height: `${laneHeight(index, expandedTrackIndex)}px` }}
                  data-active={index === activeTrackIndex}
                  onPointerDownCapture={() => setActiveTrack(track.index)}
                >
                  <TrackHeader track={toHeaderModel(track, t('editor.track.name', { n: index + 1 }))} />
                  <div className="border-border border-t px-2 py-1">
                    <TrackControls trackIndex={track.index} trackName={t('editor.track.name', { n: index + 1 })} />
                  </div>
                </div>
                <div
                  data-slot="track-lane-area"
                  className="shrink-0 py-1"
                  style={{ width: `${timelineWidth}px`, height: `${laneHeight(index, expandedTrackIndex)}px` }}
                >
                  <TrackLane className="h-full w-full min-w-0">
                    {track.segments.length > 0 ? (
                      track.segments.map((segment) => (
                        <SegmentBlock
                          key={segment.id}
                          segment={segment}
                          sampleRate={sampleRate}
                          pxPerSecond={pxPerSecond}
                          peaks={peaksBySource[segment.sourceFileId]}
                          label={sourceNames[segment.sourceFileId] ?? segment.sourceFileId}
                          info={sourceInfo[segment.sourceFileId]}
                          phaseDetected={sourcePhase[segment.sourceFileId] === true}
                          polarityApplied={segment.polarityInverted === true}
                          selected={isSegmentSelected(track.index, segment.id)}
                          onSelect={(additive) => {
                            setActiveTrack(track.index);
                            const ref = { trackIndex: track.index, segmentId: segment.id };
                            if (additive) toggleSelect(ref);
                            else selectOnly(ref);
                          }}
                          onTogglePolarity={() =>
                            setSegmentPolarity(track.index, segment.id, !segment.polarityInverted)
                          }
                          onRequestMove={(positionFrames) =>
                            requestMove(track.index, segment.id, positionFrames)
                          }
                          onRequestMoveCommit={(positionFrames) =>
                            useEditorStore.getState().commitPlacement(track.index, segment.id, positionFrames)
                          }
                          onNavigateMarker={(projectFrame) => seek(projectFrame)}
                          onPreview={(edge) => {
                            const r = headTailRange(segment, edge, Math.round(PREVIEW_WINDOW_SECONDS * sampleRate));
                            playRange(r.startFrames, r.endFrames);
                          }}
                          stretchPending={stretchPendingIds.includes(segment.id)}
                          crossfadeFrames={
                            segment.crossfadeCurve !== undefined ? crossfadeOverlapFrames(track, segment.id) : 0
                          }
                          onRequestCrossfadeDuration={(frames) =>
                            useEditorStore.getState().setCrossfadeDuration(track.index, segment.id, frames)
                          }
                        />
                      ))
                    ) : (
                      <div className="text-muted-foreground pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-center text-xs">
                        <AudioWaveform className="size-4" aria-hidden />
                        <span>
                          <span className="font-medium">{t('editor.edl.empty')}</span> —{' '}
                          {t('editor.edl.emptyHint')}
                        </span>
                      </div>
                    )}
                  </TrackLane>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
