import { useTranslation } from 'react-i18next';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { TransportBar } from '@features/editor/TransportBar';
import { EditorTimeline } from '@features/editor/EditorTimeline';
import { WaveformPlaceholder } from '@features/editor/WaveformPlaceholder';
import { MeterBridge } from '@features/editor/MeterBridge';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';

/**
 * The center Editor panel. By default a plain placeholder like every other panel (FR-005); when the
 * runtime `Editor` flag is on it renders the reused Sprint-3A mock content (timeline, waveform,
 * meters, inert transport) — strictly visual, no audio/engine (FR-015). Flag off/pending ⇒ no editor
 * markup leaks into the shell.
 */
export function EditorPanel() {
  const { t } = useTranslation();
  const { enabled } = useFeatureFlag('Editor');

  if (!enabled) {
    return <PanelPlaceholder titleKey="shell.panel.editor" className="min-h-0 flex-1" />;
  }

  return (
    <section
      aria-label={t('shell.panel.editor')}
      data-slot="editor-panel"
      className="bg-editor-surface-1 text-foreground flex h-full min-h-0 flex-col gap-2 p-2"
    >
      <TransportBar />
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <EditorTimeline />
          <WaveformPlaceholder />
        </div>
        <MeterBridge />
      </div>
    </section>
  );
}
