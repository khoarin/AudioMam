import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';
import { InertControl } from './InertControl';
import type { EditorTrack, TrackStates } from '@features/editor/mockEditorContent';

const STATE_TOKEN: Record<keyof TrackStates, string> = {
  arm: 'bg-state-arm',
  solo: 'bg-state-solo',
  mute: 'bg-state-mute',
  record: 'bg-state-record',
};

const STATE_GLYPH: Record<keyof TrackStates, string> = {
  arm: 'A',
  solo: 'S',
  mute: 'M',
  record: '●',
};

/** Track-header placeholder — name + arm/solo/mute/record state chips (inert, visual palette). */
export function TrackHeader({ track }: { track: EditorTrack }) {
  const { t } = useTranslation();
  const chips = (Object.keys(STATE_TOKEN) as Array<keyof TrackStates>).map((key) => ({
    key,
    label: t(`editor.track.${key}`, { name: track.name }),
    on: track.states[key],
  }));

  return (
    <div
      data-slot="track-header"
      className="flex w-44 shrink-0 flex-col gap-2 border-r border-border bg-editor-surface-2 p-2"
    >
      <span className="truncate text-sm font-medium" title={track.name}>
        {track.name}
      </span>
      <div className="flex gap-1">
        {chips.map((chip) => (
          <InertControl
            key={chip.key}
            aria-label={chip.label}
            aria-pressed={chip.on}
            className={cn(
              'size-6 text-xs font-semibold',
              chip.on
                ? cn(STATE_TOKEN[chip.key], 'text-primary-foreground')
                : 'bg-editor-surface-3 text-muted-foreground',
            )}
          >
            {STATE_GLYPH[chip.key]}
          </InertControl>
        ))}
      </div>
    </div>
  );
}
