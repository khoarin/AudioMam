import { useTranslation } from 'react-i18next';
import { LevelMeter } from '@components/editor/LevelMeter';
import { mockMeters } from './mockEditorContent';

/** The level-meter bridge — meters at rest (FR-002). */
export function MeterBridge() {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('editor.meters.label')}
      className="flex shrink-0 items-end gap-1 rounded-md bg-editor-surface-2 p-2 ring-1 ring-inset ring-border"
    >
      {mockMeters.map((reading) => (
        <LevelMeter
          key={reading.id}
          reading={reading}
          label={t('editor.meters.channel', { name: reading.id })}
        />
      ))}
    </section>
  );
}
