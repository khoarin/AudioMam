import { useTranslation } from 'react-i18next';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { useFolderContents } from '../api';
import { useFileSelectionStore } from '../browser/selectionStore';
import { useSelectedFolderStore } from '../browser/selectedFolderStore';
import { AmForm } from './AmForm';

/**
 * The Info panel filled (feature 018 US1, fill-panels-in-place): the AM form for the file
 * selected in the browser/tree. Link rows resolve naturally to the root record — a link row's
 * `id` IS the root file's id (017 contract), so edits always target the root (FR-011). Behind
 * the Metadata flag the registered placeholder stays (Principle III).
 */
export function InfoDockPanel() {
  const { t } = useTranslation();
  const metadata = useFeatureFlag('Metadata');
  const selectedFolder = useSelectedFolderStore((state) => state.selectedFolder);
  const selectedIds = useFileSelectionStore((state) => state.selectedIds);
  const contents = useFolderContents(selectedFolder?.id ?? '', {
    enabled: metadata.enabled && selectedFolder !== null,
  });

  if (!metadata.enabled) {
    return <PanelPlaceholder titleKey="shell.panel.info" className="h-full" />;
  }

  const lastSelectedId = selectedIds.at(-1);
  const file = lastSelectedId
    ? contents.data?.files.find((candidate) => candidate.id === lastSelectedId)
    : undefined;

  // Same themed surface as the other filled panels (browser/tree): semantic tokens only (§VIII).
  return (
    <section
      aria-label={t('shell.panel.info')}
      className="bg-card text-card-foreground flex h-full min-h-0 flex-col"
    >
      {file ? (
        <AmForm key={file.id} file={file} />
      ) : (
        <div className="text-muted-foreground flex h-full items-center justify-center p-4 text-center text-sm">
          {t('catalog.info.empty')}
        </div>
      )}
    </section>
  );
}
