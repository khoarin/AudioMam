import { useTranslation } from 'react-i18next';
import { Circle, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import { cn } from '@lib/utils';
import { InertControl } from '@components/editor/InertControl';

/** The toolbar / transport bar below the editor header: play/stop/record and related controls shown
 *  as non-functional placeholders (FR-001/FR-005). Distinct from the header (FR-001a). */
export function TransportBar() {
  const { t } = useTranslation();
  const controls = [
    { key: 'rewind', Icon: SkipBack, label: t('editor.transport.rewind') },
    { key: 'play', Icon: Play, label: t('editor.transport.play') },
    { key: 'stop', Icon: Square, label: t('editor.transport.stop') },
    { key: 'record', Icon: Circle, label: t('editor.transport.record'), tone: 'text-state-record' },
    { key: 'forward', Icon: SkipForward, label: t('editor.transport.forward') },
  ] as const;

  return (
    <div
      role="toolbar"
      aria-label={t('editor.transport.label')}
      className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-editor-surface-1 px-3"
    >
      {controls.map(({ key, Icon, label, ...rest }) => (
        <InertControl
          key={key}
          aria-label={label}
          className={cn(
            'size-8 bg-editor-surface-3 hover:bg-editor-surface-2',
            'tone' in rest ? rest.tone : undefined,
          )}
        >
          <Icon className="size-4" />
        </InertControl>
      ))}
    </div>
  );
}
