import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';
import { InertControl } from './InertControl';
import type { EditorClip } from '@features/editor/mockEditorContent';

/** One clip block on a track lane. Inert placeholder (FR-005); a selected sample shows the
 *  `clip-selected` token next to the default `clip` token (§XV.a functional content color). */
export function ClipBlock({ clip }: { clip: EditorClip }) {
  const { t } = useTranslation();
  return (
    <InertControl
      aria-label={t('editor.track.clip', { name: clip.label })}
      style={{ left: `${clip.start * 12}px`, width: `${clip.length * 12}px` }}
      className={cn(
        'absolute top-1 bottom-1 justify-start overflow-hidden px-2 text-xs text-primary-foreground',
        clip.selected ? 'bg-clip-selected ring-1 ring-ring' : 'bg-clip',
      )}
    >
      <span className="truncate">{clip.label}</span>
    </InertControl>
  );
}
