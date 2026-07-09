import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioWaveform } from 'lucide-react';
import { TrackHeader } from '@components/editor/TrackHeader';
import { TrackLane } from '@components/editor/TrackLane';
import type { EditorTrack } from './mockEditorContent';
import { type Edl, type Track, segmentLength } from './engine/edlModel';
import { useEditorStore } from './editorStore';
import { EditorRuler } from './EditorRuler';
import { EDITOR_PX_PER_SECOND, SegmentBlock } from './SegmentBlock';

/** Minimum visible timeline, and padding after the last segment (seconds). */
const MIN_TIMELINE_SECONDS = 15;
const TIMELINE_PAD_SECONDS = 4;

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
 * The live editor timeline (Sprint 15, feature 023) — renders the current edit in the mockup's
 * multi-track layout: a time ruler over track rows, each a **track header** (name + inert state chips)
 * beside a **lane** holding the segments as `SegmentBlock`s. The ruler and all lanes live in ONE scroll
 * region so they scroll together under a single horizontal scrollbar at the bottom of the editor; the
 * track-header column stays pinned left (sticky) and the ruler pinned top while scrolling.
 */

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
  const moveSegment = useEditorStore((s) => s.moveSegment);
  const [rejectedAt, setRejectedAt] = useState(0);

  const requestMove = (trackIndex: number, segmentId: string, positionFrames: number): boolean => {
    const ok = moveSegment(trackIndex, segmentId, positionFrames);
    if (!ok) setRejectedAt((n) => n + 1);
    return ok;
  };

  const totalSeconds = timelineSeconds(edl);
  const timelineWidth = totalSeconds * EDITOR_PX_PER_SECOND;

  return (
    <section
      aria-label={t('editor.timeline.label')}
      className="bg-editor-surface-1 ring-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-md ring-1 ring-inset"
    >
      <p role="status" aria-live="polite" className="sr-only">
        {rejectedAt > 0 ? t('editor.edl.overlapRejected') : ''}
      </p>

      {/* One scroll region: ruler + every lane scroll together (single bottom scrollbar). */}
      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
        <div className="w-max min-w-full">
          {/* Ruler row — sticky top; the corner spacer is sticky both ways. */}
          <div className="sticky top-0 z-20 flex">
            <div
              aria-hidden
              className="border-border bg-editor-surface-2 sticky left-0 z-30 w-44 shrink-0 border-r border-b"
            />
            <EditorRuler seconds={totalSeconds} pxPerSecond={EDITOR_PX_PER_SECOND} />
          </div>

          {/* Track rows. */}
          <ul aria-label={t('editor.timeline.tracks')} className="divide-border divide-y">
            {edl.tracks.map((track, index) => (
              <li key={track.id} className="flex">
                <div className="bg-editor-surface-2 sticky left-0 z-10 shrink-0">
                  <TrackHeader track={toHeaderModel(track, t('editor.track.name', { n: index + 1 }))} />
                </div>
                <div className="shrink-0 py-1" style={{ width: `${timelineWidth}px` }}>
                  <TrackLane className="w-full min-w-0">
                    {track.segments.length > 0 ? (
                      track.segments.map((segment) => (
                        <SegmentBlock
                          key={segment.id}
                          segment={segment}
                          sampleRate={edl.timeline.sampleRate}
                          peaks={peaksBySource[segment.sourceFileId]}
                          label={sourceNames[segment.sourceFileId] ?? segment.sourceFileId}
                          info={sourceInfo[segment.sourceFileId]}
                          onRequestMove={(positionFrames) =>
                            requestMove(track.index, segment.id, positionFrames)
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
