import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { TransportBar } from '@features/editor/panels/TransportBar';
import { EditToolbar } from '@features/editor/panels/EditToolbar';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { EditDropZone } from '@features/editor/timeline/EditDropZone';
import { EditorErrorBoundary } from '@features/editor/EditorErrorBoundary';
import { MeterBridge } from '@features/editor/meters/MeterBridge';
import { bringInFile, UnsupportedSourceError, type BringInFile } from '@features/editor/io/bringIn';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';

/**
 * The center Editor panel. By default a plain placeholder like every other panel (FR-017); when the
 * runtime `Editor` flag is on it renders the live editor (Sprint 15, feature 023): the inert
 * transport shell (transport arrives S16), the New-edit toolbar, and the store-driven timeline that
 * shows the current non-destructive EDL — a file brought in appears here as a segment with its
 * waveform. Flag off/pending ⇒ no editor markup leaks into the shell.
 */
export function EditorPanel() {
  const { t } = useTranslation();
  const { enabled } = useFeatureFlag('Editor');

  if (!enabled) {
    return <PanelPlaceholder titleKey="shell.panel.editor" className="min-h-0 flex-1" />;
  }

  const onDropFile = async (file: BringInFile) => {
    try {
      await bringInFile(file);
    } catch (error) {
      toast.error(
        t(error instanceof UnsupportedSourceError ? 'editor.edl.unsupported' : 'editor.edl.decodeFailed'),
      );
    }
  };

  return (
    <section
      aria-label={t('shell.panel.editor')}
      data-slot="editor-panel"
      className="bg-editor-surface-1 text-foreground flex h-full min-h-0 flex-col gap-2 p-2"
    >
      <TransportBar />
      <EditToolbar />
      <EditorErrorBoundary>
        <EditDropZone onFile={(file) => void onDropFile(file)} className="gap-2">
          <EditTimeline />
          <MeterBridge />
        </EditDropZone>
      </EditorErrorBoundary>
    </section>
  );
}
