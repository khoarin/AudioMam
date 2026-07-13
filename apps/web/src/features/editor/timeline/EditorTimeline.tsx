import { useTranslation } from 'react-i18next';
import { TimelineRuler } from '@components/editor/TimelineRuler';
import { TrackHeader } from '@components/editor/TrackHeader';
import { TrackLane } from '@components/editor/TrackLane';
import { ClipBlock } from '@components/editor/ClipBlock';
import { mockTracks } from '../mockEditorContent';

/** The timeline: a ruler over a track-lane area populated with the mock tracks (headers + clip
 *  blocks). Structured so a later sprint drops real tracks/clips into the same regions (FR-012). */
export function EditorTimeline() {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('editor.timeline.label')}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md bg-editor-surface-1 ring-1 ring-inset ring-border"
    >
      <div className="flex">
        <div
          aria-hidden
          className="w-52 shrink-0 border-r border-b border-border bg-editor-surface-2"
        />
        <div className="flex-1 overflow-x-auto">
          <TimelineRuler />
        </div>
      </div>

      <ul aria-label={t('editor.timeline.tracks')} className="flex-1 divide-y divide-border overflow-auto">
        {mockTracks.map((track) => (
          <li key={track.id} className="flex">
            <TrackHeader track={track} />
            <div className="flex-1 overflow-x-auto p-1">
              <TrackLane>
                {track.clips.map((clip) => (
                  <ClipBlock key={clip.id} clip={clip} />
                ))}
              </TrackLane>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
